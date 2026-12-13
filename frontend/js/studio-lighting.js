/**
 * 指间塑 — 工作台 3D 场景光照
 *
 * 为什么需要这个文件：
 * three r155 起灯光强度改按物理单位计算（useLegacyLights 默认关闭），
 * 直射光 irradiance 要接近 π 才能让表面回到材质本身的颜色。
 * 旧配置 ambient 0.55 + dir 0.85 加起来只有 ~1.4，漫反射出来只剩 45% 的固有色，
 * 于是同一个 GLB 在别处看很亮、倒进工作台就发灰发暗；
 * 另外没有环境贴图时，PBR 材质只有直射光，曲面上没有柔和的环境反射，更显平板。
 *
 * 这里做两件事：
 * 1) 程序化生成一张「天顶亮、地面暖、顶上带两条柔光箱」的等距柱状环境图，
 *    经 PMREM 卷积后挂到 scene.environment（vendor 里没带 RoomEnvironment，自己画一张更省体积）。
 * 2) 摄影棚三点光 + ACES 色调映射，把亮度抬到材质固有色附近，高光又有滚降不过曝。
 */
import * as THREE from 'three';

/** 环境图上的柔光箱位置（等距柱状图 uv，x 为方位、y 为高度） */
const SOFTBOXES = [
  { x: 0.18, y: 0.22, r: 0.16, color: 'rgba(255,255,255,0.95)' },
  { x: 0.62, y: 0.16, r: 0.12, color: 'rgba(255,250,240,0.8)' },
  { x: 0.86, y: 0.34, r: 0.1, color: 'rgba(235,242,255,0.55)' }
];

/**
 * 画一张程序化环境图（等距柱状投影）
 * 顶部接近纯白，向下过渡到暖灰地面 —— 和面塑工作台的白底＋木案板色调一致
 */
export function createStudioEnvironmentTexture(width) {
  const w = width || 256;
  const h = Math.round(w / 2);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#ffffff');
  grad.addColorStop(0.34, '#fbf8f2');
  grad.addColorStop(0.5, '#efe7da');
  grad.addColorStop(0.62, '#e2d6c4');
  grad.addColorStop(1.0, '#b9ab97');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // 顶上的柔光箱：让金属/光滑材质有形状明确的高光，而不是一片死白
  SOFTBOXES.forEach((box) => {
    const cx = box.x * w;
    const cy = box.y * h;
    const r = box.r * w;
    const blob = ctx.createRadialGradient(cx, cy, r * 0.1, cx, cy, r);
    blob.addColorStop(0, box.color);
    blob.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = blob;
    ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** 生成可挂到 scene.environment 的 PMREM 贴图，用完记得 dispose */
export function createStudioEnvironment(renderer) {
  if (!renderer) return null;
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const source = createStudioEnvironmentTexture(256);
  const target = pmrem.fromEquirectangular(source);
  source.dispose();
  pmrem.dispose();
  return target.texture;
}

/**
 * 工作台默认光照参数
 * 数值按物理光照单位给：环境图 0.45 + 天光 0.3 + 主光 1.95，受光面 irradiance 约 0.95π，
 * ACES 曝光 0.9 —— 亮度略低于材质固有色，白色面团和浅色案板不会糊成一片死白。
 * 微调只需动 exposure（0.85 更沉 / 1.0 更亮）—— 注意 ACES 高光肩部很平，
 * 单靠 exposure 压不动近白表面，要让"过曝"明显退下去得同时降 envIntensity。
 */
export const STUDIO_LIGHTING = {
  ambient: 0,
  hemisphere: { sky: 0xffffff, ground: 0xd9cbb8, intensity: 0.3 },
  key: { color: 0xfffaf2, intensity: 1.95, position: [3, 6, 4] },
  fill: { color: 0xcfe0f0, intensity: 0.4, position: [-3, 2.4, -2.4] },
  rim: { color: 0xffffff, intensity: 0.27, position: [-1.4, 3.2, -4.2] },
  envIntensity: 0.45,
  toneMapping: 'aces',
  exposure: 0.9
};

/**
 * 给场景装上一套明亮、可预期的工作台光照
 * @param {THREE.Scene} scene
 * @param {THREE.WebGLRenderer} renderer
 * @param {object} [options] 覆盖 STUDIO_LIGHTING 中的任意字段
 * @returns {{ key: THREE.DirectionalLight, lights: THREE.Light[], envTexture: THREE.Texture|null }}
 */
export function applyStudioLighting(scene, renderer, options) {
  const cfg = Object.assign({}, STUDIO_LIGHTING, options || {});
  const lights = [];

  if (renderer) {
    const useAces = cfg.toneMapping !== 'none';
    renderer.toneMapping = useAces ? THREE.ACESFilmicToneMapping : THREE.NoToneMapping;
    renderer.toneMappingExposure = cfg.exposure;
  }

  if (cfg.ambient > 0) {
    const ambient = new THREE.AmbientLight(0xffffff, cfg.ambient);
    scene.add(ambient);
    lights.push(ambient);
  }

  const hemi = new THREE.HemisphereLight(
    cfg.hemisphere.sky,
    cfg.hemisphere.ground,
    cfg.hemisphere.intensity
  );
  hemi.position.set(0, 1, 0);
  scene.add(hemi);
  lights.push(hemi);

  const key = new THREE.DirectionalLight(cfg.key.color, cfg.key.intensity);
  key.position.set.apply(key.position, cfg.key.position);
  scene.add(key);
  lights.push(key);

  const fill = new THREE.DirectionalLight(cfg.fill.color, cfg.fill.intensity);
  fill.position.set.apply(fill.position, cfg.fill.position);
  scene.add(fill);
  lights.push(fill);

  const rim = new THREE.DirectionalLight(cfg.rim.color, cfg.rim.intensity);
  rim.position.set.apply(rim.position, cfg.rim.position);
  scene.add(rim);
  lights.push(rim);

  let envTexture = null;
  if (renderer) {
    envTexture = createStudioEnvironment(renderer);
    if (envTexture) scene.environment = envTexture;
  }

  return { key: key, lights: lights, envTexture: envTexture, config: cfg };
}

/**
 * 给导入的 GLB 设定环境光强度
 * r160 还没有 scene.environmentIntensity，只能落在 material.envMapIntensity 上
 * （它同时缩放 IBL 漫反射和高光反射）；顺带把「全金属 + 高粗糙度」这类
 * 导出常见错误拉回来一点——全金属材质在没有环境反射时会黑成一团。
 */
export function tuneImportedMaterials(root, envIntensity) {
  if (!root) return;
  const value = envIntensity == null ? 1 : envIntensity;
  root.traverse((child) => {
    if (!child.isMesh) return;
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    mats.forEach((mat) => {
      if (!mat) return;
      if ('envMapIntensity' in mat) mat.envMapIntensity = value;
      if (mat.isMeshStandardMaterial && !mat.metalnessMap && mat.metalness > 0.9 && mat.roughness > 0.9) {
        mat.metalness = 0.2;
        mat.roughness = 0.85;
      }
    });
  });
}
