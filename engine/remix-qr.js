// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/remix-qr.js — Compact <=32-Char Remix Code + Pure-JS ISO/IEC 18004 Version 3-L QR Generator.
// Zero dependencies, 100% on-device. Enables self-propagating postcard remix sharing.

const { PALETTE_LIST } = require('./palettes');
const { FIGURE_LIST } = require('./motifs');
const { FIBER_LIST } = require('./fibers');
const { WARP_STRIPE_PRESETS } = require('./pinzi');

const FORMAT_IDS = [
  'heritage_indigo', 'heritage_diamond', 'heritage_loom', 'heritage_skirt',
  'panel', 'scarf', 'allover', 'belt'
];
const CENTRE_IDS = ['figures', 'medallions', 'diamonds', 'crosses', 'stripes', 'key', 'waves', 'stones', 'ikat'];
const TECH_IDS = ['brocade', 'ikat', 'embroidery'];

function toB36(n, width = 1) {
  const v = Math.max(0, Math.floor(Number(n) || 0));
  return v.toString(36).toUpperCase().padStart(width, '0').slice(-width);
}

function fromB36(str) {
  if (!str || !/^[0-9A-Z]+$/i.test(str)) return -1;
  return parseInt(str, 36);
}

// Encode a permutation of [0,1,2,3,4] into its Lehmer code rank (0..119)
function permToRank(order) {
  const arr = Array.isArray(order) && order.length >= 5
    ? order.slice(0, 5).map((v) => Math.max(0, Math.min(4, Number(v) || 0)))
    : [0, 1, 2, 3, 4];
  const pool = [0, 1, 2, 3, 4];
  const fact = [24, 6, 2, 1, 1];
  let rank = 0;
  for (let i = 0; i < 5; i++) {
    const idx = pool.indexOf(arr[i]);
    const use = idx >= 0 ? idx : 0;
    rank += use * fact[i];
    pool.splice(use, 1);
  }
  return rank;
}

function rankToPerm(rank) {
  let r = Math.max(0, Math.min(119, Math.floor(Number(rank) || 0)));
  const pool = [0, 1, 2, 3, 4];
  const fact = [24, 6, 2, 1, 1];
  const out = [];
  for (let i = 0; i < 5; i++) {
    const idx = Math.floor(r / fact[i]);
    r = r % fact[i];
    out.push(pool.splice(Math.min(idx, pool.length - 1), 1)[0]);
  }
  return out;
}

function computeChecksum(payload) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < payload.length; i++) {
    h ^= payload.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return toB36(h % 1296, 2);
}

/**
 * Encode canonical Studio design state into a deterministic, human-typeable <= 32-char Remix Code.
 * Format: LB3-XXXX-XXXX-XXXX-XXXX-XXX (27 chars total, case-insensitive Base36 + 2-char checksum).
 */
function encodeRemixCode(design = {}) {
  const fmtIdx = Math.max(0, FORMAT_IDS.indexOf(design.format || 'heritage_indigo'));
  const palIds = PALETTE_LIST.filter((p) => p.id !== 'photo').map((p) => p.id);
  const palIdx = Math.max(0, palIds.indexOf(design.palette || 'hainan_indigo'));
  const techIdx = Math.max(0, TECH_IDS.indexOf(design.technique || 'brocade'));
  const latBit = design.lattice === 'square' ? 1 : 0;
  const lrBit = design.symmetryLR === false ? 0 : 1;
  const tbBit = design.symmetryTB ? 1 : 0;
  const flagsA = techIdx * 8 + latBit * 4 + lrBit * 2 + tbBit; // 0..23

  const fibIdx = Math.max(0, FIBER_LIST.findIndex((f) => f.id === (design.fiberProfile || 'handspun')));
  const stripeModeBit = design.warpStripeMode === 'full' ? 1 : 0;
  const seedBit = design.paneSeeds ? 1 : 0;
  const flagsB = fibIdx * 4 + stripeModeBit * 2 + seedBit; // 0..15

  const cmIdx = Math.max(0, CENTRE_IDS.indexOf(design.centreMode || 'figures'));
  const bandIdx = Math.max(0, CODE_BANDS.indexOf(BAND_FOR_CODE[design.band] || design.band || 'zigzag'));
  const tsVal = encodeThread(design.threadSize);
  const seedVal = Math.max(0, Math.min(1295, Math.round(Number(design.seed || 15))));
  const permVal = permToRank(design.yarnSlotOrder);

  const curSeqJson = JSON.stringify(Array.isArray(design.warpStripeSeq) ? design.warpStripeSeq : []);
  const stripePresetIdx = Math.max(0, WARP_STRIPE_PRESETS.findIndex((p) =>
    p.mode === (design.warpStripeMode || 'selvedge') && JSON.stringify(p.seq) === curSeqJson
  ));

  const figIds = FIGURE_LIST.map((f) => f.id);
  const seq = Array.isArray(design.figureSequence) && design.figureSequence.length
    ? design.figureSequence
    : [design.figure || 'deer', design.figure || 'deer', design.figure || 'deer'];
  const f0 = Math.max(0, figIds.indexOf(seq[0] || design.figure || 'deer'));
  const f1 = Math.max(0, figIds.indexOf(seq[1] || seq[0] || 'deer'));
  const f2 = Math.max(0, figIds.indexOf(seq[2] || seq[0] || 'deer'));

  const core = [
    toB36(fmtIdx, 1),
    toB36(palIdx, 1),
    toB36(flagsA, 1),
    toB36(flagsB, 1),
    toB36(cmIdx, 1),
    toB36(bandIdx, 1),
    toB36(tsVal, 1),
    toB36(seedVal, 2),
    toB36(permVal, 2),
    toB36(stripePresetIdx, 1),
    toB36(f0, 2),
    toB36(f1, 2),
    toB36(f2, 2)
  ].join(''); // 18 chars

  const chk = computeChecksum(core); // 2 chars -> total 20 payload chars
  const raw = core + chk;
  // Pretty grouped 27-char code: LB3-XXXX-XXXX-XXXX-XXXX-XXXX
  return `LB3-${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}-${raw.slice(12, 16)}-${raw.slice(16, 20)}`;
}

/**
 * Decode a Remix Code (accepts grouped or ungrouped, case-insensitive, or embedded in a URL).
 * Returns a clean partial design object, or null if invalid / checksum fails.
 */
// Band numbers in codes keep the order of earlier versions (codes already shared stay
// valid); librocade's wave is the earlier zigzag, frogs is new.
const CODE_BANDS = ['crosses', 'lattice', 'road', 'zigzag', 'diamondchain', 'mountain', 'chevrons', 'flowers', 'frogs'];
const BAND_FOR_CODE = { wave: 'zigzag' };
// Thread sizes: 0..10 are the earlier 0.06..0.16 cm; 11, 12, 13 librocade's fine, standard
// and coarse grids; 14..34 are 0.040..0.100 cm in steps of 0.003 cm.
const CODE_GRIDS = [1 / 24, 1 / 17.5, 1 / 12];
function encodeThread(ts) {
  const v = Number(ts) || 1 / 17.5;
  for (let i = 0; i < CODE_GRIDS.length; i++) {
    if (Math.abs(v - Math.round(CODE_GRIDS[i] * 1000) / 1000) < 0.0006) return 11 + i;
  }
  return 14 + Math.max(0, Math.min(20, Math.round((v - 0.04) / 0.003)));
}
function decodeThread(code) {
  if (code <= 10) return Math.round((6 + code)) / 100;
  if (code <= 13) return Math.round(CODE_GRIDS[code - 11] * 1000) / 1000;
  return Math.round((0.04 + (Math.min(34, code) - 14) * 0.003) * 1000) / 1000;
}

function decodeRemixCode(input) {
  if (!input || typeof input !== 'string') return null;
  const match = input.toUpperCase().match(/LB3[-_]?([0-9A-Z-]{20,26})/);
  if (!match) return null;
  const raw = match[1].replace(/[^0-9A-Z]/g, '');
  if (raw.length !== 20) return null;

  const core = raw.slice(0, 18);
  const chk = raw.slice(18, 20);
  if (computeChecksum(core) !== chk) return null;

  const fmtIdx = fromB36(core[0]);
  const palIdx = fromB36(core[1]);
  const flagsA = fromB36(core[2]);
  const flagsB = fromB36(core[3]);
  const cmIdx = fromB36(core[4]);
  const bandIdx = fromB36(core[5]);
  const tsVal = fromB36(core[6]);
  const seedVal = fromB36(core.slice(7, 9));
  const permVal = fromB36(core.slice(9, 11));
  const stripePresetIdx = fromB36(core[11]);
  const f0 = fromB36(core.slice(12, 14));
  const f1 = fromB36(core.slice(14, 16));
  const f2 = fromB36(core.slice(16, 18));

  const palIds = PALETTE_LIST.filter((p) => p.id !== 'photo').map((p) => p.id);
  const figIds = FIGURE_LIST.map((f) => f.id);

  const techIdx = Math.floor(flagsA / 8) % TECH_IDS.length;
  const latBit = Math.floor(flagsA / 4) & 1;
  const lrBit = Math.floor(flagsA / 2) & 1;
  const tbBit = flagsA & 1;

  const fibIdx = Math.floor(flagsB / 4) % FIBER_LIST.length;
  const stripeModeBit = Math.floor(flagsB / 2) & 1;
  const seedBit = flagsB & 1;

  const preset = WARP_STRIPE_PRESETS[stripePresetIdx] || WARP_STRIPE_PRESETS[0];
  const fig0 = figIds[f0] || 'deer';
  const fig1 = figIds[f1] || fig0;
  const fig2 = figIds[f2] || fig0;

  return {
    format: FORMAT_IDS[fmtIdx] || 'heritage_indigo',
    palette: palIds[palIdx] || 'hainan_indigo',
    technique: TECH_IDS[techIdx] || 'brocade',
    lattice: latBit ? 'square' : 'pinzi',
    symmetryLR: !!lrBit,
    symmetryTB: !!tbBit,
    fiberProfile: (FIBER_LIST[fibIdx] && FIBER_LIST[fibIdx].id) || 'handspun',
    warpStripeMode: stripeModeBit ? 'full' : 'selvedge',
    warpStripeSeq: preset ? preset.seq.map((s) => ({ ...s })) : [],
    paneSeeds: !!seedBit,
    centreMode: CENTRE_IDS[cmIdx] || 'figures',
    band: CODE_BANDS[bandIdx] === 'zigzag' ? 'wave' : (CODE_BANDS[bandIdx] || 'wave'),
    threadSize: decodeThread(tsVal),
    seed: Math.max(1, seedVal),
    yarnSlotOrder: rankToPerm(permVal),
    figure: fig0,
    figureSequence: [fig0, fig1, fig2],
    ikat: TECH_IDS[techIdx] === 'ikat' || CENTRE_IDS[cmIdx] === 'ikat'
  };
}

// =========================================================================
// Pure-JS ISO/IEC 18004 QR Code Generator (Version 3-L, 29x29, 53-byte cap)
// =========================================================================

const GF_EXP = new Uint8Array(512);
const GF_LOG = new Uint8Array(256);
(() => {
  let x = 1;
  for (let i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (let i = 255; i < 512; i++) GF_EXP[i] = GF_EXP[i - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGeneratorPoly(ecLen) {
  let poly = [1];
  for (let i = 0; i < ecLen; i++) {
    const next = new Array(poly.length + 1).fill(0);
    const factor = GF_EXP[i];
    for (let j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], factor);
    }
    poly = next;
  }
  return poly;
}

const V3L_GEN = rsGeneratorPoly(15);

function rsComputeEc(dataBytes, genPoly) {
  const ecLen = genPoly.length - 1;
  const rem = new Uint8Array(ecLen);
  for (let i = 0; i < dataBytes.length; i++) {
    const factor = dataBytes[i] ^ rem[0];
    for (let j = 0; j < ecLen - 1; j++) rem[j] = rem[j + 1];
    rem[ecLen - 1] = 0;
    if (factor !== 0) {
      for (let j = 0; j < ecLen; j++) {
        rem[j] ^= gfMul(genPoly[j + 1], factor);
      }
    }
  }
  return rem;
}

/**
 * Generate a genuinely scannable ISO/IEC 18004 Version 3-L (29x29) QR matrix
 * for any ASCII payload up to 53 bytes (such as `https://librocade.app/r/LB3-...`).
 */
function makeQrMatrix(text) {
  const SIZE = 29;
  const DATA_CODEWORDS = 55;
  const rawStr = String(text || 'LB3-0000-0000-0000-0000-0000').slice(0, 53);
  const bytes = [];
  for (let i = 0; i < rawStr.length; i++) bytes.push(rawStr.charCodeAt(i) & 0xff);

  // Bit stream: Byte mode (0100) + 8-bit length + payload bytes + terminator + padding
  const bits = [];
  const pushBits = (val, n) => {
    for (let i = n - 1; i >= 0; i--) bits.push((val >> i) & 1);
  };
  pushBits(0b0100, 4);
  pushBits(bytes.length, 8);
  for (let i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
  // Terminator (up to 4 zero bits)
  const capBits = DATA_CODEWORDS * 8;
  for (let i = 0; i < 4 && bits.length < capBits; i++) bits.push(0);
  while (bits.length % 8 !== 0) bits.push(0);

  const data = new Uint8Array(DATA_CODEWORDS);
  let bytePos = 0;
  for (let i = 0; i < bits.length && bytePos < DATA_CODEWORDS; i += 8) {
    let b = 0;
    for (let k = 0; k < 8; k++) b = (b << 1) | (bits[i + k] || 0);
    data[bytePos++] = b;
  }
  const padBytes = [0xec, 0x11];
  for (let p = 0; bytePos < DATA_CODEWORDS; p++) data[bytePos++] = padBytes[p & 1];

  const ec = rsComputeEc(data, V3L_GEN);
  const allCodewords = new Uint8Array(DATA_CODEWORDS + ec.length);
  allCodewords.set(data, 0);
  allCodewords.set(ec, DATA_CODEWORDS);

  // Allocate 29x29 module matrix + function mask
  const mat = Array.from({ length: SIZE }, () => new Uint8Array(SIZE));
  const isFunc = Array.from({ length: SIZE }, () => new Uint8Array(SIZE));

  const setMod = (r, c, dark) => {
    if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) return;
    mat[r][c] = dark ? 1 : 0;
    isFunc[r][c] = 1;
  };

  // 1. Finder patterns + 1-module white separators
  const placeFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr++) {
      for (let dc = -1; dc <= 7; dc++) {
        const r = r0 + dr, c = c0 + dc;
        if (r < 0 || r >= SIZE || c < 0 || c >= SIZE) continue;
        const inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        const border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        const core = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setMod(r, c, inOuter && (border || core));
      }
    }
  };
  placeFinder(0, 0);
  placeFinder(0, SIZE - 7);
  placeFinder(SIZE - 7, 0);

  // 2. Alignment pattern at (22, 22) for Version 3
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const dark = Math.max(Math.abs(dr), Math.abs(dc)) !== 1;
      setMod(22 + dr, 22 + dc, dark);
    }
  }

  // 3. Timing patterns
  for (let i = 8; i < SIZE - 8; i++) {
    setMod(6, i, (i & 1) === 0);
    setMod(i, 6, (i & 1) === 0);
  }

  // 4. Dark module & reserve format info strips
  setMod(SIZE - 8, 8, true);
  for (let i = 0; i <= 8; i++) {
    if (!isFunc[8][i]) isFunc[8][i] = 1;
    if (!isFunc[i][8]) isFunc[i][8] = 1;
  }
  for (let i = 0; i < 8; i++) {
    isFunc[8][SIZE - 1 - i] = 1;
    isFunc[SIZE - 1 - i][8] = 1;
  }

  // 5. Place data + EC bits in standard upward/downward 2-col zigzag with Mask 0 ((r+c)%2===0)
  let bitIdx = 0;
  const totalBits = allCodewords.length * 8;
  let upward = true;
  for (let right = SIZE - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let step = 0; step < SIZE; step++) {
      const r = upward ? (SIZE - 1 - step) : step;
      for (let colOff = 0; colOff < 2; colOff++) {
        const c = right - colOff;
        if (isFunc[r][c]) continue;
        let bit = 0;
        if (bitIdx < totalBits) {
          bit = (allCodewords[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;
        }
        bitIdx++;
        if (((r + c) & 1) === 0) bit ^= 1; // Mask 0
        mat[r][c] = bit;
      }
    }
    upward = !upward;
  }

  // 6. Write ISO format info bits for ECC-L (01) + Mask 0 (000) -> 0x77c4 (15 bits, MSB first)
  const FMT = 0x77c4;
  const fmtBit = (i) => (FMT >> (14 - i)) & 1;
  // Around top-left finder
  const tlCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
  ];
  for (let i = 0; i < 15; i++) {
    mat[tlCoords[i][0]][tlCoords[i][1]] = fmtBit(i);
  }
  // Split copy: bottom-left col 8 (bits 0..6) & top-right row 8 (bits 7..14)
  for (let i = 0; i < 7; i++) {
    mat[SIZE - 1 - i][8] = fmtBit(i);
  }
  for (let i = 0; i < 8; i++) {
    mat[8][SIZE - 8 + i] = fmtBit(7 + i);
  }

  return { size: SIZE, modules: mat };
}

/**
 * Draw a crisp, quiet-zone-protected QR badge onto a Canvas 2D context.
 */
function drawQrBadge(ctx, x, y, size, payload, fgColor = '#1E2A38', bgColor = '#FFFFFF') {
  const qr = makeQrMatrix(payload);
  const quiet = 2;
  const totalMods = qr.size + quiet * 2;
  const cell = size / totalMods;

  ctx.save();
  ctx.fillStyle = bgColor;
  ctx.fillRect(x, y, size, size);
  ctx.strokeStyle = 'rgba(30, 42, 56, 0.16)';
  ctx.lineWidth = Math.max(0.8, size * 0.012);
  ctx.strokeRect(x, y, size, size);

  ctx.fillStyle = fgColor;
  ctx.beginPath();
  for (let r = 0; r < qr.size; r++) {
    const row = qr.modules[r];
    for (let c = 0; c < qr.size; c++) {
      if (row[c]) {
        ctx.rect(
          x + (c + quiet) * cell,
          y + (r + quiet) * cell,
          cell + 0.12,
          cell + 0.12
        );
      }
    }
  }
  ctx.fill();
  ctx.restore();
  return qr;
}

module.exports = {
  encodeRemixCode,
  decodeRemixCode,
  makeQrMatrix,
  drawQrBadge
};
