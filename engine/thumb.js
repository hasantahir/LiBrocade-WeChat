// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/thumb.js — Zero-dependency synchronous indexed PNG generator for
// crisp visual motif thumbnails in WeChat <image> chips (iOS, Android & DevTools).

const { hexToRgb } = require('./palettes');

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

// Standard IEEE 802.3 CRC-32 table
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}

function crc32(bytes, start, len) {
  let c = 0xFFFFFFFF;
  for (let i = start; i < start + len; i++) {
    c = CRC_TABLE[(c ^ bytes[i]) & 0xFF] ^ (c >>> 8);
  }
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function adler32(bytes) {
  let a = 1;
  let b = 0;
  for (let i = 0; i < bytes.length; i++) {
    a = (a + bytes[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function u32be(arr, off, val) {
  arr[off] = (val >>> 24) & 0xFF;
  arr[off + 1] = (val >>> 16) & 0xFF;
  arr[off + 2] = (val >>> 8) & 0xFF;
  arr[off + 3] = val & 0xFF;
}

function makeChunk(typeStr, data) {
  const out = new Uint8Array(12 + data.length);
  u32be(out, 0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = typeStr.charCodeAt(i);
  out.set(data, 8);
  u32be(out, 8 + data.length, crc32(out, 4, 4 + data.length));
  return out;
}

function bytesToBase64(bytes) {
  let out = '';
  const len = bytes.length;
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < len ? bytes[i + 1] : 0;
    const b2 = i + 2 < len ? bytes[i + 2] : 0;
    const n = (b0 << 16) | (b1 << 8) | b2;
    out += B64[(n >>> 18) & 63];
    out += B64[(n >>> 12) & 63];
    out += i + 1 < len ? B64[(n >>> 6) & 63] : '=';
    out += i + 2 < len ? B64[n & 63] : '=';
  }
  return out;
}

/**
 * Encode an indexed-color (colorType=3, 8-bit) uncompressed PNG from pixel indices (0..palette.length-1).
 */
function encodeIndexedPng(width, height, indices, paletteRgbs) {
  const sig = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);

  const ihdrData = new Uint8Array(13);
  u32be(ihdrData, 0, width);
  u32be(ihdrData, 4, height);
  ihdrData[8] = 8; // bit depth
  ihdrData[9] = 3; // indexed color
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;
  const ihdr = makeChunk('IHDR', ihdrData);

  const plteData = new Uint8Array(paletteRgbs.length * 3);
  for (let i = 0; i < paletteRgbs.length; i++) {
    plteData[i * 3] = Math.round(paletteRgbs[i][0] * 255);
    plteData[i * 3 + 1] = Math.round(paletteRgbs[i][1] * 255);
    plteData[i * 3 + 2] = Math.round(paletteRgbs[i][2] * 255);
  }
  const plte = makeChunk('PLTE', plteData);

  // Raw scanlines (filter=0 per row)
  const stride = 1 + width;
  const raw = new Uint8Array(height * stride);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    raw.set(indices.subarray(y * width, (y + 1) * width), y * stride + 1);
  }

  // Zlib stream with single stored (uncompressed) deflate block (len < 65535)
  const rawLen = raw.length;
  const zlib = new Uint8Array(2 + 5 + rawLen + 4);
  zlib[0] = 0x78;
  zlib[1] = 0x01;
  zlib[2] = 0x01; // BFINAL=1, BTYPE=00 (stored)
  zlib[3] = rawLen & 0xFF;
  zlib[4] = (rawLen >>> 8) & 0xFF;
  const nlen = (~rawLen) & 0xFFFF;
  zlib[5] = nlen & 0xFF;
  zlib[6] = (nlen >>> 8) & 0xFF;
  zlib.set(raw, 7);
  u32be(zlib, 7 + rawLen, adler32(raw));

  const idat = makeChunk('IDAT', zlib);
  const iend = makeChunk('IEND', new Uint8Array(0));

  const total = sig.length + ihdr.length + plte.length + idat.length + iend.length;
  const png = new Uint8Array(total);
  let pos = 0;
  png.set(sig, pos); pos += sig.length;
  png.set(ihdr, pos); pos += ihdr.length;
  png.set(plte, pos); pos += plte.length;
  png.set(idat, pos); pos += idat.length;
  png.set(iend, pos);
  return png;
}

const thumbCache = new Map();

/**
 * Render a motif ({ w, h, rows }) into a cached 28x28 PNG data URI using the active cloth palette.
 */
function renderMotifThumb(motifId, motif, palette, size = 28) {
  if (!motif || !motif.rows || !motif.w || !motif.h) return '';
  const pal = palette || { ground: '#203E60', paneGround: '#203E60', threads: ['#E8DFB8', '#D44438', '#EEC860'] };
  const bgHex = pal.paneGround || pal.ground || '#203E60';
  const t0 = (pal.threads && pal.threads[0]) || '#E8DFB8';
  const t1 = (pal.threads && pal.threads[1]) || t0;
  const t2 = (pal.threads && pal.threads[2]) || t0;
  const cacheKey = `${motifId}|${bgHex}|${t0}|${t1}|${t2}|${size}`;
  if (motifId !== 'custom' && thumbCache.has(cacheKey)) {
    return thumbCache.get(cacheKey);
  }

  const pixels = new Uint8Array(size * size); // 0 = ground
  const pad = 2;
  const inner = size - pad * 2;
  const scale = Math.min(inner / motif.w, inner / motif.h);
  const drawW = motif.w * scale;
  const drawH = motif.h * scale;
  const ox = (size - drawW) / 2;
  const oy = (size - drawH) / 2;

  for (let py = 0; py < size; py++) {
    const fy = (py - oy) / scale;
    const mr = motif.h - 1 - Math.floor(fy); // motif row 0 is bottom
    if (mr < 0 || mr >= motif.h) continue;
    const row = motif.rows[mr];
    const pinziShift = (mr & 1) ? 0.25 : 0;
    for (let px = 0; px < size; px++) {
      const fx = (px - ox) / scale - pinziShift;
      const mc = Math.floor(fx);
      if (mc < 0 || mc >= motif.w) continue;
      const s = row[mc];
      if (s > 0) pixels[py * size + px] = Math.min(3, s);
    }
  }

  const pngBytes = encodeIndexedPng(size, size, pixels, [
    hexToRgb(bgHex),
    hexToRgb(t0),
    hexToRgb(t1),
    hexToRgb(t2)
  ]);
  const uri = 'data:image/png;base64,' + bytesToBase64(pngBytes);
  if (motifId !== 'custom') {
    if (thumbCache.size > 400) thumbCache.clear();
    thumbCache.set(cacheKey, uri);
  }
  return uri;
}

/**
 * Render the user's ACTIVE composed cloth panel re-tinted into any target dialect palette
 * as a lightweight indexed PNG data URI (zero extra Canvas/GPU bitmap allocations on Android).
 */
function renderColorwayThumb(panel, palette, size = 72) {
  if (!panel || !panel.grid || !panel.nc || !panel.nr) return '';
  const pal = palette || { ground: '#203E60', paneGround: '#203E60', threads: ['#E8DFB8', '#D44438', '#EEC860', '#4A9C7D', '#5D8AA8'] };
  const groundHex = pal.ground || '#203E60';
  const paneHex = pal.paneGround || groundHex;
  const threads = Array.isArray(pal.threads) && pal.threads.length ? pal.threads : ['#E8DFB8', '#D44438', '#EEC860'];
  const palCols = [
    hexToRgb(groundHex),
    hexToRgb(paneHex)
  ];
  const nSlots = Math.min(5, threads.length);
  for (let i = 0; i < 5; i++) {
    palCols.push(hexToRgb(threads[i % nSlots]));
  }

  const { nc, nr, grid, gground, warpDyed, isGround, colourSlotMap } = panel;
  const w = size;
  const h = size;
  const pixels = new Uint8Array(w * h);

  // Sample a centered square crop or aspect-fitted view of the cloth body
  // (a 品字 brick is twice as wide as a row is high)
  const aspect = (nc * (panel.lattice === 'pinzi' ? 2 : 1)) / Math.max(1, nr);
  let drawW = w;
  let drawH = h;
  let ox = 0;
  let oy = 0;
  if (aspect > 1.35) {
    drawH = Math.max(24, Math.round(w / Math.min(aspect, 1.8)));
    oy = Math.floor((h - drawH) / 2);
  } else if (aspect < 0.75) {
    drawW = Math.max(24, Math.round(h * Math.max(aspect, 0.56)));
    ox = Math.floor((w - drawW) / 2);
  }

  for (let py = 0; py < h; py++) {
    if (py < oy || py >= oy + drawH) {
      for (let px = 0; px < w; px++) pixels[py * w + px] = 0;
      continue;
    }
    const r = Math.min(nr - 1, Math.max(0, nr - 1 - Math.floor(((py - oy) / drawH) * nr)));
    for (let px = 0; px < w; px++) {
      if (px < ox || px >= ox + drawW) {
        pixels[py * w + px] = 0;
        continue;
      }
      const c = Math.min(nc - 1, Math.max(0, Math.floor(((px - ox) / drawW) * nc)));
      const idx = c * nr + r;
      let ci = grid[idx];
      if ((ci <= 0 || (isGround && isGround[ci])) && warpDyed && warpDyed[idx] > 0) {
        ci = warpDyed[idx];
      }
      if (ci <= 1) {
        pixels[py * w + px] = (gground && gground[idx] === 2) ? 1 : 0;
      } else if (ci === 2 && isGround && isGround[2]) {
        pixels[py * w + px] = 1;
      } else if (colourSlotMap && ci < colourSlotMap.length && colourSlotMap[ci] >= 0) {
        pixels[py * w + px] = colourSlotMap[ci];
      } else {
        pixels[py * w + px] = 2 + ((ci - 3 + 50) % 5);
      }
    }
  }

  const pngBytes = encodeIndexedPng(w, h, pixels, palCols);
  return 'data:image/png;base64,' + bytesToBase64(pngBytes);
}

/**
 * A composed cloth as a small indexed PNG (data URI) in its own colours and true
 * proportions: a 品字 brick is two pixels wide and one high, odd rows half a brick over.
 * opts.brick: columns to a stitch height (2 on 品字格, 1 on 田字格); opts.maxHeightRatio:
 * at most this many times as high as wide (a long belt shows the middle of its length);
 * opts.maxW: width in pixels above which columns and rows are skipped.
 */
function renderClothThumb(panel, opts = {}) {
  if (!panel || !panel.grid || !panel.nc || !panel.nr) return '';
  const { nc, nr, grid, gground, warpDyed, warpCol, isGround, colours } = panel;
  const brick = Math.max(1, Math.round(opts.brick || (panel.lattice === 'pinzi' ? 2 : 1)));
  const fullW = nc * brick;
  const step = Math.max(1, Math.ceil(fullW / (opts.maxW || 220)));
  const rows = opts.maxHeightRatio ? Math.min(nr, Math.round(fullW * opts.maxHeightRatio)) : nr;
  const r0 = Math.floor((nr - rows) / 2);
  const w = Math.floor(fullW / step);
  const h = Math.floor(rows / step);
  const half = panel.lattice === 'pinzi' ? brick / 2 : 0;
  const pixels = new Uint8Array(w * h);
  for (let py = 0; py < h; py++) {
    const r = r0 + rows - 1 - py * step;
    const shift = (r & 1) === 1 ? half : 0;
    for (let px = 0; px < w; px++) {
      const c = Math.max(0, Math.min(nc - 1, Math.floor((px * step - shift) / brick)));
      const idx = c * nr + r;
      let ci = grid[idx];
      if (ci <= 0 || isGround[ci]) {
        if (warpDyed && warpDyed[idx] > 0) ci = warpDyed[idx];
        else if (gground && gground[idx] > 1) ci = gground[idx];
        else if (warpCol && warpCol[c] > 0) ci = warpCol[c];
        else ci = 1;
      }
      pixels[py * w + px] = Math.min(ci, colours.length - 1, 255);
    }
  }
  return 'data:image/png;base64,' + bytesToBase64(encodeIndexedPng(w, h, pixels, colours));
}

module.exports = {
  encodeIndexedPng,
  renderMotifThumb,
  renderColorwayThumb,
  renderClothThumb
};
