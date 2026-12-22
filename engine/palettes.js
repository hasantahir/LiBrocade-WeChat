// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/palettes.js — All 24 palettes exported from librocade v2.9 + math helpers.
// Built-in 24 librocade palettes (inlined from motifs-data.js so the 85 KB RLE figure table can be removed)
const RAW_PALETTES = {"candy":{"ground":"#FFF4E6","paneGround":"#FFF4E6","threads":["#D7263D","#1B6CA8","#2A9D8F","#E07A00","#7B4FA0","#C2185B"]},"cobalt":{"ground":"#2C5A80","paneGround":"#122433","threads":["#E8DFB8","#C6834B","#B7473A","#D6C98A","#7D8A4C"]},"cotton":{"ground":"#EFEFE8","paneGround":"#EFEFE8","threads":["#34506E","#B5533E","#CC8C50","#8DAFD3","#E3B597","#6E8A9E"]},"crayon":{"ground":"#1D2B53","paneGround":"#0C1121","threads":["#FF5A5F","#FFB400","#7BD389","#3EC1F3","#C792EA","#FF8FB1","#F4F1DE"]},"dusk":{"ground":"#1A1424","paneGround":"#0A080E","threads":["#FF8066","#A31E35","#DC4448","#DCBB84","#A3E197"]},"earth":{"ground":"#2A2119","paneGround":"#110D0A","threads":["#B4562E","#CDA54E","#6E7D45","#E4D6B9"]},"ember":{"ground":"#171214","paneGround":"#090708","threads":["#C81F2C","#E7D24B","#7E1C24"]},"gilt":{"ground":"#1D3047","paneGround":"#0C131C","threads":["#DCBA6C","#A8452F","#C47F45","#A9BED0"]},"indigo":{"ground":"#1C2541","paneGround":"#0B0F1A","threads":["#E8DCC4","#C9472E","#5B8DB8","#E0B44A","#2E8B7A"]},"ink":{"ground":"#F3EEE4","paneGround":"#F3EEE4","threads":["#1E1E1E","#7A7A7A","#B23A2E","#4A4A4A"]},"jade":{"ground":"#1E4744","paneGround":"#0C1C1B","threads":["#D2577D","#DE843F","#C2352D","#EDEAE0","#D7A75A"]},"madder":{"ground":"#5E1712","paneGround":"#260907","threads":["#E5D3C1","#E0A82E","#1E1B24","#3F7F6B"]},"navy":{"ground":"#093867","paneGround":"#041629","threads":["#FFFCEE","#E0A82E","#C9472E","#4FA3A5","#8FB8DE"]},"neon":{"ground":"#151515","paneGround":"#080808","threads":["#E6218B","#8FDC3D","#F2552C","#E9E33B","#2F9BE0","#F4A3C8","#F29A3B"]},"olive":{"ground":"#8E8A62","paneGround":"#8E8A62","threads":["#D2914A","#A94B33","#4C6F98","#E8D7B2","#A8C3D6"]},"orchid":{"ground":"#161B30","paneGround":"#090B13","threads":["#D2267F","#3CC8C0","#E66BB0"]},"pcb":{"ground":"#0D3B2E","paneGround":"#051812","threads":["#C8873A","#E8E4D8","#D9B44A","#6FB08F","#D2483F"]},"peacock":{"ground":"#1E6990","paneGround":"#0C2A3A","threads":["#E35B3C","#ECC1A5","#F1ECE2","#667A3D","#9DC6DE","#C97D8F"]},"porcelain":{"ground":"#EEEAE1","paneGround":"#EEEAE1","threads":["#24325C","#4A5784","#7C84A3"]},"rainbow":{"ground":"#12121C","paneGround":"#07070B","threads":["#F25B5B","#BF26C1","#5957F2","#26BDBD","#59F257","#BFC126"]},"sea":{"ground":"#0E2D35","paneGround":"#061215","threads":["#E07A5F","#F2CC8F","#3DA5A0","#F4F1DE"]},"terracotta":{"ground":"#A65F4B","paneGround":"#42261E","threads":["#EAD7A9","#3F4F8C","#6F7A3F","#D99B46","#4B2B21","#C9443A"]},"traditional":{"ground":"#14141E","paneGround":"#08080C","threads":["#C13020","#D99A1C","#317887","#E5D3C1"]},"vermilion":{"ground":"#B3381F","paneGround":"#48160C","threads":["#E9C07D","#F4DFB4","#7C2010"]}};

const PALETTE_META = [
  [
    "cobalt",
    "靛蓝海韵",
    "Cobalt Sea",
    "传统裙片"
  ],
  [
    "jade",
    "翡翠腰带",
    "Jade Belt",
    "织锦腰带"
  ],
  [
    "madder",
    "茜草古红",
    "Madder Red",
    "经典传统"
  ],
  [
    "traditional",
    "经典玄黑",
    "Traditional",
    "核心经典"
  ],
  [
    "indigo",
    "黎乡靛染",
    "Indigo Dye",
    "经纱扎染"
  ],
  [
    "porcelain",
    "青花素棉",
    "Porcelain",
    "白底青纹"
  ],
  [
    "vermilion",
    "朱砂金纹",
    "Vermilion",
    "红底金纹"
  ],
  [
    "terracotta",
    "陶土经条",
    "Terracotta",
    "大地色系"
  ],
  [
    "olive",
    "橄榄织带",
    "Olive Belt",
    "自然草木"
  ],
  [
    "cotton",
    "素棉条纹",
    "Cotton",
    "淡雅棉布"
  ],
  [
    "gilt",
    "夜蓝描金",
    "Gilt Night",
    "夜蓝裙片"
  ],
  [
    "peacock",
    "孔雀碧蓝",
    "Peacock Teal",
    "碧蓝披肩"
  ],
  [
    "ember",
    "黑地艳红",
    "Ember",
    "节庆锦面"
  ],
  [
    "orchid",
    "兰紫松石",
    "Orchid",
    "黑地亮彩"
  ],
  [
    "neon",
    "霓虹晴纶",
    "Neon",
    "当代艳彩"
  ],
  [
    "earth",
    "大地古褐",
    "Earth",
    "古朴泥土"
  ],
  [
    "sea",
    "深海碧波",
    "Sea",
    "海岛碧色"
  ],
  [
    "ink",
    "水墨宣纸",
    "Ink Paper",
    "素雅水墨"
  ],
  [
    "navy",
    "海军深蓝",
    "Navy",
    "沉稳蓝调"
  ],
  [
    "crayon",
    "童趣蜡笔",
    "Crayon",
    "亲子童趣"
  ],
  [
    "candy",
    "糖果乐园",
    "Candy",
    "明亮童趣"
  ],
  [
    "pcb",
    "电路板绿",
    "PCB Green",
    "工程主题"
  ],
  [
    "dusk",
    "暮色余晖",
    "Dusk",
    "余弦色盘"
  ],
  [
    "rainbow",
    "彩虹光谱",
    "Rainbow",
    "余弦色盘"
  ]
];


// Authentic Hainan Li brocade palettes sampled directly from hand-woven backstrap textiles
const HAINAN_HERITAGE_PALETTES = [
  {
    id: 'hainan_indigo',
    nameZh: '黎蓝鸟鹿',
    nameEn: 'Hainan Indigo',
    tagZh: '实物传世',
    ground: '#164A6C',
    paneGround: '#154463',
    threads: ['#E9DEC7', '#C84831', '#D69A4C', '#24523A', '#B86958'],
    selvedge: ['#164A6C', '#E6D6BC', '#B55B4D', '#E6D6BC', '#164A6C'],
    cord: ['#C84831', '#EFE4CE']
  },
  {
    id: 'hainan_ochre',
    nameZh: '靛蓝姜黄',
    nameEn: 'Indigo Ochre',
    tagZh: '满地回纹',
    ground: '#15547A',
    paneGround: '#15547A',
    threads: ['#DEB364', '#CE5462', '#EAD092', '#82A8C2'],
    selvedge: ['#15547A', '#CE5462', '#DEB364', '#15547A'],
    cord: ['#15547A', '#DEB364']
  },
  {
    id: 'hainan_forest',
    nameZh: '墨绿织机',
    nameEn: 'Forest Loom',
    tagZh: '踞腰织机',
    ground: '#214A42',
    paneGround: '#214A42',
    threads: ['#DC863D', '#D26B74', '#EDE1CA', '#B23A32'],
    selvedge: ['#214A42', '#B23A32', '#EDE1CA', '#B23A32', '#DC863D', '#214A42'],
    cord: ['#C43C35', '#F2E9D8']
  },
  {
    id: 'hainan_festival',
    nameZh: '黑底五彩',
    nameEn: 'Festival Skirt',
    tagZh: '彩条筒裙',
    ground: '#19202B',
    paneGround: '#181F29',
    threads: ['#25A8B5', '#D63B85', '#A7CE3C', '#E5AE2E', '#DC4040'],
    selvedge: ['#19202B', '#DC4040', '#E5AE2E', '#25A8B5', '#D63B85', '#19202B'],
    cord: ['#DC4040', '#F0E6D2']
  }
];

const PALETTES = {};
const PALETTE_LIST = [];

for (const entry of HAINAN_HERITAGE_PALETTES) {
  PALETTES[entry.id] = entry;
  PALETTE_LIST.push(entry);
}

for (const [id, nameZh, nameEn, tagZh] of PALETTE_META) {
  const raw = RAW_PALETTES[id];
  if (!raw) continue;
  const entry = {
    id,
    nameZh,
    nameEn,
    tagZh,
    ground: raw.ground,
    paneGround: raw.paneGround || raw.ground,
    threads: raw.threads
  };
  PALETTES[id] = entry;
  PALETTE_LIST.push(entry);
}

function mod(a, b) {
  return ((a % b) + b) % b;
}

function clamp(v, lo = 0, hi = 1) {
  return v < lo ? lo : (v > hi ? hi : v);
}

function hash(i, j, s = 0) {
  let h = (Math.imul(Math.floor(i), 374761393)
         + Math.imul(Math.floor(j), 668265263)
         + Math.imul(Math.floor(s), 1442695041)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h / 4294967296;
}

function makeRng(seed) {
  let rng = mod(Math.floor(seed || 1), 2147483647);
  if (rng <= 0) rng = 1;
  return () => {
    rng = (rng * 48271) % 2147483647;
    return rng / 2147483647;
  };
}

function hexToRgb(hex) {
  const h = hex.startsWith('#') ? hex.slice(1) : hex;
  const n = parseInt(h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

function rgbToHex(c) {
  const r = Math.round(clamp(c[0]) * 255).toString(16).padStart(2, '0');
  const g = Math.round(clamp(c[1]) * 255).toString(16).padStart(2, '0');
  const b = Math.round(clamp(c[2]) * 255).toString(16).padStart(2, '0');
  return `#${r}${g}${b}`.toUpperCase();
}

function lum(c) {
  return 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
}

function mixScalar(c, target, a) {
  const t = clamp(a, 0, 1);
  return [
    c[0] + (target - c[0]) * t,
    c[1] + (target - c[1]) * t,
    c[2] + (target - c[2]) * t
  ];
}

function scaleRgb(c, f) {
  return [clamp(c[0] * f), clamp(c[1] * f), clamp(c[2] * f)];
}

function rgbCss(c) {
  return `rgb(${Math.round(clamp(c[0]) * 255)},${Math.round(clamp(c[1]) * 255)},${Math.round(clamp(c[2]) * 255)})`;
}

function selectFigureThreads(paneGround, threads) {
  const cg = lum(paneGround);
  const vis = threads.filter((t) => {
    const lumDiff = Math.abs(lum(t) - cg);
    const dr = t[0] - paneGround[0];
    const dg = t[1] - paneGround[1];
    const db = t[2] - paneGround[2];
    const rgbDiff = Math.sqrt((dr * dr + dg * dg + db * db) / 3);
    return lumDiff > 0.20 || rgbDiff > 0.24;
  });
  return vis.length >= 2 ? vis : threads;
}


/**
 * Register or update the dynamic 'photo' palette extracted from a user's camera/album picture.
 */
function setPhotoPalette(spec) {
  if (!spec || !spec.ground || !Array.isArray(spec.threads) || spec.threads.length === 0) return null;
  const entry = {
    id: 'photo',
    nameZh: spec.nameZh || '照片原色',
    nameEn: spec.nameEn || 'Photo Colors',
    tagZh: '拍照提取',
    ground: spec.ground,
    paneGround: spec.paneGround || spec.ground,
    threads: spec.threads.slice(0, spec.drawn ? 5 : 4)
  };
  if (spec.drawn) entry.drawn = true;
  PALETTES.photo = entry;
  const existingIdx = PALETTE_LIST.findIndex((p) => p.id === 'photo');
  if (existingIdx >= 0) PALETTE_LIST[existingIdx] = entry;
  else PALETTE_LIST.unshift(entry);
  return entry;
}

// Grounds for a drawing in one's own colours: indigo, black, undyed cotton.
const DRAWN_GROUNDS = [
  { ground: '#1B3452', paneGround: '#162C46' },
  { ground: '#12151C', paneGround: '#0B0E14' },
  { ground: '#EFE6D3', paneGround: '#F4ECDC' }
];

/**
 * Palette of a drawing: its five colours exactly as drawn and in their order. The ground
 * gives way instead: it is the first on which every yarn in use can be seen, or else the
 * one on which the faintest of them shows best.
 * @param {string[]} colours the five drawing colours
 * @param {number[]} [used] the colour numbers (1..5) the drawing uses; all when left out
 */
function makeDrawnPalette(colours, used) {
  const threads = colours.slice(0, 5);
  const inUse = threads.filter((_, i) => !used || !used.length || used.indexOf(i + 1) >= 0).map(hexToRgb);
  let best = null;
  let bestDist = -1;
  for (const g of DRAWN_GROUNDS) {
    const p = hexToRgb(g.paneGround);
    const dist = Math.min(...inUse.map((t) => (
      Math.sqrt(((t[0] - p[0]) ** 2 + (t[1] - p[1]) ** 2 + (t[2] - p[2]) ** 2) / 3)
    )));
    if (dist > bestDist) { best = g; bestDist = dist; }
    if (dist > 0.24) break;
  }
  return { id: 'photo', nameZh: '自选画笔配色', nameEn: 'Custom Sketch Colours', ...best, threads, drawn: true };
}

/**
 * Find the closest built-in traditional palette to an extracted ground + thread RGB set.
 */
function findNearestPalette(groundRgb, threadRgbs) {
  let best = PALETTE_LIST.find((p) => p.id === 'cobalt') || PALETTE_LIST[0];
  let bestScore = Infinity;
  const rgbDist = (a, b) => (
    0.30 * (a[0] - b[0]) ** 2 + 0.59 * (a[1] - b[1]) ** 2 + 0.11 * (a[2] - b[2]) ** 2
  );
  for (const p of PALETTE_LIST) {
    if (p.id === 'photo') continue;
    const pg = hexToRgb(p.paneGround || p.ground);
    const pts = p.threads.map(hexToRgb);
    let score = rgbDist(groundRgb, pg) * 2.2;
    if (threadRgbs && threadRgbs.length > 0) {
      let tSum = 0;
      for (const tr of threadRgbs) {
        let md = Infinity;
        for (const pt of pts) {
          const d = rgbDist(tr, pt);
          if (d < md) md = d;
        }
        tSum += md;
      }
      score += tSum / threadRgbs.length;
    }
    if (score < bestScore) {
      bestScore = score;
      best = p;
    }
  }
  return best;
}

/**
 * Return [paneGroundHex, yarn1, yarn2, yarn3, yarn4, yarn5] — always 5 distinct
 * high-contrast Li brocade yarn colours for the 5-colour Pinzi/Square Chart Designer
 * and matching custom-motif weaving slots.
 */
function getPaletteBrushHexes(palOrId) {
  const pal = typeof palOrId === 'string' ? (PALETTES[palOrId] || PALETTES.hainan_indigo || PALETTES.cobalt) : (palOrId || PALETTES.cobalt);
  const groundHex = pal.paneGround || pal.ground || '#1B3858';
  // the colours of a drawing are numbered by its cells: none may be dropped or moved
  if (pal.drawn && pal.threads.length === 5) return [groundHex, ...pal.threads];
  const gRgb = hexToRgb(groundHex);
  const out = [];
  const used = [gRgb];

  const tryPush = (hx) => {
    if (!hx || out.length >= 5) return;
    const rgb = hexToRgb(hx);
    const tooClose = used.some((u) => {
      const dr = u[0] - rgb[0], dg = u[1] - rgb[1], db = u[2] - rgb[2];
      return Math.sqrt((dr * dr + dg * dg + db * db) / 3) < 0.14;
    });
    if (!tooClose) {
      out.push(hx);
      used.push(rgb);
    }
  };

  if (Array.isArray(pal.threads)) {
    for (let i = 0; i < pal.threads.length; i++) tryPush(pal.threads[i]);
  }
  // Authentic Hainan Li supplementary yarn extras when a palette defines < 5 threads
  const heritageExtras = ['#EFE2C4', '#D44B3E', '#E3A93C', '#4EA980', '#58B6D6', '#C95690'];
  for (let i = 0; i < heritageExtras.length && out.length < 5; i++) {
    tryPush(heritageExtras[i]);
  }
  while (out.length < 5) out.push(heritageExtras[out.length % heritageExtras.length]);
  return [groundHex, ...out];
}

// Curated Hainan Li 5-Dialect Colorways (Ha / Qi / Run / Sai / Meifu) with explicit contrast roles
const DIALECT_COLORWAYS = [
  { id: 'hainan_indigo',   paletteId: 'hainan_indigo',   dialectZh: '哈方言', dialectEn: 'Ha',    roleZh: '靛底红白', roleEn: 'Indigo · Ivory' },
  { id: 'hainan_festival', paletteId: 'hainan_festival', dialectZh: '杞方言', dialectEn: 'Qi',    roleZh: '黑底五彩', roleEn: 'Obsidian · Vivid' },
  { id: 'hainan_forest',   paletteId: 'hainan_forest',   dialectZh: '润方言', dialectEn: 'Run',   roleZh: '墨绿绯橙', roleEn: 'Forest · Amber' },
  { id: 'hainan_ochre',    paletteId: 'hainan_ochre',    dialectZh: '赛方言', dialectEn: 'Sai',   roleZh: '靛蓝姜黄', roleEn: 'Indigo · Ochre' },
  { id: 'madder',          paletteId: 'madder',          dialectZh: '美孚',   dialectEn: 'Meifu', roleZh: '茜红暖褐', roleEn: 'Madder · Warm' }
];

/**
 * Permute a yarn colour array in O(1) using a slotOrder index map (e.g. [1,2,0,3,4])
 * without touching any underlying stitch geometry.
 */
function applyYarnSlotOrder(arr, slotOrder) {
  if (!Array.isArray(arr) || arr.length <= 1) return Array.isArray(arr) ? arr.slice() : [];
  if (!Array.isArray(slotOrder) || slotOrder.length === 0) return arr.slice();
  const n = arr.length;
  const out = [];
  const used = new Set();
  for (let i = 0; i < slotOrder.length && out.length < n; i++) {
    const idx = ((slotOrder[i] % n) + n) % n;
    if (!used.has(idx)) {
      used.add(idx);
      out.push(arr[idx]);
    }
  }
  for (let i = 0; i < n; i++) {
    if (!used.has(i)) out.push(arr[i]);
  }
  return out;
}

module.exports = {
  PALETTES,
  DIALECT_COLORWAYS,
  applyYarnSlotOrder,
  setPhotoPalette,
  makeDrawnPalette,
  findNearestPalette,
  getPaletteBrushHexes,
  PALETTE_LIST,
  mod,
  clamp,
  hash,
  makeRng,
  hexToRgb,
  rgbToHex,
  lum,
  mixScalar,
  scaleRgb,
  rgbCss,
  selectFigureThreads
};
