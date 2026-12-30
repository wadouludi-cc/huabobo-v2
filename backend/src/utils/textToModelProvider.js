/**
 * 文字转模型适配层（唯一需要随真实 API 调整的文件）
 *
 * 支持两类服务：
 * 1. Tripo3D OpenAPI v3（TEXT_TO_MODEL_API_URL 为 https://openapi.tripo3d.com/v3 或 .ai/v3，
 *    或显式设置 TEXT_TO_MODEL_PROVIDER=tripo）：
 *    - POST {base}/generation/text-to-model  Body { prompt, model, texture, pbr, texture_quality, face_limit }
 *    - GET  {base}/tasks/{task_id}  轮询 status: queued/running/success/failed/cancelled
 *    - 成功后下载 data.output.model_url（GLB）与 data.output.rendered_image_url（预览图）
 *    可选环境变量：TEXT_TO_MODEL_MODEL（默认 v3.5-20261108）、TEXT_TO_MODEL_TEXTURE_QUALITY（默认 standard）、
 *    TEXT_TO_MODEL_FACE_LIMIT（默认 50000，适配 Web 加载）。
 * 2. 通用外部接口（未匹配 Tripo 时按旧约定）：
 *    - json（默认）/ multipart 提交 prompt，返回 GLB URL / base64 或 taskId + 轮询模板
 * 3. 未配置 TEXT_TO_MODEL_API_URL 时用本地占位 GLB（按 prompt 哈希取面团色）。
 *
 * 环境变量见 backend/.env.example「AI 文字转模型」一节。
 */

const fs = require('fs');
const { createPlaceholderGlb } = require('./glbPlaceholder');
const { extractGlbCandidate } = require('./imageToModelProvider');

const MAX_GLB_BYTES = 50 * 1024 * 1024;
const MAX_PREVIEW_BYTES = 8 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 300000;
const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function apiUrl() {
  return String(process.env.TEXT_TO_MODEL_API_URL || '').trim();
}

function isTripoProvider() {
  const forced = String(process.env.TEXT_TO_MODEL_PROVIDER || '').trim().toLowerCase();
  if (forced) return forced === 'tripo' || forced === 'tripo3d';
  return /tripo3d\.(com|ai)/i.test(apiUrl());
}

function providerInfo() {
  const url = apiUrl();
  return {
    configured: !!url,
    provider: url ? (isTripoProvider() ? 'tripo' : 'external') : 'placeholder',
    mode: isTripoProvider() ? 'tripo-v3' : String(process.env.TEXT_TO_MODEL_REQUEST_MODE || 'json').toLowerCase()
  };
}

function authHeaders() {
  const key = String(process.env.TEXT_TO_MODEL_API_KEY || '').trim();
  if (!key) return {};
  const header = String(process.env.TEXT_TO_MODEL_AUTH_HEADER || 'Authorization').trim();
  const prefix = String(process.env.TEXT_TO_MODEL_AUTH_PREFIX || 'Bearer').trim();
  return { [header]: prefix ? prefix + ' ' + key : key };
}

function timeoutMs() {
  const n = parseInt(process.env.TEXT_TO_MODEL_TIMEOUT_MS, 10);
  return Number.isFinite(n) && n > 0 ? Math.min(n, 600000) : DEFAULT_TIMEOUT_MS;
}

function pollIntervalMs() {
  const n = parseInt(process.env.TEXT_TO_MODEL_POLL_INTERVAL_MS, 10);
  return Number.isFinite(n) && n >= 1000 ? Math.min(n, 15000) : 3000;
}

function extraBodyJson() {
  const raw = String(process.env.TEXT_TO_MODEL_EXTRA_JSON || '').trim();
  if (!raw) return {};
  try {
    const v = JSON.parse(raw);
    return v && typeof v === 'object' ? v : {};
  } catch (e) {
    console.warn('[text-to-model] TEXT_TO_MODEL_EXTRA_JSON 解析失败', e.message);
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

function resolveRemoteUrl(raw, apiUrlValue) {
  if (/^https?:\/\//i.test(raw)) return raw;
  try {
    return new URL(raw, apiUrlValue).toString();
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

async function fetchBuffer(url, ms, headers) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ms || 60000);
  try {
    const res = await fetch(url, { headers: headers || {}, signal: controller.signal });
    if (!res.ok) {
      const err = new Error('下载生成文件失败（HTTP ' + res.status + '）');
      err.status = 502;
      throw err;
    }
    const buf = Buffer.from(await res.arrayBuffer());
    return { buffer: buf, contentType: String(res.headers.get('content-type') || '').toLowerCase() };
  } finally {
    clearTimeout(timer);
  }
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function detectPreviewType(buf, contentType) {
  if (buf.length > 12 && buf.slice(0, 4).toString('ascii') === 'RIFF' && buf.slice(8, 12).toString('ascii') === 'WEBP') {
    return { mime: 'image/webp', ext: '.webp' };
  }
  if (buf.length > 8 && buf.slice(0, 8).equals(PNG_MAGIC)) {
    return { mime: 'image/png', ext: '.png' };
  }
  if (buf.length > 2 && buf[0] === 0xff && buf[1] === 0xd8) {
    return { mime: 'image/jpeg', ext: '.jpg' };
  }
  if (/^image\/webp/.test(contentType)) return { mime: 'image/webp', ext: '.webp' };
  if (/^image\/png/.test(contentType)) return { mime: 'image/png', ext: '.png' };
  if (/^image\/jpe?g/.test(contentType)) return { mime: 'image/jpeg', ext: '.jpg' };
  return null;
}

function saveGlbBuffer(buf, destPath) {
  if (!buf || !buf.length || buf.length > MAX_GLB_BYTES || buf.slice(0, 4).toString('ascii') !== 'glTF') {
    const err = new Error('生成结果不是有效的 GLB 模型');
    err.status = 502;
    throw err;
  }
  fs.writeFileSync(destPath, buf);
  return destPath;
}

/* —— Tripo3D OpenAPI v3 —— */

function tripoBaseUrl() {
  let u = apiUrl().replace(/\/+$/, '');
  u = u.replace(/\/generation\/text-to-model$/i, '');
  if (!/\/v\d+$/i.test(u)) u += '/v3';
  return u;
}

function tripoError(payload, httpStatus) {
  const parts = [];
  if (payload && payload.message) parts.push(String(payload.message));
  else if (payload && payload.msg) parts.push(String(payload.msg));
  if (payload && payload.suggestion && String(payload.suggestion) !== String(payload.message || '')) {
    parts.push(String(payload.suggestion));
  }
  if (payload && payload.code !== undefined && payload.code !== null && payload.code !== 0) {
    parts.push('code=' + payload.code);
  }
  if (!parts.length) parts.push('HTTP ' + (httpStatus || 'error'));
  const err = new Error('文字转模型服务返回错误：' + parts.join('；').slice(0, 240));
  err.status = 502;
  return err;
}

async function tripoGenerate(ctx) {
  const base = tripoBaseUrl();
  const headers = Object.assign({ 'Content-Type': 'application/json' }, authHeaders());
  const payload = {
    prompt: ctx.prompt,
    model: String(process.env.TEXT_TO_MODEL_MODEL || 'v3.5-20261108').trim() || 'v3.5-20261108',
    texture: true,
    pbr: true,
    texture_quality: String(process.env.TEXT_TO_MODEL_TEXTURE_QUALITY || 'standard').trim() || 'standard'
  };
  const faceLimit = parseInt(process.env.TEXT_TO_MODEL_FACE_LIMIT, 10);
  if (Number.isFinite(faceLimit) && faceLimit > 0) payload.face_limit = faceLimit;
  Object.assign(payload, extraBodyJson());

  let res;
  try {
    res = await fetchWithTimeout(base + '/generation/text-to-model', {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });
  } catch (e) {
    const err = new Error('文字转模型服务连接失败或超时');
    err.status = 502;
    throw err;
  }
  let json = null;
  try {
    json = await res.json();
  } catch (e) {
    /* 留空走错误分支 */
  }
  if (!res.ok || !json || (typeof json.code === 'number' && json.code !== 0)) {
    throw tripoError(json, res.status);
  }
  const taskId = json.data && json.data.task_id ? String(json.data.task_id) : '';
  if (!taskId) {
    const err = new Error('文字转模型服务未返回 task_id');
    err.status = 502;
    throw err;
  }
  console.log('[text-to-model] Tripo 任务已创建', taskId);

  const interval = pollIntervalMs();
  const deadline = Date.now() + timeoutMs();
  let modelUrl = '';
  let previewUrl = '';
  let lastProgress = -1;

  while (Date.now() < deadline) {
    await sleep(interval);
    let pollRes;
    try {
      pollRes = await fetchWithTimeout(base + '/tasks/' + encodeURIComponent(taskId), {
        method: 'GET',
        headers: authHeaders()
      });
    } catch (e) {
      const err = new Error('查询文字转模型任务失败或超时');
      err.status = 502;
      throw err;
    }
    let pollJson = null;
    try {
      pollJson = await pollRes.json();
    } catch (e) {
      /* 留空走错误分支 */
    }
    if (!pollRes.ok || !pollJson || (typeof pollJson.code === 'number' && pollJson.code !== 0)) {
      throw tripoError(pollJson, pollRes.status);
    }
    const data = pollJson.data || {};
    const status = String(data.status || '').toLowerCase();
    const progress = Number.isFinite(Number(data.progress)) ? Number(data.progress) : 0;
    if (progress !== lastProgress) {
      lastProgress = progress;
      console.log('[text-to-model] Tripo 任务进度', taskId, status, progress + '%');
    }
    if (status === 'success') {
      const output = data.output || {};
      modelUrl = String(output.model_url || output.pbr_model || output.base_model || '').trim();
      previewUrl = String(output.rendered_image_url || output.generated_image_url || '').trim();
      if (!modelUrl) {
        const err = new Error(data.files_expired ? '生成结果已过期，请重新生成' : '文字转模型服务未返回模型地址');
        err.status = 502;
        throw err;
      }
      break;
    }
    if (status === 'failed' || status === 'cancelled' || status === 'banned' || status === 'expired') {
      const reason = data.error_message || (data.error_code ? '错误码 ' + data.error_code : '') || status;
      const err = new Error('文字转模型失败：' + String(reason).slice(0, 200));
      err.status = 502;
      throw err;
    }
    // queued / running / 其他过渡状态继续等待，直到超时
  }
  if (!modelUrl) {
    const err = new Error('文字转模型超时，请稍后重试');
    err.status = 504;
    throw err;
  }

  const glbRes = await fetchBuffer(modelUrl, 120000);
  saveGlbBuffer(glbRes.buffer, ctx.destGlbPath);

  let preview = null;
  if (previewUrl) {
    try {
      const pv = await fetchBuffer(previewUrl, 20000);
      if (pv.buffer.length && pv.buffer.length <= MAX_PREVIEW_BYTES) {
        const type = detectPreviewType(pv.buffer, pv.contentType);
        if (type) preview = { buffer: pv.buffer, mime: type.mime, ext: type.ext };
      }
    } catch (e) {
      console.warn('[text-to-model] 预览图下载失败（忽略）', e.message);
    }
  }
  return { provider: 'tripo', preview };
}

/* —— 通用外部接口（非 Tripo 时按旧约定） —— */

async function downloadGlbTo(remoteUrl, destPath) {
  const res = await fetchWithTimeout(remoteUrl, { method: 'GET', headers: authHeaders() });
  if (!res.ok) {
    const err = new Error('下载生成模型失败（HTTP ' + res.status + '）');
    err.status = 502;
    throw err;
  }
  const buf = Buffer.from(await res.arrayBuffer());
  return saveGlbBuffer(buf, destPath);
}

function decodeBase64Glb(raw, destPath) {
  let s = String(raw || '').trim();
  const comma = s.indexOf(',');
  if (s.startsWith('data:') && comma >= 0) s = s.slice(comma + 1);
  return saveGlbBuffer(Buffer.from(s, 'base64'), destPath);
}

async function pollGenericTask(payload, url) {
  const taskId = extractTaskId(payload);
  const template = String(process.env.TEXT_TO_MODEL_POLL_URL_TEMPLATE || '').trim();
  if (!taskId || !template) return null;
  const pollUrl = template.replace('{id}', encodeURIComponent(taskId));
  const interval = Math.max(500, parseInt(process.env.TEXT_TO_MODEL_POLL_INTERVAL_MS, 10) || 2000);
  const deadline = Date.now() + timeoutMs();

  while (Date.now() < deadline) {
    await sleep(interval);
    const res = await fetchWithTimeout(resolveRemoteUrl(pollUrl, url), {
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
      const err = new Error(String(msg || '文字转模型任务未完成'));
      err.status = 502;
      throw err;
    }
  }
  const err = new Error('文字转模型超时，请稍后重试');
  err.status = 504;
  throw err;
}

async function genericGenerate(ctx) {
  const url = apiUrl();
  const mode = providerInfo().mode;
  const body = Object.assign({}, extraBodyJson());
  const headers = Object.assign({}, authHeaders());

  let reqBody;
  if (mode === 'multipart') {
    const field = String(process.env.TEXT_TO_MODEL_PROMPT_FIELD || 'prompt').trim() || 'prompt';
    const form = new FormData();
    form.append(field, ctx.prompt);
    form.append('name', ctx.name || 'AI文生模型');
    Object.keys(body).forEach((k) => form.append(k, String(body[k])));
    reqBody = form;
  } else {
    body.prompt = ctx.prompt;
    body.name = ctx.name || 'AI文生模型';
    headers['Content-Type'] = 'application/json';
    reqBody = JSON.stringify(body);
  }

  let res;
  try {
    res = await fetchWithTimeout(url, { method: 'POST', headers, body: reqBody });
  } catch (e) {
    const err = new Error('文字转模型服务连接失败或超时');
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
  if (!candidate) candidate = await pollGenericTask(payload, url);
  if (!candidate) {
    const err = new Error('文字转模型服务未返回 GLB 模型地址');
    err.status = 502;
    throw err;
  }

  if (candidate.type === 'base64') {
    decodeBase64Glb(candidate.value, ctx.destGlbPath);
  } else {
    await downloadGlbTo(resolveRemoteUrl(candidate.value, url), ctx.destGlbPath);
  }
  return { provider: 'external', preview: null };
}

/**
 * 生成模型到本地 GLB 路径
 * @param {object} ctx { prompt, name, destGlbPath }
 * @returns {Promise<{provider: 'placeholder'|'tripo'|'external', preview: {buffer: Buffer, mime: string, ext: string}|null}>}
 */
async function generateModelTo(ctx) {
  if (!providerInfo().configured) {
    const promptBuf = Buffer.from(String(ctx.prompt || 'text'), 'utf8');
    fs.writeFileSync(
      ctx.destGlbPath,
      createPlaceholderGlb({
        imageBuffer: promptBuf,
        nodeName: 'AI文字生占位花饽饽',
        generator: 'zhijiansu-text-to-model-placeholder'
      })
    );
    return { provider: 'placeholder', preview: null };
  }
  if (isTripoProvider()) return tripoGenerate(ctx);
  return genericGenerate(ctx);
}

module.exports = {
  providerInfo,
  generateModelTo
};
