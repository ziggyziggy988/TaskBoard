// 用纯 Node（zlib + 手写 PNG 编码）生成应用图标，无需任何第三方依赖。
// 生成：assets/icon.png (256)、assets/tray.png (32)、assets/icon.ico（含 256 PNG）。
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

/* ---- PNG 编码 ---- */
function crc32(buf) {
  if (!crc32.table) {
    const table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
    crc32.table = table;
  }
  let crc = -1;
  for (let i = 0; i < buf.length; i++) crc = (crc >>> 8) ^ crc32.table[(crc ^ buf[i]) & 0xff];
  return (crc ^ -1) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0; // filter: none
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([sig, chunk('IHDR', ihdr), chunk('IDAT', idat), chunk('IEND', Buffer.alloc(0))]);
}

/* ---- 绘制：圆角方 + 白色对勾（超采样抗锯齿） ---- */
function renderIcon(size) {
  const SS = size <= 32 ? 4 : 3; // 小尺寸超采样更多
  const rgba = Buffer.alloc(size * size * 4);
  const top = [0x63, 0x66, 0xf1]; // #6366F1
  const bottom = [0x8b, 0x5c, 0xf6]; // #8B5CF6
  const white = [255, 255, 255];

  const margin = 0.05;
  const r = 0.22;
  const left = margin;
  const topEdge = margin;
  const right = 1 - margin;
  const bottomEdge = 1 - margin;
  const halfT = 0.055; // 对勾半厚度（归一化）

  const segs = [
    [[0.27, 0.53], [0.44, 0.70]],
    [[0.44, 0.70], [0.74, 0.33]]
  ];

  function inRoundedRect(x, y) {
    if (x < left || x > right || y < topEdge || y > bottomEdge) return false;
    const cx = x < left + r ? left + r : x > right - r ? right - r : x;
    const cy = y < topEdge + r ? topEdge + r : y > bottomEdge - r ? bottomEdge - r : y;
    const dx = x - cx;
    const dy = y - cy;
    return dx * dx + dy * dy <= r * r;
  }

  function segDist(px, py, a, b) {
    const abx = b[0] - a[0];
    const aby = b[1] - a[1];
    const apx = px - a[0];
    const apy = py - a[1];
    const t = Math.max(0, Math.min(1, (apx * abx + apy * aby) / (abx * abx + aby * aby)));
    const dx = px - (a[0] + abx * t);
    const dy = py - (a[1] + aby * t);
    return Math.sqrt(dx * dx + dy * dy);
  }

  function inCheck(x, y) {
    for (const [a, b] of segs) {
      if (segDist(x, y, a, b) <= halfT) return true;
    }
    return false;
  }

  const n = SS * SS;
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let rsum = 0;
      let gsum = 0;
      let bsum = 0;
      let count = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const nx = (px + (sx + 0.5) / SS) / size;
          const ny = (py + (sy + 0.5) / SS) / size;
          if (!inRoundedRect(nx, ny)) continue;
          let col;
          if (inCheck(nx, ny)) {
            col = white;
          } else {
            const t = (ny - topEdge) / (bottomEdge - topEdge);
            col = [
              top[0] + (bottom[0] - top[0]) * t,
              top[1] + (bottom[1] - top[1]) * t,
              top[2] + (bottom[2] - top[2]) * t
            ];
          }
          rsum += col[0];
          gsum += col[1];
          bsum += col[2];
          count++;
        }
      }
      const idx = (py * size + px) * 4;
      if (!count) continue; // 全透明
      rgba[idx] = Math.round(rsum / count);
      rgba[idx + 1] = Math.round(gsum / count);
      rgba[idx + 2] = Math.round(bsum / count);
      rgba[idx + 3] = Math.round((255 * count) / n);
    }
  }
  return rgba;
}

/* ---- 输出 ---- */
const assetsDir = path.join(__dirname, '..', 'assets');
fs.mkdirSync(assetsDir, { recursive: true });

function writePNG(file, size) {
  fs.writeFileSync(file, encodePNG(size, size, renderIcon(size)));
  console.log('生成', path.relative(process.cwd(), file));
}

writePNG(path.join(assetsDir, 'icon.png'), 256);
writePNG(path.join(assetsDir, 'tray.png'), 32);

// ICO：含单张 256x256 PNG（Windows Vista+ 支持 PNG 压缩 ICO）
const png256 = fs.readFileSync(path.join(assetsDir, 'icon.png'));
const header = Buffer.alloc(6);
header.writeUInt16LE(0, 0); // reserved
header.writeUInt16LE(1, 2); // type: icon
header.writeUInt16LE(1, 4); // count
const entry = Buffer.alloc(16);
entry[0] = 0; // width 256
entry[1] = 0; // height 256
entry.writeUInt16LE(1, 4); // color planes
entry.writeUInt16LE(32, 6); // bits per pixel
entry.writeUInt32LE(png256.length, 8); // size
entry.writeUInt32LE(22, 12); // offset = 6 + 16
fs.writeFileSync(path.join(assetsDir, 'icon.ico'), Buffer.concat([header, entry, png256]));
console.log('生成', path.relative(process.cwd(), path.join(assetsDir, 'icon.ico')));
