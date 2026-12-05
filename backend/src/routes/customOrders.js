const express = require('express');
const { eq, and, desc, inArray } = require('drizzle-orm');
const dbm = require('../db/client');
const { newId, nowMs } = require('../db/helpers');
const asyncHandler = require('../utils/asyncHandler');
const requireDb = require('../middleware/requireDb');
const { requireUser } = require('../middleware/userAuth');
const { requireAdmin } = require('../middleware/auth');
const { formatDateTime } = require('../utils/url');
const { persistDataImage, normalizeWorkImage } = require('../utils/workImage');

const router = express.Router();
const admin = express.Router();
admin.use(requireAdmin);
admin.use(requireDb);

/** 订单状态：正在接单 → 已接单制作 → 准备派送 → 已完成 */
const VALID_STATUS = ['pending', 'accepted', 'delivering', 'completed'];
const STATUS_LABEL = {
  pending: '正在接单',
  accepted: '已接单制作',
  delivering: '准备派送',
  completed: '已完成'
};

/** 用户对报价的反馈文案：后台「当前状态」和用户端都用这套说法 */
const PRICE_RESPONSE_LABEL = {
  '': '',
  accepted: '用户已接受报价',
  rejected: '用户觉得价格不合适'
};

/** 分 → 「288」「288.50」这种展示文本（整数不补小数） */
function priceText(cents) {
  const n = Number(cents || 0);
  if (!n) return '';
  const yuan = n / 100;
  return Math.round(yuan * 100) % 100 === 0 ? String(Math.round(yuan)) : yuan.toFixed(2);
}

function priceFields(o) {
  const cents = Number((o && o.priceCents) || 0);
  const response = (o && o.priceResponse) || '';
  return {
    priceCents: cents,
    priceText: priceText(cents),
    priceResponse: response,
    priceResponseLabel: PRICE_RESPONSE_LABEL[response] || ''
  };
}

/** 报价还没被用户确认时，管理员不能把订单状态往后推（正在接单 → 已接单制作 → …） */
function priceBlocksStatus(order) {
  return (
    !!order &&
    order.status === 'pending' &&
    Number(order.priceCents || 0) > 0 &&
    order.priceResponse !== 'accepted'
  );
}

/* —— 订单点评 —— */
const MAX_REVIEW_IMAGES = 6;

function parseReviewImages(raw) {
  try {
    const arr = typeof raw === 'string' ? JSON.parse(raw || '[]') : raw;
    return Array.isArray(arr)
      ? arr.filter(function (s) {
          return typeof s === 'string' && s;
        })
      : [];
  } catch (e) {
    return [];
  }
}

/** 点评照片统一转成可访问的绝对地址（库里存 /uploads/reviews/...） */
function reviewImagesForResponse(raw) {
  return parseReviewImages(raw)
    .map(function (img) {
      return normalizeWorkImage(img);
    })
    .filter(Boolean);
}

function reviewFields(row) {
  return {
    id: row.id,
    orderId: row.orderId,
    workId: row.workId,
    userId: row.userId,
    rating: Number(row.rating || 0),
    content: row.content || '',
    images: reviewImagesForResponse(row.images),
    createdAt: formatDateTime(row.createdAt),
    updatedAt: formatDateTime(row.updatedAt)
  };
}

/* —— 订单沟通（追加需求 / 回复） —— */
function mapMessage(row) {
  return {
    id: row.id,
    role: row.role === 'admin' ? 'admin' : 'user',
    content: row.content || '',
    createdAt: formatDateTime(row.createdAt)
  };
}

/** 订单对应作品下、这位用户提的「新增需求」（作品详情页的评论） */
async function loadWorkDemandsForOrder(o) {
  const { comments } = dbm.schema;
  if (!o || !o.workId || !o.userId) return [];
  const rows = await dbm.db
    .select()
    .from(comments)
    .where(and(eq(comments.workId, o.workId), eq(comments.userId, o.userId)))
    .orderBy(desc(comments.createdAt))
    .limit(20);
  return rows.map(function (r) {
    return { id: r.id, text: r.text, createdAt: formatDateTime(r.createdAt) };
  });
}

async function loadOrderMessages(orderId) {
  const { orderMessages } = dbm.schema;
  const rows = await dbm.db
    .select()
    .from(orderMessages)
    .where(eq(orderMessages.orderId, orderId))
    .orderBy(orderMessages.createdAt);
  return rows.map(mapMessage);
}

function studioOf(stored) {
  if (!stored) return null;
  try {
    const o = typeof stored === 'string' ? JSON.parse(stored) : stored;
    return o && typeof o === 'object' ? o : null;
  } catch (e) {
    return null;
  }
}

function compactWork(w) {
  if (!w) return null;
  return { id: w.id, title: w.title, image: w.image || '', tag: w.tag || '', status: w.status || '' };
}

/** POST /api/custom-orders — 把 DIY 作品推送给指定手艺人（需登录） */
router.post(
  '/',
  requireDb,
  requireUser,
  asyncHandler(async function (req, res) {
    const { customOrders, works, artisans } = dbm.schema;
    const workId = String((req.body && req.body.workId) || '').trim();
    const artisanId = String((req.body && req.body.artisanId) || '').trim();
    const bodyNote = String((req.body && req.body.note) || '').trim();

    if (!workId || !artisanId) {
      return res.status(400).json({ ok: false, message: '缺少作品或手艺人信息' });
    }

    const workRows = await dbm.db.select().from(works).where(eq(works.id, workId)).limit(1);
    if (!workRows.length) {
      return res.status(404).json({ ok: false, message: '作品不存在或已删除' });
    }
    if (String(workRows[0].userId) !== String(req.userId)) {
      return res.status(403).json({ ok: false, message: '只能为自己的作品发起定制' });
    }
    /* 备注优先用请求里的说明，否则用用户在「新增作品」里写的定制需求快照 */
    const note = (bodyNote || String(workRows[0].requirement || '').trim()).slice(0, 500);

    const artisanRows = await dbm.db.select().from(artisans).where(eq(artisans.id, artisanId)).limit(1);
    const artisanName = artisanRows.length
      ? artisanRows[0].name
      : String((req.body && req.body.artisanName) || '').trim();

    /* 下单使用用户默认收货地址，并快照进订单：之后改地址不影响进行中的订单 */
    const addrRows = await dbm.db
      .select()
      .from(dbm.schema.userAddresses)
      .where(eq(dbm.schema.userAddresses.userId, String(req.userId)))
      .limit(1);
    const addr = addrRows[0];
    if (!addr || !addr.name || !addr.phone || !addr.address) {
      return res.status(400).json({
        ok: false,
        code: 'ADDRESS_REQUIRED',
        message: '请先在「我的」主页添加收货地址，订单会自动使用该地址'
      });
    }

    const now = nowMs();
    const row = {
      id: newId(),
      workId: workId,
      userId: String(req.userId),
      artisanId: artisanId,
      artisanName: artisanName,
      note: note,
      status: 'pending',
      shipName: addr.name,
      shipPhone: addr.phone,
      shipAddress: addr.address,
      createdAt: now,
      updatedAt: now
    };
    await dbm.db.insert(customOrders).values(row);

    res.status(201).json({
      ok: true,
      data: {
        id: row.id,
        status: row.status,
        statusLabel: STATUS_LABEL[row.status],
        artisanName: row.artisanName,
        ship: { name: row.shipName, phone: row.shipPhone, address: row.shipAddress }
      }
    });
  })
);

/** POST /api/custom-orders/:id/price-response — 用户对报价表态：accept 合适 / reject 不合适 */
router.post(
  '/:id/price-response',
  requireDb,
  requireUser,
  asyncHandler(async function (req, res) {
    const { customOrders } = dbm.schema;
    const response = String((req.body && req.body.response) || '').trim();
    if (response !== 'accept' && response !== 'reject') {
      return res.status(400).json({ ok: false, message: '参数无效' });
    }
    const rows = await dbm.db
      .select()
      .from(customOrders)
      .where(eq(customOrders.id, req.params.id))
      .limit(1);
    const order = rows[0];
    if (!order) return res.status(404).json({ ok: false, message: '订单不存在' });
    if (String(order.userId) !== String(req.userId)) {
      return res.status(403).json({ ok: false, message: '只能操作自己的订单' });
    }
    if (!Number(order.priceCents || 0)) {
      return res.status(400).json({ ok: false, message: '该订单还没有报价' });
    }
    /* 重复点「合适」按成功处理，避免双击报错 */
    if (order.priceResponse === 'accepted' && order.status !== 'pending') {
      const status = order.status;
      return res.json({
        ok: true,
        data: Object.assign(
          { id: order.id, status: status, statusLabel: STATUS_LABEL[status] || status },
          priceFields(order)
        )
      });
    }
    if (order.status !== 'pending') {
      return res.status(409).json({ ok: false, message: '订单已进入制作，不能再改价格反馈' });
    }

    const patch = {
      priceResponse: response === 'accept' ? 'accepted' : 'rejected',
      updatedAt: nowMs()
    };
    /* 只有「合适」才推进到已接单制作；「不合适」保持正在接单，等手艺人重新报价 */
    if (response === 'accept') patch.status = 'accepted';
    await dbm.db.update(customOrders).set(patch).where(eq(customOrders.id, order.id));

    const status = patch.status || order.status;
    res.json({
      ok: true,
      data: Object.assign(
        { id: order.id, status: status, statusLabel: STATUS_LABEL[status] || status },
        priceFields(Object.assign({}, order, patch))
      )
    });
  })
);

/** POST /api/custom-orders/:id/review — 已完成订单点评：五星 + 文字 + 照片，一个订单一条可修改 */
router.post(
  '/:id/review',
  requireDb,
  requireUser,
  asyncHandler(async function (req, res) {
    const { customOrders, orderReviews } = dbm.schema;
    const body = req.body || {};
    const rating = Math.round(Number(body.rating));
    if (!isFinite(rating) || rating < 1 || rating > 5) {
      return res.status(400).json({ ok: false, message: '请选择 1-5 星' });
    }
    const content = String(body.content || '').trim().slice(0, 300);
    const rows = await dbm.db
      .select()
      .from(customOrders)
      .where(eq(customOrders.id, req.params.id))
      .limit(1);
    const order = rows[0];
    if (!order) return res.status(404).json({ ok: false, message: '订单不存在' });
    if (String(order.userId) !== String(req.userId)) {
      return res.status(403).json({ ok: false, message: '只能点评自己的订单' });
    }
    if (order.status !== 'completed') {
      return res.status(400).json({ ok: false, message: '订单完成后才能点评' });
    }

    /* 新拍/新选的图是 dataURL，落成 /uploads/reviews 下的文件；已有图片原样保留 */
    const rawImages = Array.isArray(body.images) ? body.images : [];
    const images = [];
    for (let i = 0; i < rawImages.length && images.length < MAX_REVIEW_IMAGES; i++) {
      const img = rawImages[i];
      if (typeof img !== 'string' || !img) continue;
      if (img.indexOf('data:image') >= 0) {
        const saved = persistDataImage(img, 'reviews', order.id);
        if (saved) images.push(saved);
      } else if (img.indexOf('/uploads/') >= 0) {
        images.push(img.slice(img.indexOf('/uploads/')));
      }
    }

    const now = nowMs();
    const imagesJson = JSON.stringify(images);
    const existing = await dbm.db
      .select()
      .from(orderReviews)
      .where(eq(orderReviews.orderId, order.id))
      .limit(1);

    let review;
    if (existing.length) {
      await dbm.db
        .update(orderReviews)
        .set({ rating: rating, content: content, images: imagesJson, updatedAt: now })
        .where(eq(orderReviews.id, existing[0].id));
      review = Object.assign({}, existing[0], {
        rating: rating,
        content: content,
        images: imagesJson,
        updatedAt: now
      });
    } else {
      review = {
        id: newId(),
        orderId: order.id,
        workId: order.workId || '',
        userId: String(req.userId),
        rating: rating,
        content: content,
        images: imagesJson,
        createdAt: now,
        updatedAt: now
      };
      await dbm.db.insert(orderReviews).values(review);
    }

    res.status(existing.length ? 200 : 201).json({ ok: true, data: reviewFields(review) });
  })
);

/** GET /api/custom-orders/mine — 当前用户的定制订单（含作品封面，不含 3D 大字段） */
router.get(
  '/mine',
  requireDb,
  requireUser,
  asyncHandler(async function (req, res) {
    const { customOrders, works, orderReviews, orderMessages } = dbm.schema;
    const rows = await dbm.db
      .select()
      .from(customOrders)
      .where(eq(customOrders.userId, String(req.userId)))
      .orderBy(desc(customOrders.createdAt))
      .limit(100);

    const workIds = Array.from(new Set(rows.map(function (r) { return r.workId; }).filter(Boolean)));
    const workMap = {};
    if (workIds.length) {
      const ws = await dbm.db.select().from(works).where(inArray(works.id, workIds));
      ws.forEach(function (w) { workMap[w.id] = w; });
    }

    const orderIds = rows.map(function (r) { return r.id; });
    const reviewMap = {};
    const messageStats = {};
    if (orderIds.length) {
      const rs = await dbm.db.select().from(orderReviews).where(inArray(orderReviews.orderId, orderIds));
      rs.forEach(function (r) { reviewMap[r.orderId] = reviewFields(r); });
      const ms = await dbm.db
        .select({ orderId: orderMessages.orderId, role: orderMessages.role })
        .from(orderMessages)
        .where(inArray(orderMessages.orderId, orderIds));
      ms.forEach(function (m) {
        const stat = messageStats[m.orderId] || (messageStats[m.orderId] = { total: 0, admin: 0 });
        stat.total += 1;
        if (m.role === 'admin') stat.admin += 1;
      });
    }

    res.json({
      ok: true,
      data: {
        list: rows.map(function (o) {
          return Object.assign(
            {
              id: o.id,
              workId: o.workId,
              artisanId: o.artisanId,
              artisanName: o.artisanName,
              note: o.note,
              status: o.status,
              statusLabel: STATUS_LABEL[o.status] || o.status,
              ship: { name: o.shipName || '', phone: o.shipPhone || '', address: o.shipAddress || '' },
              createdAt: formatDateTime(o.createdAt),
              updatedAt: formatDateTime(o.updatedAt),
              work: compactWork(workMap[o.workId]),
              review: reviewMap[o.id] || null,
              messageCount: (messageStats[o.id] && messageStats[o.id].total) || 0,
              adminMessageCount: (messageStats[o.id] && messageStats[o.id].admin) || 0
            },
            priceFields(o)
          );
        })
      }
    });
  })
);

/** GET /api/custom-orders/:id — 订单详情（仅本人）：需求记录 + 沟通记录 */
router.get(
  '/:id',
  requireDb,
  requireUser,
  asyncHandler(async function (req, res) {
    const { customOrders, works, orderReviews } = dbm.schema;
    const rows = await dbm.db
      .select()
      .from(customOrders)
      .where(eq(customOrders.id, req.params.id))
      .limit(1);
    const o = rows[0];
    if (!o) return res.status(404).json({ ok: false, message: '订单不存在' });
    if (String(o.userId) !== String(req.userId)) {
      return res.status(403).json({ ok: false, message: '只能查看自己的订单' });
    }

    let work = null;
    if (o.workId) {
      const ws = await dbm.db.select().from(works).where(eq(works.id, o.workId)).limit(1);
      if (ws.length) {
        work = compactWork(ws[0]);
        work.desc = ws[0].desc || '';
        work.workType = ws[0].workType || 'model';
        work.status = ws[0].status || '';
      }
    }

    const [messages, reviewRows] = await Promise.all([
      loadOrderMessages(o.id),
      dbm.db.select().from(orderReviews).where(eq(orderReviews.orderId, o.id)).limit(1)
    ]);

    res.json({
      ok: true,
      data: Object.assign(
        {
          id: o.id,
          workId: o.workId,
          artisanId: o.artisanId,
          artisanName: o.artisanName,
          note: o.note,
          status: o.status,
          statusLabel: STATUS_LABEL[o.status] || o.status,
          ship: { name: o.shipName || '', phone: o.shipPhone || '', address: o.shipAddress || '' },
          createdAt: formatDateTime(o.createdAt),
          updatedAt: formatDateTime(o.updatedAt),
          work: work,
          messages: messages,
          review: reviewRows.length ? reviewFields(reviewRows[0]) : null
        },
        priceFields(o)
      )
    });
  })
);

/** POST /api/custom-orders/:id/messages — 用户追加需求 / 提问，后台订单详情里能看到并回复 */
router.post(
  '/:id/messages',
  requireDb,
  requireUser,
  asyncHandler(async function (req, res) {
    const { customOrders, orderMessages } = dbm.schema;
    const content = String((req.body && req.body.content) || '').trim().slice(0, 500);
    if (!content) {
      return res.status(400).json({ ok: false, message: '写点需求或问题再提交' });
    }
    const rows = await dbm.db
      .select()
      .from(customOrders)
      .where(eq(customOrders.id, req.params.id))
      .limit(1);
    const o = rows[0];
    if (!o) return res.status(404).json({ ok: false, message: '订单不存在' });
    if (String(o.userId) !== String(req.userId)) {
      return res.status(403).json({ ok: false, message: '只能给自己的订单留言' });
    }

    const row = {
      id: newId(),
      orderId: o.id,
      role: 'user',
      userId: String(req.userId),
      content: content,
      createdAt: nowMs()
    };
    await dbm.db.insert(orderMessages).values(row);
    await dbm.db.update(customOrders).set({ updatedAt: row.createdAt }).where(eq(customOrders.id, o.id));
    res.status(201).json({ ok: true, data: mapMessage(row) });
  })
);

/** GET /api/admin/custom-orders — 管理员订单列表 */
admin.get(
  '/',
  asyncHandler(async function (req, res) {
    const { customOrders, works, users } = dbm.schema;
    const rows = await dbm.db
      .select()
      .from(customOrders)
      .orderBy(desc(customOrders.createdAt))
      .limit(200);

    const workIds = Array.from(new Set(rows.map(function (r) { return r.workId; }).filter(Boolean)));
    const userIds = Array.from(new Set(rows.map(function (r) { return r.userId; }).filter(Boolean)));
    const workMap = {};
    const userMap = {};
    if (workIds.length) {
      const ws = await dbm.db.select().from(works).where(inArray(works.id, workIds));
      ws.forEach(function (w) { workMap[w.id] = w; });
    }
    if (userIds.length) {
      const us = await dbm.db.select().from(users).where(inArray(users.id, userIds));
      us.forEach(function (u) { userMap[u.id] = u; });
    }

    res.json({
      ok: true,
      data: {
        list: rows.map(function (o) {
          const w = workMap[o.workId];
          const u = userMap[o.userId];
          return Object.assign(
            {
              id: o.id,
              workId: o.workId,
              userId: o.userId,
              artisanId: o.artisanId,
              artisanName: o.artisanName,
              note: o.note,
              status: o.status,
              statusLabel: STATUS_LABEL[o.status] || o.status,
              ship: { name: o.shipName || '', phone: o.shipPhone || '', address: o.shipAddress || '' },
              createdAt: formatDateTime(o.createdAt),
              updatedAt: formatDateTime(o.updatedAt),
              work: compactWork(w),
              user: u ? { id: u.id, nickname: u.nickname, handle: u.handle } : null
            },
            priceFields(o)
          );
        })
      }
    });
  })
);

/** GET /api/admin/custom-orders/:id — 订单详情（含作品 3D 快照） */
admin.get(
  '/:id',
  asyncHandler(async function (req, res) {
    const { customOrders, works, users, orderReviews } = dbm.schema;
    const rows = await dbm.db.select().from(customOrders).where(eq(customOrders.id, req.params.id)).limit(1);
    if (!rows.length) {
      return res.status(404).json({ ok: false, message: '订单不存在' });
    }
    const o = rows[0];
    const reviewRows = await dbm.db
      .select()
      .from(orderReviews)
      .where(eq(orderReviews.orderId, o.id))
      .limit(1);
    let work = null;
    let user = null;
    if (o.workId) {
      const ws = await dbm.db.select().from(works).where(eq(works.id, o.workId)).limit(1);
      if (ws.length) {
        const w = ws[0];
        work = {
          id: w.id,
          title: w.title,
          image: w.image || '',
          tag: w.tag || '',
          desc: w.desc || '',
          workType: w.workType || 'model',
          studio: studioOf(w.studio)
        };
      }
    }
    if (o.userId) {
      const us = await dbm.db.select().from(users).where(eq(users.id, o.userId)).limit(1);
      if (us.length) user = { id: us[0].id, nickname: us[0].nickname, handle: us[0].handle };
    }

    /* 地址变更审核状态：管理员在订单详情里能直接看到是否有待审核的新地址 */
    const { userAddresses, addressChangeRequests } = dbm.schema;
    const addrRows = await dbm.db
      .select()
      .from(userAddresses)
      .where(eq(userAddresses.userId, o.userId))
      .limit(1);
    const currentAddr = addrRows[0] || null;
    const reqRows = await dbm.db
      .select()
      .from(addressChangeRequests)
      .where(and(eq(addressChangeRequests.userId, o.userId), eq(addressChangeRequests.status, 'pending')))
      .orderBy(desc(addressChangeRequests.createdAt))
      .limit(1);
    const pendingReq = reqRows[0] || null;

    res.json({
      ok: true,
      data: {
        id: o.id,
        workId: o.workId,
        userId: o.userId,
        artisanId: o.artisanId,
        artisanName: o.artisanName,
        note: o.note,
        status: o.status,
        statusLabel: STATUS_LABEL[o.status] || o.status,
        ship: { name: o.shipName || '', phone: o.shipPhone || '', address: o.shipAddress || '' },
        currentAddress: currentAddr
          ? { name: currentAddr.name, phone: currentAddr.phone, address: currentAddr.address }
          : null,
        pendingAddressChange: pendingReq
          ? {
              id: pendingReq.id,
              name: pendingReq.newName,
              phone: pendingReq.newPhone,
              address: pendingReq.newAddress,
              createdAt: formatDateTime(pendingReq.createdAt)
            }
          : null,
        createdAt: formatDateTime(o.createdAt),
        updatedAt: formatDateTime(o.updatedAt),
        ...priceFields(o),
        priceBlocksStatus: priceBlocksStatus(o),
        review: reviewRows.length ? reviewFields(reviewRows[0]) : null,
        messages: await loadOrderMessages(o.id),
        demands: await loadWorkDemandsForOrder(o),
        work: work,
        user: user
      }
    });
  })
);

/** PATCH /api/admin/custom-orders/:id — 更新订单状态 */
admin.patch(
  '/:id',
  asyncHandler(async function (req, res) {
    const { customOrders } = dbm.schema;
    const status = String((req.body && req.body.status) || '').trim();
    if (VALID_STATUS.indexOf(status) < 0) {
      return res.status(400).json({ ok: false, message: '状态无效' });
    }
    const rows = await dbm.db
      .select()
      .from(customOrders)
      .where(eq(customOrders.id, req.params.id))
      .limit(1);
    if (!rows.length) return res.status(404).json({ ok: false, message: '订单不存在' });
    const order = rows[0];
    /* 报过价但用户还没点「合适」：订单停在正在接单，管理员不能往后推状态 */
    if (status !== 'pending' && priceBlocksStatus(order)) {
      return res.status(409).json({
        ok: false,
        code: 'PRICE_NOT_CONFIRMED',
        message: '用户还没确认报价，暂不能把状态改为「' + STATUS_LABEL[status] + '」'
      });
    }
    await dbm.db
      .update(customOrders)
      .set({ status: status, updatedAt: nowMs() })
      .where(eq(customOrders.id, req.params.id));
    res.json({ ok: true, data: { status: status, statusLabel: STATUS_LABEL[status] } });
  })
);

/** PATCH /api/admin/custom-orders/:id/price — 手艺人/管理员报价（单位：元），传 0 或空表示取消报价 */
admin.patch(
  '/:id/price',
  asyncHandler(async function (req, res) {
    const { customOrders } = dbm.schema;
    const raw = req.body ? req.body.price : '';
    const text = raw === null || raw === undefined ? '' : String(raw).trim();
    const yuan = text === '' ? 0 : Number(text);
    if (!isFinite(yuan) || yuan < 0) {
      return res.status(400).json({ ok: false, message: '价格无效' });
    }
    const cents = Math.round(yuan * 100);
    if (cents > 100000000) {
      return res.status(400).json({ ok: false, message: '价格超出范围' });
    }
    const rows = await dbm.db
      .select()
      .from(customOrders)
      .where(eq(customOrders.id, req.params.id))
      .limit(1);
    if (!rows.length) return res.status(404).json({ ok: false, message: '订单不存在' });
    const order = rows[0];
    /* 报价只对「正在接单」的订单开放：一旦用户确认进入制作，价格就锁住 */
    if (order.status !== 'pending') {
      return res.status(409).json({
        ok: false,
        message:
          '订单已进入「' +
          (STATUS_LABEL[order.status] || order.status) +
          '」，报价已锁定；如需调价请先把状态改回「正在接单」'
      });
    }

    /* 重新报价要把用户之前的反馈清掉，用户端重新出现「合适 / 不合适」 */
    await dbm.db
      .update(customOrders)
      .set({ priceCents: cents, priceResponse: '', updatedAt: nowMs() })
      .where(eq(customOrders.id, req.params.id));
    res.json({
      ok: true,
      data: Object.assign(
        { id: req.params.id },
        priceFields({ priceCents: cents, priceResponse: '' })
      )
    });
  })
);

/** POST /api/admin/custom-orders/:id/messages — 管理员/手艺人回复用户的新需求 */
admin.post(
  '/:id/messages',
  asyncHandler(async function (req, res) {
    const { customOrders, orderMessages } = dbm.schema;
    const content = String((req.body && req.body.content) || '').trim().slice(0, 500);
    if (!content) {
      return res.status(400).json({ ok: false, message: '写点回复再提交' });
    }
    const rows = await dbm.db
      .select()
      .from(customOrders)
      .where(eq(customOrders.id, req.params.id))
      .limit(1);
    if (!rows.length) return res.status(404).json({ ok: false, message: '订单不存在' });

    const row = {
      id: newId(),
      orderId: req.params.id,
      role: 'admin',
      userId: '',
      content: content,
      createdAt: nowMs()
    };
    await dbm.db.insert(orderMessages).values(row);
    await dbm.db
      .update(customOrders)
      .set({ updatedAt: row.createdAt })
      .where(eq(customOrders.id, req.params.id));
    res.status(201).json({ ok: true, data: mapMessage(row) });
  })
);

/** DELETE /api/admin/custom-orders/:id — 删除订单，用户「我的」页面同步不再显示 */
admin.delete(
  '/:id',
  asyncHandler(async function (req, res) {
    const { customOrders, orderMessages } = dbm.schema;
    const rows = await dbm.db.select().from(customOrders).where(eq(customOrders.id, req.params.id)).limit(1);
    if (!rows.length) return res.status(404).json({ ok: false, message: '订单不存在或已被删除' });
    await dbm.db.delete(orderMessages).where(eq(orderMessages.orderId, req.params.id));
    await dbm.db.delete(customOrders).where(eq(customOrders.id, req.params.id));
    res.json({ ok: true, message: '已删除' });
  })
);

module.exports = { publicRouter: router, adminRouter: admin, VALID_STATUS, STATUS_LABEL };
