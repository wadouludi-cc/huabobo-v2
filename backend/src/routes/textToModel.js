/**
 * AI 文字生模型：输入文字描述 → 生成 3D 模型 → 导入到案板
 *
 * - GET  /api/text-to-model/config     当前使用的生成服务（external / placeholder）
 * - POST /api/text-to-model/generate   JSON { prompt, name? }
 * - GET  /api/text-to-model/history    当前用户生成过的模型历史（含 GLB），按时间倒序
 * - DELETE /api/text-to-model/history/:id  删除自己的某条历史记录
 * - POST /api/text-to-model/import     把生成结果挂到「AI文字生模型 / AI文生模型」分类，并返回案板模型条目
 *
 * 真实 API 接入点：utils/textToModelProvider.js + .env 中的 TEXT_TO_MODEL_* 变量。
 */
const express = require('express');
const fs = require('fs');
const path = require('path');
const { and, desc, eq } = require('drizzle-orm');
const config = require('../config');
const dbm = require('../db/client');
const { newId, nowMs } = require('../db/helpers');
const { requireUser } = require('../middleware/userAuth');
const requireDb = require('../middleware/requireDb');
const asyncHandler = require('../utils/asyncHandler');
const { publicUrl } = require('../utils/url');
const { providerInfo, generateModelTo } = require('../utils/textToModelProvider');

const router = express.Router();
const MODEL_SUBDIR = 'text-to-model/models';
const PREVIEW_SUBDIR = 'text-to-model/previews';
const MAX_PROMPT_LENGTH = 500;
/** 库里历史分类名可能是「AI文生模型」或管理员改过的「AI文字生模型」，两种都兼容 */
const TEXT_CATEGORY_NAMES = ['AI文字生模型', 'AI文生模型'];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function defaultNameFromPrompt(prompt) {
  const p = String(prompt || '').replace(/\s+/g, ' ').trim();
  return (p.slice(0, 24) || 'AI文生花饽饽').trim();
}

router.get('/config', function (_req, res) {
  res.json({ ok: true, data: providerInfo() });
});

router.post(
  '/generate',
  requireUser,
  asyncHandler(async function (req, res) {
    const body = req.body || {};
    const prompt = String(body.prompt || body.text || '').trim();
    if (!prompt) {
      return res.status(400).json({ ok: false, message: '请输入文字描述' });
    }
    if (prompt.length > MAX_PROMPT_LENGTH) {
      return res.status(400).json({ ok: false, message: '文字描述不能超过 ' + MAX_PROMPT_LENGTH + ' 字' });
    }

    const id = newId();
    const modelDir = ensureDir(path.join(config.uploadDir, MODEL_SUBDIR));
    const modelRel = '/uploads/' + MODEL_SUBDIR + '/' + id + '.glb';
    const destGlbPath = path.join(modelDir, id + '.glb');

    const name = String(body.name || defaultNameFromPrompt(prompt)).trim().slice(0, 60) || 'AI文生花饽饽';
    const result = await generateModelTo({ id, name, prompt, destGlbPath });
    const provider = result.provider || 'placeholder';
    const isPlaceholder = provider === 'placeholder';
    let previewRel = '';
    if (result.preview && result.preview.buffer && result.preview.buffer.length) {
      const previewDir = ensureDir(path.join(config.uploadDir, PREVIEW_SUBDIR));
      const previewFile = id + (result.preview.ext || '.webp');
      fs.writeFileSync(path.join(previewDir, previewFile), result.preview.buffer);
      previewRel = '/uploads/' + PREVIEW_SUBDIR + '/' + previewFile;
    }
    const now = nowMs();

    if (dbm.isDbReady()) {
      try {
        await dbm.db.insert(dbm.schema.aiTextModels).values({
          id,
          userId: req.userId,
          prompt,
          name,
          glbUrl: modelRel,
          previewUrl: previewRel,
          provider,
          isPlaceholder,
          createdAt: now,
          updatedAt: now
        });
      } catch (e) {
        console.warn('[text-to-model] 历史记录写入失败', e.message);
      }
    }

    res.json({
      ok: true,
      data: {
        id,
        name,
        prompt,
        glbUrl: publicUrl(modelRel),
        previewUrl: previewRel ? publicUrl(previewRel) : '',
        provider,
        isPlaceholder,
        status: 'done',
        createdAt: now
      }
    });
  })
);

router.get(
  '/history',
  requireUser,
  requireDb,
  asyncHandler(async function (req, res) {
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 30));
    const rows = await dbm.db
      .select()
      .from(dbm.schema.aiTextModels)
      .where(eq(dbm.schema.aiTextModels.userId, req.userId))
      .orderBy(desc(dbm.schema.aiTextModels.createdAt))
      .limit(limit);

    const list = rows
      .filter(function (row) {
        return fs.existsSync(path.join(config.uploadDir, MODEL_SUBDIR, path.basename(row.glbUrl)));
      })
      .map(function (row) {
        return {
          id: row.id,
          name: row.name,
          prompt: row.prompt || '',
          glbUrl: publicUrl(row.glbUrl),
          previewUrl: row.previewUrl ? publicUrl(row.previewUrl) : '',
          provider: row.provider,
          isPlaceholder: !!row.isPlaceholder,
          status: 'done',
          createdAt: row.createdAt
        };
      });

    res.json({ ok: true, data: list });
  })
);

router.delete(
  '/history/:id',
  requireUser,
  requireDb,
  asyncHandler(async function (req, res) {
    const id = String(req.params.id || '').replace(/[^\w-]/g, '');
    if (!id) return res.status(400).json({ ok: false, message: '历史记录 ID 无效' });
    const deleted = await dbm.db
      .delete(dbm.schema.aiTextModels)
      .where(and(eq(dbm.schema.aiTextModels.id, id), eq(dbm.schema.aiTextModels.userId, req.userId)))
      .returning({ id: dbm.schema.aiTextModels.id });
    if (!deleted.length) {
      return res.status(404).json({ ok: false, message: '历史记录不存在' });
    }
    res.json({ ok: true, data: { id } });
  })
);

router.post(
  '/import',
  requireUser,
  requireDb,
  asyncHandler(async function (req, res) {
    const body = req.body || {};
    const glbRaw = String(body.glbUrl || '').trim();
    const glbRel = glbRaw.indexOf('/uploads/') >= 0 ? glbRaw.slice(glbRaw.indexOf('/uploads/')) : glbRaw;
    const match = glbRel.match(/^\/uploads\/text-to-model\/models\/([\w-]+)\.glb$/);
    if (!match) return res.status(400).json({ ok: false, message: '模型地址无效' });

    const glbPath = path.join(config.uploadDir, MODEL_SUBDIR, match[1] + '.glb');
    if (!fs.existsSync(glbPath)) {
      return res.status(404).json({ ok: false, message: '生成模型已过期，请重新生成' });
    }

    const prompt = String(body.prompt || '').trim();
    const name = String(body.name || defaultNameFromPrompt(prompt)).trim().slice(0, 60) || 'AI文生花饽饽';
    const { studioModels, studioModelCategories } = dbm.schema;

    let category = null;
    const wantedId = String(body.categoryId || '').trim();
    if (wantedId) {
      const rows = await dbm.db
        .select()
        .from(studioModelCategories)
        .where(eq(studioModelCategories.id, wantedId))
        .limit(1);
      category = rows[0] || null;
    }
    if (!category) {
      for (const catName of TEXT_CATEGORY_NAMES) {
        const rows = await dbm.db
          .select()
          .from(studioModelCategories)
          .where(eq(studioModelCategories.name, catName))
          .limit(1);
        if (rows[0]) {
          category = rows[0];
          break;
        }
      }
    }

    let previewRel = '';
    try {
      const recs = await dbm.db
        .select()
        .from(dbm.schema.aiTextModels)
        .where(and(eq(dbm.schema.aiTextModels.id, match[1]), eq(dbm.schema.aiTextModels.userId, req.userId)))
        .limit(1);
      if (recs[0] && recs[0].previewUrl) previewRel = recs[0].previewUrl;
    } catch (e) {
      /* 预览图可选，忽略查询失败 */
    }

    let finalId = String(body.id || newId()).replace(/[^\w-]/g, '') || newId();
    let savedToLibrary = false;
    if (category) {
      const now = nowMs();
      const row = {
        id: newId(),
        name,
        desc: 'AI 文生模型生成',
        glbUrl: match[0],
        thumbnail: previewRel,
        categoryId: category.id,
        categoryIds: JSON.stringify([category.id]),
        sortOrder: 0,
        enabled: true,
        createdAt: now,
        updatedAt: now
      };
      await dbm.db.insert(studioModels).values(row);
      finalId = row.id;
      savedToLibrary = true;
    }

    res.json({
      ok: true,
      data: {
        id: finalId,
        name,
        desc: 'AI 文生模型生成',
        prompt,
        type: 'glb',
        enabled: true,
        glbUrl: publicUrl(match[0]),
        thumbnail: previewRel ? publicUrl(previewRel) : '',
        categoryId: category ? category.id : '',
        savedToLibrary,
        provider: body.provider || providerInfo().provider
      }
    });
  })
);

module.exports = router;
