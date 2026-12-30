/**
 * AI 图生模型：上传/拍照 → 生成 3D 模型 → 导入到案板
 *
 * - GET  /api/image-to-model/config     当前使用的生成服务（external / placeholder）
 * - POST /api/image-to-model/generate   multipart image 文件 或 JSON { image: dataURL }
 * - GET  /api/image-to-model/history    当前用户生成过的模型历史（含 GLB），按时间倒序
 * - DELETE /api/image-to-model/history/:id  删除自己的某条历史记录
 * - POST /api/image-to-model/import     把生成结果挂到「AI图生模型」分类，并返回案板模型条目
 *
 * 真实 API 接入点：utils/imageToModelProvider.js + .env 中的 IMAGE_TO_MODEL_* 变量。
 */
const express = require('express');
const multer = require('multer');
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
const { providerInfo, generateModelTo } = require('../utils/imageToModelProvider');

const router = express.Router();
const SOURCE_SUBDIR = 'image-to-model/sources';
const MODEL_SUBDIR = 'image-to-model/models';
const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const uploadImage = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_IMAGE_BYTES },
  fileFilter: function (_req, file, cb) {
    if (!/^image\/(png|jpeg|webp)$/i.test(String(file.mimetype || '').toLowerCase())) {
      return cb(new Error('仅支持 png / jpg / webp 图片'));
    }
    cb(null, true);
  }
}).single('image');

function handleUpload(req, res, next) {
  // JSON dataURL 不需要走 multipart
  if (req.is('application/json')) return next();
  uploadImage(req, res, function (err) {
    if (err) return res.status(400).json({ ok: false, message: err.message || '图片上传失败' });
    next();
  });
}

router.get('/config', function (_req, res) {
  res.json({ ok: true, data: providerInfo() });
});

router.post(
  '/generate',
  requireUser,
  handleUpload,
  asyncHandler(async function (req, res) {
    const body = req.body || {};
    let imageBuffer = null;
    let mimeType = '';
    let imageDataUrl = '';

    if (req.file && req.file.buffer && req.file.buffer.length) {
      imageBuffer = req.file.buffer;
      mimeType = String(req.file.mimetype || 'image/jpeg').toLowerCase();
      imageDataUrl = 'data:' + mimeType + ';base64,' + imageBuffer.toString('base64');
    } else {
      const raw = String(body.image || body.imageDataUrl || '').trim();
      const match = raw.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=\s]+)$/i);
      if (!match) {
        return res.status(400).json({ ok: false, message: '请上传图片或现场拍照' });
      }
      mimeType = 'image/' + match[1].toLowerCase();
      imageDataUrl = 'data:' + mimeType + ';base64,' + match[2].replace(/\s+/g, '');
      imageBuffer = Buffer.from(match[2].replace(/\s+/g, ''), 'base64');
    }

    if (!imageBuffer.length || imageBuffer.length > MAX_IMAGE_BYTES) {
      return res.status(400).json({ ok: false, message: '图片过大或为空（上限 10MB）' });
    }
    // 校验文件头，防伪造 MIME
    const isPng = imageBuffer.slice(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    const isJpeg = imageBuffer[0] === 0xff && imageBuffer[1] === 0xd8;
    const isWebp = imageBuffer.slice(0, 4).toString('ascii') === 'RIFF' && imageBuffer.slice(8, 12).toString('ascii') === 'WEBP';
    if (!(isPng || isJpeg || isWebp)) {
      return res.status(400).json({ ok: false, message: '图片内容无效，仅支持 png / jpg / webp' });
    }
    mimeType = isPng ? 'image/png' : isJpeg ? 'image/jpeg' : 'image/webp';

    const id = newId();
    const ext = isPng ? '.png' : isJpeg ? '.jpg' : '.webp';
    const sourceDir = ensureDir(path.join(config.uploadDir, SOURCE_SUBDIR));
    const sourceFile = id + ext;
    fs.writeFileSync(path.join(sourceDir, sourceFile), imageBuffer);
    const sourceRel = '/uploads/' + SOURCE_SUBDIR + '/' + sourceFile;

    const modelDir = ensureDir(path.join(config.uploadDir, MODEL_SUBDIR));
    const modelRel = '/uploads/' + MODEL_SUBDIR + '/' + id + '.glb';
    const destGlbPath = path.join(modelDir, id + '.glb');

    const name = String(body.name || 'AI图生花饽饽').trim().slice(0, 60) || 'AI图生花饽饽';
    const provider = await generateModelTo({
      id,
      name,
      imageBuffer,
      imageDataUrl,
      mimeType,
      sourceImageUrl: publicUrl(sourceRel),
      destGlbPath
    });

    const isPlaceholder = provider === 'placeholder';
    const now = nowMs();
    if (dbm.isDbReady()) {
      try {
        await dbm.db.insert(dbm.schema.aiImageModels).values({
          id,
          userId: req.userId,
          name,
          glbUrl: modelRel,
          sourceImageUrl: sourceRel,
          provider,
          isPlaceholder,
          createdAt: now,
          updatedAt: now
        });
      } catch (e) {
        console.warn('[image-to-model] 历史记录写入失败', e.message);
      }
    }

    res.json({
      ok: true,
      data: {
        id,
        name,
        glbUrl: publicUrl(modelRel),
        sourceImageUrl: publicUrl(sourceRel),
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
      .from(dbm.schema.aiImageModels)
      .where(eq(dbm.schema.aiImageModels.userId, req.userId))
      .orderBy(desc(dbm.schema.aiImageModels.createdAt))
      .limit(limit);

    const list = rows
      .filter(function (row) {
        return fs.existsSync(path.join(config.uploadDir, MODEL_SUBDIR, path.basename(row.glbUrl)));
      })
      .map(function (row) {
        return {
          id: row.id,
          name: row.name,
          glbUrl: publicUrl(row.glbUrl),
          sourceImageUrl: row.sourceImageUrl ? publicUrl(row.sourceImageUrl) : '',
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
      .delete(dbm.schema.aiImageModels)
      .where(
        and(eq(dbm.schema.aiImageModels.id, id), eq(dbm.schema.aiImageModels.userId, req.userId))
      )
      .returning({ id: dbm.schema.aiImageModels.id });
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
    const match = glbRel.match(/^\/uploads\/image-to-model\/models\/([\w-]+)\.glb$/);
    if (!match) return res.status(400).json({ ok: false, message: '模型地址无效' });

    const glbPath = path.join(config.uploadDir, MODEL_SUBDIR, match[1] + '.glb');
    if (!fs.existsSync(glbPath)) {
      return res.status(404).json({ ok: false, message: '生成模型已过期，请重新生成' });
    }

    const name = String(body.name || 'AI图生花饽饽').trim().slice(0, 60) || 'AI图生花饽饽';
    const sourceImageUrl = String(body.sourceImageUrl || '').trim();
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
      const rows = await dbm.db
        .select()
        .from(studioModelCategories)
        .where(eq(studioModelCategories.name, 'AI图生模型'))
        .limit(1);
      category = rows[0] || null;
    }

    let finalId = String(body.id || newId()).replace(/[^\w-]/g, '') || newId();
    let savedToLibrary = false;
    if (category) {
      const now = nowMs();
      const row = {
        id: newId(),
        name,
        desc: 'AI 图生模型生成',
        glbUrl: match[0],
        thumbnail: sourceImageUrl.indexOf('/uploads/') >= 0 ? sourceImageUrl.slice(sourceImageUrl.indexOf('/uploads/')) : '',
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
        desc: 'AI 图生模型生成',
        type: 'glb',
        enabled: true,
        glbUrl: publicUrl(match[0]),
        thumbnail: sourceImageUrl,
        categoryId: category ? category.id : '',
        savedToLibrary,
        provider: body.provider || providerInfo().provider
      }
    });
  })
);

module.exports = router;
