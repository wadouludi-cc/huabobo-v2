/**
 * 指间塑 — 3D 面塑 DIY 工作台
 * Three.js 场景 · 模型库拖放 · 数字人点评
 */
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { STLExporter } from 'three/addons/exporters/STLExporter.js';
import { OBJExporter } from 'three/addons/exporters/OBJExporter.js';
import { createHumanAvatar } from './avatar-human.js?v=20261207b';
import {
  applyStudioLighting,
  tuneImportedMaterials,
  STUDIO_LIGHTING
} from './studio-lighting.js?v=20261213a';

function canRunStudio() {
  if (typeof Api !== 'undefined' && !Api.isLoggedIn()) {
    location.href = 'login.html?return=studio';
    return false;
  }
  return true;
}

/** 四系食材天然染：每系两种深浅 */
const COLOR_GROUPS = [
  {
    id: 'red',
    title: '甜菜红',
    desc: '甜菜汁、红心萝卜等红色食材揉染',
    shades: [
      { key: 'beetLight', label: '浅红', ingredient: '甜菜汁淡染', hex: 0xe87888, css: '#e87888' },
      { key: 'beetDark', label: '深红', ingredient: '红心萝卜', hex: 0xc41e3a, css: '#c41e3a' }
    ]
  },
  {
    id: 'yellow',
    title: '南瓜黄',
    desc: '南瓜泥、蛋黄等黄色食材揉染',
    shades: [
      { key: 'eggYolk', label: '蛋黄', ingredient: '蛋黄', hex: 0xf5d76e, css: '#f5d76e' },
      { key: 'pumpkinDeep', label: '深黄', ingredient: '南瓜', hex: 0xe8a317, css: '#e8a317' }
    ]
  },
  {
    id: 'blue',
    title: '蝶豆蓝',
    desc: '蝶豆花、蓝莓等蓝色食材揉染',
    shades: [
      { key: 'peaLight', label: '浅蓝', ingredient: '蝶豆花淡染', hex: 0x8ecae6, css: '#8ecae6' },
      { key: 'peaDark', label: '深蓝', ingredient: '蝶豆花浓染', hex: 0x3d5a80, css: '#3d5a80' }
    ]
  },
  {
    id: 'green',
    title: '菠菜绿',
    desc: '菠菜汁等绿色蔬菜揉染',
    shades: [
      { key: 'spinachLight', label: '浅绿', ingredient: '菠菜淡染', hex: 0xa8d5a2, css: '#a8d5a2' },
      { key: 'spinachDark', label: '深绿', ingredient: '菠菜浓染', hex: 0x3d6b4f, css: '#3d6b4f' }
    ]
  }
];

const COLORS = {};
COLOR_GROUPS.forEach((g) => {
  g.shades.forEach((s) => {
    COLORS[s.key] = s.hex;
  });
});

const BUILTIN_MODELS = [
  { id: 'round', name: '圆形面团', desc: '基础测试面团', enabled: true, type: 'sphere', builtin: true }
];

const DEFAULT_STUDIO_CATEGORIES = [
  '非遗手艺',
  '天空元素',
  '地表元素',
  '海洋元素',
  '传统纹样',
  '传统花饽饽',
  '卡通人物',
  '水果蔬菜',
  '航空交通',
  '深海元素',
  '教师元素',
  '花子草房子元素',
  '真实扫描件',
  'AI文生模型',
  'AI图生模型'
];

const CATEGORY_CARD_COLORS = [
  '#c45c4a',
  '#c9893a',
  '#6b8f71',
  '#4a7c8c',
  '#7a6b9e',
  '#b56a3a',
  '#3d6b8a',
  '#5b8fbf',
  '#8b5a4a',
  '#6d8b5a'
];

let MODEL_LIBRARY = BUILTIN_MODELS.slice();
let MODEL_CATEGORIES = [];
let openLibraryCategory = null;
/** @type {{ instanceId: string, modelId: string, name: string, wrapper: THREE.Group, mesh: THREE.Object3D, color: number }[]} */
let loadedModels = [];
let activeInstanceId = null;
let instanceCounter = 0;
const gltfLoader = new GLTFLoader();
gltfLoader.setCrossOrigin('anonymous');
let modelLibrarySig = '';
let libraryThumbQueue = Promise.resolve();

/** AI 图生模型弹窗状态 */
const AI_IMAGE_CATEGORY_NAME = 'AI图生模型';
let aiImageDataUrl = '';
let aiImageSourceName = '';
let aiImageStream = null;
let aiGenerated = null;
let aiImageBusy = false;
let aiHistory = [];
let aiHistoryLoading = false;
const aiImageDialog = document.getElementById('studio-ai-image-dialog');
const aiImageFileInput = document.getElementById('ai-image-file');
const aiImageCamera = document.getElementById('ai-image-camera');
const aiImageCameraVideo = document.getElementById('ai-image-camera-video');

/** AI 文字生模型弹窗状态（库里分类名可能是 AI文生模型 或 AI文字生模型） */
const AI_TEXT_CATEGORY_NAMES = ['AI文字生模型', 'AI文生模型'];
let aiTextGenerated = null;
let aiTextBusy = false;
let aiTextHistory = [];
let aiTextHistoryLoading = false;
const aiTextDialog = document.getElementById('studio-ai-text-dialog');
const aiTextPromptInput = document.getElementById('ai-text-prompt');

function isAiTextCategoryName(name) {
  return AI_TEXT_CATEGORY_NAMES.indexOf(String(name || '').trim()) >= 0;
}

const viewport = document.getElementById('studio-viewport');
const canvas = document.getElementById('studio-canvas');
const arVideo = document.getElementById('studio-ar-video');
const statusEl = document.getElementById('studio-status');
const hintStatusEl = document.getElementById('studio-hint-status');
const exportMenu = document.getElementById('export-menu');
const topActions = document.getElementById('studio-top-actions');
const humanSpeechEl = document.getElementById('studio-human-speech');
const humanFigureEl = document.getElementById('studio-human') || document.querySelector('.studio-human');
const humanSectionEl = document.querySelector('.studio-human-section');
const humanFsEl = document.getElementById('studio-human-fs');
const humanFsStage = document.getElementById('studio-human-fs-stage');
const humanFsBtn = document.getElementById('btn-human-fs');
const humanFsShotEl = document.getElementById('studio-human-fs-shot');
const humanFsShotImg = document.getElementById('studio-human-fs-shot-img');
const humanCanvasEl = document.getElementById('studio-human-canvas');
const humanPosterEl = document.querySelector('.studio-human__poster');
const humanEmptyEl = document.getElementById('studio-human-empty');
const humanActionsIdle = document.getElementById('human-actions-idle');
const humanActionsChoose = document.getElementById('human-actions-choose');
const humanActionsWrapup = document.getElementById('human-actions-wrapup');
const humanActionsRealFollowup = document.getElementById('human-actions-real-followup');
const realCamOverlay = document.getElementById('studio-real-cam');
const realCamVideo = document.getElementById('studio-real-cam-video');
const realFreezeEl = document.getElementById('studio-real-freeze');
const HUMAN_GREETING =
  '哎，你好呀。我是饽饽小匠，胶东花饽饽这边的。老辈揉面讲太极口诀，推、揉、翻、收，一口气做下来。你手上这面，力使得匀不匀、气排干净没、筋出来没，我都能帮你瞅瞅。等到塑形，哪儿鼓了、哪儿瘪了，我直说。这饽饽图的是什么口彩，我也能跟你唠。别跟别人捏得一个样，咱们慢慢来，把这门手艺摸热乎。';

let humanPhase = 'idle';
let humanFullscreen = false;
/** 最近一次「数字版点评」拍的案板截图：中途切全屏、退出再进来都要能补回右侧卡片 */
let lastDigitalShot = '';
/** 当前/最近一次点评的类型：digital | real，用于拦住迟到的语音回调改错状态 */
let humanReviewKind = '';
/** 全屏前数字人整块所在的父节点与后继节点，还原时原位插回去 */
let humanSectionHome = null;
let humanSpeakTimer = 0;
let humanSpeakStepTimer = 0;
let humanSpeakToken = 0;
let humanVoice = null;
let humanGender = 'female';
let activeHumanConfig = null;
let humanAvailable = false;
let humanAvatar = null;
let realReviewStream = null;
let lastRealRecognition = null;
let realReviewBusy = false;

let scene, camera, renderer, controls;
let cameraUserMoved = false;
let board, boardEdge, doughGroup;
/** 工作台顶面世界坐标 Y（与 board 几何一致：center 0.06 + half height 0.06） */
const WORKBENCH_TOP_Y = 0.12;
/** 载入模型时的目标最大尺寸（米） */
const MODEL_FIT_SIZE = 1.15;
/** 单个模型在案板上的平移范围 */
const INSTANCE_PAN_X = 1.5;
const INSTANCE_PAN_Z = 1;
const INSTANCE_SCALE_MIN = 0.3;
const INSTANCE_SCALE_MAX = 3;
const INSTANCE_LIFT_MAX = 1.2;
/** 单击绕轴旋转的固定步进（度） */
const MODEL_ROTATE_STEP_DEG = 15;
/** 旋转补间时长（毫秒）：让方向看得出来，而不是瞬间跳位 */
const MODEL_ROTATE_TWEEN_MS = 220;
/** 旋转方向提示环：停留与淡出时长（毫秒） */
const ROTATE_HINT_HOLD_MS = 640;
const ROTATE_HINT_FADE_MS = 360;
/**
 * 三根旋转轴的配色与方向说法（统一按世界轴、右手定则正方向即 +15°）
 * x：顶部朝镜头倒 → 前倾；y：正面转向右侧 → 右转；z：右侧抬起 → 左倾
 */
const MODEL_AXES = {
  x: { vec: new THREE.Vector3(1, 0, 0), color: 0xc9414f, word: '前倾' },
  y: { vec: new THREE.Vector3(0, 1, 0), color: 0x3f8f5f, word: '右转' },
  z: { vec: new THREE.Vector3(0, 0, 1), color: 0x2f6fbf, word: '左倾' }
};
/** 旋转补间队列：{ wrapper, from, to, start, dur } */
const rotationTweens = [];
/** 当前显示的方向提示环 */
let rotationHint = null;
let arMode = false;
let savedControlsState = null;
let savedHintCardHtml = null;
let savedDoughY = WORKBENCH_TOP_Y;
let lastSavedWorkId = null;
/** 当前作品的标题：来自「新增作品」填写的名称 / 编辑旧作品 / 本次保存过的名字 */
let currentWorkTitle = '';
let arStream = null;
let currentColor = COLORS.eggYolk;

function refreshLucide() {
  if (typeof lucide !== 'undefined') lucide.createIcons();
}

function setStatus(msg) {
  if (statusEl) statusEl.textContent = msg;
}

function createDoughMesh(type) {
  let geo;
  if (type === 'sphere') {
    geo = new THREE.SphereGeometry(0.55, 48, 32);
    geo.scale(1, 0.72, 1);
  } else {
    geo = new THREE.SphereGeometry(0.5, 32, 24);
  }
  const mat = new THREE.MeshStandardMaterial({
    color: currentColor,
    roughness: 0.85,
    metalness: 0.02
  });
  return new THREE.Mesh(geo, mat);
}

function disposeObject3D(obj) {
  if (!obj) return;
  obj.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    if (child.material) {
      if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose());
      else child.material.dispose();
    }
  });
}

function createInstanceId() {
  instanceCounter += 1;
  return 'inst_' + instanceCounter;
}

/**
 * 单件模型的初始落位锚点：案板右前方（+X 朝画面右、+Z 朝镜头/画面下）
 * 放正中会挡住案板、还会压住左侧操作提示，所以首个模型直接落在右前方
 */
const INSTANCE_BASE_X = 1;
const INSTANCE_BASE_Z = 0.6;
/** 多件模型从锚点往案板内侧散开的半径（每多一环加一圈） */
const INSTANCE_SPREAD_RADIUS = 0.34;

function getInstanceSpreadOffset(index) {
  const i = Math.max(0, index | 0);
  if (!i) return { x: INSTANCE_BASE_X, z: INSTANCE_BASE_Z };
  const ring = Math.floor((i - 1) / 6) + 1;
  const slot = (i - 1) % 6;
  // 从锚点朝左后方（案板内侧）扇形排开，避免继续往右挤到工具栏与案板边缘
  const angle = Math.PI + (slot / 6) * Math.PI * 2;
  const radius = INSTANCE_SPREAD_RADIUS * ring;
  return {
    x: THREE.MathUtils.clamp(INSTANCE_BASE_X + Math.cos(angle) * radius, -1.2, 1.2),
    z: THREE.MathUtils.clamp(INSTANCE_BASE_Z + Math.sin(angle) * radius, -0.85, 0.9)
  };
}

function findLibraryEntry(modelId) {
  return MODEL_LIBRARY.find((m) => m.id === modelId) || BUILTIN_MODELS.find((m) => m.id === modelId);
}

function getActiveLoadedModel() {
  return loadedModels.find((m) => m.instanceId === activeInstanceId) || null;
}

function setActiveInstance(instanceId) {
  activeInstanceId = instanceId;
  buildLoadedModelList();
  const rec = getActiveLoadedModel();
  if (rec) {
    setStatus('已选中：' + rec.name + ' · 配色仅作用于该模型');
  }
}

function clearAllLoadedModels() {
  if (!doughGroup) return;
  clearRotationHint();
  rotationTweens.length = 0;
  while (loadedModels.length) {
    const rec = loadedModels.pop();
    doughGroup.remove(rec.wrapper);
    disposeObject3D(rec.wrapper);
  }
  activeInstanceId = null;
  buildLoadedModelList();
}

function applyColorToObject(object, hex) {
  if (!object || hex == null) return;
  object.traverse((child) => {
    if (child.isMesh && child.material) {
      const mats = Array.isArray(child.material) ? child.material : [child.material];
      mats.forEach((mat) => {
        if (mat.color) mat.color.setHex(hex);
      });
    }
  });
}

function sampleObjectColor(object) {
  let hex = null;
  if (!object) return hex;
  object.traverse((child) => {
    if (hex != null || !child.isMesh || !child.material) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const mat of mats) {
      if (mat.color) {
        hex = mat.color.getHex();
        return;
      }
    }
  });
  return hex;
}

function isGlbEntry(entry) {
  return entry && entry.type === 'glb' && !!entry.glbUrl;
}

function alignModelToWorkbenchBase(object) {
  if (!object) return;
  object.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(object);
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z, 0.001);
  object.scale.multiplyScalar(MODEL_FIT_SIZE / maxDim);
  object.updateMatrixWorld(true);
  const fitted = new THREE.Box3().setFromObject(object);
  const center = fitted.getCenter(new THREE.Vector3());
  object.position.set(-center.x, -fitted.min.y, -center.z);
}

function applyModelScale(factor) {
  const active = getActiveLoadedModel();
  if (!active) {
    setStatus('请先选中一个模型再缩放');
    return;
  }
  const w = active.wrapper;
  w.scale.multiplyScalar(factor);
  clampInstanceTransform(w);
  setStatus(
    (factor > 1 ? '已放大：' : '已缩小：') +
      active.name +
      '（' +
      Math.round(w.scale.x * 100) +
      '%）'
  );
}

function applyModelRotation(axis) {
  const meta = MODEL_AXES[axis];
  if (!meta) return;
  const active = getActiveLoadedModel();
  if (!active) {
    setStatus('请先选中一个模型再旋转');
    return;
  }
  const w = active.wrapper;
  const rad = THREE.MathUtils.degToRad(MODEL_ROTATE_STEP_DEG);
  // 绕“世界轴”转：四元数左乘，之前转过哪根轴都不影响这次的旋转方向
  const q = new THREE.Quaternion().setFromAxisAngle(meta.vec, rad);
  const from = w.quaternion.clone();
  const to = q.multiply(from);
  for (let i = rotationTweens.length - 1; i >= 0; i--) {
    if (rotationTweens[i].wrapper === w) rotationTweens.splice(i, 1);
  }
  rotationTweens.push({
    wrapper: w,
    from,
    to,
    start: performance.now(),
    dur: MODEL_ROTATE_TWEEN_MS
  });
  if (!active.axisDeg) active.axisDeg = { x: 0, y: 0, z: 0 };
  active.axisDeg[axis] = (active.axisDeg[axis] || 0) + MODEL_ROTATE_STEP_DEG;
  showRotationHint(active, axis);
  const label = String(axis).toUpperCase();
  setStatus(
    '已绕 ' + label + ' 轴' + meta.word + ' ' + MODEL_ROTATE_STEP_DEG + '°' +
      '（' + label + ' 轴累计 ' + active.axisDeg[axis] + '°）：' + active.name
  );
}

/** 每帧推进旋转补间，让 15° 的步进看得见方向 */
function updateRotationTweens(now) {
  for (let i = rotationTweens.length - 1; i >= 0; i--) {
    const t = rotationTweens[i];
    const k = Math.min(1, (now - t.start) / t.dur);
    const e = 1 - Math.pow(1 - k, 3);
    t.wrapper.quaternion.slerpQuaternions(t.from, t.to, e);
    if (k >= 1) rotationTweens.splice(i, 1);
  }
}

/**
 * 旋转方向提示环：在模型中心画出“旋转平面 + 轴心线 + 箭头”，
 * 箭头随步进方向转动，让用户看清是绕哪根轴、往哪边转
 */
function showRotationHint(rec, axis) {
  if (!rec || !rec.wrapper || !scene) return;
  const meta = MODEL_AXES[axis];
  if (!meta) return;
  const box = new THREE.Box3().setFromObject(rec.wrapper);
  if (box.isEmpty()) return;
  const center = box.getCenter(new THREE.Vector3());
  const size = box.getSize(new THREE.Vector3());
  // 旋转平面内的外接半径：让弧线刚好绕过模型轮廓
  let span = Math.sqrt(size.x * size.x + size.y * size.y);
  if (axis === 'x') span = Math.sqrt(size.y * size.y + size.z * size.z);
  else if (axis === 'y') span = Math.sqrt(size.x * size.x + size.z * size.z);
  const radius = Math.max(0.26, span * 0.5 + 0.06);

  clearRotationHint();

  const outer = new THREE.Group();
  outer.position.copy(center);
  // Y 轴的转向环抬到模型上半身，避免趴在案板上被挡住
  if (axis === 'y') outer.position.y = box.min.y + size.y * 0.72;
  // 提示环建在局部 XY 平面（轴 = 局部 +Z），再转到对应的世界轴上
  if (axis === 'x') outer.rotation.y = Math.PI / 2;
  else if (axis === 'y') outer.rotation.x = -Math.PI / 2;

  const arcMat = new THREE.MeshBasicMaterial({
    color: meta.color,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: false // 提示环永远画在模型前面，不会被挡住
  });
  const axisMat = new THREE.MeshBasicMaterial({
    color: meta.color,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    depthTest: false
  });
  const entries = [
    { mat: arcMat, base: 0.95 },
    { mat: axisMat, base: 0.45 }
  ];

  // 弧形箭头：只画一段圆弧 + 箭头，比整圈更容易看出“往哪边转”
  const arcRad = THREE.MathUtils.degToRad(150);
  const arcGroup = new THREE.Group();
  arcGroup.add(
    new THREE.Mesh(
      new THREE.TorusGeometry(radius, Math.max(0.008, radius * 0.014), 8, 96, arcRad),
      arcMat
    )
  );
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(radius * 0.075, radius * 0.17, 16),
    arcMat
  );
  // 箭头摆在弧线末端，圆锥默认朝 +Y，绕 Z 转到位后正好是切向
  cone.position.set(Math.cos(arcRad) * radius, Math.sin(arcRad) * radius, 0);
  cone.rotation.z = arcRad;
  arcGroup.add(cone);
  // 弧线中心朝向：X/Z 轴绕在模型上方（像彩虹），Y 轴套在模型腰部靠镜头一侧
  const arcCenterAngle = axis === 'y' ? -Math.PI * 0.7 : Math.PI / 2;
  arcGroup.rotation.z = arcCenterAngle - arcRad / 2;

  const spin = new THREE.Group();
  spin.add(arcGroup);
  outer.add(spin);

  // 轴心线：沿局部 Z（也就是当前旋转轴）穿过模型，说明绕的是哪根轴
  const axisLine = new THREE.Mesh(
    new THREE.CylinderGeometry(
      Math.max(0.0035, radius * 0.007),
      Math.max(0.0035, radius * 0.007),
      radius * 1.9,
      8
    ),
    axisMat
  );
  axisLine.rotation.x = Math.PI / 2;
  outer.add(axisLine);
  // 透明 + 关深度测试：保证提示环画在模型和案板前面
  outer.traverse(function (obj) {
    if (obj.isMesh) obj.renderOrder = 999;
  });

  scene.add(outer);
  rotationHint = {
    group: outer,
    spin,
    entries,
    start: performance.now(),
    sweep: THREE.MathUtils.degToRad(MODEL_ROTATE_STEP_DEG)
  };
}

function updateRotationHint(now) {
  if (!rotationHint) return;
  const h = rotationHint;
  const dt = now - h.start;
  const k = Math.min(1, dt / MODEL_ROTATE_TWEEN_MS);
  h.spin.rotation.z = h.sweep * (1 - Math.pow(1 - k, 3));
  let op = 1;
  if (dt < 120) op = dt / 120;
  else if (dt > ROTATE_HINT_HOLD_MS) {
    op = Math.max(0, 1 - (dt - ROTATE_HINT_HOLD_MS) / ROTATE_HINT_FADE_MS);
  }
  h.entries.forEach(function (e) {
    e.mat.opacity = e.base * op;
  });
  if (dt > ROTATE_HINT_HOLD_MS + ROTATE_HINT_FADE_MS) clearRotationHint();
}

function clearRotationHint() {
  if (!rotationHint) return;
  const g = rotationHint.group;
  if (g.parent) g.parent.remove(g);
  disposeObject3D(g);
  rotationHint = null;
}

function clampInstanceTransform(wrapper) {
  if (!wrapper) return;
  wrapper.position.y = THREE.MathUtils.clamp(wrapper.position.y, 0, INSTANCE_LIFT_MAX);
  wrapper.position.x = THREE.MathUtils.clamp(wrapper.position.x, -INSTANCE_PAN_X, INSTANCE_PAN_X);
  wrapper.position.z = THREE.MathUtils.clamp(wrapper.position.z, -INSTANCE_PAN_Z, INSTANCE_PAN_Z);
  wrapper.scale.x = THREE.MathUtils.clamp(wrapper.scale.x, INSTANCE_SCALE_MIN, INSTANCE_SCALE_MAX);
  wrapper.scale.y = THREE.MathUtils.clamp(wrapper.scale.y, INSTANCE_SCALE_MIN, INSTANCE_SCALE_MAX);
  wrapper.scale.z = THREE.MathUtils.clamp(wrapper.scale.z, INSTANCE_SCALE_MIN, INSTANCE_SCALE_MAX);
}

function clampDoughOnWorkbench() {
  if (!doughGroup) return;
  doughGroup.scale.setScalar(1);
  if (!arMode) {
    doughGroup.position.set(0, WORKBENCH_TOP_Y, 0);
    savedDoughY = WORKBENCH_TOP_Y;
  }
  loadedModels.forEach((rec) => clampInstanceTransform(rec.wrapper));
}

function fitStudioModel(object) {
  alignModelToWorkbenchBase(object);
}

function bustMediaUrl(url, version) {
  if (!url || String(url).indexOf('data:') === 0) return url || '';
  var u = String(url);
  var v = version || Date.now();
  return u + (u.indexOf('?') >= 0 ? '&' : '?') + 'v=' + encodeURIComponent(v);
}

function librarySignature(list) {
  return (list || [])
    .map(function (m) {
      return [m.id, m.name, m.glbUrl, m.thumbnail, m.updatedAt || ''].join('~');
    })
    .join('|');
}

function categoryListSignature(list) {
  return (list || [])
    .map(function (c) {
      return [c.id, c.name, c.sortOrder || 0, c.updatedAt || ''].join('~');
    })
    .join('|');
}

function apiBase() {
  if (typeof window !== 'undefined' && window.ZJS && ZJS.USE_BACKEND && ZJS.API_BASE) {
    return ZJS.API_BASE.replace(/\/$/, '');
  }
  return '';
}

function mapApiStudioModel(m) {
  const glbUrl = ZJS.normalizeWorkImageUrl ? ZJS.normalizeWorkImageUrl(m.glbUrl) : m.glbUrl;
  const thumb = ZJS.normalizeWorkImageUrl ? ZJS.normalizeWorkImageUrl(m.thumbnail) : m.thumbnail;
  var ids = [];
  if (m.categoryIds) {
    if (Array.isArray(m.categoryIds)) ids = m.categoryIds.map(function (x) { return String(x); });
    else if (typeof m.categoryIds === 'string' && m.categoryIds[0] === '[') {
      try { ids = JSON.parse(m.categoryIds) || []; } catch (e) { ids = []; }
    }
  }
  if (!ids.length && m.categoryId) ids = [String(m.categoryId)];
  return {
    id: m.id,
    name: m.name,
    desc: m.desc || '',
    enabled: true,
    type: 'glb',
    glbUrl: glbUrl,
    thumbnail: thumb ? bustMediaUrl(thumb, m.updatedAt || m.id) : '',
    categoryId: m.categoryId || ids[0] || '',
    categoryIds: ids,
    updatedAt: m.updatedAt || ''
  };
}

function mergeLibraryModels(list) {
  (list || []).forEach(function (m) {
    const i = MODEL_LIBRARY.findIndex((x) => x.id === m.id);
    if (i >= 0) MODEL_LIBRARY[i] = Object.assign({}, MODEL_LIBRARY[i], m);
    else MODEL_LIBRARY.push(m);
  });
}

function builtinHostCategory() {
  return MODEL_CATEGORIES.find(function (c) {
    return c.name === '传统花饽饽';
  }) || MODEL_CATEGORIES[0] || null;
}

function modelsForCategory(category) {
  var cid = category && category.id;
  const remote = MODEL_LIBRARY.filter(function (m) {
    if (m.builtin) return false;
    if (m.categoryIds && m.categoryIds.length) return m.categoryIds.indexOf(cid) >= 0;
    return m.categoryId === cid;
  });
  const host = builtinHostCategory();
  if (host && category && host.id === category.id) {
    return BUILTIN_MODELS.concat(remote);
  }
  return remote;
}

async function fetchCategories() {
  const fallback = DEFAULT_STUDIO_CATEGORIES.map(function (name, index) {
    return { id: 'local-' + index, name: name, sortOrder: index, local: true };
  });
  const base = apiBase();
  if (!base) return fallback;
  try {
    const res = await fetch(base + '/api/studio-model-categories?t=' + Date.now(), { cache: 'no-store' }).then((r) =>
      r.json()
    );
    if (res.ok && res.data && res.data.list && res.data.list.length) {
      return res.data.list.map(function (c) {
        return {
          id: c.id,
          name: c.name,
          sortOrder: c.sortOrder || 0,
          updatedAt: c.updatedAt || ''
        };
      });
    }
  } catch (e) {
    console.warn('[studio] 分类加载失败', e);
  }
  return fallback;
}

async function fetchModelsByCategory(category) {
  if (!category || category.local) {
    return modelsForCategory(category);
  }
  const base = apiBase();
  if (!base) return modelsForCategory(category);
  try {
    const res = await fetch(
      base + '/api/studio-models?categoryId=' + encodeURIComponent(category.id) + '&t=' + Date.now(),
      { cache: 'no-store' }
    ).then((r) => r.json());
    if (res.ok && res.data && res.data.list) {
      const mapped = res.data.list.map(mapApiStudioModel);
      mergeLibraryModels(mapped);
      return modelsForCategory(category);
    }
  } catch (e) {
    console.warn('[studio] 分类模型加载失败', e);
  }
  return modelsForCategory(category);
}

function waitFrame() {
  return new Promise(function (resolve) {
    requestAnimationFrame(function () {
      requestAnimationFrame(resolve);
    });
  });
}

async function renderGlbThumbnailDataUrl(glbUrl, size) {
  size = size || 512;
  if (!glbUrl || typeof THREE === 'undefined') return '';
  let renderer;
  let holder;
  let scene;
  let rig;
  try {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf3ebe0);
    const camera = new THREE.PerspectiveCamera(38, 1, 0.01, 200);
    renderer = new THREE.WebGLRenderer({
      antialias: true,
      preserveDrawingBuffer: true,
      alpha: false
    });
    renderer.setSize(size, size, false);
    renderer.setPixelRatio(1);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setClearColor(0xf3ebe0, 1);
    holder = document.createElement('div');
    holder.style.cssText = 'position:fixed;left:-9999px;top:0;width:' + size + 'px;height:' + size + 'px;opacity:0;pointer-events:none;';
    holder.appendChild(renderer.domElement);
    document.body.appendChild(holder);
    // 缩略图与工作台共用一套光照，避免卡片小图比实际摆上去暗一截
    rig = applyStudioLighting(scene, renderer);
    const gltf = await gltfLoader.loadAsync(glbUrl);
    const model = gltf.scene;
    tuneImportedMaterials(model, STUDIO_LIGHTING.envIntensity);
    model.updateMatrixWorld(true);
    model.traverse(function (child) {
      if (child.isMesh) {
        child.frustumCulled = false;
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        mats.forEach(function (mat) {
          if (mat) mat.side = THREE.DoubleSide;
        });
      }
    });
    const box = new THREE.Box3().setFromObject(model);
    if (box.isEmpty()) return '';
    const sizeVec = box.getSize(new THREE.Vector3());
    const maxDim = Math.max(sizeVec.x, sizeVec.y, sizeVec.z, 0.001);
    model.scale.setScalar(1.6 / maxDim);
    model.updateMatrixWorld(true);
    box.setFromObject(model);
    model.position.sub(box.getCenter(new THREE.Vector3()));
    model.updateMatrixWorld(true);
    scene.add(model);
    const sphere = new THREE.Box3().setFromObject(model).getBoundingSphere(new THREE.Sphere());
    const fov = (camera.fov * Math.PI) / 180;
    const dist = (sphere.radius / Math.sin(fov / 2)) * 1.22;
    camera.position.set(dist * 0.72, dist * 0.48, dist * 0.92);
    camera.near = Math.max(dist / 100, 0.01);
    camera.far = dist * 20;
    camera.updateProjectionMatrix();
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
    await waitFrame();
    renderer.render(scene, camera);
    const dataUrl = renderer.domElement.toDataURL('image/jpeg', 0.86);
    return dataUrl && dataUrl.length > 800 ? dataUrl : '';
  } catch (err) {
    console.warn('[studio] 模型缩略图生成失败', err);
    return '';
  } finally {
    if (holder && holder.parentNode) holder.parentNode.removeChild(holder);
    if (rig && rig.envTexture) rig.envTexture.dispose();
    if (renderer) {
      renderer.dispose();
      const gl = renderer.getContext && renderer.getContext();
      const lose = gl && gl.getExtension && gl.getExtension('WEBGL_lose_context');
      if (lose) lose.loseContext();
    }
  }
}

function applyLibraryThumb(modelId, url) {
  const rec = MODEL_LIBRARY.find((m) => m.id === modelId);
  if (rec) rec.thumbnail = url;
  const roots = [document.getElementById('library-dialog-list'), document.getElementById('model-list')];
  let btn = null;
  roots.forEach(function (list) {
    if (!list || btn) return;
    btn = list.querySelector('[data-model-id="' + modelId + '"]');
  });
  if (!btn) return;
  let img = btn.querySelector('.studio-model-card__thumb-img');
  const placeholder = btn.querySelector('.studio-model-card__thumb');
  if (!img) {
    img = document.createElement('img');
    img.className = 'studio-model-card__thumb-img';
    img.alt = '';
    if (placeholder) placeholder.replaceWith(img);
    else btn.insertBefore(img, btn.firstChild);
  }
  img.src = url;
}

async function ensureLibraryThumbnails() {
  const missing = MODEL_LIBRARY.filter((m) => m.type === 'glb' && m.glbUrl && !m.thumbnail);
  missing.forEach((entry) => {
    libraryThumbQueue = libraryThumbQueue
      .then(async () => {
        const latest = MODEL_LIBRARY.find((m) => m.id === entry.id);
        if (!latest || latest.thumbnail || !latest.glbUrl) return;
        const dataUrl = await renderGlbThumbnailDataUrl(latest.glbUrl);
        if (!dataUrl) return;
        applyLibraryThumb(entry.id, dataUrl);
        const base = window.ZJS && ZJS.API_BASE ? ZJS.API_BASE.replace(/\/$/, '') : '';
        if (!base || !entry.id) return;
        try {
          const headers = { 'Content-Type': 'application/json' };
          try {
            const t = window.Api && Api.getAuthToken ? Api.getAuthToken() : (sessionStorage.getItem('zhijiansu_user_token') || '');
            if (t) headers.Authorization = 'Bearer ' + t;
          } catch (e) {}
          const res = await fetch(base + '/api/studio-models/' + encodeURIComponent(entry.id) + '/thumbnail', {
            method: 'POST',
            headers: headers,
            body: JSON.stringify({ thumbnailBase64: dataUrl })
          }).then((r) => r.json());
          const saved = res && res.data && res.data.thumbnail;
          if (saved) {
            const url = ZJS.normalizeWorkImageUrl ? ZJS.normalizeWorkImageUrl(saved) : saved;
            applyLibraryThumb(entry.id, bustMediaUrl(url, res.data.updatedAt || Date.now()));
          }
        } catch (e) {
          console.warn('[studio] 缩略图回写失败', e);
        }
      })
      .catch(function () {});
  });
  return libraryThumbQueue;
}

async function refreshModelLibrary() {
  const nextCats = await fetchCategories();
  const catSig = categoryListSignature(nextCats);
  if (catSig !== modelLibrarySig) {
    modelLibrarySig = catSig;
    MODEL_CATEGORIES = nextCats;
    buildCategoryList();
  }
  if (openLibraryCategory) {
    const latest = MODEL_CATEGORIES.find((c) => c.id === openLibraryCategory.id) || openLibraryCategory;
    openLibraryCategory = latest;
    const models = await fetchModelsByCategory(latest);
    renderLibraryDialogModels(models);
    await ensureLibraryThumbnails();
  }
}

async function createModelMeshFromEntry(entry) {
  if (entry.type === 'sphere' || entry.builtin) {
    const mesh = createDoughMesh('sphere');
    alignModelToWorkbenchBase(mesh);
    mesh.castShadow = true;
    applyColorToObject(mesh, currentColor);
    return mesh;
  }

  if (entry.type === 'glb' && entry.glbUrl) {
    const gltf = await gltfLoader.loadAsync(entry.glbUrl);
    const mesh = gltf.scene;
    fitStudioModel(mesh);
    // 导入的模型常被导出成「纯金属」或带错误的环境强度，统一按工作台环境光重新校准
    tuneImportedMaterials(mesh, STUDIO_LIGHTING.envIntensity);
    mesh.traverse((c) => {
      if (c.isMesh) {
        c.castShadow = true;
        // 模型不接收阴影：避免自阴影在曲面上产生网格状摩尔纹；案板仍接收投影
        c.receiveShadow = false;
      }
    });
    return mesh;
  }

  const mesh = createDoughMesh('sphere');
  alignModelToWorkbenchBase(mesh);
  mesh.castShadow = true;
  applyColorToObject(mesh, currentColor);
  return mesh;
}

async function addStudioModel(entry) {
  if (!entry || !entry.enabled || !doughGroup) return;
  setStatus('正在加载：' + entry.name + '…');
  try {
    const mesh = await createModelMeshFromEntry(entry);
    const instanceId = createInstanceId();
    const wrapper = new THREE.Group();
    const spread = getInstanceSpreadOffset(loadedModels.length);
    wrapper.position.set(spread.x, 0, spread.z);
    wrapper.add(mesh);
    doughGroup.add(wrapper);
    loadedModels.push({
      instanceId,
      modelId: entry.id,
      name: entry.name,
      wrapper,
      mesh,
      color: isGlbEntry(entry) ? null : currentColor
    });
    setActiveInstance(instanceId);
    setStatus('已添加：' + entry.name + '（共 ' + loadedModels.length + ' 个）');
    // 移动端：加完立刻收起抽屉和弹窗，让用户看到案板上的结果
    if (isSheetLayout()) {
      closeLibraryDialog();
      closeStudioSheet();
    }
  } catch (e) {
    console.error('[studio] 模型加载失败', e);
    setStatus('加载失败：' + entry.name);
  }
}

function removeLoadedModel(instanceId) {
  const index = loadedModels.findIndex((m) => m.instanceId === instanceId);
  if (index < 0) return;
  const rec = loadedModels[index];
  doughGroup.remove(rec.wrapper);
  disposeObject3D(rec.wrapper);
  loadedModels.splice(index, 1);
  clearRotationHint();
  for (let i = rotationTweens.length - 1; i >= 0; i--) {
    if (!rotationTweens[i].wrapper.parent) rotationTweens.splice(i, 1);
  }
  if (activeInstanceId === instanceId) {
    activeInstanceId = loadedModels.length
      ? loadedModels[loadedModels.length - 1].instanceId
      : null;
  }
  buildLoadedModelList();
  setStatus(
    loadedModels.length
      ? '已移除模型（剩余 ' + loadedModels.length + ' 个）'
      : '案板上暂无模型，打开模型库添加'
  );
}

function buildLoadedModelList() {
  const list = document.getElementById('loaded-model-list');
  if (!list) return;
  list.innerHTML = '';
  if (!loadedModels.length) {
    const empty = document.createElement('p');
    empty.className = 'studio-loaded-empty';
    empty.textContent = '案板上暂无模型，从「模型库」挑一个放上来';
    list.appendChild(empty);
    return;
  }

  loadedModels.forEach((rec, index) => {
    const item = document.createElement('div');
    item.className =
      'studio-loaded-item' + (rec.instanceId === activeInstanceId ? ' is-active' : '');
    item.dataset.instanceId = rec.instanceId;

    const dot = document.createElement('span');
    dot.className = 'studio-loaded-item__dot';
    const dotColor = rec.color != null ? rec.color : sampleObjectColor(rec.mesh) ?? 0xcccccc;
    dot.style.backgroundColor = '#' + dotColor.toString(16).padStart(6, '0');

    const body = document.createElement('div');
    body.className = 'studio-loaded-item__body';
    const name = document.createElement('span');
    name.className = 'studio-loaded-item__name';
    name.textContent = rec.name;
    const meta = document.createElement('span');
    meta.className = 'studio-loaded-item__meta';
    meta.textContent = '第 ' + (index + 1) + ' 个';
    body.appendChild(name);
    body.appendChild(meta);

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'studio-loaded-item__remove';
    removeBtn.setAttribute('aria-label', '删除 ' + rec.name);
    removeBtn.innerHTML = '<i data-lucide="trash-2"></i>';

    item.appendChild(dot);
    item.appendChild(body);
    item.appendChild(removeBtn);

    item.addEventListener('click', (e) => {
      if (e.target.closest('.studio-loaded-item__remove')) return;
      setActiveInstance(rec.instanceId);
    });
    removeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      removeLoadedModel(rec.instanceId);
    });

    list.appendChild(item);
  });
  refreshLucide();
}

async function restoreStudioInstances(instances, fallbackScale) {
  clearAllLoadedModels();
  const result = { restored: 0, missing: [] };
  if (!instances || !instances.length) return result;
  const defaultScale = fallbackScale ?? 1;
  for (const inst of instances) {
    const entry = findLibraryEntry(inst && inst.modelId);
    if (!entry) {
      // 模型库尚未载入或该模型已下架：记下来最后统一告诉用户，不再静默跳过
      result.missing.push({ modelId: (inst && inst.modelId) || '', name: '' });
      continue;
    }
    let mesh = null;
    try {
      mesh = await createModelMeshFromEntry(entry);
    } catch (e) {
      console.warn('[studio] 模型恢复失败', entry.id, e);
      result.missing.push({ modelId: entry.id, name: entry.name || '' });
      continue;
    }
    if (inst.color != null) {
      applyColorToObject(mesh, inst.color);
    }
    const instanceId = createInstanceId();
    const wrapper = new THREE.Group();
    const offset = inst.offset || getInstanceSpreadOffset(loadedModels.length);
    wrapper.position.set(offset.x || 0, offset.y ?? 0, offset.z || 0);
    if (inst.scale && typeof inst.scale === 'object') {
      wrapper.scale.set(
        inst.scale.x ?? defaultScale,
        inst.scale.y ?? inst.scale.x ?? defaultScale,
        inst.scale.z ?? inst.scale.x ?? defaultScale
      );
    } else {
      wrapper.scale.setScalar(inst.scale ?? defaultScale);
    }
    if (inst.rotation) {
      wrapper.rotation.set(
        inst.rotation.x || 0,
        inst.rotation.y || 0,
        inst.rotation.z || 0
      );
    }
    clampInstanceTransform(wrapper);
    wrapper.add(mesh);
    doughGroup.add(wrapper);
    loadedModels.push({
      instanceId,
      modelId: entry.id,
      name: entry.name,
      wrapper,
      mesh,
      color: inst.color != null ? inst.color : isGlbEntry(entry) ? null : currentColor
    });
    result.restored += 1;
  }
  activeInstanceId = loadedModels.length ? loadedModels[loadedModels.length - 1].instanceId : null;
  buildLoadedModelList();
  return result;
}

function setViewportBackgroundWhite() {
  scene.background = new THREE.Color(0xffffff);
  renderer.setClearColor(0xffffff, 1);
}

function setViewportBackgroundTransparent() {
  scene.background = null;
  renderer.setClearColor(0x000000, 0);
}

function initScene() {
  scene = new THREE.Scene();

  camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(0, 2.8, 4.2);
  camera.lookAt(0, 0.4, 0);

  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  setViewportBackgroundWhite();

  controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.rotateSpeed = 0.9;
  controls.zoomSpeed = 0.9;
  controls.enablePan = false;
  controls.target.set(0, 0.35, 0);
  controls.maxPolarAngle = Math.PI / 2.1;
  controls.minDistance = 2;
  controls.maxDistance = 8;
  controls.addEventListener('start', function () {
    cameraUserMoved = true;
  });
  canvas.style.touchAction = 'none';
  setupSceneInteraction();

  /**
   * 场景光照统一由 studio-lighting 提供：
   * 程序化环境图（IBL）+ 摄影棚三点光 + ACES 色调映射，
   * 让导入的 GLB 和面塑材质都回到固有色亮度，不再发灰发暗。
   */
  const lightingRig = applyStudioLighting(scene, renderer);
  const dir = lightingRig.key;
  dir.castShadow = true;
  // 收紧阴影相机到案板范围并提高贴图精度，配合 bias 消除自阴影摩尔纹
  dir.shadow.mapSize.set(2048, 2048);
  dir.shadow.camera.near = 0.5;
  dir.shadow.camera.far = 20;
  dir.shadow.camera.left = -4;
  dir.shadow.camera.right = 4;
  dir.shadow.camera.top = 4;
  dir.shadow.camera.bottom = -4;
  dir.shadow.bias = -0.0005;
  dir.shadow.normalBias = 0.02;

  const boardGeo = new THREE.BoxGeometry(4.2, 0.12, 2.8);
  board = new THREE.Mesh(
    boardGeo,
    new THREE.MeshStandardMaterial({
      color: 0xdcbe8a,
      roughness: 0.72,
      metalness: 0.01,
      envMapIntensity: STUDIO_LIGHTING.envIntensity
    })
  );
  board.position.y = 0.06;
  board.receiveShadow = true;
  scene.add(board);

  boardEdge = new THREE.Mesh(
    new THREE.BoxGeometry(4.35, 0.08, 2.95),
    new THREE.MeshStandardMaterial({
      color: 0xc8a86e,
      roughness: 0.75,
      metalness: 0.01,
      envMapIntensity: STUDIO_LIGHTING.envIntensity
    })
  );
  boardEdge.position.y = 0.01;
  scene.add(boardEdge);

  doughGroup = new THREE.Group();
  doughGroup.position.set(0, WORKBENCH_TOP_Y, 0);
  scene.add(doughGroup);

  resize();
  window.addEventListener('resize', resize);
  animate();
}

function resize() {
  const w = viewport.clientWidth;
  const h = viewport.clientHeight;
  const prevAspect = camera.aspect;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h, false);
  // 竖屏画布窄：默认机位会把案板裁掉，用户没手动转过视角时按比例重设机位
  // 只在画布比例明显变化（换设备/转屏）时重设，避免说话气泡出现导致的小幅重排也跳画面
  const aspectChanged = prevAspect > 0 && Math.abs(camera.aspect - prevAspect) / prevAspect > 0.15;
  if (!cameraUserMoved && aspectChanged && controls) {
    if (camera.aspect < 1) {
      controls.target.set(0, 0.12, 0);
      camera.position
        .copy(controls.target)
        .addScaledVector(new THREE.Vector3(0, 1.45, 1).normalize(), 7.8);
    } else {
      camera.position.set(0, 2.8, 4.2);
      controls.target.set(0, 0.35, 0);
    }
    controls.update();
  }
}

function animate(now) {
  requestAnimationFrame(animate);
  const t = typeof now === 'number' ? now : performance.now();
  updateRotationTweens(t);
  updateRotationHint(t);
  controls.update();
  renderer.render(scene, camera);
}

function applyColor(key) {
  const resolved = LEGACY_COLOR_KEYS[key] || key;
  currentColor = COLORS[resolved] || currentColor;
  const active = getActiveLoadedModel();
  if (active) {
    active.color = currentColor;
    applyColorToObject(active.mesh, currentColor);
    buildLoadedModelList();
  }
  document.querySelectorAll('[data-color]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.color === resolved);
  });
}

function bindModelCard(btn, m) {
  if (!m.enabled) return;
  btn.draggable = true;
  btn.dataset.modelId = m.id;
  btn.addEventListener('click', () => addStudioModel(m));
  btn.addEventListener('dragstart', (e) => {
    e.dataTransfer.effectAllowed = 'copy';
    e.dataTransfer.setData('text/plain', m.id);
    e.dataTransfer.setData('application/x-zhijiansu-model', m.id);
    const dialog = document.getElementById('studio-library-dialog');
    if (dialog) dialog.classList.add('is-dragging-model');
  });
  btn.addEventListener('dragend', () => {
    const dialog = document.getElementById('studio-library-dialog');
    if (dialog) dialog.classList.remove('is-dragging-model');
  });
}

function createModelCard(m) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.disabled = !m.enabled;
  btn.className = 'studio-model-card';
  const thumbHtml = m.thumbnail
    ? '<span class="studio-model-card__thumb-box"><img class="studio-model-card__thumb-img" src="' +
      m.thumbnail +
      '" alt="" loading="lazy" data-model-thumb="' +
      m.id +
      '"></span>'
    : '<span class="studio-model-card__thumb-box"><span class="studio-model-card__thumb" data-model-thumb="' +
      m.id +
      '"></span></span>';
  btn.innerHTML =
    thumbHtml +
    '<div class="min-w-0"><span class="studio-model-card__name">' +
    m.name +
    '</span>' +
    '<small class="studio-model-card__desc">' +
    (m.desc || '') +
    '</small></div>';
  bindModelCard(btn, m);
  const thumbImg = btn.querySelector('.studio-model-card__thumb-img');
  if (thumbImg) {
    thumbImg.addEventListener('error', function () {
      const rec = MODEL_LIBRARY.find((x) => x.id === m.id);
      if (rec) rec.thumbnail = '';
      ensureLibraryThumbnails();
    });
  }
  return btn;
}

function renderLibraryDialogModels(list) {
  const wrap = document.getElementById('library-dialog-list');
  if (!wrap) return;
  wrap.innerHTML = '';
  if (!list || !list.length) {
    const empty = document.createElement('p');
    empty.className = 'studio-loaded-empty';
    empty.textContent = '该分类暂无模型，请到后台上传并挂到此分类';
    wrap.appendChild(empty);
    return;
  }
  list.forEach(function (m) {
    wrap.appendChild(createModelCard(m));
  });
}

function closeLibraryDialog() {
  openLibraryCategory = null;
  const dialog = document.getElementById('studio-library-dialog');
  if (!dialog) return;
  dialog.classList.remove('is-open', 'is-dragging-model');
  dialog.setAttribute('aria-hidden', 'true');
}

async function openLibraryDialog(category) {
  openLibraryCategory = category;
  const dialog = document.getElementById('studio-library-dialog');
  const title = document.getElementById('library-dialog-title');
  if (title) title.textContent = category.name;
  if (dialog) {
    dialog.classList.add('is-open');
    dialog.setAttribute('aria-hidden', 'false');
  }
  renderLibraryDialogModels([]);
  const wrap = document.getElementById('library-dialog-list');
  if (wrap) {
    wrap.innerHTML = '<p class="studio-loaded-empty">正在加载模型…</p>';
  }
  const models = await fetchModelsByCategory(category);
  if (!openLibraryCategory || openLibraryCategory.id !== category.id) return;
  renderLibraryDialogModels(models);
  await ensureLibraryThumbnails();
}

function buildCategoryList() {
  const list = document.getElementById('model-list');
  if (!list) return;
  list.innerHTML = '';
  if (!MODEL_CATEGORIES.length) {
    const empty = document.createElement('p');
    empty.className = 'studio-loaded-empty';
    empty.textContent = '暂无分类';
    list.appendChild(empty);
    return;
  }
  MODEL_CATEGORIES.forEach(function (c, index) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'studio-category-card';
    btn.style.background = CATEGORY_CARD_COLORS[index % CATEGORY_CARD_COLORS.length];
    btn.dataset.categoryId = c.id;
    btn.textContent = c.name;
    btn.addEventListener('click', function () {
      const cname = String(c.name || '').trim();
      if (cname === AI_IMAGE_CATEGORY_NAME) openAiImageDialog();
      else if (isAiTextCategoryName(cname)) openAiTextDialog();
      else openLibraryDialog(c);
    });
    list.appendChild(btn);
  });
}

function setupLibraryDialog() {
  const dialog = document.getElementById('studio-library-dialog');
  const closeBtn = document.getElementById('library-dialog-close');
  if (closeBtn) closeBtn.addEventListener('click', closeLibraryDialog);
  if (dialog) {
    dialog.addEventListener('click', function (e) {
      if (e.target === dialog) closeLibraryDialog();
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && openLibraryCategory) closeLibraryDialog();
  });
}

function getAiAuthHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  try {
    const t = window.Api && Api.getAuthToken ? Api.getAuthToken() : (sessionStorage.getItem('zhijiansu_user_token') || '');
    if (t) headers.Authorization = 'Bearer ' + t;
  } catch (e) {}
  return headers;
}

function setAiImageNotice(msg) {
  const empty = document.getElementById('ai-image-preview-empty');
  if (!empty) return;
  empty.innerHTML = '<i data-lucide="image"></i><span></span>';
  const span = empty.querySelector('span');
  if (span) span.textContent = msg || '上传本地图片或现场拍照后在此预览';
  refreshLucide();
}

function setAiModelNotice(msg) {
  const empty = document.getElementById('ai-model-preview-empty');
  if (!empty) return;
  empty.innerHTML = '<i data-lucide="box"></i><span></span>';
  const span = empty.querySelector('span');
  if (span) span.textContent = msg || '点击「图片转模型」后在此预览';
  refreshLucide();
}

function resetAiModelPreview() {
  const img = document.getElementById('ai-model-preview-img');
  const empty = document.getElementById('ai-model-preview-empty');
  const loading = document.getElementById('ai-model-loading');
  const badge = document.getElementById('ai-model-badge');
  if (img) { img.removeAttribute('src'); img.hidden = true; }
  if (empty) empty.hidden = false;
  if (loading) loading.hidden = true;
  if (badge) badge.hidden = true;
  const importBtn = document.getElementById('btn-ai-import-board');
  if (importBtn) importBtn.disabled = true;
  setAiModelNotice('点击「图片转模型」后在此预览');
}

function stopAiCamera() {
  if (aiImageStream) {
    aiImageStream.getTracks().forEach(function (track) { track.stop(); });
    aiImageStream = null;
  }
  if (aiImageCameraVideo) aiImageCameraVideo.srcObject = null;
  if (aiImageCamera) aiImageCamera.hidden = true;
}

function readAndCompressImageFile(file) {
  return new Promise(function (resolve, reject) {
    if (!file) return reject(new Error('未选择图片'));
    if (!/^image\/(png|jpeg|webp)$/i.test(file.type || '')) {
      return reject(new Error('仅支持 png / jpg / webp 图片'));
    }
    const reader = new FileReader();
    reader.onerror = function () { reject(new Error('读取图片失败')); };
    reader.onload = function () {
      const src = String(reader.result || '');
      const img = new Image();
      img.onerror = function () { resolve(src); };
      img.onload = function () {
        try {
          const maxEdge = 1280;
          const scale = Math.min(1, maxEdge / Math.max(img.width, img.height, 1));
          const w = Math.max(1, Math.round(img.width * scale));
          const h = Math.max(1, Math.round(img.height * scale));
          const c = document.createElement('canvas');
          c.width = w;
          c.height = h;
          const ctx = c.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, w, h);
          ctx.drawImage(img, 0, 0, w, h);
          const out = c.toDataURL('image/jpeg', 0.9);
          resolve(out.length < src.length || src.length > 8 * 1024 * 1024 ? out : src);
        } catch (e) {
          resolve(src);
        }
      };
      img.src = src;
    };
    reader.readAsDataURL(file);
  });
}

function setAiImageData(dataUrl, label) {
  aiImageDataUrl = dataUrl;
  aiImageSourceName = String(label || '').replace(/\.[^.]+$/, '').slice(0, 40) || 'AI图生花饽饽';
  aiGenerated = null;
  const img = document.getElementById('ai-image-preview-img');
  const empty = document.getElementById('ai-image-preview-empty');
  if (img) { img.src = dataUrl; img.hidden = false; }
  if (empty) empty.hidden = true;
  resetAiModelPreview();
  const genBtn = document.getElementById('btn-ai-generate-model');
  if (genBtn) genBtn.disabled = false;
  setStatus('图片已就绪，点击「图片转模型」生成 3D 模型');
}

async function startAiCamera() {
  if (aiImageStream) { stopAiCamera(); return; }
  if (!window.ZJS || !ZJS.Camera) {
    setStatus('摄像头组件未加载');
    setAiImageNotice('摄像头组件未加载');
    return;
  }
  try {
    const stream = await ZJS.Camera.requestVideoStream({ preferEnvironment: true });
    aiImageStream = stream;
    if (aiImageCameraVideo) {
      aiImageCameraVideo.srcObject = stream;
      await aiImageCameraVideo.play().catch(function () {});
    }
    if (aiImageCamera) aiImageCamera.hidden = false;
    setStatus('摄像头已打开，请对准花饽饽拍照');
  } catch (e) {
    const msg = ZJS.Camera.friendlyCameraError ? ZJS.Camera.friendlyCameraError(e) : (e.message || '无法打开摄像头');
    setStatus(msg);
    setAiImageNotice(msg);
  }
}

function captureAiPhoto() {
  if (!aiImageStream || !aiImageCameraVideo || !aiImageCameraVideo.videoWidth) {
    setStatus('摄像头尚未就绪，请稍候');
    return;
  }
  const v = aiImageCameraVideo;
  const maxEdge = 1280;
  const scale = Math.min(1, maxEdge / Math.max(v.videoWidth, v.videoHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(v.videoWidth * scale);
  c.height = Math.round(v.videoHeight * scale);
  c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
  const dataUrl = c.toDataURL('image/jpeg', 0.9);
  stopAiCamera();
  setAiImageData(dataUrl, '现场拍摄花饽饽');
}

function openAiImageDialog() {
  aiImageDataUrl = '';
  aiImageSourceName = '';
  aiGenerated = null;
  aiImageBusy = false;
  stopAiCamera();
  const img = document.getElementById('ai-image-preview-img');
  if (img) { img.removeAttribute('src'); img.hidden = true; }
  const empty = document.getElementById('ai-image-preview-empty');
  if (empty) empty.hidden = false;
  setAiImageNotice('上传本地图片或现场拍照后在此预览');
  resetAiModelPreview();
  const genBtn = document.getElementById('btn-ai-generate-model');
  if (genBtn) genBtn.disabled = true;
  if (aiImageDialog) {
    aiImageDialog.classList.add('is-open');
    aiImageDialog.setAttribute('aria-hidden', 'false');
  }
  refreshLucide();
  loadAiHistory();
}

function closeAiImageDialog() {
  stopAiCamera();
  aiImageBusy = false;
  const genBtn = document.getElementById('btn-ai-generate-model');
  if (genBtn) genBtn.disabled = !aiImageDataUrl;
  const loading = document.getElementById('ai-model-loading');
  if (loading) loading.hidden = true;
  if (aiImageDialog) {
    aiImageDialog.classList.remove('is-open');
    aiImageDialog.setAttribute('aria-hidden', 'true');
  }
}

async function generateAiModel() {
  if (!aiImageDataUrl || aiImageBusy) return;
  const base = apiBase();
  if (!base) { setStatus('未连接后端服务'); return; }
  aiImageBusy = true;
  const genBtn = document.getElementById('btn-ai-generate-model');
  const importBtn = document.getElementById('btn-ai-import-board');
  const loading = document.getElementById('ai-model-loading');
  const loadingText = document.getElementById('ai-model-loading-text');
  const empty = document.getElementById('ai-model-preview-empty');
  const modelImg = document.getElementById('ai-model-preview-img');
  if (genBtn) genBtn.disabled = true;
  if (importBtn) importBtn.disabled = true;
  if (modelImg) modelImg.hidden = true;
  if (empty) empty.hidden = true;
  if (loading) loading.hidden = false;
  if (loadingText) loadingText.textContent = '正在生成 3D 模型…';
  try {
    const res = await fetch(base + '/api/image-to-model/generate', {
      method: 'POST',
      headers: getAiAuthHeaders(),
      body: JSON.stringify({ image: aiImageDataUrl, name: aiImageSourceName || 'AI图生花饽饽' })
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
    if (!res || !res.ok || !res.data || !res.data.glbUrl) {
      throw new Error((res && res.message) || '模型生成失败，请重试');
    }
    aiGenerated = res.data;
    const badge = document.getElementById('ai-model-badge');
    if (badge) {
      badge.hidden = false;
      badge.textContent = aiGenerated.isPlaceholder ? '演示占位模型' : '模型已生成';
      badge.classList.toggle('is-placeholder', !!aiGenerated.isPlaceholder);
    }
    if (loadingText) loadingText.textContent = '正在渲染模型预览…';
    const thumb = await renderGlbThumbnailDataUrl(aiGenerated.glbUrl, 512);
    if (thumb && modelImg) {
      modelImg.src = thumb;
      modelImg.hidden = false;
      if (loading) loading.hidden = true;
    } else {
      if (loading) loading.hidden = true;
      if (empty) empty.hidden = false;
      setAiModelNotice('模型已生成，点「导入到案板」查看');
    }
    if (importBtn) importBtn.disabled = false;
    setStatus('模型已生成，点击「导入到案板」放到工作台');
    loadAiHistory();
  } catch (e) {
    console.warn('[studio] 图片转模型失败', e);
    if (loading) loading.hidden = true;
    if (empty) empty.hidden = false;
    setAiModelNotice((e && e.message) || '模型生成失败，请重试');
    setStatus('图片转模型失败：' + ((e && e.message) || '请稍后重试'));
  } finally {
    aiImageBusy = false;
    if (genBtn) genBtn.disabled = !aiImageDataUrl;
  }
}

async function importAiModelToBoard(source) {
  const target = source || aiGenerated;
  if (!target || aiImageBusy) return;
  const base = apiBase();
  aiImageBusy = true;
  const importBtn = document.getElementById('btn-ai-import-board');
  const labelEl = importBtn && importBtn.querySelector('span');
  if (labelEl) labelEl.textContent = '正在导入…';
  if (importBtn) importBtn.disabled = true;
  try {
    let entry = {
      id: target.id,
      name: target.name || 'AI图生花饽饽',
      desc: '',
      enabled: true,
      type: 'glb',
      glbUrl: target.glbUrl,
      thumbnail: target.sourceImageUrl || ''
    };
    if (base) {
      const cat = MODEL_CATEGORIES.find(function (c) { return String(c.name || '').trim() === AI_IMAGE_CATEGORY_NAME; });
      const res = await fetch(base + '/api/image-to-model/import', {
        method: 'POST',
        headers: getAiAuthHeaders(),
        body: JSON.stringify(Object.assign({}, target, { categoryId: cat ? cat.id : '' }))
      }).then(function (r) { return r.json().catch(function () { return {}; }); });
      if (res && res.ok && res.data && res.data.glbUrl) {
        entry = {
          id: res.data.id,
          name: res.data.name,
          desc: res.data.desc || '',
          enabled: true,
          type: 'glb',
          glbUrl: res.data.glbUrl,
          thumbnail: res.data.thumbnail || ''
        };
        if (res.data.savedToLibrary) {
          mergeLibraryModels([entry]);
          refreshModelLibrary();
        }
      } else {
        console.warn('[studio] 生成模型入库跳过，直接导入案板', res);
      }
    }
    closeAiImageDialog();
    await addStudioModel(entry);
    avatarGesture('nod');
    if (humanPhase !== 'idle' && humanSpeechEl && !humanSpeechEl.hidden) {
      humanSpeechEl.textContent = '「' + entry.name + '」已放到案板上。需要点评时选「点评数字版花饽饽」。';
    }
    if (isSheetLayout()) closeStudioSheet();
  } catch (e) {
    console.warn('[studio] 导入到案板失败', e);
    setStatus('导入失败：' + ((e && e.message) || '请重试'));
  } finally {
    aiImageBusy = false;
    if (labelEl) labelEl.textContent = '导入到案板';
    if (importBtn) importBtn.disabled = !aiGenerated;
  }
}

function formatAiHistoryTime(ms) {
  const d = new Date(Number(ms) || 0);
  if (isNaN(d.getTime())) return '';
  const pad = function (n) { return String(n).padStart(2, '0'); };
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()) + ' ' + pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function setAiHistoryNotice(msg) {
  const empty = document.getElementById('ai-history-empty');
  if (!empty) return;
  const span = empty.querySelector('span');
  if (span) span.textContent = msg || '还没有生成记录，上传图片生成后会自动保存在这里';
  empty.hidden = false;
}

function renderAiHistory() {
  const listEl = document.getElementById('ai-history-list');
  const emptyEl = document.getElementById('ai-history-empty');
  const loadingEl = document.getElementById('ai-history-loading');
  const countEl = document.getElementById('ai-history-count');
  if (!listEl) return;
  if (loadingEl) loadingEl.hidden = !aiHistoryLoading;
  if (countEl) {
    countEl.hidden = aiHistory.length === 0;
    countEl.textContent = aiHistory.length + ' 条';
  }
  listEl.innerHTML = '';
  if (!aiHistory.length) {
    listEl.hidden = true;
    if (emptyEl) emptyEl.hidden = aiHistoryLoading;
    return;
  }
  listEl.hidden = false;
  if (emptyEl) emptyEl.hidden = true;

  aiHistory.forEach(function (item) {
    const card = document.createElement('div');
    card.className = 'studio-ai-history-card' + (aiGenerated && aiGenerated.id === item.id ? ' is-active' : '');
    card.dataset.historyId = item.id;

    const top = document.createElement('div');
    top.className = 'studio-ai-history-card__top';
    if (item.sourceImageUrl) {
      const thumb = document.createElement('img');
      thumb.className = 'studio-ai-history-card__thumb';
      thumb.src = item.sourceImageUrl;
      thumb.alt = '';
      thumb.loading = 'lazy';
      top.appendChild(thumb);
    } else {
      const thumb = document.createElement('div');
      thumb.className = 'studio-ai-history-card__thumb studio-ai-history-card__thumb--empty';
      thumb.innerHTML = '<i data-lucide="box"></i>';
      top.appendChild(thumb);
    }
    const meta = document.createElement('div');
    meta.className = 'studio-ai-history-card__meta';
    const name = document.createElement('p');
    name.className = 'studio-ai-history-card__name';
    name.textContent = item.name || 'AI图生花饽饽';
    name.title = name.textContent;
    const time = document.createElement('p');
    time.className = 'studio-ai-history-card__time';
    time.textContent = formatAiHistoryTime(item.createdAt);
    meta.appendChild(name);
    meta.appendChild(time);
    top.appendChild(meta);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'studio-ai-history-card__del';
    delBtn.title = '删除这条记录';
    delBtn.setAttribute('aria-label', '删除历史记录');
    delBtn.innerHTML = '<i data-lucide="trash-2"></i>';
    delBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      deleteAiHistoryItem(item);
    });
    top.appendChild(delBtn);
    card.appendChild(top);

    const actions = document.createElement('div');
    actions.className = 'studio-ai-history-card__actions';
    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'studio-btn studio-btn--soft';
    loadBtn.innerHTML = '<span>载入预览</span>';
    loadBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      loadAiHistoryModel(item);
    });
    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.className = 'studio-btn studio-btn--primary';
    importBtn.innerHTML = '<span>导入案板</span>';
    importBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      importAiModelToBoard(item);
    });
    actions.appendChild(loadBtn);
    actions.appendChild(importBtn);
    card.appendChild(actions);

    card.addEventListener('click', function () { loadAiHistoryModel(item); });
    listEl.appendChild(card);
  });
  refreshLucide();
}

async function loadAiHistory() {
  const base = apiBase();
  if (!base) {
    aiHistory = [];
    setAiHistoryNotice('未连接后端服务，暂无法查看历史记录');
    renderAiHistory();
    return;
  }
  if (aiHistoryLoading) return;
  aiHistoryLoading = true;
  renderAiHistory();
  try {
    const res = await fetch(base + '/api/image-to-model/history?limit=30', {
      headers: getAiAuthHeaders()
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
    if (!res || !res.ok || !Array.isArray(res.data)) {
      aiHistory = [];
      if (res && res.status === 401) {
        aiHistory = [];
        setAiHistoryNotice('登录后即可查看并再次调用自己生成过的模型');
      } else {
        setAiHistoryNotice((res && res.message) || '历史记录加载失败，请稍后重试');
      }
      return;
    }
    aiHistory = res.data;
    setAiHistoryNotice('还没有生成记录，上传图片生成后会自动保存在这里');
  } catch (e) {
    console.warn('[studio] 加载图生模型历史失败', e);
    setAiHistoryNotice('历史记录加载失败，请稍后重试');
  } finally {
    aiHistoryLoading = false;
    renderAiHistory();
  }
}

async function loadAiHistoryModel(item) {
  if (!item || aiImageBusy) return;
  aiGenerated = item;
  aiImageBusy = true;
  const modelImg = document.getElementById('ai-model-preview-img');
  const empty = document.getElementById('ai-model-preview-empty');
  const loading = document.getElementById('ai-model-loading');
  const loadingText = document.getElementById('ai-model-loading-text');
  const badge = document.getElementById('ai-model-badge');
  const importBtn = document.getElementById('btn-ai-import-board');
  if (modelImg) { modelImg.removeAttribute('src'); modelImg.hidden = true; }
  if (empty) empty.hidden = true;
  if (loading) loading.hidden = false;
  if (loadingText) loadingText.textContent = '正在载入历史模型…';
  if (importBtn) importBtn.disabled = true;
  if (badge) {
    badge.hidden = false;
    badge.textContent = item.isPlaceholder ? '演示占位模型' : '模型已生成';
    badge.classList.toggle('is-placeholder', !!item.isPlaceholder);
  }
  renderAiHistory();
  try {
    const thumb = await renderGlbThumbnailDataUrl(item.glbUrl, 512);
    if (thumb && modelImg) {
      modelImg.src = thumb;
      modelImg.hidden = false;
    } else {
      if (empty) empty.hidden = false;
      setAiModelNotice('历史模型已载入，点「导入到案板」查看');
    }
    setStatus('已载入历史模型「' + (item.name || 'AI图生花饽饽') + '」');
    const preview = document.getElementById('ai-model-preview');
    if (preview && preview.scrollIntoView) preview.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } finally {
    aiImageBusy = false;
    if (loading) loading.hidden = true;
    if (importBtn) importBtn.disabled = !aiGenerated;
  }
}

async function deleteAiHistoryItem(item) {
  const base = apiBase();
  if (!base || aiImageBusy) return;
  try {
    const res = await fetch(base + '/api/image-to-model/history/' + encodeURIComponent(item.id), {
      method: 'DELETE',
      headers: getAiAuthHeaders()
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
    if (!res || !res.ok) {
      setStatus('删除历史记录失败：' + ((res && res.message) || '请重试'));
      return;
    }
    aiHistory = aiHistory.filter(function (h) { return h.id !== item.id; });
    if (aiGenerated && aiGenerated.id === item.id) {
      aiGenerated = null;
      resetAiModelPreview();
    }
    renderAiHistory();
    setStatus('已删除历史记录');
  } catch (e) {
    console.warn('[studio] 删除图生模型历史失败', e);
    setStatus('删除历史记录失败，请重试');
  }
}

function setupAiImageDialog() {
  if (!aiImageDialog) return;
  const closeBtn = document.getElementById('ai-image-dialog-close');
  if (closeBtn) closeBtn.addEventListener('click', closeAiImageDialog);
  aiImageDialog.addEventListener('click', function (e) {
    if (e.target === aiImageDialog) closeAiImageDialog();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && aiImageDialog.classList.contains('is-open')) closeAiImageDialog();
  });
  const uploadBtn = document.getElementById('btn-ai-upload-local');
  if (uploadBtn && aiImageFileInput) {
    uploadBtn.addEventListener('click', function () { aiImageFileInput.click(); });
    aiImageFileInput.addEventListener('change', async function (e) {
      const file = e.target.files && e.target.files[0];
      e.target.value = '';
      if (!file) return;
      try {
        const dataUrl = await readAndCompressImageFile(file);
        setAiImageData(dataUrl, file.name || 'AI图生花饽饽');
      } catch (err) {
        setStatus(err.message || '图片读取失败');
        setAiImageNotice(err.message || '图片读取失败');
      }
    });
  }
  const photoBtn = document.getElementById('btn-ai-take-photo');
  if (photoBtn) photoBtn.addEventListener('click', startAiCamera);
  const cameraCancel = document.getElementById('btn-ai-camera-cancel');
  if (cameraCancel) cameraCancel.addEventListener('click', stopAiCamera);
  const cameraCapture = document.getElementById('btn-ai-camera-capture');
  if (cameraCapture) cameraCapture.addEventListener('click', captureAiPhoto);
  const genBtn = document.getElementById('btn-ai-generate-model');
  if (genBtn) genBtn.addEventListener('click', generateAiModel);
  const importBtn = document.getElementById('btn-ai-import-board');
  if (importBtn) importBtn.addEventListener('click', importAiModelToBoard);
}

/* —— AI 文字生模型弹窗 —— */

function setAiTextModelNotice(msg) {
  const empty = document.getElementById('ai-text-model-preview-empty');
  if (!empty) return;
  empty.innerHTML = '<i data-lucide="box"></i><span></span>';
  const span = empty.querySelector('span');
  if (span) span.textContent = msg || '点击「文字转模型」后在此预览';
  refreshLucide();
}

function resetAiTextModelPreview() {
  const img = document.getElementById('ai-text-model-preview-img');
  const empty = document.getElementById('ai-text-model-preview-empty');
  const loading = document.getElementById('ai-text-model-loading');
  const badge = document.getElementById('ai-text-model-badge');
  if (img) { img.removeAttribute('src'); img.hidden = true; }
  if (empty) empty.hidden = false;
  if (loading) loading.hidden = true;
  if (badge) badge.hidden = true;
  const importBtn = document.getElementById('btn-ai-text-import-board');
  if (importBtn) importBtn.disabled = true;
  setAiTextModelNotice('点击「文字转模型」后在此预览');
}

function updateAiTextPromptState() {
  const prompt = aiTextPromptInput ? String(aiTextPromptInput.value || '').trim() : '';
  const countEl = document.getElementById('ai-text-prompt-count');
  if (countEl) countEl.textContent = prompt.length + '/500';
  const genBtn = document.getElementById('btn-ai-text-generate');
  if (genBtn) genBtn.disabled = !prompt || aiTextBusy;
}

function openAiTextDialog() {
  aiTextGenerated = null;
  aiTextBusy = false;
  resetAiTextModelPreview();
  if (aiTextPromptInput) aiTextPromptInput.value = '';
  updateAiTextPromptState();
  if (aiTextDialog) {
    aiTextDialog.classList.add('is-open');
    aiTextDialog.setAttribute('aria-hidden', 'false');
  }
  refreshLucide();
  loadAiTextHistory();
}

function closeAiTextDialog() {
  aiTextBusy = false;
  const loading = document.getElementById('ai-text-model-loading');
  if (loading) loading.hidden = true;
  if (aiTextDialog) {
    aiTextDialog.classList.remove('is-open');
    aiTextDialog.setAttribute('aria-hidden', 'true');
  }
  updateAiTextPromptState();
}

async function generateAiTextModel() {
  const prompt = aiTextPromptInput ? String(aiTextPromptInput.value || '').trim() : '';
  if (!prompt || aiTextBusy) return;
  const base = apiBase();
  if (!base) { setStatus('未连接后端服务'); return; }
  aiTextBusy = true;
  const genBtn = document.getElementById('btn-ai-text-generate');
  const importBtn = document.getElementById('btn-ai-text-import-board');
  const loading = document.getElementById('ai-text-model-loading');
  const loadingText = document.getElementById('ai-text-model-loading-text');
  const empty = document.getElementById('ai-text-model-preview-empty');
  const modelImg = document.getElementById('ai-text-model-preview-img');
  if (genBtn) genBtn.disabled = true;
  if (importBtn) importBtn.disabled = true;
  if (modelImg) modelImg.hidden = true;
  if (empty) empty.hidden = true;
  if (loading) loading.hidden = false;
  if (loadingText) loadingText.textContent = '正在生成 3D 模型…';
  try {
    const res = await fetch(base + '/api/text-to-model/generate', {
      method: 'POST',
      headers: getAiAuthHeaders(),
      body: JSON.stringify({ prompt: prompt })
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
    if (!res || !res.ok || !res.data || !res.data.glbUrl) {
      throw new Error((res && res.message) || '模型生成失败，请重试');
    }
    aiTextGenerated = res.data;
    const badge = document.getElementById('ai-text-model-badge');
    if (badge) {
      badge.hidden = false;
      badge.textContent = aiTextGenerated.isPlaceholder ? '演示占位模型' : '模型已生成';
      badge.classList.toggle('is-placeholder', !!aiTextGenerated.isPlaceholder);
    }
    if (loadingText) loadingText.textContent = '正在渲染模型预览…';
    const thumb = await renderGlbThumbnailDataUrl(aiTextGenerated.glbUrl, 512);
    if (thumb && modelImg) {
      modelImg.src = thumb;
      modelImg.hidden = false;
      if (loading) loading.hidden = true;
    } else {
      if (loading) loading.hidden = true;
      if (empty) empty.hidden = false;
      setAiTextModelNotice('模型已生成，点「导入到案板」查看');
    }
    if (importBtn) importBtn.disabled = false;
    setStatus('模型已生成，点击「导入到案板」放到工作台');
    loadAiTextHistory();
  } catch (e) {
    console.warn('[studio] 文字转模型失败', e);
    if (loading) loading.hidden = true;
    if (empty) empty.hidden = false;
    setAiTextModelNotice((e && e.message) || '模型生成失败，请重试');
    setStatus('文字转模型失败：' + ((e && e.message) || '请稍后重试'));
  } finally {
    aiTextBusy = false;
    updateAiTextPromptState();
  }
}

async function importAiTextModelToBoard(source) {
  const target = source || aiTextGenerated;
  if (!target || aiTextBusy) return;
  const base = apiBase();
  aiTextBusy = true;
  const importBtn = document.getElementById('btn-ai-text-import-board');
  const labelEl = importBtn && importBtn.querySelector('span');
  if (labelEl) labelEl.textContent = '正在导入…';
  if (importBtn) importBtn.disabled = true;
  try {
    let entry = {
      id: target.id,
      name: target.name || 'AI文生花饽饽',
      desc: '',
      enabled: true,
      type: 'glb',
      glbUrl: target.glbUrl,
      thumbnail: ''
    };
    if (base) {
      const cat = MODEL_CATEGORIES.find(function (c) { return isAiTextCategoryName(c.name); });
      const res = await fetch(base + '/api/text-to-model/import', {
        method: 'POST',
        headers: getAiAuthHeaders(),
        body: JSON.stringify(Object.assign({}, target, { categoryId: cat ? cat.id : '' }))
      }).then(function (r) { return r.json().catch(function () { return {}; }); });
      if (res && res.ok && res.data && res.data.glbUrl) {
        entry = {
          id: res.data.id,
          name: res.data.name,
          desc: res.data.desc || '',
          enabled: true,
          type: 'glb',
          glbUrl: res.data.glbUrl,
          thumbnail: res.data.thumbnail || ''
        };
        if (res.data.savedToLibrary) {
          mergeLibraryModels([entry]);
          refreshModelLibrary();
        }
      } else {
        console.warn('[studio] 文字生成模型入库跳过，直接导入案板', res);
      }
    }
    closeAiTextDialog();
    await addStudioModel(entry);
    avatarGesture('nod');
    if (humanPhase !== 'idle' && humanSpeechEl && !humanSpeechEl.hidden) {
      humanSpeechEl.textContent = '「' + entry.name + '」已放到案板上。需要点评时选「点评数字版花饽饽」。';
    }
    if (isSheetLayout()) closeStudioSheet();
  } catch (e) {
    console.warn('[studio] 导入到案板失败', e);
    setStatus('导入失败：' + ((e && e.message) || '请重试'));
  } finally {
    aiTextBusy = false;
    if (labelEl) labelEl.textContent = '导入到案板';
    if (importBtn) importBtn.disabled = !aiTextGenerated;
    updateAiTextPromptState();
  }
}

function setAiTextHistoryNotice(msg) {
  const empty = document.getElementById('ai-text-history-empty');
  if (!empty) return;
  const span = empty.querySelector('span');
  if (span) span.textContent = msg || '还没有生成记录，输入文字生成后会自动保存在这里';
  empty.hidden = false;
}

function renderAiTextHistory() {
  const listEl = document.getElementById('ai-text-history-list');
  const emptyEl = document.getElementById('ai-text-history-empty');
  const loadingEl = document.getElementById('ai-text-history-loading');
  const countEl = document.getElementById('ai-text-history-count');
  if (!listEl) return;
  if (loadingEl) loadingEl.hidden = !aiTextHistoryLoading;
  if (countEl) {
    countEl.hidden = aiTextHistory.length === 0;
    countEl.textContent = aiTextHistory.length + ' 条';
  }
  listEl.innerHTML = '';
  if (!aiTextHistory.length) {
    listEl.hidden = true;
    if (emptyEl) emptyEl.hidden = aiTextHistoryLoading;
    return;
  }
  listEl.hidden = false;
  if (emptyEl) emptyEl.hidden = true;

  aiTextHistory.forEach(function (item) {
    const card = document.createElement('div');
    card.className = 'studio-ai-history-card' + (aiTextGenerated && aiTextGenerated.id === item.id ? ' is-active' : '');
    card.dataset.historyId = item.id;

    const top = document.createElement('div');
    top.className = 'studio-ai-history-card__top';
    if (item.previewUrl) {
      const thumb = document.createElement('img');
      thumb.className = 'studio-ai-history-card__thumb';
      thumb.src = item.previewUrl;
      thumb.alt = '';
      thumb.loading = 'lazy';
      top.appendChild(thumb);
    } else {
      const thumb = document.createElement('div');
      thumb.className = 'studio-ai-history-card__thumb studio-ai-history-card__thumb--empty';
      thumb.innerHTML = '<i data-lucide="type"></i>';
      top.appendChild(thumb);
    }

    const meta = document.createElement('div');
    meta.className = 'studio-ai-history-card__meta';
    const promptEl = document.createElement('p');
    promptEl.className = 'studio-ai-history-card__prompt';
    promptEl.textContent = item.prompt || item.name || 'AI文生花饽饽';
    promptEl.title = promptEl.textContent;
    const time = document.createElement('p');
    time.className = 'studio-ai-history-card__time';
    time.textContent = formatAiHistoryTime(item.createdAt);
    meta.appendChild(promptEl);
    meta.appendChild(time);
    top.appendChild(meta);

    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'studio-ai-history-card__del';
    delBtn.title = '删除这条记录';
    delBtn.setAttribute('aria-label', '删除历史记录');
    delBtn.innerHTML = '<i data-lucide="trash-2"></i>';
    delBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      deleteAiTextHistoryItem(item);
    });
    top.appendChild(delBtn);
    card.appendChild(top);

    const actions = document.createElement('div');
    actions.className = 'studio-ai-history-card__actions';
    const loadBtn = document.createElement('button');
    loadBtn.type = 'button';
    loadBtn.className = 'studio-btn studio-btn--soft';
    loadBtn.innerHTML = '<span>载入预览</span>';
    loadBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      loadAiTextHistoryModel(item);
    });
    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.className = 'studio-btn studio-btn--primary';
    importBtn.innerHTML = '<span>导入案板</span>';
    importBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      importAiTextModelToBoard(item);
    });
    actions.appendChild(loadBtn);
    actions.appendChild(importBtn);
    card.appendChild(actions);

    card.addEventListener('click', function () { loadAiTextHistoryModel(item); });
    listEl.appendChild(card);
  });
  refreshLucide();
}

async function loadAiTextHistory() {
  const base = apiBase();
  if (!base) {
    aiTextHistory = [];
    setAiTextHistoryNotice('未连接后端服务，暂无法查看历史记录');
    renderAiTextHistory();
    return;
  }
  if (aiTextHistoryLoading) return;
  aiTextHistoryLoading = true;
  renderAiTextHistory();
  try {
    const res = await fetch(base + '/api/text-to-model/history?limit=30', {
      headers: getAiAuthHeaders()
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
    if (!res || !res.ok || !Array.isArray(res.data)) {
      aiTextHistory = [];
      if (res && res.status === 401) {
        setAiTextHistoryNotice('登录后即可查看并再次调用自己生成过的模型');
      } else {
        setAiTextHistoryNotice((res && res.message) || '历史记录加载失败，请稍后重试');
      }
      return;
    }
    aiTextHistory = res.data;
    setAiTextHistoryNotice('还没有生成记录，输入文字生成后会自动保存在这里');
  } catch (e) {
    console.warn('[studio] 加载文生模型历史失败', e);
    setAiTextHistoryNotice('历史记录加载失败，请稍后重试');
  } finally {
    aiTextHistoryLoading = false;
    renderAiTextHistory();
  }
}

async function loadAiTextHistoryModel(item) {
  if (!item || aiTextBusy) return;
  aiTextGenerated = item;
  aiTextBusy = true;
  const modelImg = document.getElementById('ai-text-model-preview-img');
  const empty = document.getElementById('ai-text-model-preview-empty');
  const loading = document.getElementById('ai-text-model-loading');
  const loadingText = document.getElementById('ai-text-model-loading-text');
  const badge = document.getElementById('ai-text-model-badge');
  const importBtn = document.getElementById('btn-ai-text-import-board');
  if (modelImg) { modelImg.removeAttribute('src'); modelImg.hidden = true; }
  if (empty) empty.hidden = true;
  if (loading) loading.hidden = false;
  if (loadingText) loadingText.textContent = '正在载入历史模型…';
  if (importBtn) importBtn.disabled = true;
  if (badge) {
    badge.hidden = false;
    badge.textContent = item.isPlaceholder ? '演示占位模型' : '模型已生成';
    badge.classList.toggle('is-placeholder', !!item.isPlaceholder);
  }
  renderAiTextHistory();
  try {
    const thumb = await renderGlbThumbnailDataUrl(item.glbUrl, 512);
    if (thumb && modelImg) {
      modelImg.src = thumb;
      modelImg.hidden = false;
    } else {
      if (empty) empty.hidden = false;
      setAiTextModelNotice('历史模型已载入，点「导入到案板」查看');
    }
    setStatus('已载入历史模型「' + (item.name || 'AI文生花饽饽') + '」');
    const preview = document.getElementById('ai-text-model-preview');
    if (preview && preview.scrollIntoView) preview.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  } finally {
    aiTextBusy = false;
    if (loading) loading.hidden = true;
    if (importBtn) importBtn.disabled = !aiTextGenerated;
    updateAiTextPromptState();
  }
}

async function deleteAiTextHistoryItem(item) {
  const base = apiBase();
  if (!base || aiTextBusy) return;
  try {
    const res = await fetch(base + '/api/text-to-model/history/' + encodeURIComponent(item.id), {
      method: 'DELETE',
      headers: getAiAuthHeaders()
    }).then(function (r) { return r.json().catch(function () { return {}; }); });
    if (!res || !res.ok) {
      setStatus('删除历史记录失败：' + ((res && res.message) || '请重试'));
      return;
    }
    aiTextHistory = aiTextHistory.filter(function (h) { return h.id !== item.id; });
    if (aiTextGenerated && aiTextGenerated.id === item.id) {
      aiTextGenerated = null;
      resetAiTextModelPreview();
    }
    renderAiTextHistory();
    setStatus('已删除历史记录');
  } catch (e) {
    console.warn('[studio] 删除文生模型历史失败', e);
    setStatus('删除历史记录失败，请重试');
  }
}

function setupAiTextDialog() {
  if (!aiTextDialog) return;
  const closeBtn = document.getElementById('ai-text-dialog-close');
  if (closeBtn) closeBtn.addEventListener('click', closeAiTextDialog);
  aiTextDialog.addEventListener('click', function (e) {
    if (e.target === aiTextDialog) closeAiTextDialog();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && aiTextDialog.classList.contains('is-open')) closeAiTextDialog();
  });
  if (aiTextPromptInput) {
    aiTextPromptInput.addEventListener('input', updateAiTextPromptState);
    aiTextPromptInput.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        generateAiTextModel();
      }
    });
  }
  const genBtn = document.getElementById('btn-ai-text-generate');
  if (genBtn) genBtn.addEventListener('click', generateAiTextModel);
  const importBtn = document.getElementById('btn-ai-text-import-board');
  if (importBtn) importBtn.addEventListener('click', importAiTextModelToBoard);
}

function createColorGroupElement(group) {
  const section = document.createElement('div');
  section.className = 'studio-color-group';
  section.dataset.colorGroup = group.id;
  const title = document.createElement('p');
  title.className = 'studio-color-group__title';
  title.textContent = group.title;
  const desc = document.createElement('p');
  desc.className = 'studio-color-group__desc';
  desc.textContent = group.desc;
  section.appendChild(title);
  section.appendChild(desc);
  const row = document.createElement('div');
  row.className = 'studio-color-row';
  group.shades.forEach((shade) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.dataset.color = shade.key;
    btn.title = shade.ingredient;
    const darkText = shade.key === 'eggYolk' || shade.key === 'spinachLight' || shade.key === 'peaLight';
    btn.className =
      'studio-color-swatch ' + (darkText ? 'studio-color-swatch--dark-text' : 'studio-color-swatch--light-text');
    btn.style.backgroundColor = shade.css;
    btn.innerHTML =
      '<span>' + shade.label + '</span><span>' + shade.ingredient + '</span>';
    btn.addEventListener('click', () => applyColor(shade.key));
    row.appendChild(btn);
  });
  section.appendChild(row);
  return section;
}

function buildColorPalette() {
  const palette = document.getElementById('color-palette');
  if (!palette) return;
  palette.innerHTML = '';
  COLOR_GROUPS.forEach((group) => {
    palette.appendChild(createColorGroupElement(group));
  });
  applyColor('eggYolk');
}

function positionExportMenu() {
  const btn = document.getElementById('btn-export-toggle');
  if (!btn || !exportMenu) return;
  const rect = btn.getBoundingClientRect();
  exportMenu.style.top = rect.bottom + 6 + 'px';
  exportMenu.style.right = Math.max(8, window.innerWidth - rect.right) + 'px';
  exportMenu.style.left = 'auto';
}

function downloadBlob(blob, filename) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

function exportGLB() {
  const exporter = new GLTFExporter();
  exporter.parse(
    doughGroup,
    (result) => {
      const blob = result instanceof ArrayBuffer
        ? new Blob([result], { type: 'application/octet-stream' })
        : new Blob([JSON.stringify(result)], { type: 'application/json' });
      downloadBlob(blob, 'zhijiansu-dough.glb');
      setStatus('已导出 GLB');
    },
    (err) => {
      console.error(err);
      setStatus('GLB 导出失败');
    },
    { binary: true }
  );
}

function exportSTL() {
  const str = new STLExporter().parse(doughGroup);
  downloadBlob(new Blob([str], { type: 'text/plain' }), 'zhijiansu-dough.stl');
  setStatus('已导出 STL（可直接用于 3D 打印切片）');
}

function exportOBJ() {
  const str = new OBJExporter().parse(doughGroup);
  downloadBlob(new Blob([str], { type: 'text/plain' }), 'zhijiansu-dough.obj');
  setStatus('已导出 OBJ');
}

async function submitPrintOrder() {
  if (typeof Api === 'undefined' || !Api.isLoggedIn || !Api.isLoggedIn()) {
    alert('请先登录后再提交打印申请');
    return;
  }
  var base = (window.ZJS && ZJS.API_BASE ? ZJS.API_BASE.replace(/\/$/, '') : '');
  var token = '';
  try { token = (window.Api && Api.getAuthToken && Api.getAuthToken()) || sessionStorage.getItem('zhijiansu_user_token') || ''; } catch (e) {}

  // 打印完成后按「我的」页面填写的收货地址寄出，这里先确认地址是否已填
  var addr = null;
  try {
    var addrRes = await fetch(base + '/api/addresses/mine', {
      headers: token ? { Authorization: 'Bearer ' + token } : {}
    }).then(function (r) { return r.json(); });
    addr = (addrRes && addrRes.data && addrRes.data.address) || null;
  } catch (e) {
    console.warn('[studio] 读取收货地址失败', e);
  }
  if (!addr || !addr.address) {
    if (confirm('提交打印申请前需要先填写收货地址。\n\n点击「确定」前往「我的」页面填写。')) {
      window.location.href = 'profile.html?id=me';
    }
    return;
  }

  var contact = window.prompt('请留下联系方式（手机/微信），我们收到后联系你确认打印：', addr.phone || '');
  if (contact == null) return;
  contact = String(contact).trim();
  if (!contact) { alert('联系方式不能为空'); return; }
  var note = window.prompt('备注（可选，如尺寸/颜色/数量）：', '') || '';
  var snapshot = typeof getStudioSnapshot === 'function' ? getStudioSnapshot() : null;
  if (!snapshot || !snapshot.instances || !snapshot.instances.length) {
    alert('案板上还没有模型，先从模型库添加花饽饽再申请打印');
    return;
  }
  try {
    setStatus('正在提交实体打印申请…');
    var res = await fetch(base + '/api/print-orders', {
      method: 'POST',
      headers: Object.assign({ 'Content-Type': 'application/json' }, token ? { Authorization: 'Bearer ' + token } : {}),
      body: JSON.stringify({
        workId: (typeof lastSavedWorkId !== 'undefined' ? lastSavedWorkId : '') || '',
        contact: contact,
        note: note,
        snapshot: snapshot
      })
    }).then(function (r) { return r.json(); });
    if (!res || !res.ok) {
      if (res && res.code === 'ADDRESS_REQUIRED') {
        if (confirm((res.message || '请先填写收货地址') + '\n\n点击「确定」前往「我的」页面填写。')) {
          window.location.href = 'profile.html?id=me';
        }
        setStatus('打印申请未提交：缺少收货地址');
        return;
      }
      throw new Error((res && res.message) || '提交失败');
    }
    setStatus('打印申请已提交，我们会尽快联系你');
    var addrLine = [res.data && res.data.ship ? res.data.ship.name : '', addr.phone, addr.address].filter(Boolean).join(' ');
    alert('打印申请已提交！\n\n收货地址：' + addrLine + '\n三维模型已一并提交，工作人员可据此直接打印。');
  } catch (e) {
    console.warn('[studio] 打印申请失败', e);
    setStatus('打印申请提交失败');
    alert('提交失败：' + (e.message || '请重试'));
  }
}

function setBoardVisible(visible) {
  if (board) board.visible = visible;
  if (boardEdge) boardEdge.visible = visible;
  const label = document.getElementById('studio-board-label');
  if (label) label.style.display = visible ? '' : 'none';
}

function setARControls(on) {
  if (!controls) return;
  if (on) {
    savedControlsState = {
      maxPolarAngle: controls.maxPolarAngle,
      minPolarAngle: controls.minPolarAngle,
      enablePan: controls.enablePan,
      enableZoom: controls.enableZoom,
      enableRotate: controls.enableRotate
    };
    controls.enableRotate = true;
    controls.enablePan = false;
    controls.enableZoom = true;
    controls.maxPolarAngle = Math.PI;
    controls.minPolarAngle = 0;
  } else if (savedControlsState) {
    controls.maxPolarAngle = savedControlsState.maxPolarAngle;
    controls.minPolarAngle = savedControlsState.minPolarAngle;
    controls.enablePan = savedControlsState.enablePan;
    controls.enableZoom = savedControlsState.enableZoom;
    controls.enableRotate = savedControlsState.enableRotate;
    savedControlsState = null;
  }
}

function setARHintCard(on) {
  const hintCard = document.querySelector('.studio-hint-card');
  if (!hintCard) return;
  if (on) {
    if (!savedHintCardHtml) savedHintCardHtml = hintCard.innerHTML;
    hintCard.innerHTML =
      '<button type="button" class="studio-hint-card__title" aria-expanded="true">' +
      '<i data-lucide="rotate-3d"></i><span>AR 查看</span>' +
      '<span class="studio-hint-card__toggle-label" aria-hidden="true"></span>' +
      '<i data-lucide="chevron-up" class="studio-hint-card__chevron" aria-hidden="true"></i>' +
      '</button>' +
      '<div id="studio-brief" class="studio-brief" hidden>' +
      '<p class="studio-brief__head"><i data-lucide="clipboard-list"></i><span>本次创作需求</span></p>' +
      '<p class="studio-brief__text" id="studio-brief-text"></p>' +
      '</div>' +
      '<div class="studio-hint-card__body">' +
      '<p class="studio-hint-card__text">空白处拖拽旋转 · 长按模型平移 · 双指或按钮缩放</p>' +
      '<p class="studio-hint-card__muted">摆好角度后点击「保存截图」</p>' +
      '</div>';
    refreshLucide();
  } else if (savedHintCardHtml) {
    hintCard.innerHTML = savedHintCardHtml;
    savedHintCardHtml = null;
    refreshLucide();
  }
  syncHintToggleAria();
  renderStudioBrief();
}

function setARModelOnly(on) {
  setBoardVisible(!on);
  if (!doughGroup) return;
  if (on) {
    savedDoughY = doughGroup.position.y;
    doughGroup.position.y = Math.max(0.5, savedDoughY - 0.38);
  } else {
    doughGroup.position.y = savedDoughY;
  }
  loadedModels.forEach((rec) => {
    rec.mesh.traverse((c) => {
      if (c.isMesh) c.castShadow = !on;
    });
  });
}

function getStudioSnapshot() {
  return {
    color: currentColor,
    scale: { x: 1, y: 1, z: 1 },
    position: { x: 0, y: WORKBENCH_TOP_Y, z: 0 },
    model: 'round',
    instances: loadedModels.map((rec) => ({
      modelId: rec.modelId,
      color: rec.color,
      offset: {
        x: rec.wrapper.position.x,
        y: rec.wrapper.position.y,
        z: rec.wrapper.position.z
      },
      scale: {
        x: rec.wrapper.scale.x,
        y: rec.wrapper.scale.y,
        z: rec.wrapper.scale.z
      },
      rotation: {
        x: rec.wrapper.rotation.x,
        y: rec.wrapper.rotation.y,
        z: rec.wrapper.rotation.z
      }
    }))
  };
}

const LEGACY_COLOR_KEYS = {
  red: 'beetDark',
  yellow: 'eggYolk',
  blue: 'peaDark',
  green: 'spinachDark',
  greenLight: 'spinachLight',
  greenDark: 'spinachDark'
};

function colorKeyFromHex(hex) {
  const n = typeof hex === 'number' ? hex : parseInt(String(hex).replace('#', ''), 16);
  for (const [key, val] of Object.entries(COLORS)) {
    if (val === n) return key;
  }
  return 'eggYolk';
}

async function applyStudioSnapshot(snapshot) {
  if (!snapshot || !doughGroup) return;
  if (snapshot.color !== undefined) {
    currentColor = snapshot.color;
  }
  const paletteKey = colorKeyFromHex(snapshot.color ?? currentColor);
  document.querySelectorAll('[data-color]').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.color === paletteKey);
  });

  const legacyScale = snapshot.scale
    ? snapshot.scale.x ?? snapshot.scale.y ?? snapshot.scale.z ?? 1
    : 1;
  const legacyPos = snapshot.position || { x: 0, z: 0 };

  doughGroup.scale.setScalar(1);
  doughGroup.position.set(0, WORKBENCH_TOP_Y, 0);
  savedDoughY = WORKBENCH_TOP_Y;

  let result = { restored: 0, missing: [] };
  if (snapshot.instances && snapshot.instances.length) {
    result = await restoreStudioInstances(snapshot.instances, legacyScale);
  } else {
    result = await restoreStudioInstances(
      [
        {
          modelId: snapshot.model || 'round',
          color: snapshot.color ?? currentColor,
          offset: { x: legacyPos.x ?? 0, z: legacyPos.z ?? 0 },
          scale: legacyScale
        }
      ],
      legacyScale
    );
  }
  clampDoughOnWorkbench();
  return result;
}

function getMyProfileUrl() {
  return typeof ZJS !== 'undefined' && ZJS.resolve
    ? ZJS.resolve('profile.html?id=me')
    : 'profile.html?id=me';
}

function goToMyProfile() {
  if (typeof ZJS !== 'undefined' && ZJS.replace) {
    ZJS.replace('profile.html?id=me');
  } else {
    window.location.replace(getMyProfileUrl());
  }
}

/** 编辑恢复前先把远端模型库拉全，避免恢复时按 modelId 找不到库模型 */
async function ensureModelLibraryLoaded() {
  if (!MODEL_CATEGORIES.length) return;
  for (const category of MODEL_CATEGORIES) {
    try {
      await fetchModelsByCategory(category);
    } catch (e) {
      console.warn('[studio] 模型库预加载失败', category && category.name, e);
    }
  }
}

async function loadWorkForEdit(workId) {
  if (!Api || !workId) return;
  const uid = Api.getCurrentUserId();
  const work = await Api.getWork(workId);
  if (!work || work.userId !== uid) {
    alert('无法编辑该作品');
    location.href = getMyProfileUrl();
    return;
  }
  /* 上传的照片作品没有 3D 快照，直接回它的详情页，免得在工作台里被当成空作品重存 */
  if (work.workType === 'photo' || work.tag === '照片作品') {
    location.href = ZJS.workUrl ? ZJS.workUrl(work.id) : 'work.html?id=' + encodeURIComponent(work.id);
    return;
  }
  lastSavedWorkId = work.id;
  currentWorkTitle = work.title || '';
  loadWorkDemands(work.id);
  if (!work.studio) {
    setStatus('正在编辑：「' + work.title + '」（无模型快照，请重新捏制）');
    return;
  }
  setStatus('正在载入模型库…');
  await ensureModelLibraryLoaded();
  const editResult = await applyStudioSnapshot(work.studio);
  reportRestoredModels(work.title, editResult);
}

/** 编辑恢复完成后把"恢复了几个/几个找不回来"告诉用户 */
function reportRestoredModels(title, result) {
  const okCount = result ? result.restored : 0;
  const missing = result && result.missing ? result.missing : [];
  let msg = '正在编辑：「' + title + '」· 保存将更新该作品';
  if (missing.length) {
    const names = missing
      .map(function (m) { return m.name || m.modelId; })
      .filter(function (n) { return !!n; })
      .slice(0, 3)
      .join('、');
    msg += '（已恢复 ' + okCount + ' 个模型，' + missing.length + ' 个找不回来' +
      (names ? '：' + names : '，可能已下架') + '）';
  } else if (okCount) {
    msg += '（已恢复 ' + okCount + ' 个模型）';
  }
  setStatus(msg);
}

function captureWorkThumbnail() {
  if (!renderer || !scene || !camera || !canvas) return '';
  if (arMode) setARModelOnly(true);
  const prevBg = scene.background;
  const size = 720;
  // 贴近拍：按案板上模型的包围盒临时拉近相机只拍模型不拍空案板
  const savedCamPos = camera.position.clone();
  const savedTarget = controls ? controls.target.clone() : null;
  let fitted = false;
  try {
    if (doughGroup && loadedModels.length) {
      const box = new THREE.Box3().setFromObject(doughGroup);
      if (!box.isEmpty()) {
        const sphere = box.getBoundingSphere(new THREE.Sphere());
        const dir = camera.position.clone().sub(controls.target);
        if (dir.lengthSq() > 1e-6 && sphere.radius > 1e-4) {
          dir.normalize();
          const dist =
            (sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.12;
          controls.target.copy(sphere.center);
          camera.position.copy(sphere.center).addScaledVector(dir, dist);
          camera.lookAt(sphere.center);
          fitted = true;
        }
      }
    }
    scene.background = new THREE.Color(0xf3ebe0);
    renderer.setClearColor(0xf3ebe0, 1);
    renderer.render(scene, camera);
    const src = renderer.domElement || canvas;
    const cw = src.width || size;
    const ch = src.height || size;
    if (cw < 2 || ch < 2) return '';

    const thumb = document.createElement('canvas');
    thumb.width = size;
    thumb.height = size;
    const ctx = thumb.getContext('2d');
    ctx.fillStyle = '#f3ebe0';
    ctx.fillRect(0, 0, size, size);
    const scale = Math.min(size / cw, size / ch);
    const dw = cw * scale;
    const dh = ch * scale;
    const ox = (size - dw) / 2;
    const oy = (size - dh) / 2;
    ctx.drawImage(src, 0, 0, cw, ch, ox, oy, dw, dh);
    const dataUrl = thumb.toDataURL('image/jpeg', 0.85);
    if (dataUrl && dataUrl.length > 800) return dataUrl;
  } catch (e) {
    console.warn('[studio] 缩略图截取失败', e);
  } finally {
    if (fitted && savedTarget) {
      camera.position.copy(savedCamPos);
      controls.target.copy(savedTarget);
      camera.lookAt(savedTarget);
    }
    if (prevBg) scene.background = prevBg;
    else setViewportBackgroundWhite();
  }
  try {
    renderer.render(scene, camera);
    const fallback = renderer.domElement.toDataURL('image/jpeg', 0.82);
    if (fallback && fallback.length > 800) return fallback;
  } catch (e2) {
    console.warn('[studio] 封面导出失败（可能被跨域贴图污染）', e2);
  }
  return '';
}

/** 全屏点评数字版：单独拍一张贴着模型的方图，卡片里才看得清造型与配色 */
function captureDigitalShot() {
  if (!renderer || !scene || !camera || !doughGroup || !loadedModels.length) return '';
  if (arMode) return '';
  const prevBg = scene.background;
  const savedCamPos = camera.position.clone();
  const savedTarget = controls ? controls.target.clone() : null;
  let dataUrl = '';
  try {
    doughGroup.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(doughGroup);
    if (box.isEmpty()) return '';
    const sphere = box.getBoundingSphere(new THREE.Sphere());
    if (sphere.radius < 1e-4) return '';
    const dir = camera.position.clone().sub(controls ? controls.target : new THREE.Vector3());
    if (dir.lengthSq() < 1e-6) dir.set(0.62, 0.5, 1);
    dir.normalize();
    const dist = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.05;
    if (controls) controls.target.copy(sphere.center);
    camera.position.copy(sphere.center).addScaledVector(dir, dist);
    camera.lookAt(sphere.center);
    scene.background = new THREE.Color(0xf3ebe0);
    renderer.setClearColor(0xf3ebe0, 1);
    renderer.render(scene, camera);

    const src = renderer.domElement;
    const cw = src.width;
    const ch = src.height;
    if (cw < 2 || ch < 2) return '';
    // 量出模型包围盒投影到画面上的像素范围，按它裁一张方图
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < 8; i++) {
      const p = new THREE.Vector3(
        i & 1 ? box.max.x : box.min.x,
        i & 2 ? box.max.y : box.min.y,
        i & 4 ? box.max.z : box.min.z
      ).project(camera);
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
    const pxMinX = (minX * 0.5 + 0.5) * cw;
    const pxMaxX = (maxX * 0.5 + 0.5) * cw;
    const pxMinY = (0.5 - maxY * 0.5) * ch;
    const pxMaxY = (0.5 - minY * 0.5) * ch;
    let side = Math.max(pxMaxX - pxMinX, pxMaxY - pxMinY) * 1.32;
    side = Math.max(24, Math.min(side, Math.min(cw, ch)));
    const cx = (pxMinX + pxMaxX) / 2;
    const cy = (pxMinY + pxMaxY) / 2;
    const sx = Math.max(0, Math.min(cw - side, cx - side / 2));
    const sy = Math.max(0, Math.min(ch - side, cy - side / 2));

    const out = document.createElement('canvas');
    out.width = 768;
    out.height = 768;
    const ctx = out.getContext('2d');
    ctx.fillStyle = '#f3ebe0';
    ctx.fillRect(0, 0, 768, 768);
    ctx.drawImage(src, sx, sy, side, side, 0, 0, 768, 768);
    dataUrl = out.toDataURL('image/jpeg', 0.9);
  } catch (e) {
    console.warn('[studio] 数字版截图失败', e);
    dataUrl = '';
  } finally {
    camera.position.copy(savedCamPos);
    if (controls && savedTarget) {
      controls.target.copy(savedTarget);
      camera.lookAt(savedTarget);
    }
    if (prevBg) scene.background = prevBg;
    else setViewportBackgroundWhite();
    try {
      renderer.render(scene, camera);
    } catch (e) {}
  }
  return dataUrl && dataUrl.length > 800 ? dataUrl : '';
}

function getShareDialogEls() {
  return {
    dialog: document.getElementById('studio-share-dialog'),
    title: document.getElementById('share-title'),
    desc: document.getElementById('share-desc'),
    confirm: document.getElementById('share-confirm'),
    cancel: document.getElementById('share-cancel')
  };
}

function openShareDialog() {
  const els = getShareDialogEls();
  if (!els.dialog) return;
  if (els.title) els.title.value = currentWorkTitle || defaultWorkTitle();
  if (els.desc) els.desc.value = '在指间塑数字化体验工作台捏制的面塑作品。';
  els.dialog.classList.add('is-open');
  els.dialog.setAttribute('aria-hidden', 'false');
  refreshLucide();
}

function closeShareDialog() {
  const els = getShareDialogEls();
  if (!els.dialog) return;
  els.dialog.classList.remove('is-open');
  els.dialog.setAttribute('aria-hidden', 'true');
}

function defaultWorkTitle() {
  return 'DIY 面塑 · ' + new Date().toLocaleDateString('zh-CN');
}

/** 从「我的 → 新增作品」进来时，作品名称已经在弹窗里填过，保存时不再弹标题框 */
function enteredFromNewWork() {
  return typeof ZJS !== 'undefined' && ZJS.getQuery && !!ZJS.getQuery('brief');
}

/** 保存模型：直接用当前作品名；没有名字就用「新增作品」里填的或默认名，不再弹标题框 */
function saveModelDraft() {
  if (typeof Api === 'undefined' || !Api.saveStudioWork) {
    alert('数据服务未加载');
    return;
  }
  const brief = enteredFromNewWork() ? readStudioBrief() : null;
  const title = currentWorkTitle || (brief && brief.title) || defaultWorkTitle();
  doSaveWork(title);
}

/** 「新增作品」带来的定制需求：编辑旧作品时不带，避免覆盖作品原有需求 */
function currentWorkRequirement() {
  if (typeof ZJS !== 'undefined' && ZJS.getQuery && ZJS.getQuery('edit')) return undefined;
  const brief = readStudioBrief();
  return brief && brief.text ? brief.text : undefined;
}

/** 真正落库：标题定了之后就不再弹框，重复保存只更新同一个作品 */
async function doSaveWork(title) {
  if (typeof Api === 'undefined' || !Api.saveStudioWork) return;
  currentWorkTitle = title;
  setStatus('正在保存模型…');
  try {
    await new Promise(function (resolve) {
      requestAnimationFrame(function () {
        requestAnimationFrame(resolve);
      });
    });
    const thumb = captureWorkThumbnail();
    if (!thumb) {
      setStatus('保存失败');
      alert('无法生成作品封面，请确认 3D 场景已加载后重试');
      return;
    }
    const res = await Api.saveStudioWork({
      id: lastSavedWorkId || undefined,
      title: title,
      image: thumb,
      tag: '草稿',
      desc: '工作台保存的 DIY 面塑模型，可继续编辑或分享到展厅。',
      publish: false,
      studio: getStudioSnapshot(),
      requirement: currentWorkRequirement()
    });
    if (res.ok) {
      lastSavedWorkId = res.workId;
      setStatus('保存成功，正在跳转到「我的」…');
      goToMyProfile();
      return;
    }
  } catch (e) {
    console.error(e);
    setStatus('保存失败');
    alert('保存失败，请重试');
  }
}

async function publishToGallery() {
  if (typeof Api === 'undefined' || !Api.saveStudioWork) {
    alert('数据服务未加载');
    return;
  }
  openShareDialog();
}

async function confirmShareToGallery() {
  const els = getShareDialogEls();
  const title = (els.title && els.title.value.trim()) || 'DIY 面塑作品';
  const desc = (els.desc && els.desc.value.trim()) || '来自数字化体验工作台的手作面塑。';
  closeShareDialog();
  setStatus('正在发布到数字化展厅…');
  try {
    await new Promise(function (resolve) {
      requestAnimationFrame(function () {
        requestAnimationFrame(resolve);
      });
    });
    const thumb = captureWorkThumbnail();
    if (!thumb) {
      setStatus('发布失败');
      alert('无法生成作品封面，请确认 3D 场景已加载后重试');
      return;
    }
    const res = await Api.saveStudioWork({
      id: lastSavedWorkId || undefined,
      title: title,
      image: thumb,
      tag: 'DIY体验',
      desc: desc,
      publish: true,
      studio: getStudioSnapshot(),
      requirement: currentWorkRequirement()
    });
    if (res.ok) {
      lastSavedWorkId = res.workId;
      setStatus('已分享到数字化展厅，正在跳转…');
      var galleryPage = 'gallery.html?published=' + encodeURIComponent(res.workId);
      if (typeof ZJS !== 'undefined' && ZJS.replace) {
        ZJS.replace(galleryPage);
      } else {
        window.location.replace(galleryPage);
      }
      return;
    }
    setStatus('发布失败');
    alert(res.message || '发布失败，请重试');
  } catch (e) {
    console.error(e);
    setStatus('发布失败');
    alert('发布失败：' + (e.message || '请重试'));
  }
}

function setupSaveShareUI() {
  const btnSave = document.getElementById('btn-save-model');
  const btnShare = document.getElementById('btn-share-gallery');
  const shareEls = getShareDialogEls();

  if (btnSave) btnSave.addEventListener('click', saveModelDraft);
  if (btnShare) btnShare.addEventListener('click', publishToGallery);
  if (shareEls.confirm) shareEls.confirm.addEventListener('click', confirmShareToGallery);
  if (shareEls.cancel) shareEls.cancel.addEventListener('click', closeShareDialog);
  const cancelTop = document.getElementById('share-cancel-top');
  if (cancelTop) cancelTop.addEventListener('click', closeShareDialog);
  if (shareEls.dialog) {
    shareEls.dialog.addEventListener('click', (e) => {
      if (e.target === shareEls.dialog) closeShareDialog();
    });
  }
  setupARSaveDialog();
}

function getARSaveDialogEls() {
  return {
    dialog: document.getElementById('studio-ar-save-dialog'),
    download: document.getElementById('ar-save-download'),
    portfolio: document.getElementById('ar-save-portfolio'),
    title: document.getElementById('ar-save-title'),
    titleField: document.getElementById('ar-save-title-field'),
    confirm: document.getElementById('ar-save-confirm'),
    cancel: document.getElementById('ar-save-cancel')
  };
}

function keepARPreviewLive() {
  if (!arMode || !arVideo || !arVideo.srcObject) return;
  if (arVideo.paused && !arVideo.ended) {
    arVideo.play().catch(() => {});
  }
}

function onARVideoPause() {
  keepARPreviewLive();
}

function waitForNextFrame() {
  return new Promise((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(resolve));
  });
}

function openARSaveDialog() {
  if (!arMode) return;
  const els = getARSaveDialogEls();
  if (!els.dialog) return;
  const defaultTitle = 'AR 面塑实景 · ' + new Date().toLocaleDateString('zh-CN');
  if (els.title) els.title.value = defaultTitle;
  if (els.download) els.download.checked = true;
  if (els.portfolio) els.portfolio.checked = true;
  syncARSaveTitleField();
  els.dialog.classList.add('is-open');
  els.dialog.setAttribute('aria-hidden', 'false');
  refreshLucide();
}

function closeARSaveDialog() {
  const els = getARSaveDialogEls();
  if (!els.dialog) return;
  els.dialog.classList.remove('is-open');
  els.dialog.setAttribute('aria-hidden', 'true');
}

function syncARSaveTitleField() {
  const els = getARSaveDialogEls();
  if (!els.titleField || !els.portfolio) return;
  els.titleField.style.display = els.portfolio.checked ? '' : 'none';
}

function captureARScreenshotBlob() {
  return new Promise((resolve) => {
    if (!arMode) {
      resolve(null);
      return;
    }
    setARModelOnly(true);
    renderer.render(scene, camera);
    const w = viewport.clientWidth;
    const h = viewport.clientHeight;
    const comp = document.createElement('canvas');
    comp.width = w;
    comp.height = h;
    const ctx = comp.getContext('2d');
    ctx.drawImage(arVideo, 0, 0, w, h);
    ctx.drawImage(canvas, 0, 0, w, h);
    comp.toBlob((blob) => resolve(blob), 'image/jpeg', 0.92);
  });
}

function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

function setupARSaveDialog() {
  const els = getARSaveDialogEls();
  if (els.cancel) els.cancel.addEventListener('click', closeARSaveDialog);
  if (els.portfolio) els.portfolio.addEventListener('change', syncARSaveTitleField);
  if (els.dialog) {
    els.dialog.addEventListener('click', (e) => {
      if (e.target === els.dialog) closeARSaveDialog();
    });
  }
  if (els.confirm) {
    els.confirm.addEventListener('click', confirmARSave);
  }
}

async function confirmARSave() {
  const els = getARSaveDialogEls();
  const doDownload = els.download && els.download.checked;
  const doPortfolio = els.portfolio && els.portfolio.checked;
  if (!doDownload && !doPortfolio) {
    alert('请至少选择一项：下载或保存至作品集');
    return;
  }
  if (doPortfolio && (typeof Api === 'undefined' || !Api.saveStudioWork)) {
    alert('数据服务未加载，无法保存至作品集');
    return;
  }
  closeARSaveDialog();
  setStatus('正在生成 AR 截图…');
  try {
    const blob = await captureARScreenshotBlob();
    if (!blob) {
      setStatus('截图失败');
      alert('无法生成 AR 截图，请确认 AR 模式已开启');
      return;
    }
    if (doDownload) {
      downloadBlob(blob, 'zhijiansu-ar-fusion.jpg');
    }
    if (doPortfolio) {
      const dataUrl = await blobToDataUrl(blob);
      const title =
        (els.title && els.title.value.trim()) ||
        'AR 面塑实景 · ' + new Date().toLocaleDateString('zh-CN');
      const res = await Api.saveStudioWork({
        title: title,
        image: dataUrl,
        tag: 'AR截图',
        workType: 'ar_snapshot',
        desc: '数字化体验 AR 模式拍摄的实景融合截图。',
        publish: false
      });
      if (!res.ok) {
        setStatus('保存失败');
        alert(res.message || '保存至作品集失败');
        return;
      }
    }
    if (doDownload && doPortfolio) {
      setStatus('已下载并保存至 DIY 作品集');
      alert('截图已下载，并已保存至「我的」DIY 作品集');
    } else if (doDownload) {
      setStatus('已下载 AR 截图');
    } else {
      setStatus('已保存至 DIY 作品集');
      alert('已保存至「我的」DIY 作品集，可在主页查看与发布');
    }
  } catch (e) {
    console.error(e);
    setStatus('操作失败');
    alert('操作失败：' + (e.message || '请重试'));
  }
}

async function startAR() {
  if (arMode) {
    stopAR();
    return;
  }
  if (humanFullscreen) setHumanFullscreen(false);
  if (humanPhase === 'camera') stopRealReviewCamera();
  try {
    arStream = await ZJS.Camera.requestVideoStream({ preferEnvironment: true });
    arVideo.srcObject = arStream;
    await arVideo.play();
    viewport.classList.add('ar-mode');
    document.getElementById('studio-app')?.classList.add('ar-mode');
    setViewportBackgroundTransparent();
    setARModelOnly(true);
    setARControls(true);
    setARHintCard(true);
    arMode = true;
    if (humanAvatar) humanAvatar.setPaused(true);
    if (exportMenu) exportMenu.classList.remove('is-open');
    const btnAr = document.getElementById('btn-ar');
    btnAr.innerHTML = '<i data-lucide="x"></i><span>退出 AR</span>';
    refreshLucide();
    setStatus('AR 模式：摆放模型后点击「保存截图」');
    if (!document.getElementById('btn-ar-save')) {
      const b = document.createElement('button');
      b.type = 'button';
      b.id = 'btn-ar-save';
      b.className = 'studio-btn studio-btn--ghost';
      b.innerHTML = '<i data-lucide="camera"></i><span>保存截图</span>';
      b.addEventListener('click', openARSaveDialog);
      topActions.insertBefore(b, document.getElementById('btn-ar'));
      refreshLucide();
    }
  } catch (e) {
    const hint =
      ZJS.Camera && ZJS.Camera.friendlyCameraError
        ? ZJS.Camera.friendlyCameraError(e)
        : '请检查摄像头权限与设备';
    alert('无法启动 AR 摄像头：' + hint);
  }
}

function stopAR() {
  if (arStream) {
    arStream.getTracks().forEach((t) => t.stop());
    arStream = null;
  }
  arVideo.srcObject = null;
  viewport.classList.remove('ar-mode');
  document.getElementById('studio-app')?.classList.remove('ar-mode');
  setViewportBackgroundWhite();
  setARModelOnly(false);
  setARControls(false);
  setARHintCard(false);
  arMode = false;
  if (humanAvatar) humanAvatar.setPaused(false);
  document.getElementById('btn-ar').innerHTML = '<i data-lucide="scan-line"></i><span>AR 体验</span>';
  refreshLucide();
  const arSave = document.getElementById('btn-ar-save');
  if (arSave) arSave.remove();
  setStatus('已退出 AR 模式');
}

function colorNameFromHex(hex) {
  const key = colorKeyFromHex(hex);
  for (let i = 0; i < COLOR_GROUPS.length; i++) {
    const shades = COLOR_GROUPS[i].shades;
    for (let j = 0; j < shades.length; j++) {
      if (shades[j].key === key) return COLOR_GROUPS[i].title + '「' + shades[j].label + '」';
    }
  }
  return '天然染';
}

/* —— 数字人全屏：整块搬进全屏层，交互流程一点不变 —— */

/** 右侧有没有截图/定格照：有的话舞台收窄，数字人整体左移，两边不打架 */
function setHumanFsCard(on) {
  if (!humanFsEl) return;
  const want = !!on && humanFullscreen;
  if (humanFsEl.classList.contains('is-has-card') === want) return;
  humanFsEl.classList.toggle('is-has-card', want);
  if (humanAvatar && humanAvatar.resize) humanAvatar.resize();
}

function hideHumanShot() {
  if (!humanFsShotEl) return;
  humanFsShotEl.hidden = true;
  if (humanFsShotImg) humanFsShotImg.removeAttribute('src');
  setHumanFsCard(false);
}

/** 全屏点评数字版时，把案板上这件 3D 模型拍成一张截图浮在数字人旁边 */
function showHumanShot(dataUrl) {
  if (!humanFsShotEl || !humanFsShotImg || !dataUrl) return;
  humanFsShotImg.src = dataUrl;
  humanFsShotEl.hidden = false;
  setHumanFsCard(true);
}

/**
 * 点评还没结束就切全屏（或退出再进）：把那张案板截图补到右边。
 * 先点点评、后点全屏时 reviewDigitalWork 里没赶上拍，这里补拍一张。
 */
function syncDigitalShotInFullscreen() {
  if (!humanFullscreen) return;
  if (humanPhase !== 'reviewing' && humanPhase !== 'wrapup') return;
  if (!lastDigitalShot && loadedModels.length) {
    lastDigitalShot = captureDigitalShot() || captureWorkThumbnail() || '';
  }
  if (lastDigitalShot) showHumanShot(lastDigitalShot);
}

function syncHumanFsButton() {
  if (!humanFsBtn) return;
  humanFsBtn.innerHTML = humanFullscreen
    ? '<i data-lucide="minimize-2"></i>'
    : '<i data-lucide="maximize-2"></i>';
  humanFsBtn.title = humanFullscreen ? '还原数字人画面' : '全屏查看数字人';
  humanFsBtn.setAttribute('aria-label', humanFsBtn.title);
  humanFsBtn.setAttribute('aria-pressed', humanFullscreen ? 'true' : 'false');
  refreshLucide();
}

function setHumanFullscreen(on) {
  if (!humanFsEl || !humanFsStage || !humanSectionEl) return;
  const want = !!on;
  if (want === humanFullscreen) return;
  const app = document.getElementById('studio-app');
  humanFullscreen = want;

  if (want) {
    if (arMode) stopAR();
    // 记住原位，退出时原位插回左侧栏（画布只是换父节点，WebGL 上下文不断）
    humanSectionHome = {
      parent: humanSectionEl.parentNode,
      next: humanSectionEl.nextSibling
    };
    humanFsStage.appendChild(humanSectionEl);
    humanFsEl.hidden = false;
    humanFsEl.setAttribute('aria-hidden', 'false');
    // 数字人自己的背景图铺满全屏：贴底 + 底部地面色带，人像才落在照片的地面上
    applyHumanFsBackdrop(activeHumanConfig);
    if (app) app.classList.add('is-human-fs');
    // 侧栏小图只取胯部以上，全屏要整个人站在中间
    if (humanAvatar && humanAvatar.setFraming) humanAvatar.setFraming('full');
    syncHumanFsButton();
    // 搬完等一帧尺寸落定，让渲染器按新宽高重新取景
    window.requestAnimationFrame(function () {
      if (!humanFullscreen) return;
      if (humanAvatar && humanAvatar.resize) humanAvatar.resize();
      if (humanAvatar && humanAvatar.setFraming) humanAvatar.setFraming('full');
      // 点评中途才切全屏的，补上右侧的案板截图
      syncDigitalShotInFullscreen();
    });
    // 点评进行中切全屏：状态栏还留给点评进度，别被全屏说明盖掉
    if (humanPhase !== 'reviewing' && humanPhase !== 'wrapup') {
      setStatus('数字人已全屏：脚下按钮开始交互，右上角图标可还原');
      if (hintStatusEl) hintStatusEl.textContent = '全屏数字人模式';
    }
  } else {
    hideHumanShot();
    if (humanSectionHome && humanSectionHome.parent) {
      humanSectionHome.parent.insertBefore(humanSectionEl, humanSectionHome.next || null);
      humanSectionHome = null;
    }
    humanFsEl.hidden = true;
    humanFsEl.setAttribute('aria-hidden', 'true');
    humanFsEl.classList.remove('has-bg-image');
    humanFsEl.style.removeProperty('--human-fs-image');
    humanFsEl.style.removeProperty('--human-fs-ground');
    humanFsEl.style.background = '';
    if (app) app.classList.remove('is-human-fs');
    if (humanAvatar && humanAvatar.setFraming) humanAvatar.setFraming('card');
    syncHumanFsButton();
    window.requestAnimationFrame(function () {
      if (humanFullscreen) return;
      if (humanAvatar && humanAvatar.resize) humanAvatar.resize();
    });
    // 点评还没结束时退出全屏，状态仍是点评进度
    if (humanPhase !== 'reviewing' && humanPhase !== 'wrapup') {
      setStatus('已还原数字人画面');
      if (hintStatusEl) hintStatusEl.textContent = '可再次全屏或开始数字人交互';
    }
  }
}

function setHumanActions(phase) {
  humanPhase = phase;
  // 回到待机 / 重新选择时，案板截图收起；点评类型也一并清掉
  if (phase === 'idle' || phase === 'choose' || phase === 'greeting') {
    hideHumanShot();
    humanReviewKind = '';
  }
  // 点评 / 拍摄开始时，收掉还在进行的打招呼手势，避免和思考动作叠在一起
  if (humanAvatar && (phase === 'reviewing' || phase === 'camera')) humanAvatar.clearGestures();
  if (humanActionsIdle) humanActionsIdle.hidden = !humanAvailable || phase !== 'idle';
  if (humanActionsChoose) humanActionsChoose.hidden = !humanAvailable || phase !== 'choose';
  if (humanActionsWrapup) humanActionsWrapup.hidden = !humanAvailable || phase !== 'wrapup';
  if (humanActionsRealFollowup) {
    humanActionsRealFollowup.hidden = !humanAvailable || phase !== 'realFollowup';
  }
}

/**
 * 案板下方的点评按钮：只在点击后 1.2s 内禁用，防止连点重复触发。
 * 不跟随整段语音播报禁用——TTS 不可用时播报回调可能很晚才来，按钮会长时间变灰。
 */
let boardReviewCooling = false;

function syncBoardReviewButton() {
  const btn = document.getElementById('btn-board-review');
  if (!btn) return;
  btn.disabled = boardReviewCooling;
}

function triggerBoardReview() {
  if (boardReviewCooling) return;
  boardReviewCooling = true;
  syncBoardReviewButton();
  window.setTimeout(function () {
    boardReviewCooling = false;
    syncBoardReviewButton();
  }, 1200);
  reviewDigitalWork();
}

function setHumanThinking(on) {
  if (humanFigureEl) {
    if (on) {
      humanFigureEl.classList.remove('is-speaking');
      humanFigureEl.classList.add('is-thinking');
    } else {
      humanFigureEl.classList.remove('is-thinking');
    }
  }
  avatarSetState(on ? 'thinking' : 'idle');
}

/* —— 3D 数字人：默认不显示静态图；加载失败由调用方显示缩略图或空状态 —— */
function avatarSetState(name) {
  if (humanAvatar) humanAvatar.setState(name);
  // 状态回写到 DOM，便于排查与按状态写样式
  if (humanFigureEl) humanFigureEl.setAttribute('data-avatar-state', name);
}

function avatarGesture(name) {
  if (humanAvatar) humanAvatar.gesture(name);
}

function setHumanEmptyText(title, desc) {
  const titleEl = document.getElementById('studio-human-empty-title');
  const descEl = document.getElementById('studio-human-empty-desc');
  if (titleEl) titleEl.textContent = title;
  if (descEl) descEl.textContent = desc;
}

/** 没有任何启用数字人时：不加载默认模型/海报，显示空状态并禁用交互 */
function showHumanEmptyState(title, desc) {
  humanAvailable = false;
  if (humanAvatar && humanAvatar.dispose) {
    try {
      humanAvatar.dispose();
    } catch (e) {}
  }
  humanAvatar = null;
  if (humanCanvasEl) humanCanvasEl.hidden = true;
  if (humanPosterEl) {
    humanPosterEl.hidden = true;
    humanPosterEl.removeAttribute('src');
    humanPosterEl.alt = '';
  }
  if (humanFigureEl) {
    humanFigureEl.classList.remove('is-3d', 'is-loading', 'is-speaking', 'is-thinking', 'is-fallback');
    humanFigureEl.classList.add('is-empty');
    humanFigureEl.style.background = '';
  }
  if (humanEmptyEl) humanEmptyEl.hidden = false;
  setHumanEmptyText(
    title || '数字人暂未配置',
    desc || '请联系管理员在后台启用数字人'
  );
  if (humanSpeechEl) humanSpeechEl.hidden = true;
  setHumanActions('idle');
  if (hintStatusEl) hintStatusEl.textContent = '数字人暂未配置';
  refreshLucide();
}

/** 已启用数字人但 3D 加载失败：只回退该数字人自己的缩略图，不加载默认形象 */
function showHumanFallback(active) {
  humanAvailable = false;
  if (humanAvatar && humanAvatar.dispose) {
    try {
      humanAvatar.dispose();
    } catch (e) {}
  }
  humanAvatar = null;
  if (humanCanvasEl) humanCanvasEl.hidden = true;
  if (humanFigureEl) {
    humanFigureEl.classList.remove('is-3d', 'is-loading', 'is-speaking', 'is-thinking', 'is-empty');
    humanFigureEl.classList.add('is-fallback');
  }
  if (active && active.thumbnail && humanPosterEl) {
    humanPosterEl.src = resolveMediaUrl(active.thumbnail);
    humanPosterEl.alt = active.name + ' AI 数字人';
    humanPosterEl.hidden = false;
    if (humanEmptyEl) humanEmptyEl.hidden = true;
  } else {
    showHumanEmptyState('数字人加载失败', '请联系管理员检查数字人配置');
    return;
  }
  if (humanSpeechEl) humanSpeechEl.hidden = true;
  setHumanActions('idle');
  if (hintStatusEl) hintStatusEl.textContent = '数字人加载失败，请联系管理员';
  refreshLucide();
}

function resolveMediaUrl(url) {
  if (!url) return '';
  if (typeof ZJS !== 'undefined' && ZJS.normalizeMediaUrl) return ZJS.normalizeMediaUrl(url);
  if (/^https?:\/\//i.test(url) || /^data:/i.test(url)) return url;
  return url;
}

function normalizeActiveHuman(data) {
  if (!data) return null;
  const bg = data.background || {};
  return {
    id: data.id || '',
    name: data.name || '数字人',
    gender: data.gender === 'male' ? 'male' : 'female',
    glbUrl: data.glbUrl || '',
    thumbnail: data.thumbnail || '',
    background: {
      type: bg.type === 'image' ? 'image' : 'color',
      color: bg.color || '#f3ebe0',
      image: bg.image || ''
    }
  };
}

async function loadActiveDigitalHuman() {
  const base = apiBase();
  if (!base) return null;
  try {
    const res = await fetch(base + '/api/digital-humans/active', { cache: 'no-store' });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json || !json.ok) return null;
    return normalizeActiveHuman(json.data);
  } catch (e) {
    console.warn('[studio] 数字人配置加载失败，显示未配置状态', e);
    return null;
  }
}

function applyHumanBackground(active) {
  if (!humanFigureEl) return;
  if (!active) {
    humanFigureEl.style.background = '';
    return;
  }
  const bg = active.background || {};
  const image = bg.type === 'image' ? resolveMediaUrl(bg.image) : '';
  if (image) {
    humanFigureEl.style.background =
      'url("' + image + '") center / cover no-repeat, ' + (bg.color || '#f3ebe0');
  } else {
    humanFigureEl.style.background = bg.color || '#f3ebe0';
  }
  // 全屏中换了配置，背景层要跟着刷新
  if (humanFullscreen) applyHumanFsBackdrop(active);
}

/* 背景图地面色的缓存：同一张图只算一次 */
let humanFsToneKey = '';
let humanFsTone = '';

/**
 * 从背景图下半部取一个地面均色，当全屏底部色带的颜色。
 * 横向只取中间一半（数字人站的那片地面），再按亮度筛一遍，避开暗色物件把颜色拉深。
 * 后端 /uploads 带 Access-Control-Allow-Origin: *，可以读像素；读不到就退回配置底色。
 */
function sampleBackdropTone(url) {
  if (!url) return Promise.resolve('');
  if (humanFsToneKey === url) return Promise.resolve(humanFsTone);
  return new Promise(function (resolve) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = function () {
      try {
        const w = 64;
        const h = Math.max(24, Math.round((img.naturalHeight / img.naturalWidth) * w));
        const cv = document.createElement('canvas');
        cv.width = w;
        cv.height = h;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, w, h);
        // 纵向 78%~88%：紧挨色带上沿的那段地面，色带和上方图片才接得上
        const y0 = Math.round(h * 0.78);
        const y1 = Math.max(y0 + 1, Math.round(h * 0.88));
        const bw = Math.max(1, Math.round(w * 0.4));
        const bx = Math.round(w * 0.3);
        const px = ctx.getImageData(bx, y0, bw, y1 - y0).data;
        const list = [];
        for (let i = 0; i < px.length; i += 4) {
          if (px[i + 3] < 8) continue;
          list.push([
            px[i],
            px[i + 1],
            px[i + 2],
            px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114
          ]);
        }
        if (!list.length) {
          resolve('');
          return;
        }
        list.sort(function (a, b) {
          return a[3] - b[3];
        });
        const from = Math.floor(list.length * 0.5);
        const to = Math.max(from + 1, Math.floor(list.length * 0.82));
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let i = from; i < to; i += 1) {
          r += list[i][0];
          g += list[i][1];
          b += list[i][2];
          n += 1;
        }
        const tone = n
          ? 'rgb(' + Math.round(r / n) + ', ' + Math.round(g / n) + ', ' + Math.round(b / n) + ')'
          : '';
        humanFsToneKey = url;
        humanFsTone = tone;
        resolve(tone);
      } catch (e) {
        resolve('');
      }
    };
    img.onerror = function () {
      resolve('');
    };
    img.crossOrigin = 'anonymous';
    img.src = url;
  });
}

/**
 * 全屏背景：图片贴底（center bottom）而不是垂直居中 ——
 * cover 居中会把照片上下一起裁，底部地面被裁掉，数字人就像悬在半空。
 * 图片层再以顶边为原点放大一点，把图片最底下那条重复 / 错位的接缝顶出画面，
 * 剩下的一点点由底部地面色带兜住。
 */
function applyHumanFsBackdrop(active) {
  if (!humanFsEl) return;
  const bg = (active && active.background) || {};
  const image = bg.type === 'image' ? resolveMediaUrl(bg.image) : '';
  if (!image) {
    humanFsEl.classList.remove('has-bg-image');
    humanFsEl.style.background = '';
    humanFsEl.style.removeProperty('--human-fs-image');
    humanFsEl.style.removeProperty('--human-fs-ground');
    return;
  }
  // 图片交给 ::before 那一层画，这里只留兜底底色
  humanFsEl.style.background = '';
  humanFsEl.classList.add('has-bg-image');
  humanFsEl.style.setProperty('--human-fs-image', 'url("' + image + '")');
  humanFsEl.style.setProperty('--human-fs-ground', bg.color || '#cbbfa9');
  sampleBackdropTone(image).then(function (tone) {
    if (!tone || !humanFullscreen || !humanFsEl) return;
    humanFsEl.style.setProperty('--human-fs-ground', tone);
  });
}

function initHumanAvatar(active) {
  if (!humanCanvasEl) return;
  activeHumanConfig = active || null;

  if (!active || !active.glbUrl) {
    humanGender = 'female';
    showHumanEmptyState();
    return;
  }

  humanGender = active.gender === 'male' ? 'male' : 'female';
  humanAvailable = false;
  applyHumanBackground(active);
  if (hintStatusEl) hintStatusEl.textContent = '数字人加载中…';

  if (humanFigureEl) {
    humanFigureEl.classList.remove('is-empty', 'is-fallback');
  }
  if (humanEmptyEl) humanEmptyEl.hidden = true;

  if (humanPosterEl) {
    if (active.thumbnail) {
      humanPosterEl.src = resolveMediaUrl(active.thumbnail);
      humanPosterEl.alt = active.name + ' AI 数字人';
    } else {
      humanPosterEl.removeAttribute('src');
      humanPosterEl.alt = '';
    }
    humanPosterEl.hidden = true;
  }

  // 只有慢加载（>350ms）才显示占位；本地秒开时不会闪一下
  const hintTimer = window.setTimeout(function () {
    if (humanFigureEl && !humanFigureEl.classList.contains('is-3d')) {
      humanFigureEl.classList.add('is-loading');
    }
  }, 350);

  try {
    humanAvatar = createHumanAvatar({
      canvas: humanCanvasEl,
      modelUrl: resolveMediaUrl(active.glbUrl)
    });
  } catch (e) {
    window.clearTimeout(hintTimer);
    console.warn('[studio] 数字人 3D 初始化失败', e);
    humanAvatar = null;
    showHumanFallback(active);
    return;
  }

  humanAvatar.ready
    .then(function (ok) {
      window.clearTimeout(hintTimer);
      if (!ok) {
        console.warn('[studio] 数字人 3D 未就绪，显示加载失败状态');
        showHumanFallback(active);
        return;
      }
      humanAvailable = true;
      humanCanvasEl.hidden = false;
      // 先按面板真实尺寸重建帧缓冲，再淡入，避免露出空画布
      void humanCanvasEl.offsetWidth;
      humanAvatar.resize();
      if (humanFigureEl) {
        humanFigureEl.classList.remove('is-loading', 'is-empty', 'is-fallback');
      }
      if (humanEmptyEl) humanEmptyEl.hidden = true;
      window.requestAnimationFrame(function () {
        window.requestAnimationFrame(function () {
          if (humanFigureEl) humanFigureEl.classList.add('is-3d');
          if (humanPhase === 'idle') setHumanActions('idle');
          if (hintStatusEl) hintStatusEl.textContent = '可开始数字人交互';
          refreshLucide();
        });
      });
    })
    .catch(function (e) {
      window.clearTimeout(hintTimer);
      console.warn('[studio] 数字人 3D 加载失败', e);
      showHumanFallback(active);
    });
}

function stopHumanSpeech() {
  humanSpeakToken += 1;
  stopHumanAudio();  if (humanSpeakTimer) {
    clearTimeout(humanSpeakTimer);
    humanSpeakTimer = 0;
  }
  if (humanSpeakStepTimer) {
    try {
      window.clearTimeout(humanSpeakStepTimer);
    } catch (e) {}
    humanSpeakStepTimer = 0;
  }
  if (window.speechSynthesis) {
    try {
      window.speechSynthesis.cancel();
    } catch (e) {}
  }
  if (humanFigureEl) humanFigureEl.classList.remove('is-speaking');
}

function pickHumanVoice(gender) {
  if (!window.speechSynthesis) return null;
  const voices = window.speechSynthesis.getVoices() || [];
  if (!voices.length) return null;
  const wantMale = gender === 'male';
  const femaleRe = /female|女|ting|xiao|huihui|yaoyao|meijia|mei-jia|hanhan|yunxia|xiaoyan|xiaoyi|xiaoxiao|nova|shimmer/i;
  const maleRe = /male|男|xiaochen|yunxi|yunjian|kangkang|liang|david|mark|onyx|echo/i;
  function score(v) {
    const n = ((v && v.name) || '') + ' ' + ((v && v.lang) || '');
    let s = 0;
    if (/zh|cmn|chinese|中文|普通话/i.test(n)) s += 12;
    if (/zh-CN|cmn-Hans|zh_CN/i.test((v && v.lang) || '')) s += 10;
    if (wantMale) {
      if (maleRe.test(n)) s += 24;
      if (femaleRe.test(n)) s -= 16;
    } else {
      if (femaleRe.test(n)) s += 18;
      if (maleRe.test(n)) s -= 12;
    }
    if (/Google/.test(n) && /Chinese|Mandarin|普通话|中文/.test(n)) s += 8;
    if (/Microsoft/.test(n)) s += 5;
    if (/enhanced|premium|neural|natural/i.test(n)) s += 6;
    if (/compact|eloquence|robot/i.test(n)) s -= 8;
    return s;
  }
  const ranked = voices.slice().sort(function (a, b) {
    return score(b) - score(a);
  });
  return ranked[0] && score(ranked[0]) > 0 ? ranked[0] : ranked[0] || null;
}

function ensureHumanVoice() {
  humanVoice = pickHumanVoice(humanGender) || humanVoice;
  return humanVoice;
}

function toSpeakChunks(text) {
  const cleaned = String(text || '')
    .replace(/「|」|“|”/g, '')
    .replace(/\s*AI\s*/g, '')
    .replace(/\s+/g, '');
  const raw = [];
  cleaned.replace(/[^。！？；…]+[。！？；…]?/g, function (m) {
    const s = m.trim();
    if (s) raw.push(s);
    return m;
  });
  // 超短碎片（单个语气词/感叹词）单独朗读会被听成"嘟"的一声：丢掉纯标点，并入相邻分句
  // （合并后仍封顶，避免长文案并成一句、触发浏览器超长断句 bug）
  const merged = [];
  raw.forEach(function (t) {
    if (/^[，。！？；…、,\s]+$/.test(t)) return;
    const prev = merged.length ? merged[merged.length - 1] : '';
    const prevCore = prev.replace(/[。！？；…\s]+/g, '');
    const curCore = t.replace(/[。！？；…\s]+/g, '');
    if (prev && prevCore.length + curCore.length <= 14 && (prevCore.length < 6 || curCore.length < 4)) {
      merged[merged.length - 1] = prev + t;
    } else {
      merged.push(t);
    }
  });
  if (merged.length) return merged;
  return raw.length ? raw : cleaned ? [cleaned] : [];
}

function toSpeakWhole(text) {
  return String(text || '')
    .replace(/「|」|“|”/g, '')
    .replace(/\s*AI\s*/g, '')
    .replace(/\s+/g, '')
    .trim();
}

function speakChunk(chunk, index, total, onEnd, onFail) {
  const u = new SpeechSynthesisUtterance(chunk);
  u.lang = (humanVoice && humanVoice.lang) || 'zh-CN';
  if (humanVoice) u.voice = humanVoice;
  u.volume = 1;
  // 固定语速语调：之前按分句抖动 rate/pitch，相邻两句音色起伏会被听成断断续续
  u.rate = 0.95;
  u.pitch = 1.05;
  u.onend = onEnd;
  u.onerror = onFail;
  window.speechSynthesis.speak(u);
}

/* 服务端 TTS（后端代理，音色锁死在服务端）：优先走后端，失败回退浏览器发音 */
let humanAudio = null;
let humanAudioResolve = null;
let humanPcmStop = null;

function stopHumanAudio() {
  if (humanAudio) {
    try {
      humanAudio.pause();
    } catch (e) {}
    humanAudio = null;
  }
  if (humanPcmStop) {
    const stop = humanPcmStop;
    humanPcmStop = null;
    try {
      stop();
    } catch (e) {}
  }
  if (humanAudioResolve) {
    const r = humanAudioResolve;
    humanAudioResolve = null;
    try {
      r();
    } catch (e) {}
  }
}

let ttsSharedCtx = null;
function unlockTtsAudio() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ttsSharedCtx) {
      try {
        ttsSharedCtx = new AC();
      } catch (e) {
        return;
      }
    }
    if (ttsSharedCtx.state === 'suspended' && ttsSharedCtx.resume) {
      ttsSharedCtx.resume().catch(function () {});
    }
  } catch (e) {}
}
if (typeof document !== 'undefined') {
  document.addEventListener('pointerdown', unlockTtsAudio);
  document.addEventListener('keydown', unlockTtsAudio);
}

function fetchTtsAudio(text, timeoutMs, attempt, batch) {
  const base = apiBase();
  if (!base) return Promise.reject(new Error('no backend'));
  let ctrl = null;
  let timer = 0;
  try {
    if (typeof AbortController !== 'undefined') {
      ctrl = new AbortController();
      timer = window.setTimeout(function () {
        try {
          ctrl.abort();
        } catch (e) {}
      }, timeoutMs || 12000);
    }
  } catch (e) {}
  function cleanup(res, err) {
    if (timer) window.clearTimeout(timer);
    if (err) throw err;
    return res;
  }
  return fetch(base + '/api/tts/speak', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(batch ? { text: text, batch: batch } : { text: text }),
    signal: ctrl ? ctrl.signal : undefined
  }).then(
    function (res) {
      // 被后端限流：等一拍重试，保住服务端音色，
      // 避免当场降级成浏览器音、两句两种声音听起来一卡一卡；分句带 batch 可多试一次
      if (res.status === 429 && (attempt || 0) < (batch ? 3 : 2)) {
        cleanup(res);
        let waitMs = 1000;
        try {
          const ra = parseFloat(res.headers.get('retry-after') || '');
          if (isFinite(ra) && ra > 0 && ra <= 5) waitMs = ra * 1000;
        } catch (e) {}
        return new Promise(function (resolve) {
          window.setTimeout(resolve, waitMs);
        }).then(function () {
          return fetchTtsAudio(text, timeoutMs, (attempt || 0) + 1, batch);
        });
      }
      return cleanup(res);
    },
    function (e) {
      cleanup(null, e);
      return null;
    }
  ).then(function (res) {
    if (!res.ok) throw new Error('tts ' + res.status);
    const ct = res.headers.get('content-type') || '';
    if (ct.indexOf('audio/') !== 0) throw new Error('tts bad content');
    return res.blob();
  }).then(function (blob) {
    if (!blob || !blob.size) throw new Error('tts empty');
    return blob;
  });
}

function playPcmBlob16k(blob, onStart) {
  // 兜底：万一拿到裸 PCM（24000Hz/16bit/单声道），用 WebAudio 解码播放
  return new Promise(function (resolve, reject) {
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) {
        reject(new Error('no webaudio'));
        return;
      }
      const ctx = new AC({ sampleRate: 24000 });
      const reader = new FileReader();
      reader.onload = function () {
        try {
          const bytes = new Int16Array(reader.result);
          if (!bytes.length) {
            reject(new Error('empty pcm'));
            return;
          }
          const buf = ctx.createBuffer(1, bytes.length, 24000);
          const ch = buf.getChannelData(0);
          for (let i = 0; i < bytes.length; i++) ch[i] = bytes[i] / 32768;
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(ctx.destination);
          let stopFn = null;
          const done = function (ok) {
            try {
              src.disconnect();
            } catch (e) {}
            try {
              if (ctx.close) ctx.close().catch(function () {});
            } catch (e) {}
            if (humanPcmStop === stopFn) humanPcmStop = null;
            if (ok) resolve();
            else reject(new Error('pcm play error'));
          };
          stopFn = function () {
            try {
              src.stop();
            } catch (e) {}
            done(true);
          };
          humanPcmStop = stopFn;
          src.onended = function () {
            done(true);
          };
          if (ctx.state === 'suspended' && ctx.resume) {
            ctx.resume().catch(function () {});
          }
          if (typeof onStart === 'function') {
            try { onStart(); } catch (e) {}
          }
          src.start();
        } catch (e) {
          reject(e);
        }
      };
      reader.onerror = function () {
        reject(new Error('pcm read fail'));
      };
      reader.readAsArrayBuffer(blob);
    } catch (e) {
      reject(e);
    }
  });
}

function playTtsBlob(blob, onStart) {
  // 裸 PCM 走 WebAudio 兜底，其他走 <audio> 整段播放；onStart 在真正开始放音时触发一次
  if (blob && blob.type && blob.type.indexOf('pcm') >= 0) {
    stopHumanAudio();
    return playPcmBlob16k(blob, onStart);
  }
  return new Promise(function (resolve, reject) {
    try {
      stopHumanAudio();
      const url = URL.createObjectURL(blob);
      const a = new Audio(url);
      const done = function (ok) {
        try {
          URL.revokeObjectURL(url);
        } catch (e) {}
        if (humanAudio === a) {
          humanAudio = null;
          humanAudioResolve = null;
        }
        if (ok) resolve();
        else reject(new Error('audio play error'));
      };
      humanAudio = a;
      humanAudioResolve = function () {
        done(true);
      };
      a.onended = function () {
        done(true);
      };
      a.onerror = function () {
        done(false);
      };
      const pr = a.play();
      if (typeof onStart === 'function') {
        try { onStart(); } catch (e) {}
      }
      if (pr && typeof pr.catch === 'function') {
        pr.catch(function () {
          done(false);
        });
      }
    } catch (e) {
      reject(e);
    }
  });
}

async function postAiJson(path, body, timeoutMs) {
  const base = apiBase();
  if (!base) throw new Error('no backend');
  let ctrl = null;
  let timer = 0;
  try {
    if (typeof AbortController !== 'undefined') {
      ctrl = new AbortController();
      timer = window.setTimeout(function () {
        try { ctrl.abort(); } catch (e) {}
      }, timeoutMs || 26000);
    }
    const res = await fetch(base + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {}),
      signal: ctrl ? ctrl.signal : undefined
    });
    if (timer) window.clearTimeout(timer);
    let data = {};
    try { data = await res.json(); } catch (e) {}
    if (!res.ok || !data || data.ok !== true || !data.data) {
      throw new Error((data && data.message) || ('ai ' + res.status));
    }
    return data.data;
  } finally {
    if (timer) window.clearTimeout(timer);
  }
}

function findMotifById(id) {
  if (!id || typeof HUABOBO_MOTIFS === 'undefined' || !HUABOBO_MOTIFS) return null;
  for (let i = 0; i < HUABOBO_MOTIFS.length; i++) {
    if (HUABOBO_MOTIFS[i] && HUABOBO_MOTIFS[i].id === id) return HUABOBO_MOTIFS[i];
  }
  return null;
}

async function identifyMotifViaAI(dataUrl) {
  const data = await postAiJson('/api/vision/identify', { image: dataUrl });
  if (!data || !data.motif) throw new Error('unknown motif');
  if (data.motif === 'unknown') {
    const err = new Error('未认出花饽饽，请换角度/调亮重拍');
    err.code = 'unknown';
    err.recog = { motifs: [], craft: data.craft || 'ok', light: data.light || 'good', confidence: data.confidence || 0, suggestRetake: true };
    throw err;
  }
  const entry = findMotifById(data.motif);
  if (!entry) throw new Error('unknown motif');
  let seed = 0;
  for (let i = 0; i < data.motif.length; i++) seed = (seed * 31 + data.motif.charCodeAt(i)) % 97;
  var out = { motifs: [entry], craft: data.craft, light: data.light, seed: seed, ratios: null, confidence: data.confidence, suggestRetake: !!data.suggestRetake };
  // 后端 top2 次选也带上：点评话术会说"像龙又带点凤影"而不是硬判一个
  if (Array.isArray(data.top2)) {
    data.top2.forEach(function (topId) {
      const second = findMotifById(topId);
      if (second && out.motifs.indexOf(second) < 0 && out.motifs.length < 2) out.motifs.push(second);
    });
  }
  if (data.suggestRetake) setStatus('识别置信度偏低（' + Math.round((data.confidence || 0) * 100) + '%），建议换角度/调亮重拍，已给出参考结果');
  return out;
}

async function fetchReviewText(context) {
  const data = await postAiJson('/api/review/text', { context: context || {} });
  const text = data && typeof data.text === 'string' ? data.text.trim() : '';
  if (!text) throw new Error('empty review');
  return text;
}

function speakHuman(text, onDone, onAudioStart) {
  // 先停掉上一段：否则新旧两段重叠/上一段被半路掐断，听起来就是卡顿加"嘟"声
  stopHumanSpeech();
  const token = ++humanSpeakToken;
  // 思考动画必须延续到真正出声那一刻（TTS 合成要几秒），出声时一次性切换到说话态
  let audioStarted = false;
  function fireAudioStart() {
    if (audioStarted) return;
    audioStarted = true;
    if (token !== humanSpeakToken) return;
    if (typeof onAudioStart === 'function') {
      try { onAudioStart(); } catch (e) {}
    }
  }
  function clearStepTimer() {
    if (humanSpeakStepTimer) {
      try {
        window.clearTimeout(humanSpeakStepTimer);
      } catch (e) {}
      humanSpeakStepTimer = 0;
    }
  }
  function finish() {
    if (token !== humanSpeakToken) return;
    clearStepTimer();
    if (humanSpeakTimer) {
      try {
        window.clearTimeout(humanSpeakTimer);
      } catch (e) {}
      humanSpeakTimer = 0;
    }
    if (humanFigureEl) humanFigureEl.classList.remove('is-speaking');
    avatarSetState('idle');
    if (typeof onDone === 'function') onDone();
  }
  const whole = toSpeakWhole(text);
  if (!whole.length) {
    finish();
    return;
  }
  // 分句并行 + 接力播放：首句到即出声（首声 2-3s），边播边下；
  // 全句失败/单句失败才走整段或浏览器兜底，音色全程统一为服务端同一 voice
  var chunks = toSpeakChunks(text);
  if (chunks.length <= 1) {
    speakWholeAudio();
    return;
  }
  speakChunkedAudio();

  function speakWholeAudio() {
    // 整段：一次合成、一次播放，语气不断句；失败再降级为浏览器逐段播放
    fetchTtsAudio(whole, 25000).then(
      function (blob) {
        if (token !== humanSpeakToken) return;
        humanSpeakTimer = window.setTimeout(
          finish,
          Math.min(120000, 15000 + whole.length * 500)
        );
        playTtsBlob(blob, fireAudioStart).then(
          function () {
            finish();
          },
          function () {
            startChunked();
          }
        );
      },
      function () {
        startChunked();
      }
    );
  }

  function speakChunkedAudio() {
    var batchId = 'b' + token + '_' + Date.now().toString(36);
    ensureHumanVoice();
    // 单句失败先自重试一次（带 batch 走 burst 配额），还不行才降级
    function fetchChunkWithRetry(text) {
      return fetchTtsAudio(text, 25000, 0, batchId)
        .catch(function () {
          return null;
        })
        .then(function (blob) {
          if (blob) return blob;
          return fetchTtsAudio(text, 25000, 0, batchId).catch(function () {
            return null;
          });
        });
    }
    // 最多 3 路并发，避免撞上游限流；其余排队，首句仍立即发出
    var MAX_INFLIGHT = 3;
    var resolvers = [];
    var pending = chunks.map(function () {
      return new Promise(function (resolve) {
        resolvers.push(resolve);
      });
    });
    var nextFetch = 0;
    var inFlight = 0;
    function pump() {
      if (token !== humanSpeakToken) return;
      while (inFlight < MAX_INFLIGHT && nextFetch < chunks.length) {
        (function (i) {
          inFlight += 1;
          var settled = false;
          var done = function (v) {
            if (settled) return;
            settled = true;
            inFlight -= 1;
            resolvers[i](v);
            pump();
          };
          var p = fetchChunkWithRetry(chunks[i]);
          var timeout = new Promise(function (resolve) {
            window.setTimeout(function () {
              resolve(null);
            }, 30000);
          });
          // 注意：超时 resolve(null) 后原请求仍在后台跑，取先到者；token 失效时直接丢弃
          Promise.race([p, timeout]).then(done);
        })(nextFetch);
        nextFetch += 1;
      }
    }
    pump();
    humanSpeakTimer = window.setTimeout(
      finish,
      Math.min(120000, 15000 + whole.length * 500)
    );
    var idx = 0;
    var failCount = 0;
    var wholeTried = false;
    function speakWholeRemaining(fromIdx) {
      // 坏句累计 2 句：把剩下的一次性整段补发（1 个上游调用，并发压力最小），成了就接上，败了才逐句降级
      var rest = chunks.slice(fromIdx).join('');
      fetchTtsAudio(rest, 30000, 0, batchId).then(
        function (blob) {
          if (token !== humanSpeakToken) return;
          if (blob) {
            playTtsBlob(blob, fireAudioStart).then(
              function () {
                idx = chunks.length;
                finish();
              },
              function () {
                speakBrowserChunk(fromIdx, next);
              }
            );
          } else {
            speakBrowserChunk(fromIdx, next);
          }
        },
        function () {
          if (token !== humanSpeakToken) return;
          speakBrowserChunk(fromIdx, next);
        }
      );
    }
    function next() {
      if (token !== humanSpeakToken) return;
      if (idx >= chunks.length) {
        finish();
        return;
      }
      var i = idx;
      idx += 1;
      pending[i].then(function (blob) {
        if (token !== humanSpeakToken) return;
        if (blob) {
          playTtsBlob(blob, fireAudioStart).then(next, function () {
            speakBrowserChunk(i, next);
          });
        } else if (!wholeTried && (failCount += 1) >= 2) {
          wholeTried = true;
          speakWholeRemaining(i);
        } else {
          speakBrowserChunk(i, next);
        }
      });
    }
    next();
  }

  function speakBrowserChunk(i, done) {
    // 极小概率：单句服务端失败，仅该句用浏览器音补上，不断链
    if (!window.speechSynthesis) {
      done();
      return;
    }
    try {
      fireAudioStart();
      speakChunk(chunks[i], i, chunks.length, done, done);
    } catch (e) {
      done();
    }
  }
  function startChunked() {
    if (token !== humanSpeakToken) return;
    const chunks = toSpeakChunks(text);
    if (!chunks.length) {
      finish();
      return;
    }
    if (!window.speechSynthesis) {
      fireAudioStart();
      humanSpeakTimer = window.setTimeout(finish, Math.min(24000, 1400 + String(text).length * 100));
      return;
    }
  try {
    window.speechSynthesis.cancel();
    ensureHumanVoice();
    let i = 0;
    function next() {
      if (token !== humanSpeakToken) return;
      if (i >= chunks.length) {
        finish();
        return;
      }
      const chunk = chunks[i];
      const idx = i;
      i += 1;
      fireAudioStart();
      speakChunk(
        chunk,
        idx,
        chunks.length,
        function () {
          if (token !== humanSpeakToken) return;
          humanSpeakStepTimer = window.setTimeout(next, 150);
        },
        function () {
          if (token !== humanSpeakToken) return;
          humanSpeakStepTimer = window.setTimeout(next, 80);
        }
      );
    }
    const totalMs = 1800 + String(text).length * 160;
    humanSpeakTimer = window.setTimeout(finish, Math.min(45000, totalMs));
    if (!humanVoice) {
      window.speechSynthesis.onvoiceschanged = function () {
        ensureHumanVoice();
      };
      window.setTimeout(function () {
        if (token !== humanSpeakToken) return;
        ensureHumanVoice();
        next();
      }, 180);
    } else {
      next();
    }
  } catch (e) {
    humanSpeakTimer = window.setTimeout(finish, 1600);
  }
  }
}

function setHumanSpeech(text, speak, onDone) {
  if (humanSpeechEl) {
    if (text) {
      humanSpeechEl.hidden = false;
      humanSpeechEl.textContent = text;
    } else {
      humanSpeechEl.textContent = '';
      humanSpeechEl.hidden = true;
    }
  }
  if (speak && text) {
    // 思考动画延续到真正出声：出声回调里再撤思考、挂说话态
    speakHuman(text, onDone, function () {
      setHumanThinking(false);
      if (humanFigureEl) {
        humanFigureEl.classList.remove('is-speaking');
        void humanFigureEl.offsetWidth;
        humanFigureEl.classList.add('is-speaking');
      }
      avatarSetState('speaking');
    });
  } else if (typeof onDone === 'function') {
    onDone();
  }
}

function folkMeaningForName(name) {
  const n = String(name || '');
  if (/鱼|锦鲤|鲤/.test(n)) return '哎，这鱼捏得好。胶东过年就爱摆这个，图个年年有余。';
  if (/桃|寿/.test(n)) return '寿桃这口彩正。给长辈贺寿，圆圆满满的，看着就喜庆。';
  if (/莲|荷/.test(n)) return '莲花取的是连年的意思。瓣要一层一层开，别糊成一团。';
  if (/凤|鸡|鸟/.test(n)) return '禽鸟这造型，办喜事常用，图个吉祥、往高处走。';
  if (/花|菊|梅/.test(n)) return '花瓣这活是细功夫。层次清楚了，才叫花饽饽，不是普通馒头。';
  return '胶东饽饽啊，讲究神似。像那么回事，口彩就立住了。';
}

function buildHumanReview() {
  if (!loadedModels.length) {
    return '我瞅了一眼，案板还空着哩。你先从右边把饽饽拖过来，捏出个样子。翻折、旋收有了，我再帮你看气排干净没。';
  }
  const names = loadedModels.map(function (m) {
    return m.name;
  });
  const unique = [];
  names.forEach(function (n) {
    if (unique.indexOf(n) < 0) unique.push(n);
  });
  const count = loadedModels.length;
  const dyed = loadedModels.filter(function (m) {
    return m.color != null;
  });
  const colorHint = dyed.length ? colorNameFromHex(dyed[dyed.length - 1].color) : '';
  const spread = loadedModels.some(function (m) {
    return Math.abs(m.wrapper.position.x) > 0.2 || Math.abs(m.wrapper.position.z) > 0.2;
  });
  const sizes = loadedModels.map(function (m) {
    return m.wrapper.scale.x;
  });
  const sizeSpread = Math.max.apply(null, sizes) - Math.min.apply(null, sizes);
  const lines = [];
  lines.push('来，我帮你看看这盘。');
  if (count === 1) {
    lines.push('这一件，' + unique[0] + '，轮廓倒是有了。');
    lines.push('就是翻折旋收还差一口气。边角再收一收，气才能排干净，面才筋。');
    lines.push(folkMeaningForName(unique[0]));
    lines.push(
      colorHint
        ? colorHint + '揉进去了，看着喜庆。可别光靠颜色撑，层次得做出来。'
        : '还是原色面团。加点甜菜红、南瓜黄，年味一下子就上来，也不跟别人一个样。'
    );
  } else {
    lines.push(
      '哟，案板上搁了 ' +
        count +
        ' 件，' +
        unique.slice(0, 3).join('、') +
        (unique.length > 3 ? '这些' : '') +
        '。热闹是热闹。'
    );
    lines.push('就是别挤成一堆。大小错开，才像过年那一桌全席饽饽。');
    lines.push(folkMeaningForName(unique[0]));
    lines.push(
      colorHint
        ? colorHint + '上了，好看。旋收再做干净点，筋度就够了。'
        : '颜色还单。红黄绿一配，才叫花饽饽，也不容易跟别人撞。'
    );
  }
  if (spread) lines.push('位置稍偏了点，往当中拢一拢，更像供桌上摆的。');
  if (sizeSpread > 0.35) lines.push('大小有对比，主次清楚，这点我喜欢。');
  lines.push('纹样清楚、口彩立住，慢慢捏，手就熟了。');
  return lines.join('');
}

const HUABOBO_MOTIFS = [
  {
    id: 'long',
    name: '龙',
    folk:
      '龙纹花饽饽多用于贺岁、祭神和男方礼席，取威严吉祥、风调雨顺。胶东讲究龙须、龙鳞一层一层刻出来，鳞片乱了口彩就散。龙凤成对时，龙在左、凤在右，这是老规矩。'
  },
  {
    id: 'feng',
    name: '凤',
    folk:
      '凤纹多见于婚嫁花饽饽，图祥瑞、美满。凤羽要有开合，尾巴散得开才像凤，不能捏成一只普通鸟。和龙配在一起叫龙凤呈祥，是胶东喜饽饽最常见的一对。'
  },
  {
    id: 'yu',
    name: '鱼',
    folk:
      '鱼取年年有余。过年蒸鱼饽饽、摆面鱼，图的是衣食丰盈。鱼身要有弧度，鳞片整齐，眼睛点得精神。胶东沿海人家还常拿它祭海、祭祖。'
  },
  {
    id: 'tao',
    name: '寿桃',
    folk:
      '桃是贺寿的。给长辈过寿蒸寿桃饽饽，圆、鼓、带桃尖，寓意福寿康宁。叶子贴在一侧，红尖一点，才像仙桃，不能捏成普通馒头。'
  },
  {
    id: 'lian',
    name: '莲花',
    folk:
      '莲花取连年、和美，婚礼上也图连生贵子。瓣要一层一层打开，芯要收住。胶东有的村子过节蒸莲蓬，籽粒点上，才算完整。'
  },
  {
    id: 'jubaopen',
    name: '聚宝盆',
    folk:
      '聚宝盆是招财进宝的造型，年节、开业、新居常用。盆口要圆、腹要鼓，边上可以贴元宝或钱纹。讲究的是聚气，口不能敞得太大。'
  },
  {
    id: 'yuanbao',
    name: '元宝',
    folk:
      '元宝饽饽图财运。两头翘、中间鼓，才像金元宝。新居搬家、开市、过年摆一盘，图的是家底厚、来年顺。'
  },
  {
    id: 'hua',
    name: '团花',
    folk:
      '团花、牡丹这类纹样图富贵圆满。花心要有层次，瓣要分得出前后。胶东花饽饽讲究「花开有心」，空心一团就没了讲究。'
  }
];

function captureElementFrame(el) {
  const srcW = el.videoWidth || el.naturalWidth || 640;
  const srcH = el.videoHeight || el.naturalHeight || 480;
  const maxW = 960;
  const scale = Math.min(1, maxW / Math.max(srcW, 1));
  const c = document.createElement('canvas');
  c.width = Math.max(2, Math.round(srcW * scale));
  c.height = Math.max(2, Math.round(srcH * scale));
  const ctx = c.getContext('2d');
  ctx.drawImage(el, 0, 0, c.width, c.height);
  return c;
}

function analyzeHuaboboStill(sourceEl) {
  const info = {
    samples: 0,
    warm: 0,
    gold: 0,
    green: 0,
    pink: 0,
    bright: 0,
    dark: 0,
    sat: 0,
    edges: 0,
    centerMass: 0,
    aspect: 1,
    hash: 1
  };
  try {
    const full = captureElementFrame(sourceEl);
    info.aspect = full.width / Math.max(full.height, 1);
    const c = document.createElement('canvas');
    const w = 96;
    const h = Math.max(48, Math.round(96 / info.aspect));
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    ctx.drawImage(full, 0, 0, w, h);
    const data = ctx.getImageData(0, 0, w, h).data;
    const cx = w / 2;
    const cy = h / 2;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = (y * w + x) * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        info.samples += 1;
        const mx = Math.max(r, g, b);
        const mn = Math.min(r, g, b);
        const sat = mx ? (mx - mn) / mx : 0;
        info.sat += sat;
        const lum = (r + g + b) / 3;
        if (lum > 168) info.bright += 1;
        if (lum < 70) info.dark += 1;
        if (r > g + 18 && r > b + 18) info.warm += 1;
        if (r > 150 && g > 110 && b < 120 && r - b > 40) info.gold += 1;
        if (g > r + 8 && g > b) info.green += 1;
        if (r > 150 && b > 110 && g < r - 10) info.pink += 1;
        const dx = x - cx;
        const dy = y - cy;
        if (dx * dx + dy * dy < (w * w) / 10 && lum < 200 && lum > 40) info.centerMass += 1;
        const iRight = (y * w + x + 1) * 4;
        const iDown = ((y + 1) * w + x) * 4;
        const lumR = (data[iRight] + data[iRight + 1] + data[iRight + 2]) / 3;
        const lumD = (data[iDown] + data[iDown + 1] + data[iDown + 2]) / 3;
        if (Math.abs(lum - lumR) + Math.abs(lum - lumD) > 48) info.edges += 1;
        info.hash = (info.hash * 33 + r + g * 3 + b * 7 + x * y) % 1000003;
      }
    }
  } catch (e) {
    console.warn('[studio] 实物图识别取样失败', e);
  }
  const n = Math.max(info.samples, 1);
  const ratios = {
    warm: info.warm / n,
    gold: info.gold / n,
    green: info.green / n,
    pink: info.pink / n,
    bright: info.bright / n,
    dark: info.dark / n,
    sat: info.sat / n,
    edges: info.edges / n,
    center: info.centerMass / n,
    aspect: info.aspect,
    hash: info.hash
  };
  const scores = {
    long: ratios.gold * 1.4 + ratios.warm * 0.6 + (ratios.aspect > 1.15 ? 0.25 : 0) + (ratios.edges > 0.12 ? 0.2 : 0),
    feng: ratios.pink * 1.3 + ratios.warm * 0.7 + ratios.gold * 0.4 + (ratios.aspect > 1.05 ? 0.15 : 0),
    yu: ratios.gold * 0.9 + (ratios.aspect > 1.25 ? 0.45 : 0) + ratios.edges * 0.8 + (ratios.green > 0.08 ? 0.1 : 0),
    tao: ratios.warm * 1.1 + (ratios.aspect < 0.95 ? 0.35 : 0) + ratios.center * 0.8 + (ratios.pink > 0.08 ? 0.2 : 0),
    lian: ratios.pink * 1.2 + ratios.green * 1.1 + (ratios.aspect < 1.08 ? 0.2 : 0) + ratios.center * 0.4,
    jubaopen: ratios.gold * 1.1 + (ratios.aspect > 0.95 && ratios.aspect < 1.25 ? 0.3 : 0) + ratios.center * 0.5,
    yuanbao: ratios.gold * 1.3 + (ratios.aspect > 1.2 ? 0.35 : 0) + (ratios.bright > 0.3 ? 0.15 : 0),
    hua: ratios.pink * 0.8 + ratios.warm * 0.5 + ratios.edges * 0.7 + (ratios.sat > 0.22 ? 0.2 : 0)
  };
  const seed = ratios.hash % 97;
  const ranked = HUABOBO_MOTIFS.map(function (m) {
    return { motif: m, score: (scores[m.id] || 0) + (seed % (m.id.length + 5)) / 80 };
  }).sort(function (a, b) {
    return b.score - a.score;
  });
  const motifs = [ranked[0].motif];
  if (ranked[1] && ranked[1].score > ranked[0].score * 0.72) motifs.push(ranked[1].motif);
  const craft =
    ratios.edges > 0.16 ? 'fine' : ratios.edges > 0.1 ? 'ok' : 'soft';
  const light = ratios.bright < 0.22 || ratios.dark > 0.28 ? 'dim' : ratios.bright > 0.55 ? 'harsh' : 'good';
  return { motifs: motifs, craft: craft, light: light, ratios: ratios, seed: seed };
}

function pickVariant(list, seed, salt) {
  if (!list || !list.length) return '';
  return list[Math.abs(seed + salt) % list.length];
}

function buildRealReview(rec) {
  const motifs = (rec && rec.motifs) || [];
  const names = motifs.map(function (m) {
    return m.name;
  });
  const main = names[0] || '团花';
  const second = names[1] || '';
  const seed = (rec && rec.seed) || 3;
  const craft = rec && rec.craft;
  const light = rec && rec.light;
  const warm = rec && rec.ratios ? rec.ratios.warm : 0;
  const gold = rec && rec.ratios ? rec.ratios.gold : 0;
  const lines = [];
  lines.push(
    pickVariant(
      [
        '这回评的是镜头里这件真饽饽，不是案板上的数字模型。画面定住了，我细瞅。',
        '好，实拍定格了。数字版是看 3D，这回我对着这张真饽饽照片说。',
        '行，真家伙拍下来了。我按画面里的造型、纹样给你评，跟点评数字模型不是一回事。'
      ],
      seed,
      1
    )
  );
  lines.push(
    second
      ? pickVariant(
          [
            '我认出来了，主纹是' + main + '，旁边还带着' + second + '的意思。',
            '造型往' + main + '上靠，' + second + '的影子也有。胶东饽饽常这么配。',
            '画面里' + main + '立住了，' + second + '做点缀，口彩就丰富了。'
          ],
          seed,
          2
        )
      : pickVariant(
          [
            '这件我看成' + main + '。轮廓有了，神似比形似要紧。',
            '纹样往' + main + '上走。一眼能认出来，这才叫花饽饽。',
            '造型是' + main + '。胶东人看饽饽，先认口彩，再看做工。'
          ],
          seed,
          3
        )
  );
  if (craft === 'fine') {
    lines.push(
      pickVariant(
        [
          '做工这边，翻折、旋收比较利落，边缘清楚，纹样没糊成一团，这点好。',
          '刀口、剪纹还干净。层次分开了，远看也立得住。',
          '细处下了功夫。鳞片也好、花瓣也好，能数出前后，这才像手艺。'
        ],
        seed,
        4
      )
    );
    lines.push(
      pickVariant(
        [
          '不足也有：气若再排一排，表面还能更光、更筋，不像刚出锅就塌。',
          '还差一口气。主纹再鼓一点，配饰再收一点，主次更清楚。',
          '好看是好看，边角再抿一抿，才不像急着出锅的。'
        ],
        seed,
        5
      )
    );
  } else if (craft === 'ok') {
    lines.push(
      pickVariant(
        [
          '整体能看。' + main + '的意思在，可层次还浅，远看像，近看有点糊。',
          '中等手艺。轮廓立住了，细纹还软，剪刻再深一点就精神了。',
          '能认出来，这已经及格。就是翻折的边还圆，该方的方，该尖的尖。'
        ],
        seed,
        6
      )
    );
    lines.push(
      pickVariant(
        [
          '不足在旋收。气排不干净，蒸完容易胖、容易糊纹。手上再稳一稳。',
          '染色和造型还没咬死。纹样清楚了，颜色才帮得上忙，别反过来。',
          '再练一练推揉翻收。面筋够了，' + main + '才不会瘪。'
        ],
        seed,
        7
      )
    );
  } else {
    lines.push(
      pickVariant(
        [
          '造型还含糊。' + main + '的意思要靠纹样说话，现在边太软，像普通馒头。',
          '神似不够。花饽饽忌讳圆囵一块，该有的棱、瓣、鳞得刻出来。',
          '一眼还认不太准。主纹再夸张一点，口彩才站得住。'
        ],
        seed,
        8
      )
    );
    lines.push(
      pickVariant(
        [
          '先把翻折、旋收做干净。气排出来，面才筋，纹样才贴得住。',
          '别急着上色。形没有，颜色盖不住。刀、剪、按，三下就有层次。',
          '不足明显在层次。一层一层做，' + main + '才会从面里「长」出来。'
        ],
        seed,
        9
      )
    );
  }
  if (warm > 0.16 || gold > 0.1) {
    lines.push(
      pickVariant(
        [
          '色走得喜庆，红黄一衬，年味就出来了。别把主纹盖死就行。',
          '染色够味。胶东饽饽就爱这股红火，可留一点面本色，才有体积。',
          '颜色帮了造型。再注意深浅过渡，' + main + '会更精神。'
        ],
        seed,
        10
      )
    );
  } else {
    lines.push(
      pickVariant(
        [
          '这件偏素。素也成，全靠纹样吃饭，所以层次更不能省。',
          '原色面也有味道。要是再点一点甜菜红、南瓜黄，口彩更响。',
          '素净倒耐看。就怕远看没精神，主纹再鼓一点就好。'
        ],
        seed,
        11
      )
    );
  }
  if (light === 'dim') {
    lines.push('光暗了点，细纹我看不全。下次正面打亮再拍，评得更准。');
  } else if (light === 'harsh') {
    lines.push('光太冲，高光把纹样洗白了。侧一点光，凹凸才清楚。');
  }
  lines.push(
    pickVariant(
      [
        '真饽饽就这回事：认得出纹样，做得有层次，摆上桌才像那么回事。',
        '数字模型捏两下就成，真面得靠手上的劲。你这件有底了，接着练。',
        '评完了。想听这纹样图什么口彩，就点「讲解民俗寓意」。'
      ],
      seed,
      12
    )
  );
  return lines.join('');
}

function buildFolkTalk(rec) {
  const motifs = (rec && rec.motifs) || [];
  if (!motifs.length) {
    return '胶东花饽饽图的是口彩。龙凤鱼桃莲花元宝，各有各的讲究。你这件再拍清楚点，我能对着纹样细说。';
  }
  const parts = ['对着这张定格的真饽饽，我把纹样的讲究给你掰开。'];
  motifs.forEach(function (m) {
    parts.push(m.name + '。' + m.folk);
  });
  if (motifs.length > 1) {
    parts.push(
      '两样配在一起，图的是口彩叠加，别抢戏。主纹大、配纹小，供桌上才好看。'
    );
  }
  parts.push('习俗上，什么节、什么人、什么席，用哪一样饽饽，老辈心里都有谱。你捏的时候先想清楚送给谁。');
  return parts.join('');
}

function afterDigitalReviewSpoken() {
  // 语音播报可能很晚才结束：期间用户已经改去拍实物/结束交互的，别再改状态
  if (humanPhase !== 'reviewing' || humanReviewKind !== 'digital') return;
  setHumanActions('wrapup');
  setStatus('数字版点评完成，可继续或结束');
  if (hintStatusEl) hintStatusEl.textContent = '继续点评 3D 模型，或结束交互';
}

function afterRealReviewSpoken() {
  if (humanPhase !== 'reviewing' || humanReviewKind !== 'real') return;
  setHumanActions('realFollowup');
  setStatus('实物点评完成，可听民俗寓意或结束评价');
  if (hintStatusEl) hintStatusEl.textContent = '讲解民俗寓意，或结束本次实物评价';
}

function stopRealReviewCamera() {
  if (realReviewStream) {
    realReviewStream.getTracks().forEach(function (t) {
      t.stop();
    });
    realReviewStream = null;
  }
  if (realCamVideo) realCamVideo.srcObject = null;
  if (realCamOverlay) realCamOverlay.hidden = true;
  if (viewport) viewport.classList.remove('is-real-shooting');
}

function clearRealFreeze() {
  if (realFreezeEl) {
    realFreezeEl.hidden = true;
    realFreezeEl.removeAttribute('src');
    realFreezeEl.classList.remove('is-settled');
  }
  if (viewport) viewport.classList.remove('is-real-frozen');
  lastRealRecognition = null;
  setHumanFsCard(false);
}

function resetHumanIdle() {
  realReviewBusy = false;
  stopHumanSpeech();
  setHumanThinking(false);
  stopRealReviewCamera();
  clearRealFreeze();
  setHumanSpeech('', false);
  setHumanActions('idle');
  if (humanFigureEl) humanFigureEl.classList.remove('is-speaking');
  avatarSetState('idle');
  if (!humanAvailable) return;
  setStatus('数字人已待机');
  if (hintStatusEl) hintStatusEl.textContent = '可再次开始数字人交互';
}

function startHumanSession() {
  if (!humanAvailable || !humanAvatar || !humanAvatar.isReady) {
    setStatus('数字人暂时不可用，请联系管理员启用');
    return;
  }
  stopRealReviewCamera();
  clearRealFreeze();
  setHumanActions('greeting');
  // 打招呼：抬右手挥两下，同时开口问候
  avatarGesture('wave');
  // 问候语也要走 TTS 合成：先挂思考动画，出声时自动切换说话态
  setHumanThinking(true);
  setHumanSpeech(HUMAN_GREETING, true, function () {
    // 问候语期间用户可能已经点了点评/拍摄：别把状态拽回选择面板，会把刚浮出的截图收掉
    if (humanPhase !== 'greeting') return;
    setHumanActions('choose');
    setStatus('请选择点评数字版或真实实物');
    if (hintStatusEl) hintStatusEl.textContent = '选择一种点评方式';
  });
}

async function reviewDigitalWork() {
  clearRealFreeze();
  stopRealReviewCamera();
  setHumanActions('reviewing');
  humanReviewKind = 'digital';
  // 全屏时把案板上的数字版花饽饽拍成一张截图，浮在数字人旁边对着点评；
  // 非全屏开评的，之后切全屏由 syncDigitalShotInFullscreen 补拍
  lastDigitalShot = '';
  if (humanFullscreen) {
    const shot = loadedModels.length
      ? captureDigitalShot() || captureWorkThumbnail()
      : '';
    lastDigitalShot = shot || '';
    if (shot) showHumanShot(shot);
    else hideHumanShot();
  }
  const localText = buildHumanReview();
  setStatus(loadedModels.length ? '正在点评数字版花饽饽（3D 模型）…' : '案板为空，已给出提示');
  if (hintStatusEl) hintStatusEl.textContent = '数字版：点评案板上的 3D 模型';
  // 思考态：AI 出结果前只做动画 + 静态提示，不发声
  setHumanThinking(true);
  setHumanSpeech('嗯，我先瞅瞅这盘……', false);
  let text = null;
  try {
    const seen = [];
    loadedModels.forEach(function (rec) {
      if (rec && rec.name && seen.indexOf(rec.name) < 0 && seen.length < 6) seen.push(rec.name);
    });
    text = await fetchReviewText({
      kind: 'digital',
      motifs: [],
      craft: 'ok',
      light: 'good',
      title: seen.slice(0, 3).join('、'),
      extra: '案板上有' + loadedModels.length + '件模型' + (seen.length ? '：' + seen.join('、') : '')
    });
  } catch (e) {
    console.warn('[studio] AI 点评不可用，用本地话术', e && e.message);
  }
  setHumanSpeech(text || localText, true, afterDigitalReviewSpoken);
}

async function startRealReviewCamera() {
  if (realReviewBusy) return;
  clearRealFreeze();
  hideHumanShot();
  setHumanActions('camera');
  if (arMode) stopAR();
  if (!window.ZJS || !ZJS.Camera) {
    setHumanSpeech('这摄像头还没准备好。你刷新一下页面，咱们再试。', true, function () {
      setHumanActions('choose');
    });
    return;
  }
  try {
    realReviewStream = await ZJS.Camera.requestVideoStream({ preferEnvironment: true });
    if (realCamVideo) {
      realCamVideo.srcObject = realReviewStream;
      realCamVideo.muted = true;
      realCamVideo.setAttribute('playsinline', 'true');
      try {
        await realCamVideo.play();
      } catch (e) {}
    }
    if (realCamOverlay) realCamOverlay.hidden = false;
    if (viewport) viewport.classList.add('is-real-shooting');
    setStatus('摄像头已开启：对准真实花饽饽，点「确定」拍摄');
    if (hintStatusEl) hintStatusEl.textContent = '实物点评：拍摄真饽饽，不是 3D 模型';
    setHumanSpeech('把真饽饽对着镜头，摆正了点「确定」。我按实拍图认造型、评做工。', true);
  } catch (e) {
    const hint =
      ZJS.Camera && ZJS.Camera.friendlyCameraError
        ? ZJS.Camera.friendlyCameraError(e)
        : e.message || '无法打开摄像头';
    setHumanSpeech('摄像头没打开。' + hint + ' 你允许一下权限，或者先评数字版也行。', true, function () {
      if (humanPhase !== 'idle') setHumanActions('choose');
    });
  }
}

function cancelRealReviewCamera() {
  stopRealReviewCamera();
  setHumanActions('choose');
  setStatus('已取消实物拍摄');
  if (hintStatusEl) hintStatusEl.textContent = '选择点评数字版或真实实物';
}

function settleRealFreezePhoto(dataUrl) {
  return new Promise(function (resolve) {
    if (!realFreezeEl || !dataUrl) {
      resolve();
      return;
    }
    realFreezeEl.classList.remove('is-settled');
    realFreezeEl.src = dataUrl;
    realFreezeEl.hidden = false;
    if (viewport) viewport.classList.add('is-real-frozen');
    void realFreezeEl.offsetWidth;
    window.setTimeout(function () {
      realFreezeEl.classList.add('is-settled');
      // 全屏时定格照也占右侧卡片位，舞台同步让位
      setHumanFsCard(true);
    }, 40);
    window.setTimeout(resolve, 820);
  });
}

/** 拍摄门禁：按"确定"前先看一帧亮度和清晰度太暗/太亮/太糊直接拦下不浪费一次识图 */
function assessLiveFrameQuality(videoEl) {
  try {
    const vw = videoEl.videoWidth || 640;
    const vh = videoEl.videoHeight || 480;
    const w = 96;
    const h = Math.max(48, Math.round((96 * vh) / vw));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(videoEl, 0, 0, w, h);
    const d = ctx.getImageData(0, 0, w, h).data;
    const lum = new Float32Array(w * h);
    let sum = 0;
    for (let i = 0; i < w * h; i++) {
      const l = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
      lum[i] = l;
      sum += l;
    }
    const mean = sum / (w * h);
    if (mean < 55) return { ok: false, reason: 'dark' };
    if (mean > 205) return { ok: false, reason: 'bright' };
    let acc = 0;
    let n = 0;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        const i = y * w + x;
        const lap = 4 * lum[i] - lum[i - 1] - lum[i + 1] - lum[i - w] - lum[i + w];
        acc += lap * lap;
        n += 1;
      }
    }
    if (n && acc / n < 25) return { ok: false, reason: 'blurry' };
    return { ok: true };
  } catch (e) {
    return { ok: true };
  }
}

/** 低置信度时的诚实话术：说清原因请用户重拍不再用本地猜测硬评 */
function buildRetakeHint(recog, unknownMotif) {
  if (unknownMotif) return '嗯这张我没认出来是哪种饽饽。你把纹样摆正、靠近点再点一次确定我重看。';
  const light = recog && recog.light;
  const craft = recog && recog.craft;
  const motifs = (recog && recog.motifs) || [];
  if (light === 'dim') return '这张有点暗我看不清纹样。开灯或靠窗亮处再点一次确定。';
  if (light === 'harsh') return '这张太亮了纹样被洗白了。避开直射光再点一次确定。';
  if (craft === 'soft') return '这张有点糊层次看不清。拿稳、靠近饽饽再点一次确定。';
  if (motifs.length > 1) {
    return '这张像' + motifs[0].name + '又带点' + motifs[1].name + '的意思我拿不准。换个角度再点一次确定。';
  }
  return '这张我没看太清换个角度、靠近点再点一次确定。';
}

async function confirmRealReviewShot() {
  if (realReviewBusy) return;
  if (!realCamVideo || !realCamVideo.srcObject) {
    setHumanSpeech('画面还没出来。你对着饽饽再点一次确定。', true);
    return;
  }
  const quality = assessLiveFrameQuality(realCamVideo);
  if (!quality.ok) {
    const hint =
      quality.reason === 'dark'
        ? '画面太暗了我看不清。开灯或到亮处、靠近饽饽再点确定。'
        : quality.reason === 'bright'
          ? '画面太亮了纹样被洗白了。避开直射光再点确定。'
          : '画面有点糊。拿稳手机、靠近饽饽再点确定。';
    setHumanSpeech(hint, true);
    return;
  }
  realReviewBusy = true;
  setHumanActions('reviewing');
  humanReviewKind = 'real';
  setStatus('正在捕获实拍图…');
  try {
    if (realCamVideo.readyState < 2) {
      await waitForNextFrame();
    }
    const frame = captureElementFrame(realCamVideo);
    const dataUrl = frame.toDataURL('image/jpeg', 0.9);
    // 思考态：识图 + 点评出结果前只做动画，不发声
    setHumanThinking(true);
    setHumanSpeech('嗯，我瞅瞅这真饽饽……', false);
    let recog = null;
    let aiUnclear = false;
    let aiDown = false;
    let unknownMotif = false;
    try {
      recog = await identifyMotifViaAI(dataUrl);
      const conf = recog && typeof recog.confidence === 'number' ? recog.confidence : 0.7;
      if (!recog || recog.suggestRetake || conf < 0.55) aiUnclear = true;
    } catch (e) {
      if (e && e.code === 'unknown') {
        aiUnclear = true;
        unknownMotif = true;
      } else {
        aiDown = true;
        console.warn('[studio] AI 识图不可用回退本地识别', e && e.message);
      }
    }
    if (!recog) recog = analyzeHuaboboStill(realCamVideo);
    // AI 明确说看不清：诚实重拍不用本地猜测硬评；AI 挂了才走本地兜底老路
    if (aiUnclear && !aiDown) {
      lastRealRecognition = recog;
      stopRealReviewCamera();
      await settleRealFreezePhoto(dataUrl);
      setStatus('识别置信度不足建议重拍');
      setHumanSpeech(buildRetakeHint(recog, unknownMotif), true, function () {
        if (humanPhase === 'idle') return;
        realReviewBusy = false;
        clearRealFreeze();
        startRealReviewCamera();
      });
      return;
    }
    lastRealRecognition = recog;
    stopRealReviewCamera();
    await settleRealFreezePhoto(dataUrl);
    setStatus('正在识别造型与纹样…');
    let text = null;
    try {
      text = await fetchReviewText({
        kind: 'real',
        motifs: (lastRealRecognition.motifs || []).map(function (m) { return m.id; }),
        craft: lastRealRecognition.craft,
        light: lastRealRecognition.light
      });
    } catch (e) {
      console.warn('[studio] AI 点评不可用，用本地话术', e && e.message);
    }
    text = text || buildRealReview(lastRealRecognition);
    setHumanSpeech(text, true, function () {
      realReviewBusy = false;
      afterRealReviewSpoken();
    });
  } catch (e) {
    realReviewBusy = false;
    console.warn('[studio] 实物拍摄失败', e);
    setHumanSpeech('这张没拍住。你对着饽饽再来一次确定。', true, function () {
      startRealReviewCamera();
    });
  }
}

function explainRealFolk() {
  if (humanPhase === 'idle') return;
  const text = buildFolkTalk(lastRealRecognition);
  setStatus('正在讲解民俗寓意');
  setHumanSpeech(text, true, function () {
    if (humanPhase === 'idle') return;
    setHumanActions('realFollowup');
  });
}

function setupHumanInteraction() {
  const startBtn = document.getElementById('btn-human-start');
  const digitalBtn = document.getElementById('btn-human-digital');
  const realBtn = document.getElementById('btn-human-real');
  const continueBtn = document.getElementById('btn-human-continue');
  const endBtn = document.getElementById('btn-human-end');
  const folkBtn = document.getElementById('btn-human-folk');
  const realEndBtn = document.getElementById('btn-human-real-end');
  const confirmCam = document.getElementById('btn-real-cam-confirm');
  const cancelCam = document.getElementById('btn-real-cam-cancel');
  if (humanFsBtn) {
    humanFsBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setHumanFullscreen(!humanFullscreen);
    });
  }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !humanFullscreen) return;
    // 摄像头开着时先退摄像头，再按一次才退出全屏
    if (humanPhase === 'camera') {
      e.preventDefault();
      cancelRealReviewCamera();
      return;
    }
    e.preventDefault();
    setHumanFullscreen(false);
  });
  if (startBtn) startBtn.addEventListener('click', startHumanSession);
  if (digitalBtn) digitalBtn.addEventListener('click', reviewDigitalWork);
  // 案板下方的快捷入口：和数字人那块「点评数字版花饽饽」是同一个动作
  const boardReviewBtn = document.getElementById('btn-board-review');
  if (boardReviewBtn) {
    boardReviewBtn.addEventListener('pointerdown', function (e) {
      e.stopPropagation();
    });
    boardReviewBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      triggerBoardReview();
    });
  }
  if (realBtn) realBtn.addEventListener('click', startRealReviewCamera);
  if (continueBtn) {
    continueBtn.addEventListener('click', function () {
      stopHumanSpeech();
      clearRealFreeze();
      setHumanActions('choose');
      avatarSetState('idle');
      setStatus('请选择点评数字版或真实实物');
    });
  }
  if (endBtn) endBtn.addEventListener('click', resetHumanIdle);
  if (folkBtn) folkBtn.addEventListener('click', explainRealFolk);
  if (realEndBtn) realEndBtn.addEventListener('click', resetHumanIdle);
  if (confirmCam) confirmCam.addEventListener('click', confirmRealReviewShot);
  if (cancelCam) cancelCam.addEventListener('click', cancelRealReviewCamera);
  if (window.speechSynthesis) {
    ensureHumanVoice();
    window.speechSynthesis.onvoiceschanged = function () {
      ensureHumanVoice();
    };
  }
  resetHumanIdle();
}

const interactPointer = new THREE.Vector2();
const interactRaycaster = new THREE.Raycaster();
const interactRight = new THREE.Vector3();
const interactForward = new THREE.Vector3();
const LONG_PRESS_MS = 120;
const DRAG_START_PX = 4;
const MODEL_SCALE_STEP = 1.12;
const DRAG_GAIN_KEY = 'zhijiansu_drag_gain';

function getDragGainMultiplier() {
  try {
    var v = parseFloat(localStorage.getItem(DRAG_GAIN_KEY) || '1');
    if (!isFinite(v)) return 1;
    return Math.min(2, Math.max(0.5, v));
  } catch (e) { return 1; }
}

function getAdaptiveDragGain() {
  var h = (canvas && canvas.clientHeight) || 600;
  return 0.012 * (h / 600) * getDragGainMultiplier();
}

let interactDrag = null;
let interactPressTimer = 0;
let interactPressStart = null;
let pinchState = null;
let orbitWasEnabled = true;

function eventClientPos(e, index) {
  if (e.touches && e.touches.length) {
    const t = e.touches[index || 0];
    return { x: t.clientX, y: t.clientY };
  }
  if (e.changedTouches && e.changedTouches.length) {
    const t = e.changedTouches[index || 0];
    return { x: t.clientX, y: t.clientY };
  }
  return { x: e.clientX, y: e.clientY };
}

function setInteractPointer(e, index) {
  const rect = canvas.getBoundingClientRect();
  const p = eventClientPos(e, index);
  interactPointer.x = ((p.x - rect.left) / rect.width) * 2 - 1;
  interactPointer.y = -((p.y - rect.top) / rect.height) * 2 + 1;
}

function findLoadedRecordFromObject(obj) {
  let cur = obj;
  while (cur) {
    for (let i = 0; i < loadedModels.length; i++) {
      const rec = loadedModels[i];
      if (rec.wrapper === cur || rec.mesh === cur) return rec;
    }
    cur = cur.parent;
  }
  return null;
}

function hitLoadedModelAtEvent(e) {
  if (!camera || !loadedModels.length) return null;
  setInteractPointer(e, 0);
  interactRaycaster.setFromCamera(interactPointer, camera);
  const meshes = [];
  loadedModels.forEach(function (rec) {
    rec.wrapper.traverse(function (child) {
      if (child.isMesh) meshes.push(child);
    });
  });
  const hits = interactRaycaster.intersectObjects(meshes, true);
  if (!hits.length) return null;
  const rec = findLoadedRecordFromObject(hits[0].object);
  if (!rec) return null;
  return { rec: rec, point: hits[0].point };
}

function setOrbitEnabled(on) {
  if (!controls) return;
  controls.enabled = on;
}

function beginModelTranslate(rec, hitPoint, clientX, clientY, vertical) {
  setActiveInstance(rec.instanceId);
  setOrbitEnabled(false);
  interactDrag = {
    rec: rec,
    startX: clientX,
    startY: clientY,
    startPos: rec.wrapper.position.clone(),
    grabY: rec.wrapper.position.y,
    vertical: !!vertical,
    moving: true
  };
  if (viewport) viewport.classList.add('is-model-drag');
  setStatus('平移「' + rec.name + '」· 左右/前后/上下' + (vertical ? '（已锁定上下）' : ''));
}

function applyModelTranslate(e) {
  if (!interactDrag || !interactDrag.rec) return;
  const rec = interactDrag.rec;
  const p = eventClientPos(e, 0);
  const shift = !!(e.shiftKey || interactDrag.vertical);
  const dx = p.x - interactDrag.startX;
  const dy = p.y - interactDrag.startY;
  const gain = getAdaptiveDragGain();

  camera.getWorldDirection(interactForward);
  interactForward.y = 0;
  if (interactForward.lengthSq() < 0.0001) interactForward.set(0, 0, 1);
  interactForward.normalize();
  interactRight.set(-interactForward.z, 0, interactForward.x).normalize();

  rec.wrapper.position.copy(interactDrag.startPos);
  if (shift) {
    rec.wrapper.position.y = interactDrag.grabY - dy * gain;
  } else {
    // 屏幕下移（dy>0）= 朝向相机（-forward），上移 = 远离；此前符号反了
    // 非 Shift 只走地面平面（x/z），高度保持不动；高度只在 Shift 锁定模式下调整
    rec.wrapper.position.x =
      interactDrag.startPos.x + interactRight.x * dx * gain - interactForward.x * dy * gain;
    rec.wrapper.position.z =
      interactDrag.startPos.z + interactRight.z * dx * gain - interactForward.z * dy * gain;
    rec.wrapper.position.y = interactDrag.grabY;
  }
  clampInstanceTransform(rec.wrapper);
}

function endModelTranslate() {
  if (interactPressTimer) {
    clearTimeout(interactPressTimer);
    interactPressTimer = 0;
  }
  interactPressStart = null;
  if (interactDrag) {
    interactDrag = null;
    if (viewport) viewport.classList.remove('is-model-drag');
    setOrbitEnabled(true);
  }
}

function pinchDistance(e) {
  if (!e.touches || e.touches.length < 2) return 0;
  return Math.hypot(
    e.touches[0].clientX - e.touches[1].clientX,
    e.touches[0].clientY - e.touches[1].clientY
  );
}

function startPinch(e) {
  const hit = hitLoadedModelAtEvent(e);
  const rec = (hit && hit.rec) || getActiveLoadedModel();
  if (!rec) return;
  setActiveInstance(rec.instanceId);
  orbitWasEnabled = controls ? controls.enabled : true;
  setOrbitEnabled(false);
  if (controls) controls.enableZoom = false;
  pinchState = {
    rec: rec,
    startDist: pinchDistance(e),
    startScale: rec.wrapper.scale.x
  };
  setStatus('双指缩放「' + rec.name + '」');
}

function movePinch(e) {
  if (!pinchState || !pinchState.startDist) return;
  const dist = pinchDistance(e);
  if (!dist) return;
  const factor = dist / pinchState.startDist;
  const s = pinchState.startScale * factor;
  pinchState.rec.wrapper.scale.setScalar(s);
  clampInstanceTransform(pinchState.rec.wrapper);
}

function endPinch() {
  if (!pinchState) return;
  pinchState = null;
  if (controls) controls.enableZoom = true;
  setOrbitEnabled(true);
}

/** 触屏优先设备（无精确指针） */
function isCoarsePointer() {
  try {
    return window.matchMedia && window.matchMedia('(pointer: coarse)').matches && !window.matchMedia('(pointer: fine)').matches;
  } catch (e) {
    return 'ontouchstart' in window;
  }
}

/** 操作提示卡：桌面 / 移动端都能折叠，折叠偏好记在本地 */
const HINT_COLLAPSED_KEY = 'zjs.studioHintCollapsed';

function syncHintToggleAria() {
  const card = document.querySelector('.studio-hint-card');
  if (!card) return;
  const title = card.querySelector('.studio-hint-card__title');
  if (title && title.setAttribute) {
    title.setAttribute('aria-expanded', card.classList.contains('is-collapsed') ? 'false' : 'true');
  }
}

function setHintCollapsed(on, persist) {
  const card = document.querySelector('.studio-hint-card');
  if (!card) return;
  card.classList.toggle('is-collapsed', !!on);
  syncHintToggleAria();
  if (persist) {
    try {
      localStorage.setItem(HINT_COLLAPSED_KEY, on ? '1' : '0');
    } catch (e) {}
  }
}

function setupHintCard() {
  const card = document.querySelector('.studio-hint-card');
  if (!card || !viewport) return;
  if (isCoarsePointer()) {
    const text = card.querySelector('.studio-hint-card__text');
    if (text) text.textContent = '空白处拖拽旋转视角 · 按住模型拖拽平移 · 双指捏合缩放';
    const muted = card.querySelector('.studio-hint-card__muted');
    if (muted) muted.textContent = '点右侧分类卡片添加到案板 · 右下角按钮旋转 / 放大缩小';
  }
  let saved = null;
  try {
    saved = localStorage.getItem(HINT_COLLAPSED_KEY);
  } catch (e) {}
  const collapsed = saved === '1' || saved === '0' ? saved === '1' : isCoarsePointer();
  setHintCollapsed(collapsed, false);

  // AR 模式会替换提示卡内容，点击统一走事件委托
  viewport.addEventListener('click', function (e) {
    if (!e.target || !e.target.closest) return;
    if (!e.target.closest('.studio-hint-card__title')) return;
    setHintCollapsed(!card.classList.contains('is-collapsed'), true);
  });
}

/** 「我的 → 新增作品」写下的订单需求：本地保存，进入工作台后在操作提示里常驻 */
const STUDIO_BRIEF_KEY = 'zjs.studioBrief.v1';
const STUDIO_BRIEF_TTL = 24 * 60 * 60 * 1000;

function readStudioBrief() {
  let raw = null;
  try {
    raw = localStorage.getItem(STUDIO_BRIEF_KEY);
  } catch (e) {
    return null;
  }
  if (!raw) return null;
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    return null;
  }
  const text = data && data.text ? String(data.text).trim() : '';
  if (!text) return null;
  const createdAt = Number(data.createdAt) || 0;
  const title = data && data.title ? String(data.title).trim().slice(0, 30) : '';
  const explicit = typeof ZJS !== 'undefined' && ZJS.getQuery && ZJS.getQuery('brief');
  if (!explicit && createdAt && Date.now() - createdAt > STUDIO_BRIEF_TTL) return null;
  return { text: text.slice(0, 200), title: title, createdAt: createdAt };
}

/* 作品详情里提的「新增需求」：进工作台时拉最近 3 条放到操作提示里 */
let studioWorkDemands = [];
let studioWorkDemandsTotal = 0;

async function loadWorkDemands(workId) {
  studioWorkDemands = [];
  studioWorkDemandsTotal = 0;
  if (!workId || !Api || !Api.getWorkEngagement) return;
  try {
    const eng = await Api.getWorkEngagement(workId);
    const uid = Api.getCurrentUserId ? Api.getCurrentUserId() : '';
    const mine = ((eng && eng.comments) || []).filter(function (c) {
      return c && c.userId && String(c.userId) === String(uid);
    });
    /* 接口按时间倒序返回，取最新 3 条，数量仍显示总数 */
    studioWorkDemandsTotal = mine.length;
    studioWorkDemands = mine.slice(0, 3);
  } catch (e) {
    studioWorkDemands = [];
    studioWorkDemandsTotal = 0;
  }
  renderStudioBrief();
}

function renderStudioBrief() {
  const box = document.getElementById('studio-brief');
  if (!box) return false;
  const brief = readStudioBrief();
  const hasBrief = !!(brief && brief.text);
  const headEl = document.getElementById('studio-brief-head');
  const textEl = document.getElementById('studio-brief-text');
  if (headEl) headEl.hidden = !hasBrief;
  if (textEl) {
    textEl.hidden = !hasBrief;
    textEl.textContent = hasBrief ? brief.text : '';
  }

  const demandsWrap = document.getElementById('studio-work-demands');
  const demandsList = document.getElementById('studio-work-demands-list');
  const demandsCount = document.getElementById('studio-work-demands-count');
  const hasDemands = studioWorkDemands.length > 0;
  if (demandsWrap) demandsWrap.hidden = !hasDemands;
  if (demandsList) {
    demandsList.innerHTML = hasDemands
      ? studioWorkDemands
          .map(function (d) {
            return '<li>' + ZJS.escapeHtml(d.text) + '</li>';
          })
          .join('')
      : '';
  }
  if (demandsCount) {
    demandsCount.textContent = hasDemands
      ? studioWorkDemandsTotal > studioWorkDemands.length
        ? '共 ' + studioWorkDemandsTotal + ' 条 · 最近 ' + studioWorkDemands.length + ' 条'
        : '共 ' + studioWorkDemandsTotal + ' 条'
      : '';
  }

  const show = hasBrief || hasDemands;
  box.hidden = !show;
  return show;
}

function setupStudioBrief() {
  if (viewport) {
    viewport.addEventListener('click', function (e) {
      if (!e.target || !e.target.closest) return;
      if (!e.target.closest('#studio-brief-clear')) return;
      e.preventDefault();
      e.stopPropagation();
      try {
        localStorage.removeItem(STUDIO_BRIEF_KEY);
      } catch (err) {}
      renderStudioBrief();
      if (hintStatusEl) hintStatusEl.textContent = '已清除创作需求';
    });
  }
  if (renderStudioBrief() && hintStatusEl) {
    hintStatusEl.textContent = '按「本次创作需求」挑模型，开始捏制';
  }
}

/** 移动端底部抽屉：模型库 + 配色 */
function isSheetLayout() {
  try {
    return window.matchMedia && window.matchMedia('(max-width: 767px)').matches;
  } catch (e) {
    return window.innerWidth <= 767;
  }
}

let sheetEls = null;

function openStudioSheet() {
  if (!isSheetLayout()) return;
  if (!sheetEls) return;
  sheetEls.sidebar.classList.add('is-open');
  if (sheetEls.backdrop) sheetEls.backdrop.hidden = false;
  if (sheetEls.fab) sheetEls.fab.setAttribute('aria-expanded', 'true');
}

function closeStudioSheet() {
  if (!sheetEls) return;
  sheetEls.sidebar.classList.remove('is-open');
  if (sheetEls.backdrop) sheetEls.backdrop.hidden = true;
  if (sheetEls.fab) sheetEls.fab.setAttribute('aria-expanded', 'false');
}

function setupStudioSheet() {
  const sidebar = document.getElementById('studio-sidebar-right');
  const backdrop = document.getElementById('studio-sheet-backdrop');
  const fab = document.getElementById('btn-open-sheet');
  const closeBtn = document.getElementById('btn-close-sheet');
  if (!sidebar || !fab) return;
  sheetEls = { sidebar: sidebar, backdrop: backdrop, fab: fab };
  fab.addEventListener('click', function () {
    if (sidebar.classList.contains('is-open')) closeStudioSheet();
    else openStudioSheet();
  });
  if (closeBtn) closeBtn.addEventListener('click', closeStudioSheet);
  if (backdrop) backdrop.addEventListener('click', closeStudioSheet);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') closeStudioSheet();
  });
  window.addEventListener('resize', function () {
    if (!isSheetLayout()) closeStudioSheet();
  });
}

function setupDragSensitivity() {
  var slider = document.getElementById('drag-gain');
  var label = document.getElementById('drag-gain-val');
  if (!slider) return;
  var cur = getDragGainMultiplier();
  slider.value = String(cur);
  if (label) label.textContent = cur.toFixed(1) + 'x';
  slider.addEventListener('input', function () {
    var v = parseFloat(slider.value) || 1;
    try { localStorage.setItem(DRAG_GAIN_KEY, String(v)); } catch (e) {}
    if (label) label.textContent = v.toFixed(1) + 'x';
  });
}

function setupSceneInteraction() {
  if (!canvas) return;

  const scaleBtns = document.querySelector('.studio-scale-btns');
  const up = document.getElementById('btn-model-scale-up');
  const down = document.getElementById('btn-model-scale-down');
  const rotateX = document.getElementById('btn-model-rotate-x');
  const rotateY = document.getElementById('btn-model-rotate-y');
  const rotateZ = document.getElementById('btn-model-rotate-z');
  if (scaleBtns) {
    scaleBtns.addEventListener('pointerdown', function (e) {
      e.stopPropagation();
    });
  }
  if (up) {
    up.addEventListener('click', function (e) {
      e.stopPropagation();
      applyModelScale(MODEL_SCALE_STEP);
    });
  }
  if (down) {
    down.addEventListener('click', function (e) {
      e.stopPropagation();
      applyModelScale(1 / MODEL_SCALE_STEP);
    });
  }
  if (rotateX) {
    rotateX.addEventListener('click', function (e) {
      e.stopPropagation();
      applyModelRotation('x');
    });
  }
  if (rotateY) {
    rotateY.addEventListener('click', function (e) {
      e.stopPropagation();
      applyModelRotation('y');
    });
  }
  if (rotateZ) {
    rotateZ.addEventListener('click', function (e) {
      e.stopPropagation();
      applyModelRotation('z');
    });
  }

  canvas.addEventListener('pointerdown', function (e) {
    if (e.pointerType === 'touch') return;
    if (e.button !== 0) return;
    const hit = hitLoadedModelAtEvent(e);
    if (!hit) return;
    interactPressStart = {
      rec: hit.rec,
      point: hit.point.clone(),
      x: e.clientX,
      y: e.clientY,
      shift: e.shiftKey
    };
    interactPressTimer = window.setTimeout(function () {
      if (!interactPressStart) return;
      beginModelTranslate(
        interactPressStart.rec,
        interactPressStart.point,
        interactPressStart.x,
        interactPressStart.y,
        interactPressStart.shift
      );
    }, LONG_PRESS_MS);
  });

  canvas.addEventListener('pointermove', function (e) {
    if (e.pointerType === 'touch') return;
    if (interactDrag && interactDrag.moving) {
      e.preventDefault();
      applyModelTranslate(e);
      return;
    }
    if (interactPressStart) {
      const dist = Math.hypot(e.clientX - interactPressStart.x, e.clientY - interactPressStart.y);
      if (dist > DRAG_START_PX) {
        if (interactPressTimer) {
          clearTimeout(interactPressTimer);
          interactPressTimer = 0;
        }
        beginModelTranslate(
          interactPressStart.rec,
          interactPressStart.point,
          interactPressStart.x,
          interactPressStart.y,
          e.shiftKey || interactPressStart.shift
        );
        interactPressStart = null;
        applyModelTranslate(e);
      }
    }
  });

  window.addEventListener('pointerup', function () {
    if (interactPressStart && !interactDrag) {
      setActiveInstance(interactPressStart.rec.instanceId);
    }
    endModelTranslate();
  });
  window.addEventListener('pointercancel', endModelTranslate);

  canvas.addEventListener(
    'touchstart',
    function (e) {
      if (e.touches.length >= 2) {
        e.preventDefault();
        endModelTranslate();
        startPinch(e);
        return;
      }
      const hit = hitLoadedModelAtEvent(e);
      if (!hit) return;
      const p = eventClientPos(e, 0);
      interactPressStart = {
        rec: hit.rec,
        point: hit.point.clone(),
        x: p.x,
        y: p.y,
        shift: false
      };
      interactPressTimer = window.setTimeout(function () {
        if (!interactPressStart) return;
        beginModelTranslate(
          interactPressStart.rec,
          interactPressStart.point,
          interactPressStart.x,
          interactPressStart.y,
          false
        );
      }, LONG_PRESS_MS);
    },
    { passive: false }
  );

  canvas.addEventListener(
    'touchmove',
    function (e) {
      if (e.touches.length >= 2) {
        e.preventDefault();
        if (!pinchState) startPinch(e);
        else movePinch(e);
        return;
      }
      if (interactDrag && interactDrag.moving) {
        e.preventDefault();
        applyModelTranslate(e);
        return;
      }
      if (interactPressStart) {
        const p = eventClientPos(e, 0);        const dist = Math.hypot(p.x - interactPressStart.x, p.y - interactPressStart.y);
        if (dist > DRAG_START_PX) {
          if (interactPressTimer) {
            clearTimeout(interactPressTimer);
            interactPressTimer = 0;
          }
          beginModelTranslate(
            interactPressStart.rec,
            interactPressStart.point,
            interactPressStart.x,
            interactPressStart.y,
            false
          );
          interactPressStart = null;
          applyModelTranslate(e);
        }
      }
    },
    { passive: false }
  );

  canvas.addEventListener('touchend', function (e) {
    if (e.touches.length < 2) endPinch();
    if (e.touches.length === 0) {
      if (interactPressStart && !interactDrag) {
        setActiveInstance(interactPressStart.rec.instanceId);
      }
      endModelTranslate();
    }
  });
  canvas.addEventListener('touchcancel', function () {
    endPinch();
    endModelTranslate();
  });
}

function setupLibraryDrop() {
  if (!viewport) return;
  ['dragenter', 'dragover'].forEach(function (type) {
    viewport.addEventListener(type, function (e) {
      if (!e.dataTransfer) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      viewport.classList.add('is-drop-target');
    });
  });
  viewport.addEventListener('dragleave', function (e) {
    if (!viewport.contains(e.relatedTarget)) {
      viewport.classList.remove('is-drop-target');
    }
  });
  viewport.addEventListener('drop', function (e) {
    e.preventDefault();
    viewport.classList.remove('is-drop-target');
    const id =
      (e.dataTransfer && e.dataTransfer.getData('application/x-zhijiansu-model')) ||
      (e.dataTransfer && e.dataTransfer.getData('text/plain')) ||
      '';
    const entry = findLibraryEntry(id);
    if (entry && entry.enabled) {
      addStudioModel(entry).then(function () {
        avatarGesture('nod');
        if (humanPhase !== 'idle' && humanSpeechEl && !humanSpeechEl.hidden) {
          humanSpeechEl.textContent = '「' + entry.name + '」已放到案板上。需要点评时选「点评数字版花饽饽」。';
        }
      });
    }
  });
}

document.getElementById('btn-export-toggle').addEventListener('click', () => {
  positionExportMenu();
  exportMenu.classList.toggle('is-open');
});

exportMenu.querySelectorAll('button').forEach((btn) => {
  btn.addEventListener('click', () => {
    exportMenu.classList.remove('is-open');
    if (btn.dataset.format === 'glb') exportGLB();
    if (btn.dataset.format === 'stl') exportSTL();
    if (btn.dataset.format === 'obj') exportOBJ();
    if (btn.dataset.format === 'print') submitPrintOrder();
  });
});

document.getElementById('btn-ar').addEventListener('click', startAR);

document.addEventListener('click', (e) => {
  if (!exportMenu.contains(e.target) && e.target.id !== 'btn-export-toggle' && !e.target.closest('#btn-export-toggle')) {
    exportMenu.classList.remove('is-open');
  }
});

async function boot() {
  MODEL_CATEGORIES = await fetchCategories();
  modelLibrarySig = categoryListSignature(MODEL_CATEGORIES);
  MODEL_LIBRARY = BUILTIN_MODELS.slice();
  buildCategoryList();
  buildColorPalette();
  initScene();
  setupDragSensitivity();
  buildLoadedModelList();
  setupLibraryDrop();
  setupLibraryDialog();
  setupAiImageDialog();
  setupAiTextDialog();
  setupHintCard();
  setupStudioSheet();
  const activeHuman = await loadActiveDigitalHuman();
  applyHumanBackground(activeHuman);
  initHumanAvatar(activeHuman);
  setupHumanInteraction();
  setInterval(refreshModelLibrary, 8000);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') refreshModelLibrary();
  });
  window.addEventListener('focus', refreshModelLibrary);
  const editId = typeof ZJS !== 'undefined' ? ZJS.getQuery('edit') : null;
  if (editId) {
    await loadWorkForEdit(editId);
  } else if (isCoarsePointer()) {
    setStatus('点「模型库」挑一张卡片，把花饽饽放到案板右前方');
  } else {
    setStatus('从右侧选择分类，把花饽饽拖到案板右前方');
  }
  setupStudioBrief();
  setupSaveShareUI();
  refreshLucide();
}

if (canRunStudio()) {
  boot();
}
