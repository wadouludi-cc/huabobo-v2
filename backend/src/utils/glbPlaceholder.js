/**
 * 图片转模型 API 未接入前的占位 GLB 生成器。
 *
 * 目的：让「AI图生模型」全链路（拍照/上传 → 图片转模型 → 导入到案板）
 * 在真实 API 到位前就能完整跑通，且产出的是 Three.js GLTFLoader 可直接加载的
 * 合法 GLB 文件（花饽饽造型 + 上传图片作贴图，或按图片字节哈希取面团色）。
 *
 * 接入真实 API 后本文件不再被调用，详见 utils/imageToModelProvider.js。
 */

const DOUGH_PALETTE = [
  [0.96, 0.84, 0.66],
  [0.94, 0.76, 0.58],
  [0.98, 0.88, 0.72],
  [0.92, 0.79, 0.62],
  [0.97, 0.81, 0.69]
];

function hashBytes(buf) {
  let h = 2166136261;
  for (let i = 0; i < buf.length; i += 37) {
    h ^= buf[i];
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function buildSphere(offsetY, radius, squashY, lobes, latSeg, lonSeg) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= latSeg; i++) {
    const theta = (i / latSeg) * Math.PI;
    const sinT = Math.sin(theta);
    const cosT = Math.cos(theta);
    for (let j = 0; j <= lonSeg; j++) {
      const phi = (j / lonSeg) * Math.PI * 2;
      const ripple = 1 + lobes * Math.cos(6 * phi) * Math.pow(sinT, 1.3);
      const x = radius * sinT * Math.cos(phi) * ripple;
      const z = radius * sinT * Math.sin(phi) * ripple;
      // 底部略压平，像放在案板上的面团
      const rawY = radius * cosT * squashY;
      const y = offsetY + (rawY < 0 ? rawY * 0.55 : rawY);
      positions.push(x, y, z);
      uvs.push(j / lonSeg, 1 - i / latSeg);
    }
  }

  const stride = lonSeg + 1;
  for (let i = 0; i < latSeg; i++) {
    for (let j = 0; j < lonSeg; j++) {
      const a = i * stride + j;
      const b = a + stride;
      indices.push(a, b, a + 1);
      indices.push(b, b + 1, a + 1);
    }
  }
  return { positions, uvs, indices };
}

function computeNormals(positions, indices) {
  const normals = new Array(positions.length).fill(0);
  for (let i = 0; i < indices.length; i += 3) {
    const ia = indices[i] * 3;
    const ib = indices[i + 1] * 3;
    const ic = indices[i + 2] * 3;
    const abx = positions[ib] - positions[ia];
    const aby = positions[ib + 1] - positions[ia + 1];
    const abz = positions[ib + 2] - positions[ia + 2];
    const acx = positions[ic] - positions[ia];
    const acy = positions[ic + 1] - positions[ia + 1];
    const acz = positions[ic + 2] - positions[ia + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    [ia, ib, ic].forEach((base) => {
      normals[base] += nx;
      normals[base + 1] += ny;
      normals[base + 2] += nz;
    });
  }
  for (let i = 0; i < normals.length; i += 3) {
    const len = Math.hypot(normals[i], normals[i + 1], normals[i + 2]) || 1;
    normals[i] /= len;
    normals[i + 1] /= len;
    normals[i + 2] /= len;
  }
  return normals;
}

function pad4(n) {
  return (4 - (n % 4)) % 4;
}

/**
 * @param {{ imageBuffer?: Buffer, mimeType?: string }} opts
 * @returns {Buffer} 合法 GLB 二进制
 */
function createPlaceholderGlb(opts) {
  opts = opts || {};
  const body = buildSphere(0.66, 0.95, 0.72, 0.055, 24, 36);
  const knot = buildSphere(1.34, 0.2, 0.62, 0.02, 10, 18);

  const positions = body.positions.concat(knot.positions);
  const uvs = body.uvs.concat(knot.uvs);
  const indices = body.indices.concat(knot.indices.map((v) => v + body.positions.length / 3));
  const normals = computeNormals(positions, indices);

  const posArr = new Float32Array(positions);
  const normArr = new Float32Array(normals);
  const uvArr = new Float32Array(uvs);
  const useUint32 = positions.length / 3 > 65535;
  const idxArr = useUint32 ? new Uint32Array(indices) : new Uint16Array(indices);

  const chunks = [];
  const bufferViews = [];
  let offset = 0;

  function addView(buf, target) {
    const pad = pad4(offset);
    if (pad) {
      chunks.push(Buffer.alloc(pad));
      offset += pad;
    }
    const view = { buffer: 0, byteOffset: offset, byteLength: buf.length };
    if (target) view.target = target;
    bufferViews.push(view);
    chunks.push(buf);
    offset += buf.length;
    return bufferViews.length - 1;
  }

  const posView = addView(Buffer.from(posArr.buffer), 34962);
  const normView = addView(Buffer.from(normArr.buffer), 34962);
  const uvView = addView(Buffer.from(uvArr.buffer), 34962);
  const idxView = addView(Buffer.from(idxArr.buffer), 34963);

  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 3) {
    for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k], positions[i + k]);
      max[k] = Math.max(max[k], positions[i + k]);
    }
  }

  const accessors = [
    {
      bufferView: posView,
      componentType: 5126,
      count: positions.length / 3,
      type: 'VEC3',
      min,
      max
    },
    { bufferView: normView, componentType: 5126, count: normals.length / 3, type: 'VEC3' },
    { bufferView: uvView, componentType: 5126, count: uvs.length / 2, type: 'VEC2' },
    {
      bufferView: idxView,
      componentType: useUint32 ? 5125 : 5123,
      count: indices.length,
      type: 'SCALAR'
    }
  ];

  const gltf = {
    asset: { version: '2.0', generator: opts.generator || 'zhijiansu-image-to-model-placeholder' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ name: opts.nodeName || 'AI图生占位花饽饽', mesh: 0 }],
    meshes: [
      {
        name: 'DoughPlaceholder',
        primitives: [
          {
            attributes: { POSITION: 0, NORMAL: 1, TEXCOORD_0: 2 },
            indices: 3,
            material: 0,
            mode: 4
          }
        ]
      }
    ],
    materials: [
      {
        name: 'DoughMaterial',
        pbrMetallicRoughness: {
          metallicFactor: 0,
          roughnessFactor: 0.86,
          baseColorFactor: [0.96, 0.84, 0.66, 1]
        }
      }
    ],
    accessors,
    bufferViews,
    buffers: [{ byteLength: 0 }]
  };

  const mime = String(opts.mimeType || '').toLowerCase();
  const imageBuf = opts.imageBuffer;
  const canEmbed = imageBuf && imageBuf.length > 0 && (mime === 'image/png' || mime === 'image/jpeg');
  if (canEmbed) {
    const imgView = addView(imageBuf);
    gltf.images = [{ bufferView: imgView, mimeType: mime, name: 'source-photo' }];
    gltf.samplers = [{ magFilter: 9729, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
    gltf.textures = [{ sampler: 0, source: 0 }];
    gltf.materials[0].pbrMetallicRoughness.baseColorTexture = { index: 0 };
  } else {
    const color = DOUGH_PALETTE[hashBytes(imageBuf || Buffer.from('dough')) % DOUGH_PALETTE.length];
    gltf.materials[0].pbrMetallicRoughness.baseColorFactor = [color[0], color[1], color[2], 1];
  }

  const binPad = pad4(offset);
  if (binPad) chunks.push(Buffer.alloc(binPad));
  const binChunk = Buffer.concat(chunks);
  gltf.buffers[0].byteLength = binChunk.length;

  const jsonRaw = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = pad4(jsonRaw.length);
  const jsonChunk = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);

  const totalLen = 12 + 8 + jsonChunk.length + 8 + binChunk.length;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); // 'glTF'
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLen, 8);

  const jsonHeader = Buffer.alloc(8);
  jsonHeader.writeUInt32LE(jsonChunk.length, 0);
  jsonHeader.writeUInt32LE(0x4e4f534a, 4); // 'JSON'

  const binHeader = Buffer.alloc(8);
  binHeader.writeUInt32LE(binChunk.length, 0);
  binHeader.writeUInt32LE(0x004e4942, 4); // 'BIN\0'

  return Buffer.concat([header, jsonHeader, jsonChunk, binHeader, binChunk]);
}

module.exports = { createPlaceholderGlb };
