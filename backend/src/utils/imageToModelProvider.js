/**
 * 图片转模型适配层（唯一需要随真实 API 调整的文件）
 *
 * 配置 IMAGE_TO_MODEL_API_URL 后走外部服务；未配置时走本地占位 GLB，
 * 保证前端「拍照/上传 → 图片转模型 → 导入到案板」全链路立即可用。
 *
 * 外部接口约定（兼容常见图生 3D 服务，具体字段待真实 API 到位后再收紧）：
 * - multipart 模式（默认）：POST IMAGE_TO_MODEL_API_URL，表单字段 image=<图片文件>，可附 name
 * - json 模式：POST IMAGE_TO_MODEL_API_URL，Body { image: dataURL, name }
 * - 鉴权：IMAGE_TO_MODEL_API_KEY 非空时加请求头（默认 Authorization: Bearer <key>）
 * - 返回：JSON 中任意位置含 glbUrl / modelUrl / url / glbBase64 / model_base64，
 *   或含 taskId / jobId 时按 IMAGE_TO_MODEL_POLL_URL_TEMPLATE（{id} 占位）轮询至完成
 * - 若返回的是相对路径，按 API 的 origin 解析；远程 GLB 会被下载到 uploads/image-to-model/models
 *
 * 环境变量见 backend/.env.example「AI 图片转模型」一节。
 */

const fs = require('fs');
const path = require('path');
const config = require('../config');
const { createPlaceholderGlb } = require('./glbPlaceholder');

const MAX_GLB_BYTES = 50 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 120000;

function providerInfo() {
  const url = String(process.env.IMAGE_TO_MODEL_API_URL || '').trim();
  return {
    configured: !!url,
    provider: url ? 'external' : 'placeholder',
    mode: String(process.env.IMAGE_TO_MODEL_REQUEST_MODE || 'multipart').toLowerCase()
  };
}

function authHeaders() {
  const key = String(process.env.IMAGE_TO_MODEL_API_KEY || '').trim();
  if (!key) return {};
  const header = String(process.env.IMAGE_TO_MODEL_AUTH_HEADER || 'Authorization').trim();
  const prefix = String(process.env.IMAGE_TO_MODEL_AUTH_PREFIX || 'Bearer').trim();
  return { [header]: prefix ? prefix + ' ' + key : key };
}

function timeoutMs() {
  const n = parseInt(process.env.IMAGE_TO_MODEL_TIMEOUT_MS, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 600000) : DEFAULT_TIMEOUT_MS;
}

function extraBodyJson() {
  const raw = String(process.env.IMAGE_TO_MODEL_EXTRA_JSON || '').trim();
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? v : {};
  } catch (e) {
    console.warn('[image-to-model] IMAGE_TO_MODEL_EXTRA_JSON 解析失败', e.message);
    return {};
  }
}

function findInObject(obj, predicate, depth) {
  if (!obj || typeof obj !== 'object' || depth > 6) return null;
  for (const key of Object.keys(obj)) {
    const val = obj[key];
    if (predicate(key, val)) return val;
    if (val && typeof val === 'object') {
      const hit = findInObject(val, predicate, depth + 1);
      if (hit !== null && hit !== undefined) return hit;
    }
  }
  return null;
}

function extractGlbCandidate(payload) {
  if (!payload || typeof payload !== 'object') return null;
  const url = findInObject(
    payload,
    (k, v) =>
      typeof v === 'string' &&
      /(^|_)(glb_?url|model_?url|file_?url|output_?url|result_?url|url)$/i.test(k) &&
      /^https?:\/\/|^\/|^data:|\.glb(\?|$)/i.test(v),
    0
  );
  if (url) return { type: 'url', value: url };
  const base64 = findInObject(
    payload,
    (k, v) =>
      typeof v === 'string' &&
      /(glb_?base64|model_?base64|base64|data_?uri)/i.test(k) &&
      v.length > 100,
    0
  );
  if (base64) return { type: 'base64', value: base64 };
  // 数组形式（如 data: [{ url: '...' }]）
  if (Array.isArray(payload)) {
    for (const item of payload) {
      const hit = extractGlbCandidate(item);
      if (hit) return hit;
    }
  }
  return null;
}

function extractTaskId(payload) {
  if (!payload || typeof payload !== 'object') return '';
  const id = findInObject(
    payload,
    (k, v) => /(task_?id|job_?id|request_?id)$/i.test(k) && (typeof v === 'string' || typeof v === 'number'),
    0
  );
  return id ? String(id) : '';
}

function isPendingStatus(payload) {
  const status = findInObject(
    payload,
    (k, v) => /(^|_)(status|state)$/i.test(k) && typeof v === 'string',
    0
  );
  const s = String(status || '').toLowerCase();
  return !s || /queued|pending|processing|running|in_progress|generating|wait/i.test(s);
}

function resolveRemoteUrl(raw, apiUrl) {
  if (/^https?:\/\//i.test(raw)) return raw;
  try {
    return new URL(raw, apiUrl).toString();
  } catch (e) {
    return raw;
  }
}

async function fetchWithTimeout(url, opts) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs());
  try {
    return await fetch(url, Object.assign({}, opts, { signal: controller.signal }));
  } finally {
    clearTimeout(timer);
  }
}

async function downloadGlbTo(remoteUrl, destPath) {
  const res = await fetchWithTimeout(remoteUrl, {
    method: 'GET',
    headers: authHeaders()
  });
  if (!res.ok) {
    const err = new Error('下载生成模型失败（HTTP ' + res.status + '）');
    err.status = 502;
    throw err;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (!buf.length || buf.length > MAX_GLB_BYTES || buf.slice(0, 4).toString('ascii') !== 'glTF') {
    const err = new Error('生成结果不是有效的 GLB 模型');
    err.status = 502;
    throw err;
  }
  fs.writeFileSync(destPath, buf);
  return destPath;
}

function decodeBase64Glb(raw, destPath) {
  let s = String(raw || '').trim();
  const comma = s.indexOf(',');
  if (s.startsWith('data:') && comma >= 0) s = s.slice(comma + 1);
  const buf = Buffer.from(s, 'base64');
  if (!buf.length || buf.length > MAX_GLB_BYTES || buf.slice(0, 4).toString('ascii') !== 'glTF') {
    const err = new Error('生成结果不是有效的 GLB 模型');
    err.status = 502;
    throw err;
  }
  fs.writeFileSync(destPath, buf);
  return destPath;
}

async function pollTask(payload, apiUrl) {
  const taskId = extractTaskId(payload);
  const template = String(process.env.IMAGE_TO_MODEL_POLL_URL_TEMPLATE || '').trim();
  if (!taskId || !template) return null;
  const pollUrl = template.replace('{id}', encodeURIComponent(taskId));
  const interval = Math.max(500, parseInt(process.env.IMAGE_TO_MODEL_POLL_INTERVAL_MS, 10) || 2000);
  const deadline = Date.now() + timeoutMs();

  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, interval));
    const res = await fetchWithTimeout(resolveRemoteUrl(pollUrl, apiUrl), {
      method: 'GET',
      headers: authHeaders()
    });
    if (!res.ok) {
      const err = new Error('查询生成任务失败（HTTP ' + res.status + '）');
      err.status = 502;
      throw err;
    }
    const data = await res.json();
    const candidate = extractGlbCandidate(data);
    if (candidate) return candidate;
    if (!isPendingStatus(data)) {
      const msg = findInObject(data, (k, v) => /(error|message|msg)$/i.test(k) && typeof v === 'string', 0);
      const err = new Error(String(msg || '图片转模型任务未完成'));
      err.status = 502;
      throw err;
    }
  }
  const err = new Error('图片转模型超时，请稍后重试');
  err.status = 504;
  throw err;
}

async function externalGenerate(ctx) {
  const apiUrl = String(process.env.IMAGE_TO_MODEL_API_URL || '').trim();
  const mode = providerInfo().mode;
  const body = Object.assign({}, extraBodyJson());
  const headers = Object.assign({}, authHeaders());

  // 拍照上传的 dataURL 需还原成二进制文件，供 multipart 模式使用
  const dataUrlMatch = String(ctx.imageDataUrl || '').match(/^data:image\/(\w+);base64,(.+)$/);
  const imageBuffer = ctx.imageBuffer || (dataUrlMatch ? Buffer.from(dataUrlMatch[2], 'base64') : null);

  let reqBody;
  if (mode === 'json') {
    body.image = ctx.imageDataUrl || ctx.sourceImageUrl;
    body.name = ctx.name || 'AI图生模型';
    headers['Content-Type'] = 'application/json';
    reqBody = JSON.stringify(body);
  } else {
    const field = String(process.env.IMAGE_TO_MODEL_FILE_FIELD || 'image').trim() || 'image';
    const form = new FormData();
    if (imageBuffer) {
      const ext = ctx.mimeType === 'image/png' ? 'png' : ctx.mimeType === 'image/webp' ? 'webp' : 'jpg';
      form.append(field, new Blob([imageBuffer], { type: ctx.mimeType || 'image/jpeg' }), 'input.' + ext);
    } else {
      form.append(field, ctx.sourceImageUrl);
    }
    Object.keys(body).forEach((k) => form.append(k, String(body[k])));
    form.append('name', ctx.name || 'AI图生模型');
    reqBody = form;
  }

  let res;
  try {
    res = await fetchWithTimeout(apiUrl, { method: 'POST', headers, body: reqBody });
  } catch (e) {
    const err = new Error('图片转模型服务连接失败或超时');
    err.status = 502;
    throw err;
  }

  let payload = null;
  try {
    payload = await res.json();
  } catch (e) {
    /* 留空走错误分支 */
  }
  if (!res.ok) {
    const msg =
      (payload && (payload.message || payload.msg || (payload.error && (payload.error.message || payload.error)))) ||
      ('HTTP ' + res.status);
    const err = new Error(String(msg).slice(0, 200));
    err.status = 502;
    throw err;
  }

  let candidate = extractGlbCandidate(payload);
  if (!candidate) candidate = await pollTask(payload, apiUrl);
  if (!candidate) {
    const err = new Error('图片转模型服务未返回 GLB 模型地址');
    err.status = 502;
    throw err;
  }

  if (candidate.type === 'base64') {
    decodeBase64Glb(candidate.value, ctx.destGlbPath);
  } else {
    const remoteUrl = resolveRemoteUrl(candidate.value, apiUrl);
    await downloadGlbTo(remoteUrl, ctx.destGlbPath);
  }
  return 'external';
}

/**
 * 生成模型到本地 GLB 路径
 * @param {object} ctx { imageBuffer, imageDataUrl, mimeType, sourceImageUrl, name, destGlbPath }
 * @returns {Promise<'placeholder'|'external'>}
 */
async function generateModelTo(ctx) {
  if (!providerInfo().configured) {
    fs.writeFileSync(ctx.destGlbPath, createPlaceholderGlb(ctx));
    return 'placeholder';
  }
  return externalGenerate(ctx);
}

module.exports = {
  providerInfo,
  generateModelTo,
  extractGlbCandidate
};
