/**
 * CI / 本地冒烟回归：覆盖核心链路，任一断言失败即非零退出。
 * 用法：先启动服务（DATABASE_URL=file:./dev.db），再 node scripts/smoke.js
 *   npm run seed && (node src/index.js &>/tmp/srv.log & echo $! > /tmp/srv.pid) && sleep 6 && node scripts/smoke.js; code=$?; kill $(cat /tmp/srv.pid); exit $code
 */
const BASE = process.env.SMOKE_BASE || 'http://127.0.0.1:3000';
const fs = require('fs');
const path = require('path');

let failures = 0;
function check(name, cond, extra) {
  if (cond) {
    console.log('ok   ' + name);
  } else {
    failures += 1;
    console.log('FAIL ' + name + (extra !== undefined ? ' :: ' + JSON.stringify(extra).slice(0, 300) : ''));
  }
}

async function req(method, path, body, token) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = 'Bearer ' + token;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  let data = {};
  try {
    data = await res.json();
  } catch (e) {
    /* ignore */
  }
  return { status: res.status, data };
}

(async function main() {
  const username = 'ci' + String(Date.now()).slice(-8);

  let r = await req('GET', '/api/health');
  check('health 200', r.status === 200, r);
  check('health db connected', r.data && r.data.db === 'connected', r.data);

  r = await req('GET', '/api/news');
  check('news list 200 + seeded', r.status === 200 && r.data.data && r.data.data.total >= 3, r.data);

  r = await req('GET', '/api/news/zzz');
  check('news bad id 404', r.status === 404, r);

  r = await req('GET', '/api/artisans');
  check('artisans list 200 + seeded', r.status === 200 && Array.isArray(r.data.data) && r.data.data.length >= 3, r.data);

  r = await req('GET', '/api/studio-model-categories');
  const cats = (r.data.data && r.data.data.list) || [];
  check('categories 200 + seeded', r.status === 200 && cats.length >= 1, r.data);

  if (cats.length) {
    r = await req('GET', '/api/studio-models?categoryId=' + encodeURIComponent(cats[0].id));
    check('studio-models 200', r.status === 200 && r.data.data && Array.isArray(r.data.data.list), r.data);
  }
  r = await req('GET', '/api/studio-models');
  check('studio-models no categoryId 400', r.status === 400, r);

  r = await req('POST', '/api/users/register', { username, password: '123456', nickname: 'CI' });
  check('register 201', r.status === 201 && !!r.data.userId, r);
  const uid = r.data.userId;
  check('register returns token', !!r.data.token, r.data && { hasToken: !!r.data.token });

  r = await req('POST', '/api/users/login', { username, password: '123456' });
  check('login 200', r.status === 200 && r.data.userId === uid, r);
  const utoken = r.data.token;
  check('login returns token', !!utoken, { hasToken: !!utoken });

  r = await req('POST', '/api/works', { title: 'x' });
  check('works no token 401', r.status === 401, r);
  r = await req('POST', '/api/comments', { workId: 'x', text: 'y' });
  check('comments no token 401', r.status === 401, r);
  r = await req('POST', '/api/engagement/like', { workId: 'x', userId: uid });
  check('like no token 401', r.status === 401, r);
  r = await req('PATCH', '/api/users/' + uid + '/profile', { nickname: 'Hacker' });
  check('profile no token 401', r.status === 401, r);

  r = await req('GET', '/api/users/' + uid);
  check('get user 200', r.status === 200 && r.data.data && r.data.data.nickname === 'CI', r.data);

  r = await req('POST', '/api/works', { userId: 'forged-id', title: 'CI作品', publish: true }, utoken);
  check('create work 201', r.status === 201 && !!(r.data.data && r.data.data.id), r);
  const wid = r.data.data && r.data.data.id;

  r = await req('GET', '/api/works?limit=5');
  check('works list 200', r.status === 200 && r.data.data && Array.isArray(r.data.data.list), r.data);

  // 展厅排序：以「发布到展厅」的时间倒序，后发布的排前面；列表要带毫秒时间戳
  r = await req('POST', '/api/works', { title: 'CI排序先发布', publish: true }, utoken);
  const firstPubId = r.data.data && r.data.data.id;
  await new Promise((resolve) => setTimeout(resolve, 30));
  r = await req('POST', '/api/works', { title: 'CI排序后发布', publish: true }, utoken);
  const secondPubId = r.data.data && r.data.data.id;
  r = await req('GET', '/api/works?limit=50');
  const pubOrder = ((r.data.data && r.data.data.list) || []).map((w) => w.id);
  check(
    'gallery sorted by publish time desc',
    pubOrder.indexOf(secondPubId) >= 0 && pubOrder.indexOf(secondPubId) < pubOrder.indexOf(firstPubId),
    { firstPubId, secondPubId, order: pubOrder.slice(0, 6) }
  );
  const firstPubRow = ((r.data.data && r.data.data.list) || []).find((w) => w.id === firstPubId);
  check('works list carries publishedAtMs', !!(firstPubRow && firstPubRow.publishedAtMs > 0), firstPubRow);
  await req('DELETE', '/api/works/' + firstPubId, undefined, utoken);
  await req('DELETE', '/api/works/' + secondPubId, undefined, utoken);

  r = await req('GET', '/api/works/' + wid, undefined, utoken);
  check('get work 200', r.status === 200 && r.data.data && r.data.data.title === 'CI作品', r.data);
  check('forged userId ignored, owner is token user', r.data.data && r.data.data.userId === uid, r.data.data);

  r = await req('GET', '/api/engagement?workIds=' + wid + '&viewerId=' + uid);
  check('engagement 200', r.status === 200 && !!(r.data.data && r.data.data[wid]), r.data);

  r = await req('POST', '/api/comments', { workId: wid, text: 'CI好评' }, utoken);
  check('comment 201', r.status === 201 && r.data.ok === true, r);

  r = await req('POST', '/api/engagement/like', { workId: wid }, utoken);
  check('like true', r.status === 200 && r.data.liked === true, r);
  r = await req('POST', '/api/engagement/like', { workId: wid }, utoken);
  check('like toggle false', r.status === 200 && r.data.liked === false, r);

  r = await req('DELETE', '/api/works/' + wid, undefined, utoken);
  check('delete work 200', r.status === 200 && r.data.ok === true, r);
  r = await req('GET', '/api/works/' + wid);
  check('deleted work 404', r.status === 404, r);

  r = await req('POST', '/api/admin/login', { username: 'admin', password: 'WRONG' });
  check('admin wrong pass 401', r.status === 401, r);

  r = await req('POST', '/api/tts/speak', { text: '' });
  check('tts empty text 400', r.status === 400, r);
  if (!process.env.OPENAI_API_KEY && !process.env.ZHIPU_API_KEY) {
    r = await req('POST', '/api/tts/speak', { text: '你好' });
    check('tts unconfigured 503', r.status === 503, r);
  }

  r = await req('POST', '/api/vision/identify', { image: 'nope' });
  check('vision bad image 400', r.status === 400, r);
  r = await req('POST', '/api/review/text', { context: 'not-an-object' });
  check('review bad context 400', r.status === 400, r);
  if (!process.env.OPENAI_API_KEY && !process.env.ZHIPU_API_KEY && !process.env.ARK_API_KEY) {
    r = await req('POST', '/api/vision/identify', { image: 'data:image/jpeg;base64,/9j/' });
    check('vision unconfigured 503', r.status === 503, r);
    r = await req('POST', '/api/review/text', { context: { kind: 'real', motifs: ['tao'] } });
    check('review unconfigured 503', r.status === 503, r);
  }

  const ADMIN_USER = process.env.SMOKE_ADMIN_USER || 'admin';
  const ADMIN_PASS = process.env.SMOKE_ADMIN_PASS || 'zhijiansu@admin';
  r = await req('POST', '/api/admin/login', { username: ADMIN_USER, password: ADMIN_PASS });
  check('admin login 200', r.status === 200 && !!r.data.token, r);
  const token = r.data.token;
  async function reqForm(method, path, fields, files, tok) {
    const fd = new FormData();
    for (const k of Object.keys(fields || {})) fd.append(k, fields[k]);
    for (const k of Object.keys(files || {})) {
      const f = files[k];
      fd.append(k, new Blob([f.data], { type: f.type }), f.filename);
    }
    const res = await fetch(BASE + path, {
      method,
      headers: { Authorization: 'Bearer ' + (tok || token) },
      body: fd
    });
    let data = {};
    try {
      data = await res.json();
    } catch (e) {
      /* ignore */
    }
    return { status: res.status, data };
  }

  const PNG = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==',
    'base64'
  );
  const DATA_URL_PNG = 'data:image/png;base64,' + PNG.toString('base64');

  r = await req('GET', '/api/admin/dashboard', undefined, token);
  check('dashboard 200', r.status === 200 && r.data.data && typeof r.data.data.totalUsers === 'number', r.data);

  const catName = 'CI分类' + String(Date.now()).slice(-6);
  r = await req('POST', '/api/admin/studio-model-categories', { name: catName }, token);
  check('category create 201', r.status === 201 && !!(r.data.data && r.data.data.id), r);
  const cid = r.data.data && r.data.data.id;
  r = await req('POST', '/api/admin/studio-model-categories', { name: catName }, token);
  check('category duplicate 400', r.status === 400, r);

  r = await reqForm('POST', '/api/admin/studio-models',
    { name: 'CI模型', categoryId: cid, sortOrder: '1' },
    { glb: { data: Buffer.from('ci-fake-glb'), type: 'application/octet-stream', filename: 'ci.glb' } });
  check('model upload 201', r.status === 201 && !!(r.data.data && r.data.data.glbUrl), r);
  const mid = r.data.data && r.data.data.id;
  check('model glb path', !!(r.data.data && r.data.data.glbUrl.indexOf('/uploads/models/') >= 0), r.data);

  r = await req('POST', '/api/studio-models/' + mid + '/thumbnail', { thumbnailBase64: DATA_URL_PNG }, utoken);
  check('model thumbnail 200 (user token)', r.status === 200, r);
  r = await req('POST', '/api/studio-models/' + mid + '/thumbnail', { thumbnailBase64: DATA_URL_PNG });
  check('model thumbnail no token 401', r.status === 401, r);

  // 数字人管理：真实 GLB、单活、背景、性别与删除
  const humanGlb = fs.readFileSync(
    path.join(__dirname, '..', '..', 'assets', 'digital-human-samples', 'shaded.glb')
  );
  const humanFiles = {
    glb: { data: humanGlb, type: 'model/gltf-binary', filename: 'shaded.glb' }
  };
  r = await req('GET', '/api/digital-humans/active');
  check('digital human active public 200', r.status === 200 && r.data && r.data.ok === true, r.data);
  const initialActiveId = r.data && r.data.data ? r.data.data.id : '';

  r = await reqForm('POST', '/api/admin/digital-humans', { name: 'CI数字人' }, {
    glb: { data: Buffer.from('not-a-glb'), type: 'application/octet-stream', filename: 'bad.glb' }
  }, 'bad-token');
  check('digital human admin requires token 401', r.status === 401, r.status);

  r = await reqForm('POST', '/api/admin/digital-humans', { name: '坏模型' }, {
    glb: { data: Buffer.from('not-a-glb'), type: 'application/octet-stream', filename: 'bad.glb' }
  });
  check('digital human invalid glb 400', r.status === 400, r);

  r = await reqForm('POST', '/api/admin/digital-humans', {
    name: 'CI女数字人',
    gender: 'female',
    backgroundType: 'color',
    backgroundColor: '#f3ebe0',
    enabled: 'true'
  }, humanFiles);
  check(
    'digital human create 201 + rig detected',
    r.status === 201 && r.data.data && r.data.data.enabled === true &&
      r.data.data.rigInfo && r.data.data.rigInfo.boneCount >= 20,
    r.data
  );
  const humanF = r.data.data && r.data.data.id;

  r = await req('GET', '/api/digital-humans/active');
  check(
    'digital human active returns created',
    r.status === 200 && r.data.data && r.data.data.id === humanF && r.data.data.gender === 'female',
    r.data
  );

  r = await reqForm('POST', '/api/admin/digital-humans', {
    name: 'CI男数字人',
    gender: 'male',
    backgroundType: 'image',
    backgroundColor: '#dde8f0',
    enabled: 'true'
  }, {
    glb: humanFiles.glb,
    backgroundImage: { data: PNG, type: 'image/png', filename: 'bg.png' }
  });
  check(
    'digital human second create + image bg',
    r.status === 201 && r.data.data && r.data.data.background.type === 'image' &&
      r.data.data.background.image.indexOf('/uploads/digital-humans/backgrounds/') >= 0,
    r.data
  );
  const humanM = r.data.data && r.data.data.id;

  r = await req('GET', '/api/digital-humans/active');
  check('digital human single active switches', r.status === 200 && r.data.data && r.data.data.id === humanM, r.data);

  r = await reqForm('PUT', '/api/admin/digital-humans/' + humanM, {
    name: 'CI男数字人改',
    gender: 'female',
    backgroundType: 'color',
    backgroundColor: '#112233',
    enabled: 'true'
  }, {});
  check(
    'digital human update 200',
    r.status === 200 && r.data.data && r.data.data.name === 'CI男数字人改' &&
      r.data.data.gender === 'female' && r.data.data.background.type === 'color',
    r.data
  );

  r = await req('POST', '/api/admin/digital-humans/' + humanF + '/activate', undefined, token);
  check('digital human activate 200', r.status === 200 && r.data.data && r.data.data.enabled === true, r.data);
  r = await req('GET', '/api/digital-humans/active');
  check('digital human active after activate', r.status === 200 && r.data.data && r.data.data.id === humanF, r.data);

  r = await req('DELETE', '/api/admin/digital-humans/' + humanF, undefined, token);
  check('digital human delete 200', r.status === 200, r);
  r = await req('DELETE', '/api/admin/digital-humans/' + humanM, undefined, token);
  check('digital human second delete 200', r.status === 200, r);

  if (initialActiveId) {
    r = await req('POST', '/api/admin/digital-humans/' + initialActiveId + '/activate', undefined, token);
    check('digital human initial active restored', r.status === 200, r);
    r = await req('GET', '/api/digital-humans/active');
    check(
      'digital human active restored',
      r.status === 200 && r.data.data && r.data.data.id === initialActiveId,
      r.data
    );
  } else {
    r = await req('GET', '/api/digital-humans/active');
    check('digital human active null after delete', r.status === 200 && r.data.data === null, r.data);
  }

  r = await req('PATCH', '/api/users/' + uid + '/profile', { nickname: 'CI2' }, utoken);
  check('profile update own 200', r.status === 200 && r.data.data && r.data.data.nickname === 'CI2', r.data);

  // 跨用户越权：注册第二个用户，用 B 的 token 操作 A 的资源
  const usernameB = 'cb' + String(Date.now()).slice(-8);
  r = await req('POST', '/api/users/register', { username: usernameB, password: '123456' });
  check('register user B 201', r.status === 201, r);
  const btoken = r.data.token;
  const bid = r.data.userId;
  r = await req('DELETE', '/api/works/' + wid, undefined, btoken);
  check('cross-user delete work 404', r.status === 404, r);
  r = await req('PATCH', '/api/users/' + uid + '/profile', { nickname: 'Hacked' }, btoken);
  check('cross-user profile 403', r.status === 403, r);
  r = await reqForm('POST', '/api/users/' + uid + '/avatar', {}, {
    avatar: { data: PNG, type: 'image/png', filename: 'a.png' }
  }, btoken);
  check('cross-user avatar 403', r.status === 403, r);
  r = await req('GET', '/api/users/' + uid, undefined, utoken);
  check('nickname unchanged after attacks', r.status === 200 && r.data.data.nickname === 'CI2', r.data);

  r = await req('POST', '/api/admin/artisans', { name: 'CI艺人' }, token);
  check('artisan create 201', r.status === 201 && !!(r.data.data && r.data.data.id), r);
  const aid = r.data.data && r.data.data.id;

  r = await req('POST', '/api/admin/news', { title: 'CI新闻', summary: 's', content: 'c' }, token);
  check('news create 201', r.status === 201 && !!(r.data.data && r.data.data.id), r);
  const nid = r.data.data && r.data.data.id;

  r = await req('GET', '/api/about');
  const origHero = r.data.data && r.data.data.heroTitle;
  r = await req('PUT', '/api/admin/about', { heroTitle: 'CI关于' }, token);
  check('about update 200', r.status === 200 && r.data.data && r.data.data.heroTitle === 'CI关于', r.data);
  await req('PUT', '/api/admin/about', { heroTitle: origHero }, token);

  r = await reqForm('POST', '/api/users/' + uid + '/avatar', {}, {
    avatar: { data: PNG, type: 'image/png', filename: 'a.png' }
  }, utoken);
  check('avatar upload 200', r.status === 200, r);

  r = await reqForm('POST', '/api/works',
    { title: 'CI封面作品', publish: '1', workType: 'model' },
    { cover: { data: PNG, type: 'image/png', filename: 'cover.png' } }, utoken);
  check('work cover upload 201', r.status === 201, r);
  const wid2 = r.data.data && r.data.data.id;
  check('work cover path', !!(r.data.data && r.data.data.image.indexOf('/uploads/') >= 0), r.data);
  r = await req('DELETE', '/api/works/' + wid2, undefined, utoken);
  check('delete cover work 200', r.status === 200, r);

  // 照片作品：不经工作台，只带封面图与描述，详情页要能识别为 photo
  r = await reqForm('POST', '/api/works',
    { title: 'CI照片作品', desc: '刚出锅的花饽饽', publish: '1', workType: 'photo' },
    { cover: { data: PNG, type: 'image/png', filename: 'photo.png' } }, utoken);
  check('photo work 201', r.status === 201, r);
  const pwid = r.data.data && r.data.data.id;
  r = await req('GET', '/api/works/' + pwid);
  check(
    'photo work type persisted',
    r.status === 200 && r.data.data && r.data.data.workType === 'photo',
    r.data.data
  );
  r = await req('POST', '/api/works', { title: 'CI未知类型', workType: 'evil' }, utoken);
  check('unknown workType 201', r.status === 201, r);
  const ewidth = r.data.data && r.data.data.id;
  r = await req('GET', '/api/works/' + ewidth);
  check(
    'unknown workType falls back to model',
    r.status === 200 && r.data.data && r.data.data.workType === 'model',
    r.data.data
  );
  await req('DELETE', '/api/works/' + pwid, undefined, utoken);
  await req('DELETE', '/api/works/' + ewidth, undefined, utoken);

  const studioSnap = { color: 123, instances: [{ modelId: 'round', color: 1, offset: { x: 0.1, y: 0, z: 0 }, scale: 1, rotation: { x: 0, y: 0, z: 0 } }] };
  r = await req('POST', '/api/works', { title: 'CI-studio', publish: false, studio: studioSnap }, utoken);
  check('work studio save 201', r.status === 201 && !!(r.data.data && r.data.data.id), r);
  const swid = r.data.data && r.data.data.id;
  r = await req('GET', '/api/works/' + swid, undefined, utoken);
  check('work studio owner sees snapshot', r.status === 200 && !!(r.data.data && r.data.data.studio), r.data.data);
  r = await req('GET', '/api/works/' + swid);
  check('work studio hidden for guests', r.status === 200 && !(r.data.data && r.data.data.studio), r.data.data);

  // 回归：从“我的”页分享时不带 studio（客户端会发 studio:null），不能把已有快照清空
  r = await req('POST', '/api/works', { id: swid, title: 'CI-studio', publish: true, studio: null }, utoken);
  check('share without studio 201', r.status === 201, r);
  r = await req('GET', '/api/works/' + swid, undefined, utoken);
  check(
    'studio survives share without studio',
    r.status === 200 && !!(r.data.data && r.data.data.studio && r.data.data.studio.instances),
    r.data.data
  );

  // 回归：显式传空对象仍应被接受（用户清空案板后保存）
  r = await req('POST', '/api/works', { id: swid, title: 'CI-studio', studio: { color: 1, instances: [] } }, utoken);
  check('studio can be explicitly replaced', r.status === 201, r);
  r = await req('GET', '/api/works/' + swid, undefined, utoken);
  check(
    'replaced studio persisted',
    r.status === 200 && !!(r.data.data && r.data.data.studio && r.data.data.studio.instances &&
      r.data.data.studio.instances.length === 0),
    r.data.data
  );

  // 回归：快照超过 200KB 必须拒绝，避免把大 JSON 塞进库里
  const hugeStudio = { color: 1, instances: [], blob: 'x'.repeat(210 * 1024) };
  r = await req('POST', '/api/works', { id: swid, title: 'CI-studio', studio: hugeStudio }, utoken);
  check('oversized studio rejected 413', r.status === 413, r.status);

  await req('DELETE', '/api/works/' + swid, undefined, utoken);

  // 回归：没填收货地址时打印申请必须被拒，并返回可识别的错误码
  r = await req('POST', '/api/print-orders', { contact: '13800000000' }, utoken);
  check(
    'print order without address 400',
    r.status === 400 && r.data && r.data.code === 'ADDRESS_REQUIRED',
    r
  );

  // 打印按「我的」页面填写的收货地址寄出，首次保存直接生效
  const ciAddress = {
    name: 'CI 收货人',
    phone: '13800000000',
    address: '山东省烟台市芝罘区 CI 路 1 号'
  };
  r = await req('PUT', '/api/addresses/mine', ciAddress, utoken);
  check('address saved 200', r.status === 200 && !!(r.data.data && r.data.data.mode === 'saved'), r);

  r = await req('POST', '/api/print-orders', { contact: '13800000000', note: 'smoke' }, utoken);
  check('print order 201', r.status === 201 && !!(r.data.data && r.data.data.id), r);
  check(
    'print order snapshots address',
    !!(r.data.data && r.data.data.ship) &&
      r.data.data.ship.name === ciAddress.name &&
      r.data.data.ship.phone === ciAddress.phone &&
      r.data.data.ship.address === ciAddress.address,
    r.data.data
  );
  r = await req('POST', '/api/print-orders', {}, utoken);
  check('print order no contact 400', r.status === 400, r);
  r = await req('GET', '/api/admin/print-orders', undefined, token);
  check('print orders admin 200', r.status === 200 && !!(r.data.data && Array.isArray(r.data.data.list)), r.data);

  // 「我的」页面：3D 打印申请列表，状态必须跟后台设置一致
  r = await req('GET', '/api/print-orders/mine', undefined, utoken);
  const myPrints = (r.data.data && r.data.data.list) || [];
  check('my print orders 200', r.status === 200 && myPrints.length >= 1, r.data);
  check('my print order carries label + ship', myPrints.length > 0 &&
    myPrints[0].status === 'pending' && myPrints[0].statusLabel === '待处理' &&
    !!myPrints[0].ship.address, myPrints[0]);
  check('my print order omits snapshot', myPrints.length > 0 && myPrints[0].snapshot === undefined, myPrints[0]);

  if (myPrints.length) {
    r = await req('PATCH', '/api/admin/print-orders/' + myPrints[0].id, { status: 'handling' }, token);
    check('admin print status update 200', r.status === 200, r);
    r = await req('GET', '/api/print-orders/mine', undefined, utoken);
    const synced = ((r.data.data && r.data.data.list) || [])[0] || {};
    check(
      'my print order syncs admin status',
      synced.status === 'handling' && synced.statusLabel === '处理中',
      synced
    );

    // 后台删除打印申请后，用户「我的」页面必须不再出现这条申请
    r = await req('DELETE', '/api/admin/print-orders/' + myPrints[0].id, undefined, utoken);
    check('print delete as normal user 403', r.status === 403, r);
    r = await req('DELETE', '/api/admin/print-orders/' + myPrints[0].id);
    check('print delete without token 401', r.status === 401, r);
    r = await req('DELETE', '/api/admin/print-orders/' + myPrints[0].id, undefined, token);
    check('admin print delete 200', r.status === 200 && r.data.ok === true, r);
    r = await req('GET', '/api/print-orders/mine', undefined, utoken);
    check(
      'deleted print order gone from mine',
      ((r.data.data && r.data.data.list) || []).every(function (o) {
        return o.id !== myPrints[0].id;
      }),
      r.data
    );
    r = await req('DELETE', '/api/admin/print-orders/' + myPrints[0].id, undefined, token);
    check('deleted print order 404 on repeat', r.status === 404, r);
  }

  // 定制订单：后台删除后用户「我的」页面同步移除；作品需求带入订单备注
  const workRequirement = '想做一个寿桃主题的花饽饽，红金配色，加两只小喜鹊';
  r = await req('POST', '/api/works', { title: 'CI定制作品', requirement: workRequirement }, utoken);
  const cwid = r.data.data && r.data.data.id;
  r = await req('POST', '/api/custom-orders', { workId: cwid, artisanId: aid }, utoken);
  check('custom order 201', r.status === 201 && !!(r.data.data && r.data.data.id), r);
  const coid = r.data.data && r.data.data.id;
  if (coid) {
    r = await req('GET', '/api/admin/custom-orders/' + coid, undefined, token);
    check(
      'order note carries work requirement',
      r.status === 200 && r.data.data && r.data.data.note === workRequirement,
      r.data
    );
    r = await req('GET', '/api/custom-orders/mine', undefined, utoken);
    check(
      'my custom orders 200 includes new order',
      ((r.data.data && r.data.data.list) || []).some(function (o) {
        return o.id === coid;
      }),
      r.data
    );

    // 报价流程：管理员定价 → 用户端可见 → 未确认前状态锁定 → 不合适 → 重新报价 → 合适 → 状态放开
    r = await req('PATCH', '/api/admin/custom-orders/' + coid + '/price', { price: 288.5 }, token);
    check('admin quote price 200', r.status === 200 && r.data.data.priceCents === 28850, r.data);

    r = await req('GET', '/api/custom-orders/mine', undefined, utoken);
    const quotedOrder = ((r.data.data && r.data.data.list) || []).find(function (o) {
      return o.id === coid;
    });
    check(
      'my order shows quoted price',
      !!quotedOrder && quotedOrder.priceCents === 28850 && quotedOrder.priceText === '288.50',
      quotedOrder
    );

    r = await req('PATCH', '/api/admin/custom-orders/' + coid, { status: 'accepted' }, token);
    check(
      'status locked before user confirms price',
      r.status === 409 && r.data.code === 'PRICE_NOT_CONFIRMED',
      r.data
    );

    r = await req('POST', '/api/custom-orders/' + coid + '/price-response', { response: 'reject' }, utoken);
    check('user rejects price 200', r.status === 200 && r.data.data.priceResponse === 'rejected', r.data);

    r = await req('GET', '/api/admin/custom-orders/' + coid, undefined, token);
    check(
      'admin sees rejection while status stays pending',
      r.status === 200 &&
        r.data.data.priceResponse === 'rejected' &&
        r.data.data.status === 'pending' &&
        r.data.data.priceBlocksStatus === true,
      r.data.data
    );

    r = await req('PATCH', '/api/admin/custom-orders/' + coid + '/price', { price: 260 }, token);
    check('re-quote clears previous feedback', r.status === 200 && r.data.data.priceCents === 26000, r.data);

    r = await req('POST', '/api/custom-orders/' + coid + '/price-response', { response: 'accept' }, utoken);
    check(
      'user accepts price moves order to accepted',
      r.status === 200 && r.data.data.status === 'accepted' && r.data.data.priceResponse === 'accepted',
      r.data
    );

    r = await req('PATCH', '/api/admin/custom-orders/' + coid + '/price', { price: 300 }, token);
    check('price locked after user accepts', r.status === 409, r.data);

    r = await req('PATCH', '/api/admin/custom-orders/' + coid, { status: 'delivering' }, token);
    check(
      'admin can advance status after user accepts',
      r.status === 200 && r.data.data.status === 'delivering',
      r.data
    );

    // 点评：订单完成后五星 + 照片；没发布到展厅的作品只有作者本人能看到点评
    r = await req('PATCH', '/api/admin/custom-orders/' + coid, { status: 'completed' }, token);
    check('order completed for review', r.status === 200 && r.data.data.status === 'completed', r.data);

    const reviewImg = 'data:image/png;base64,' + PNG.toString('base64');
    r = await req('POST', '/api/custom-orders/' + coid + '/review', {
      rating: 5,
      content: '实物比图片还好看，手艺很细',
      images: [reviewImg]
    }, btoken);
    check('other user cannot review order 403', r.status === 403, r.status);

    r = await req('POST', '/api/custom-orders/' + coid + '/review', {
      rating: 5,
      content: '实物比图片还好看，手艺很细',
      images: [reviewImg]
    }, utoken);
    check(
      'review created 201',
      r.status === 201 && r.data.data.rating === 5 && (r.data.data.images || []).length === 1,
      r.data
    );
    check(
      'review image persisted to uploads',
      ((r.data.data.images || [])[0] || '').indexOf('/uploads/reviews/') >= 0,
      r.data.data
    );

    r = await req('GET', '/api/works/' + cwid + '/reviews');
    check('private work reviews hidden from guests', r.status === 200 && (r.data.data || []).length === 0, r.data);
    r = await req('GET', '/api/works/' + cwid + '/reviews', undefined, utoken);
    check('owner sees private work reviews', r.status === 200 && (r.data.data || []).length === 1, r.data);

    r = await req('POST', '/api/works', { id: cwid, title: 'CI定制作品', publish: true }, utoken);
    check('publish work for review visibility', r.status === 201, r);
    r = await req('GET', '/api/works/' + cwid + '/reviews');
    check('published work reviews public', r.status === 200 && (r.data.data || []).length === 1, r.data);

    // 重命名：只改标题，不改变发布状态
    r = await req('PATCH', '/api/works/' + cwid, { title: '改名后的定制作品' }, utoken);
    check('rename work 200', r.status === 200 && r.data.data.title === '改名后的定制作品', r.data);
    r = await req('GET', '/api/works/' + cwid, undefined, utoken);
    check(
      'rename keeps published status',
      r.status === 200 && r.data.data.title === '改名后的定制作品' && r.data.data.status === 'published',
      r.data
    );
    r = await req('PATCH', '/api/works/' + cwid, { title: '偷改别人的' }, btoken);
    check('other user cannot rename work', r.status === 404, r.status);
    r = await req('PATCH', '/api/works/' + cwid, { title: '   ' }, utoken);
    check('empty work title rejected', r.status === 400, r.status);

    r = await req('POST', '/api/custom-orders/' + coid + '/review', {
      rating: 4,
      content: '改一下点评：整体满意',
      images: []
    }, utoken);
    check('review can be updated, still one row', r.status === 200 && r.data.data.rating === 4, r.data);
    r = await req('GET', '/api/works/' + cwid + '/reviews');
    check(
      'review updated in place',
      (r.data.data || []).length === 1 && r.data.data[0].rating === 4,
      r.data
    );

    // 订单沟通：用户追加需求 → 后台看到并回复 → 用户详情能看到回复
    r = await req('POST', '/api/custom-orders/' + coid + '/messages', { content: '想再加两只小喜鹊' }, utoken);
    check('order message 201', r.status === 201 && r.data.data.role === 'user', r.data);
    r = await req('POST', '/api/custom-orders/' + coid + '/messages', { content: '乱写' }, btoken);
    check('other user cannot message order 403', r.status === 403, r.status);

    r = await req('GET', '/api/custom-orders/' + coid, undefined, utoken);
    check('order detail returns messages', r.status === 200 && (r.data.data.messages || []).length === 1, r.data);
    r = await req('GET', '/api/custom-orders/' + coid, undefined, btoken);
    check('other user cannot view order detail 403', r.status === 403, r.status);

    await new Promise((resolve) => setTimeout(resolve, 20));
    r = await req('POST', '/api/admin/custom-orders/' + coid + '/messages', { content: '可以加，工期多两天' }, token);
    check('admin reply 201', r.status === 201 && r.data.data.role === 'admin', r.data);

    r = await req('GET', '/api/custom-orders/' + coid, undefined, utoken);
    const detailMsgs = (r.data.data && r.data.data.messages) || [];
    check(
      'user sees admin reply after own message',
      detailMsgs.length === 2 && detailMsgs[0].role === 'user' && detailMsgs[1].role === 'admin',
      detailMsgs
    );

    r = await req('GET', '/api/custom-orders/mine', undefined, utoken);
    const mineWithMsg = ((r.data.data && r.data.data.list) || []).find(function (o) {
      return o.id === coid;
    });
    check('my orders carry message count', !!mineWithMsg && mineWithMsg.messageCount === 2, mineWithMsg);

    r = await req('GET', '/api/admin/custom-orders/' + coid, undefined, token);
    check(
      'admin order detail carries messages',
      r.status === 200 && (r.data.data.messages || []).length === 2,
      r.data.data
    );

    r = await req('DELETE', '/api/admin/custom-orders/' + coid, undefined, token);
    check('admin custom order delete 200', r.status === 200 && r.data.ok === true, r);
    r = await req('GET', '/api/custom-orders/mine', undefined, utoken);
    check(
      'deleted custom order gone from mine',
      ((r.data.data && r.data.data.list) || []).every(function (o) {
        return o.id !== coid;
      }),
      r.data
    );
    r = await req('DELETE', '/api/admin/custom-orders/' + coid, undefined, token);
    check('deleted custom order 404 on repeat', r.status === 404, r);
  }
  await req('DELETE', '/api/works/' + cwid, undefined, utoken);

  // AI 图生模型：配置、生成占位 GLB、下载校验、导入到案板并入库
  r = await req('GET', '/api/image-to-model/config');
  check('image-to-model config 200', r.status === 200 && !!r.data.data && !!r.data.data.provider, r.data);

  const tinyPng =
    'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=';
  r = await req('POST', '/api/image-to-model/generate', { image: tinyPng, name: 'CI图生花饽饽' });
  check('image-to-model generate no token 401', r.status === 401, r);
  r = await req('POST', '/api/image-to-model/generate', { image: tinyPng, name: 'CI图生花饽饽' }, utoken);
  const gen = r.data && r.data.data;
  check(
    'image-to-model generate 200 + glbUrl + sourceImageUrl',
    r.status === 200 && !!gen && /\.glb$/.test(gen.glbUrl || '') && !!(gen.sourceImageUrl || ''),
    r.data
  );
  if (gen && gen.glbUrl) {
    const glbRes = await fetch(gen.glbUrl);
    const glbBuf = Buffer.from(await glbRes.arrayBuffer());
    check('generated GLB downloadable + valid magic', glbRes.ok && glbBuf.slice(0, 4).toString('ascii') === 'glTF', {
      status: glbRes.status,
      bytes: glbBuf.length
    });
  }
  r = await req('GET', '/api/image-to-model/history');
  check('image-to-model history no token 401', r.status === 401, r);
  r = await req('GET', '/api/image-to-model/history', undefined, utoken);
  const hist = (r.data && r.data.data) || [];
  check(
    'image-to-model history lists generated model',
    r.status === 200 && hist.some(function (h) { return h.id === gen.id && /\.glb$/.test(h.glbUrl || ''); }),
    r.data
  );
  r = await req('GET', '/api/image-to-model/history', undefined, btoken);
  check(
    'image-to-model history isolated per user',
    r.status === 200 && !((r.data.data || []).some(function (h) { return h.id === gen.id; })),
    r.data
  );
  r = await req('DELETE', '/api/image-to-model/history/' + gen.id, undefined, btoken);
  check('image-to-model history delete by other user 404', r.status === 404, r);

  r = await req('POST', '/api/image-to-model/import', gen || {}, utoken);
  const imported = r.data && r.data.data;
  check(
    'image-to-model import 200 + board entry',
    r.status === 200 && !!imported && imported.enabled === true && /\.glb$/.test(imported.glbUrl || ''),
    r.data
  );
  if (imported && imported.savedToLibrary) {
    await req('DELETE', '/api/admin/studio-models/' + imported.id, undefined, token);
  }
  if (gen && gen.id) {
    r = await req('DELETE', '/api/image-to-model/history/' + gen.id, undefined, utoken);
    check('image-to-model history delete 200', r.status === 200, r);
    r = await req('DELETE', '/api/image-to-model/history/' + gen.id, undefined, utoken);
    check('image-to-model history repeat delete 404', r.status === 404, r);
  }

  // AI 文字生模型：配置、生成占位 GLB、下载校验、历史隔离、导入到案板
  r = await req('GET', '/api/text-to-model/config');
  check('text-to-model config 200', r.status === 200 && !!r.data.data && !!r.data.data.provider, r.data);

  r = await req('POST', '/api/text-to-model/generate', { prompt: '一只抱元宝的锦鲤花饽饽' });
  check('text-to-model generate no token 401', r.status === 401, r);
  r = await req('POST', '/api/text-to-model/generate', { prompt: '' }, utoken);
  check('text-to-model generate empty prompt 400', r.status === 400, r);
  r = await req('POST', '/api/text-to-model/generate', { prompt: '一只抱元宝的锦鲤花饽饽' }, utoken);
  const tgen = r.data && r.data.data;
  check(
    'text-to-model generate 200 + prompt + glbUrl',
    r.status === 200 && !!tgen && /\.glb$/.test(tgen.glbUrl || '') && tgen.prompt === '一只抱元宝的锦鲤花饽饽',
    r.data
  );
  if (tgen && tgen.glbUrl) {
    const tglbRes = await fetch(tgen.glbUrl);
    const tglbBuf = Buffer.from(await tglbRes.arrayBuffer());
    check('text-to-model GLB downloadable + valid magic', tglbRes.ok && tglbBuf.slice(0, 4).toString('ascii') === 'glTF', {
      status: tglbRes.status,
      bytes: tglbBuf.length
    });
  }
  r = await req('GET', '/api/text-to-model/history');
  check('text-to-model history no token 401', r.status === 401, r);
  r = await req('GET', '/api/text-to-model/history', undefined, utoken);
  const thist = (r.data && r.data.data) || [];
  check(
    'text-to-model history lists generated model',
    r.status === 200 && thist.some(function (h) { return h.id === tgen.id && h.prompt === '一只抱元宝的锦鲤花饽饽'; }),
    r.data
  );
  r = await req('GET', '/api/text-to-model/history', undefined, btoken);
  check(
    'text-to-model history isolated per user',
    r.status === 200 && !((r.data.data || []).some(function (h) { return h.id === tgen.id; })),
    r.data
  );
  r = await req('DELETE', '/api/text-to-model/history/' + tgen.id, undefined, btoken);
  check('text-to-model history delete by other user 404', r.status === 404, r);

  r = await req('POST', '/api/text-to-model/import', tgen || {}, utoken);
  const timported = r.data && r.data.data;
  check(
    'text-to-model import 200 + board entry',
    r.status === 200 && !!timported && timported.enabled === true && /\.glb$/.test(timported.glbUrl || ''),
    r.data
  );
  if (timported && timported.savedToLibrary) {
    await req('DELETE', '/api/admin/studio-models/' + timported.id, undefined, token);
  }
  if (tgen && tgen.id) {
    r = await req('DELETE', '/api/text-to-model/history/' + tgen.id, undefined, utoken);
    check('text-to-model history delete 200', r.status === 200, r);
    r = await req('DELETE', '/api/text-to-model/history/' + tgen.id, undefined, utoken);
    check('text-to-model history repeat delete 404', r.status === 404, r);
  }

  r = await req('DELETE', '/api/admin/studio-models/' + mid, undefined, token);
  check('model delete 200', r.status === 200, r);
  r = await req('DELETE', '/api/admin/studio-model-categories/' + cid, undefined, token);
  check('category delete 200', r.status === 200, r);
  r = await req('DELETE', '/api/admin/artisans/' + aid, undefined, token);
  check('artisan delete 200', r.status === 200, r);
  r = await req('DELETE', '/api/admin/news/' + nid, undefined, token);
  check('news delete 200', r.status === 200, r);
  r = await req('DELETE', '/api/admin/users/' + uid, undefined, token);
  check('cleanup CI user 200', r.status === 200, r);
  r = await req('DELETE', '/api/admin/users/' + bid, undefined, token);
  check('cleanup CI user B 200', r.status === 200, r);
  r = await req('POST', '/api/users/login', { username, password: '123456' });
  check('deleted user login 401', r.status === 401, r);

  console.log(failures === 0 ? 'SMOKE PASS' : 'SMOKE FAIL: ' + failures);
  process.exit(failures === 0 ? 0 : 1);
})().catch(function (e) {
  console.error('SMOKE ERROR', e);
  process.exit(1);
});
