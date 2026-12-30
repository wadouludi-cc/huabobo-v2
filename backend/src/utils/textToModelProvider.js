/**
 * 文字转模型适配层（唯一需要随真实 API 调整的文件）
 *
 * 配置 TEXT_TO_MODEL_API_URL 后走外部服务；未配置时走本地占位 GLB，
 * 保证前端「输入文字 → 文字转模型 → 导入到案板」全链路立即可用。
 *
 * 外部接口约定（兼容常见文生 3D 服务，具体字段待真实 API 到位后再收紧）：
 * - json 模式（默认）：POST TEXT_TO_MODEL_API_URL，Body { prompt, name, ...EXTRA_JSON }
 * - multipart 模式：POST TEXT_TO_MODEL_API_URL，表单字段 prompt / name（可用 TEXT_TO_MODEL_PROMPT_FIELD 改名）
 * - 鉴权：TEXT_TO_MODEL_API_KEY 非空时加请求头（默认 Authorization: Bearer <key>）
 * - 返回：JSON 中任意位置含 glbUrl / modelUrl / url / glbBase64 / model_base64，
 *   或含 taskId / jobId 时按 TEXT_TO_MODEL_POLL_URL_TEMPLATE（{id} 占位）轮询至完成
 * - 若返回的是相对路径，按 API 的 origin 解析；远程 GLB 会被下载到 uploads/text-to-model/models
 *
 * 环境变量见 backend/.env.example「AI 文字转模型」一节。
 */

const fs = require('fs');
const { createPlaceholderGlb } = require('./glbPlaceholder');
const { extractGlbCandidate } = require('./imageToModelProvider');

const MAX_GLB_BYTES = 50 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 180000;

function providerInfo() {
  const url = String(process.env.TEXT_TO_MODEL_API_URL || '').trim();
  return {
    configured: !!url,
    provider: url ? 'external' : 'placeholder',
    mode: String(process.env.TEXT_TO_MODEL_REQUEST_MODE || 'json').toLowerCase()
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
  const res = await fetchWithTimeout(remoteUrl, { method: 'GET', headers: authHeaders() });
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
  const template = String(process.env.TEXT_TO_MODEL_POLL_URL_TEMPLATE || '').trim();
  if (!taskId || !template) return null;
  const pollUrl = template.replace('{id}', encodeURIComponent(taskId));
  const interval = Math.max(500, parseInt(process.env.TEXT_TO_MODEL_POLL_INTERVAL_MS, 10) || 2000);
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
      const err = new Error(String(msg || '文字转模型任务未完成'));
      err.status = 502;
      throw err;
    }
  }
  const err = new Error('文字转模型超时，请稍后重试');
  err.status = 504;
  throw err;
}

async function externalGenerate(ctx) {
  const apiUrl = String(process.env.TEXT_TO_MODEL_API_URL || '').trim();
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
    res = await fetchWithTimeout(apiUrl, { method: 'POST', headers, body: reqBody });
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
  if (!candidate) candidate = await pollTask(payload, apiUrl);
  if (!candidate) {
    const err = new Error('文字转模型服务未返回 GLB 模型地址');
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
 * @param {object} ctx { prompt, name, destGlbPath }
 * @returns {Promise<'placeholder'|'external'>}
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
    return 'placeholder';
  }
  return externalGenerate(ctx);
}

module.exports = {
  providerInfo,
  generateModelTo
};
