const { sqliteTable, text, integer, uniqueIndex, index } = require('drizzle-orm/sqlite-core');

/** SQLite schema. Mirrors schema.pg.js exactly (same tables/columns/keys).
 *  Timestamps are INTEGER millis. JSON-ish fields are TEXT (app serializes).
 *  Booleans are INTEGER 0/1 with boolean mode (reads as true/false).
 */
const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  nickname: text('nickname').notNull().default('新用户'),
  handle: text('handle').notNull().default(''),
  avatar: text('avatar').notNull().default('images/author-user-me.jpg'),
  bio: text('bio').notNull().default(''),
  type: text('type').notNull().default('member'),
  joinDate: text('join_date').notNull().default(''),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'number' }).notNull()
});

const works = sqliteTable('works', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  title: text('title').notNull(),
  image: text('image').notNull().default(''),
  tag: text('tag').notNull().default(''),
  desc: text('desc').notNull().default(''),
  publishedAt: integer('published_at', { mode: 'number' }),
  status: text('status').notNull().default('draft'),
  workType: text('work_type').notNull().default('model'),
  studio: text('studio').notNull().default(''),
  requirement: text('requirement').notNull().default(''),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'number' }).notNull()
}, (t) => [index('works_status_published_idx').on(t.status, t.publishedAt)]);

const comments = sqliteTable('comments', {
  id: text('id').primaryKey(),
  workId: text('work_id')
    .notNull()
    .references(() => works.id, { onDelete: 'cascade' }),
  userId: text('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  text: text('text').notNull(),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'number' }).notNull()
});

const likes = sqliteTable(
  'likes',
  {
    id: text('id').primaryKey(),
    workId: text('work_id')
      .notNull()
      .references(() => works.id, { onDelete: 'cascade' }),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    createdAt: integer('created_at', { mode: 'number' }).notNull()
  },
  (t) => [uniqueIndex('likes_work_user_unique').on(t.workId, t.userId)]
);

const news = sqliteTable('news', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  image: text('image').notNull().default(''),
  summary: text('summary').notNull().default(''),
  content: text('content').notNull().default(''),
  publishedAt: integer('published_at', { mode: 'number' }).notNull(),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'number' }).notNull()
});

const artisans = sqliteTable('artisans', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  title: text('title').notNull().default(''),
  bio: text('bio').notNull().default(''),
  image: text('image').notNull().default(''),
  tags: text('tags').notNull().default('[]'),
  sortOrder: integer('sort_order').notNull().default(0),
  portfolio: text('portfolio').notNull().default('[]'),
  contact: text('contact').notNull().default('{}'),
  wechat: text('wechat').notNull().default('{}'),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'number' }).notNull()
});

const studioModelCategories = sqliteTable('studio_model_categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  sortOrder: integer('sort_order').notNull().default(0),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'number' }).notNull()
});

const studioModels = sqliteTable('studio_models', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  desc: text('desc').notNull().default(''),
  glbUrl: text('glb_url').notNull(),
  thumbnail: text('thumbnail').notNull().default(''),
  categoryId: text('category_id').references(() => studioModelCategories.id),
  categoryIds: text('category_ids').notNull().default('[]'),
  sortOrder: integer('sort_order').notNull().default(0),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'number' }).notNull()
}, (t) => [index('studio_models_enabled_idx').on(t.enabled)]);

const digitalHumans = sqliteTable('digital_humans', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  gender: text('gender').notNull().default('female'),
  glbUrl: text('glb_url').notNull(),
  thumbnail: text('thumbnail').notNull().default(''),
  backgroundType: text('background_type').notNull().default('color'),
  backgroundColor: text('background_color').notNull().default('#f3ebe0'),
  backgroundImage: text('background_image').notNull().default(''),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(false),
  rigInfo: text('rig_info').notNull().default('{}'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'number' }).notNull()
}, (t) => [index('digital_humans_enabled_idx').on(t.enabled)]);

const aboutPages = sqliteTable('about_pages', {
  id: text('id').primaryKey(),
  key: text('key').notNull().unique(),
  heroTitle: text('hero_title').notNull().default('关于我们'),
  heroSubtitle: text('hero_subtitle').notNull().default(''),
  introTitle: text('intro_title').notNull().default('平台简介'),
  introText: text('intro_text').notNull().default(''),
  introImage: text('intro_image').notNull().default(''),
  values: text('values').notNull().default('[]'),
  printSectionTitle: text('print_section_title').notNull().default('可打印作品展示'),
  printSectionDesc: text('print_section_desc').notNull().default(''),
  printWorks: text('print_works').notNull().default('[]'),
  joinTitle: text('join_title').notNull().default('加入我们'),
  joinText: text('join_text').notNull().default(''),
  contact: text('contact').notNull().default('{}'),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'number' }).notNull()
});

const printOrders = sqliteTable('print_orders', {
  id: text('id').primaryKey(),
  workId: text('work_id').notNull().default(''),
  userId: text('user_id').notNull().default(''),
  contact: text('contact').notNull().default(''),
  note: text('note').notNull().default(''),
  /** 下单时快照的收货信息（来自用户默认地址） */
  shipName: text('ship_name').notNull().default(''),
  shipPhone: text('ship_phone').notNull().default(''),
  shipAddress: text('ship_address').notNull().default(''),
  /** 提交时的 3D 快照 JSON（组合好的花饽饽，用于后台复现与 STL 导出） */
  snapshot: text('snapshot').notNull().default(''),
  status: text('status').notNull().default('pending'),
  createdAt: integer('created_at', { mode: 'number' }).notNull(),
  updatedAt: integer('updated_at', { mode: 'number' }).notNull()
});

/** 定制订单：用户把自己的 DIY 作品推送给指定合作手艺人 */
const customOrders = sqliteTable(
  'custom_orders',
  {
    id: text('id').primaryKey(),
    workId: text('work_id').notNull().default(''),
    userId: text('user_id').notNull().default(''),
    artisanId: text('artisan_id').notNull().default(''),
    artisanName: text('artisan_name').notNull().default(''),
    note: text('note').notNull().default(''),
    /** pending 正在接单 / accepted 已接单制作 / delivering 准备派送 / completed 已完成 */
    status: text('status').notNull().default('pending'),
    /** 手艺人/管理员报价，单位：分；0 表示还没定价 */
    priceCents: integer('price_cents', { mode: 'number' }).notNull().default(0),
    /** 用户对报价的反馈：'' 还没反馈 / accepted 觉得合适 / rejected 觉得不合适 */
    priceResponse: text('price_response').notNull().default(''),
    /** 下单时快照的收货信息（之后用户改地址不影响已进行中的订单） */
    shipName: text('ship_name').notNull().default(''),
    shipPhone: text('ship_phone').notNull().default(''),
    shipAddress: text('ship_address').notNull().default(''),
    createdAt: integer('created_at', { mode: 'number' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'number' }).notNull()
  },
  (t) => [
    index('custom_orders_user_idx').on(t.userId),
    index('custom_orders_status_idx').on(t.status)
  ]
);

/** 订单点评：一个已完成订单一条，展示在作品详情的「互动」里 */
const orderReviews = sqliteTable(
  'order_reviews',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id').notNull(),
    workId: text('work_id').notNull().default(''),
    userId: text('user_id').notNull().default(''),
    /** 1-5 星 */
    rating: integer('rating', { mode: 'number' }).notNull().default(5),
    content: text('content').notNull().default(''),
    /** 点评照片，JSON 数组，存 /uploads/reviews/... 路径 */
    images: text('images').notNull().default('[]'),
    createdAt: integer('created_at', { mode: 'number' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'number' }).notNull()
  },
  (t) => [
    uniqueIndex('order_reviews_order_idx').on(t.orderId),
    index('order_reviews_work_idx').on(t.workId)
  ]
);

/** 订单沟通：用户追加需求 / 手艺人（管理员）回复，按时间顺序展示 */
const orderMessages = sqliteTable(
  'order_messages',
  {
    id: text('id').primaryKey(),
    orderId: text('order_id').notNull(),
    /** user 用户追加的需求或问题 / admin 手艺人或管理员回复 */
    role: text('role').notNull().default('user'),
    /** 留言人（管理员回复时为空） */
    userId: text('user_id').notNull().default(''),
    content: text('content').notNull().default(''),
    createdAt: integer('created_at', { mode: 'number' }).notNull()
  },
  (t) => [index('order_messages_order_idx').on(t.orderId)]
);

/** 用户默认收货地址：新订单自动采用，一个用户一条 */
const userAddresses = sqliteTable(
  'user_addresses',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    name: text('name').notNull().default(''),
    phone: text('phone').notNull().default(''),
    address: text('address').notNull().default(''),
    createdAt: integer('created_at', { mode: 'number' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'number' }).notNull()
  },
  (t) => [uniqueIndex('user_addresses_user_idx').on(t.userId)]
);

/** 收货地址变更申请：用户改地址后需管理员审核，通过后才生效 */
const addressChangeRequests = sqliteTable(
  'address_change_requests',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    /** pending 待审核 / approved 已同意 / rejected 已驳回 */
    status: text('status').notNull().default('pending'),
    oldName: text('old_name').notNull().default(''),
    oldPhone: text('old_phone').notNull().default(''),
    oldAddress: text('old_address').notNull().default(''),
    newName: text('new_name').notNull().default(''),
    newPhone: text('new_phone').notNull().default(''),
    newAddress: text('new_address').notNull().default(''),
    reviewedBy: text('reviewed_by').notNull().default(''),
    reviewedAt: integer('reviewed_at', { mode: 'number' }),
    createdAt: integer('created_at', { mode: 'number' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'number' }).notNull()
  },
  (t) => [
    index('address_change_requests_user_idx').on(t.userId),
    index('address_change_requests_status_idx').on(t.status)
  ]
);

/** AI 图生模型历史：按用户隔离，保存每次生成的源图与 GLB 模型，供随时再次调用 */
const aiImageModels = sqliteTable(
  'ai_image_models',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    name: text('name').notNull().default('AI图生花饽饽'),
    glbUrl: text('glb_url').notNull(),
    sourceImageUrl: text('source_image_url').notNull().default(''),
    provider: text('provider').notNull().default('placeholder'),
    isPlaceholder: integer('is_placeholder', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at', { mode: 'number' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'number' }).notNull()
  },
  (t) => [index('ai_image_models_user_created_idx').on(t.userId, t.createdAt)]
);

/** AI 文字生模型历史：按用户隔离，保存每次输入的文字描述与生成的 GLB，供随时再次调用 */
const aiTextModels = sqliteTable(
  'ai_text_models',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').notNull(),
    prompt: text('prompt').notNull().default(''),
    name: text('name').notNull().default('AI文生花饽饽'),
    glbUrl: text('glb_url').notNull(),
    previewUrl: text('preview_url').notNull().default(''),
    provider: text('provider').notNull().default('placeholder'),
    isPlaceholder: integer('is_placeholder', { mode: 'boolean' }).notNull().default(false),
    createdAt: integer('created_at', { mode: 'number' }).notNull(),
    updatedAt: integer('updated_at', { mode: 'number' }).notNull()
  },
  (t) => [index('ai_text_models_user_created_idx').on(t.userId, t.createdAt)]
);

module.exports = {
  aiImageModels,
  aiTextModels,
  users,
  works,
  comments,
  likes,
  news,
  artisans,
  studioModels,
  studioModelCategories,
  digitalHumans,
  aboutPages,
  printOrders,
  customOrders,
  orderReviews,
  orderMessages,
  userAddresses,
  addressChangeRequests
};
