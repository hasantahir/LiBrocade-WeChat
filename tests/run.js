// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
//
// Engine checks for the mini program, run with plain Node (no packages needed):
//   node tests/run.js
// They load app.js and engine/ exactly as WeChat does, behind a minimal wx stub.
// This folder is excluded from the uploaded package (project.config.json, packOptions).

const path = require('path');
const ROOT = path.join(__dirname, '..');

const memStore = Object.create(null);
global.wx = {
  getWindowInfo: () => ({ windowWidth: 390, windowHeight: 844, pixelRatio: 3, statusBarHeight: 47 }),
  getSystemInfoSync: () => global.wx.getWindowInfo(),
  getAppBaseInfo: () => ({ language: 'zh_CN' }),
  getMenuButtonBoundingClientRect: () => ({ top: 51, left: 296, width: 87, height: 32, right: 383, bottom: 83 }),
  getStorageSync: (k) => (k in memStore ? memStore[k] : ''),
  setStorageSync: (k, v) => { memStore[k] = v; },
  vibrateShort() {},
  showModal() {}
};
let app = null;
global.App = (cfg) => { app = cfg; };
global.getApp = () => app;
require(path.join(ROOT, 'app.js'));
app.onLaunch({});

const pinzi = require(path.join(ROOT, 'engine/pinzi.js'));
const renderer = require(path.join(ROOT, 'engine/renderer.js'));
const motifs = require(path.join(ROOT, 'engine/motifs.js'));
const palettes = require(path.join(ROOT, 'engine/palettes.js'));
const seal = require(path.join(ROOT, 'engine/seal.js'));

let passed = 0;
let failed = 0;
function check(name, ok, detail) {
  if (ok) passed++; else failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`);
}

// the cloths of known size (librocade's panel and belt) and thread sizes from librocade's
// fine grid to coarser than its coarse one
const FORMATS = ['panel', 'belt'];
const SIZES = [0.042, 0.05, 0.057, 0.07, 0.083, 0.1];
const baseDesign = JSON.parse(JSON.stringify(app.globalData.design));
function setDesign(patch) { app.globalData.design = { ...JSON.parse(JSON.stringify(baseDesign)), ...patch }; }

// ---------------------------------------------------------------- 1. 1-2-1 rule (不歪)
function tile(rows, opts = {}) {
  const m = { w: rows[0].length, h: rows.length, rows: rows.map((s) => Uint8Array.from(s, (ch) => (ch === '.' ? 0 : Number(ch)))) };
  return pinzi.composeSingleMotif(m, 'hainan_indigo', { lattice: 'pinzi', pad: 2, ...opts });
}
/** horizontal centre of the pattern bricks in each pattern row, in stitch widths */
function rowCentres(p) {
  const out = [];
  for (let r = 0; r < p.nr; r++) {
    let lo = Infinity, hi = -Infinity;
    for (let c = 0; c < p.nc; c++) {
      if (p.grid[c * p.nr + r] > 1) {
        const x = c + ((r & 1) ? 0.5 : 0);
        lo = Math.min(lo, x); hi = Math.max(hi, x + 1);
      }
    }
    if (lo < Infinity) out.push((lo + hi) / 2);
  }
  return out;
}
function bricksPerRow(p) {
  const out = [];
  for (let r = 0; r < p.nr; r++) {
    let n = 0;
    for (let c = 0; c < p.nc; c++) if (p.grid[c * p.nr + r] > 1) n++;
    if (n) out.push(n);
  }
  return out;
}
{
  const stem = tile(['..1..', '..1..', '..1..', '..1..', '..1..']);
  check('one-cell stem stays on one line', new Set(rowCentres(stem)).size === 1, rowCentres(stem).join(' '));
  check('one-cell stem follows 1-2-1 (品)', bricksPerRow(stem).join('') === '12121', bricksPerRow(stem).join(''));
  const bar = tile(['.111.', '.111.', '.111.', '.111.', '.111.']);
  check('three-cell bar stays centred (no half-brick zigzag)', new Set(rowCentres(bar)).size === 1, rowCentres(bar).join(' '));
  check('three-cell bar widens to four bricks on offset rows', bricksPerRow(bar).join(',') === '3,4,3,4,3', bricksPerRow(bar).join(','));
  const skew = tile(['.111.', '.111.', '.111.', '.111.', '.111.'], { skewTest: true });
  check('naive shift (draft comparison view) still leans', new Set(rowCentres(skew)).size === 2);
}
{
  // a motif and its mirrored copy must be mirror images on the bricks, about the motif's
  // axis A = x0 + w / 2 (x0 = left edge of the drawing): even rows map brick c to
  // 2A - 1 - c, offset rows to 2A - 2 - c
  let bad = [];
  for (const cat of motifs.FIGURE_CATEGORIES) {
    for (const f of cat.figures) {
      const m = motifs.getFigure(f.id);
      const a = pinzi.composeSingleMotif(m, 'hainan_indigo', { lattice: 'pinzi', pad: 2 });
      const nc = a.nc, nr = a.nr;
      // the same motif drawn mirrored, through the public composer
      const mf = { ...m, rows: m.rows.map((row) => Uint8Array.from(row).reverse()) };
      const b = pinzi.composeSingleMotif(mf, 'hainan_indigo', { lattice: 'pinzi', pad: 2 });
      let ok = true;
      for (let r = 0; r < nr && ok; r++) {
        for (let c = 0; c < nc; c++) {
          const twoA = 2 * (Math.floor(nc / 2) - Math.floor(m.w / 2)) + m.w;
          const mc = (r & 1) ? twoA - 2 - c : twoA - 1 - c;
          if (mc < 0 || mc >= nc) continue;
          if ((a.grid[c * nr + r] > 1) !== (b.grid[mc * nr + r] > 1)) { ok = false; break; }
        }
      }
      if (!ok) bad.push(f.id);
    }
  }
  check('every one of the 91 figures mirrors exactly on the pinzi lattice', bad.length === 0, bad.length ? bad.join(' ') : '91 figures');
}

// ---------------------------------------------------------------- 2. thread size, rows, stitch
{
  let stitchOk = true, oddOk = true, squareKeeps = true, tieOk = true, floatOk = true, errors = [];
  for (const f of FORMATS) {
    for (const ts of SIZES) {
      const sp = app.getThreadSpec(ts, f, 'pinzi');
      if (sp.stitch !== 2) stitchOk = false;
      // librocade: an odd number of columns (a stitch on the axis), and the cloth keeps its
      // size in cm at every thread size, to within a stitch
      if ((sp.nc & 1) !== 1) oddOk = false;
      const stc = sp.stitchCm;
      if (Math.abs(sp.nc * stc * sp.warpAspect - sp.widthCm) > 2 * stc * sp.warpAspect ||
          Math.abs(sp.nr * stc - sp.heightCm) > stc) oddOk = false;
      const sq = app.getThreadSpec(ts, f, 'square');
      if (sq.stitch !== 2 || sq.warpAspect !== 1 || sp.warpAspect !== 2) squareKeeps = false;
      try {
        setDesign({ format: f, threadSize: ts, lattice: 'pinzi' });
        const w = app.buildCurrentWoven();
        if ((w.panel.nc & 1) !== 1 || w.stitch !== 2) oddOk = false;
        if (w.screening.longest > w.maxFloat) floatOk = false;
        // tie-downs on offset rows fall on a warp end inside the brick (renderer's formula)
        const b = w.stitch;
        for (const run of w.runs) {
          for (const t of run.ties) {
            const off = (run.r & 1) ? 0.5 : 0;
            const shift = (run.r & 1) * Math.floor(b / 2);
            for (const j of [0, 1]) {
              const end = t * b + shift + j;          // warp end used for the tie
              const lo = (t + off) * b, hi = (t + 1 + off) * b;
              if (!(end >= lo && end + 1 <= hi)) tieOk = false;
            }
          }
        }
      } catch (e) { errors.push(`${f}@${ts}: ${e.message}`); }
    }
  }
  check('pinzi: two warp ends per brick at every thread size', stitchOk);
  check('every format keeps its size in cm, with an odd number of columns, at every thread size', oddOk);
  check('two warp ends a stitch on both lattices; bricks twice as long as tall on pinzi', squareKeeps);
  check('pinzi tie-downs sit on warp ends inside their brick', tieOk);
  check('no free float longer than the limit', floatOk);
  check(`all ${FORMATS.length} formats x ${SIZES.length} thread sizes compose and weave`, errors.length === 0, errors.slice(0, 3).join('; '));
  setDesign({});
}

// ---------------------------------------------------------------- 3. cache for pan and pinch
{
  setDesign({ format: 'panel', threadSize: 0.08 });
  const a = app.buildCurrentWoven();
  const b = app.buildCurrentWoven();
  check('repeated redraws reuse the woven cloth', a === b);
  app.globalData.design.seed = (app.globalData.design.seed || 0) + 1;
  const c = app.buildCurrentWoven();
  check('a design change weaves again', c !== b);
  app.globalData.customMotif = { w: 3, h: 3, rows: [Uint8Array.from([0, 1, 0]), Uint8Array.from([1, 1, 1]), Uint8Array.from([0, 1, 0])] };
  const d = app.buildCurrentWoven();
  check('a new custom motif weaves again', d !== c);
  app.globalData.customMotif = null;
  setDesign({ palette: 'photo' });
  palettes.setPhotoPalette({ ground: '#203040', threads: ['#E0C080', '#C03020'] });
  const e1 = app.buildCurrentWoven();
  palettes.setPhotoPalette({ ground: '#203040', threads: ['#80C0E0', '#C03020'] });
  const e2 = app.buildCurrentWoven();
  check('a replaced photo palette weaves again', e1 !== e2);
  setDesign({});
}

// ---------------------------------------------------------------- 4. provenance
{
  const heritage = ['human', 'crab', 'frog', 'fish', 'turtle', 'deer', 'bird', 'ox', 'banyan', 'ancestors', 'lizard',
    'butterfly', 'goat', 'hill', 'elk', 'peacock', 'duck', 'kingfisher', 'sapling', 'star', 'saltire'];
  const newDesigns = ['coconut', 'pine', 'spiralfrog', 'twindiamond', 'sun', 'moon', 'roads'];
  const cat = (id) => motifs.FIGURE_CATEGORIES.find((c) => c.id === id).figures.map((f) => f.id).sort().join();
  check('传统黎锦 holds exactly the 21 documented heritage figures', cat('heritage') === heritage.slice().sort().join());
  check('新创纹样 holds the 7 new compositions, coconut included', cat('newstyle') === newDesigns.slice().sort().join());
  check('all 91 figures are still available', motifs.FIGURE_LIST.length === 91);
  const fromPhotos = motifs.STORIES.filter((s) => s.id.indexOf('heritage-') === 0);
  check('the four photo-based cloths say they are recomposed', fromPhotos.length === 4 && fromPhotos.every((s) => s.sourceZh && s.sourceEn));
}

// ---------------------------------------------------------------- 5. seal and attribution
function recordingCtx() {
  const calls = [];
  const grad = { addColorStop() {} };
  return new Proxy({ calls }, {
    get(t, k) {
      if (k in t) return t[k];
      if (k === 'createLinearGradient' || k === 'createRadialGradient' || k === 'createPattern') return () => grad;
      if (k === 'measureText') return (s) => ({ width: String(s).length * 10 });
      return (...args) => { calls.push([k, args]); };
    },
    set(t, k, v) { t[k] = v; return true; }
  });
}
{
  check('the seal reads 哈桑', seal.SEAL_NAME === '哈桑');
  {
    // 白文: the stone's face winds one way and the carved strokes the other, so a nonzero
    // fill leaves the characters as paper; the cut should take a fair share of the face
    const area = (ring) => ring.reduce((s, p, i) => {
      const q = ring[(i + 1) % ring.length];
      return s + (p[0] * q[1] - q[0] * p[1]) / 2;
    }, 0);
    const rings = seal.sealOutline();
    const face = area(rings[0]);
    const cut = -rings.slice(1).reduce((s, r) => s + area(r), 0);
    check('the seal is cut in 白文 (characters show the paper)', face > 9000 && cut / face > 0.15 && cut / face < 0.6,
      `face ${face.toFixed(0)}, cut ${(100 * cut / face).toFixed(1)}%`);
  }
  setDesign({ format: 'panel', threadSize: 0.08 });
  const w = app.buildCurrentWoven();
  const errs = [];
  const run = (name, fn) => { try { fn(); } catch (e) { errs.push(`${name}: ${e.message}`); } };
  const ctxP = recordingCtx();
  run('postcard', () => renderer.renderPostcard(ctxP, w, 1200, 1600, '椰风海韵', '海南黎锦', 'paper', '#164A6C'));
  run('postcard dark', () => renderer.renderPostcard(recordingCtx(), w, 1200, 1600, '', '', 'charcoal', '#164A6C'));
  run('wallpaper', () => renderer.renderWallpaper(recordingCtx(), w, 1080, 2340, '#164A6C', 'cloth'));
  run('chart', () => renderer.renderDraft(recordingCtx(), w, 1200, 1600, { draftMode: 'pinzi', guides: 8, seal: true }));
  run('cloth', () => renderer.renderCloth(recordingCtx(), w, 390, 760, { zoomLevel: 'full' }));
  run('cloth macro', () => renderer.renderCloth(recordingCtx(), w, 390, 760, { zoomLevel: 'macro' }));
  check('postcard, wallpaper, chart and cloth render without errors', errs.length === 0, errs.join('; '));
  const latinText = ctxP.calls.filter(([k, a]) => k === 'fillText' && /ABBAS|H T/.test(String(a[0]))).length;
  const sealRedFills = ctxP.calls.filter(([k, a]) => k === 'fill' && a && a[0] === 'nonzero').length;
  check('postcard exports cleanly with no watermark seal or Latin chop', sealRedFills === 0 && latinText === 0);
  const svg = pinzi.generateSvg(w);
  check('SVG export carries clean cloth geometry and author attribution without watermark seal',
    svg.indexOf('<title>哈桑</title>') < 0 && svg.indexOf('Hasan T Abbas') > 0);
  check('WIF export names the authors', /Author=.*Hasan T Abbas/.test(pinzi.generateWif(w)));
  check('JSON, chart and LaTeX exports carry the attribution',
    JSON.parse(pinzi.generateJson(w)).seal === '哈桑' &&
    pinzi.generateChart(w, 'txt').indexOf('哈桑') > 0 && pinzi.generateChart(w, 'csv').indexOf('哈桑') > 0 &&
    pinzi.generateLatex(app.globalData.design, null).indexOf('哈桑') > 0);
  setDesign({});
}

// ---------------------------------------------------------------- 6. WeChat usability: persistence, zero-typing presets & shareable states
{
  const fs = require('fs');
  const vm = require('vm');
  const storage = require(path.join(ROOT, 'engine/storage.js'));

  // 6a. Studio state persistence round-trip (interruption recovery)
  const sampleDoodle = {
    w: 13,
    h: 13,
    nativePinzi: true,
    nameZh: '手绘测试',
    nameEn: 'Test Doodle',
    rows: motifs.DOODLE_TEMPLATES.heart.rows.map((r) => new Uint8Array(r))
  };
  const savedOk = storage.saveStudioState({
    lang: 'en',
    design: { ...baseDesign, palette: 'madder', format: 'scarf', seed: 77 },
    customMotif: sampleDoodle,
    photoPalette: { ground: '#1E324F', paneGround: '#1E324F', threads: ['#F0D898', '#C74F40'] },
    postcard: { exportKind: 'card', exportBg: 'bamboo', blessingId: 'peace', customTitle: 'Peace & Joy' },
    viewMode: 'back',
    zoomLevel: 'macro'
  });
  const loaded = storage.loadStudioState();
  const doodleExact = loaded && loaded.customMotif && loaded.customMotif.rows.every((r, i) =>
    r instanceof Uint8Array && Array.from(r).join() === Array.from(sampleDoodle.rows[i]).join()
  );
  check('studio state persists and restores design, custom motif & postcard prefs',
    savedOk && loaded && loaded.lang === 'en' && loaded.design.palette === 'madder' &&
    loaded.design.format === 'scarf' && loaded.postcard.blessingId === 'peace' &&
    loaded.viewMode === 'back' && doodleExact);

  // 6b. Recent designs deduplication & cap (max 6)
  for (let i = 0; i < 8; i++) {
    storage.saveRecentDesign({ titleZh: `作品${i}`, titleEn: `Work ${i}`, design: { ...baseDesign, seed: 100 + i } });
  }
  storage.saveRecentDesign({ titleZh: '重复', titleEn: 'Dup', design: { ...baseDesign, seed: 107 } });
  const recents = storage.loadRecentDesigns();
  check('recent designs deduplicate and cap at 6 works', recents.length === 6 && recents[0].design.seed === 107);

  // 6c. Recent motifs cap (max 8) & promotion
  ['deer', 'frog', 'bird', 'fish', 'crab', 'turtle', 'peacock', 'ox', 'sun', 'deer'].forEach((id) => storage.pushRecentMotif(id));
  const rm = storage.loadRecentMotifs();
  check('recent motifs promote latest and cap at 8', rm.length === 8 && rm[0] === 'deer' && rm[1] === 'sun');

  // 6d. Doodle draft persistence
  const draftOk = storage.saveDoodleDraft({ size: 13, pinzi: true, mirror: false, brush: 2, activeTab: 'doodle', rows: sampleDoodle.rows });
  const loadedDraft = storage.loadDoodleDraft();
  check('doodle pad draft persists across WeChat interruptions',
    draftOk && loadedDraft && loadedDraft.activeTab === 'doodle' && loadedDraft.mirror === false &&
    loadedDraft.brush === 2 && loadedDraft.rows[3][3] === sampleDoodle.rows[3][3]);

  // 6e. Compact URL-safe custom doodle sharing codec
  const token = storage.encodeCustomMotif(sampleDoodle);
  const decoded = storage.decodeCustomMotif(token);
  const codecExact = decoded && decoded.w === 13 && decoded.h === 13 && decoded.nativePinzi === true &&
    decoded.rows.every((r, i) => Array.from(r).join() === Array.from(sampleDoodle.rows[i]).join());
  check('13x13 Pinzi doodle encodes into compact URL-safe share token',
    token.length > 0 && token.length <= 70 && /^[A-Za-z0-9\-_]+$/.test(token) && codecExact,
    `${token.length} chars`);

  // 6f. Share query round-trip with custom doodle + blessing, plus previousDraft recovery
  app.globalData.lang = 'zh';
  app.globalData.customMotif = sampleDoodle;
  setDesign({ format: 'panel', palette: 'madder', centreMode: 'figures', figure: 'custom', figureSequence: ['custom', 'deer', 'custom'], seed: 42 });
  const shareQuery = app.getShareQuery({ blessingId: 'peace' });
  const queryObj = Object.fromEntries(shareQuery.split('&').map((p) => p.split('=')));
  app.persistState();
  // Simulate another user with their own saved draft opening this shared card
  app.globalData.customMotif = null;
  setDesign({ format: 'belt', palette: 'jade', seed: 9 });
  app.persistState();
  app.globalData.launchedFromShare = false;
  app.globalData.previousDraft = null;
  app.onLaunch({ query: queryObj });
  const sharedApplied = app.globalData.launchedFromShare && app.globalData.design.format === 'panel' &&
    app.globalData.design.figureSequence[0] === 'custom' && app.globalData.customMotif &&
    app.globalData.customMotif.rows[3][3] === sampleDoodle.rows[3][3] &&
    app.globalData.sharedBlessingId === 'peace';
  const hadPrev = app.globalData.previousDraft && app.globalData.previousDraft.design.format === 'belt';
  const restoredPrev = app.restorePreviousDraft() && app.globalData.design.format === 'belt' && app.globalData.design.palette === 'jade';
  check('shared card restores custom doodle while preserving receiver draft for 1-tap recovery',
    sharedApplied && hadPrev && restoredPrev);

  // 6g. Dynamic contextual share titles (Chinese & English)
  app.globalData.lang = 'zh';
  setDesign({ format: 'panel', palette: 'hainan_indigo', figureSequence: ['bird', 'deer', 'bird'] });
  const metaZh = app.getShareMeta({ customTitle: '椰风海韵' });
  app.globalData.lang = 'en';
  const metaEn = app.getShareMeta({ customTitle: 'Island Breeze' });
  app.globalData.lang = 'zh';
  check('share card metadata generates dynamic localized titles',
    metaZh.shareTitle.indexOf('椰风海韵') >= 0 && metaZh.shareTitle.indexOf('标准锦片') >= 0 &&
    metaEn.shareTitle.indexOf('Island Breeze') >= 0 && metaEn.shareTitle.indexOf('Patch') >= 0);

  // 6h. 5:4 WeChat chat share card renderer
  const w = app.buildCurrentWoven();
  const cardCtx = recordingCtx();
  const cardErrs = [];
  for (const bg of ['paper', 'bamboo', 'charcoal', 'cloth']) {
    try {
      renderer.renderShareCard(bg === 'paper' ? cardCtx : recordingCtx(), w, 600, 480, {
        bgStyle: bg,
        clothGroundHex: '#164A6C',
        title: metaZh.cardTitle,
        subtitle: metaZh.cardSubtitle
      });
    } catch (e) {
      cardErrs.push(`${bg}: ${e.message}`);
    }
  }
  const cardSealFills = cardCtx.calls.filter(([k, a]) => k === 'fill' && a && a[0] === 'nonzero').length;
  check('5:4 WeChat share card renders cleanly without watermark seal across all backdrops',
    cardErrs.length === 0 && cardSealFills === 0, cardErrs.join('; '));

  // 6i. Zero-typing presets & non-blocking UI verification
  check('zero-typing blessing & subtitle presets include art-only and dynamic date',
    motifs.BLESSINGS.length >= 8 && motifs.BLESSINGS.some((b) => b.empty) &&
    Array.isArray(motifs.SUBTITLE_PRESETS) && motifs.SUBTITLE_PRESETS.some((s) => s.dynamicDate) &&
    motifs.SUBTITLE_PRESETS.some((s) => s.empty));

  const studioSrc = fs.readFileSync(path.join(ROOT, 'pages/studio/index.js'), 'utf8');
  const createSrc = fs.readFileSync(path.join(ROOT, 'pages/create/index.js'), 'utf8');
  let syntaxOk = true;
  try {
    new vm.Script(studioSrc, { filename: 'pages/studio/index.js' });
    new vm.Script(createSrc, { filename: 'pages/create/index.js' });
  } catch (e) {
    syntaxOk = false;
  }
  check('studio and create pages parse cleanly with zero blocking wx.showLoading calls',
    syntaxOk && studioSrc.indexOf('wx.showLoading') < 0 && createSrc.indexOf('wx.showLoading') < 0);

  setDesign({});
}

// ---------------------------------------------------------------- 7. Cultural completeness, v3.1.3 compliance & craft utility
{
  const thumb = require(path.join(ROOT, 'engine/thumb.js'));

  // 7a. Visual motif PNG thumbnails
  const uri1 = thumb.renderMotifThumb('deer', motifs.getFigure('deer'), palettes.PALETTES.hainan_indigo, 28);
  const uri2 = thumb.renderMotifThumb('deer', motifs.getFigure('deer'), palettes.PALETTES.hainan_indigo, 28);
  const rawPng = Buffer.from(uri1.replace(/^data:image\/png;base64,/, ''), 'base64');
  const pngMagicOk = rawPng[0] === 0x89 && rawPng[1] === 0x50 && rawPng[2] === 0x4E && rawPng[3] === 0x47 &&
    rawPng.readUInt32BE(16) === 28 && rawPng.readUInt32BE(20) === 28;
  check('motif thumbnail generator produces valid cached 28x28 PNG data URIs',
    uri1.startsWith('data:image/png;base64,') && uri1 === uri2 && pngMagicOk, `${rawPng.length} bytes`);

  // 7b. Heritage fields: crosses & stripes
  setDesign({ format: 'panel', centreMode: 'crosses', threadSize: 0.08 });
  const wCross = app.buildCurrentWoven();
  setDesign({ format: 'panel', centreMode: 'stripes', threadSize: 0.08 });
  const wStripe = app.buildCurrentWoven();
  const stripeDyedCount = wStripe.panel.warpDyed.reduce((n, v) => n + (v > 0 ? 1 : 0), 0);
  check('heritage fields crosses and stripes compose and weave cleanly',
    wCross.runs.length > 50 && stripeDyedCount > 100);

  // 7c. Run Double-Face Embroidery (白沙润黎双面绣)
  setDesign({ format: 'panel', technique: 'embroidery', centreMode: 'figures', figure: 'human', figureSequence: ['bird', 'human', 'bird'], lattice: 'square', threadSize: 0.09 });
  const wEmb = app.buildCurrentWoven();
  const embErrs = [];
  try {
    renderer.renderCloth(recordingCtx(), wEmb, 390, 760, { mode: 'face', zoomLevel: 'full' });
    renderer.renderCloth(recordingCtx(), wEmb, 390, 760, { mode: 'back', zoomLevel: 'full' });
  } catch (e) { embErrs.push(e.message); }
  const embTex = pinzi.generateLatex(app.globalData.design, null);
  check('Run double-face embroidery uses square 1:1 grid, identical front/back & emits technique=embroidery',
    wEmb.technique === 'embroidery' && wEmb.panel.lattice === 'square' && wEmb.warpAspect === 1.0 &&
    wEmb.backFloats.length === 0 && embErrs.length === 0 && embTex.indexOf('technique=embroidery') >= 0 &&
    embTex.indexOf('lattice=square') >= 0);

  // 7d. Provenance & cultural meaning badges
  const cHer = motifs.getMotifCulture('deer');
  const cNew = motifs.getMotifCulture('coconut');
  const cExp = motifs.getMotifCulture('trex');
  check('provenance badges distinguish Heritage Ref, New Design, and Experimental motifs',
    cHer.tier === 'heritage' && cHer.badgeZh === '传世参考' && cHer.noteZh.length > 8 &&
    cNew.tier === 'newstyle' && cNew.badgeZh === '当代新创' &&
    cExp.tier === 'experimental' && cExp.badgeZh === '趣味实验');

  // 7e. Tap-on-cloth cellRects hit-testing + highlightSlot
  setDesign({ format: 'panel', centreMode: 'figures', figureSequence: ['bird', 'deer', 'bird'], threadSize: 0.08 });
  const wPanel = app.buildCurrentWoven();
  const layout = renderer.renderCloth(recordingCtx(), wPanel, 390, 760, { mode: 'face', zoomLevel: 'full', highlightSlot: 1 });
  check('renderCloth returns screen-space cellRects for all 3 motif slots',
    layout && Array.isArray(layout.cellRects) && layout.cellRects.length === 3 &&
    layout.cellRects.every((r) => r.w > 20 && r.h > 20));

  // 7f. Row-by-row weaver companion & interactive Pinzi vs Skew comparison
  const tileP = pinzi.composeSingleMotif(motifs.getFigure('coconut'), 'hainan_indigo', { lattice: 'pinzi', pad: 2 });
  const tileS = pinzi.composeSingleMotif(motifs.getFigure('coconut'), 'hainan_indigo', { lattice: 'pinzi', skewTest: true, pad: 2 });
  const wTP = pinzi.weavePanel(tileP, { maxFloat: 5 });
  const wTS = pinzi.weavePanel(tileS, { maxFloat: 5 });
  const draftErrs = [];
  try {
    renderer.renderDraft(recordingCtx(), wTP, 390, 760, { draftMode: 'pinzi', activeRow: 5 });
    renderer.renderDraftCompare(recordingCtx(), wTP, wTS, 390, 760, { zh: true, activeRow: 5 });
  } catch (e) { draftErrs.push(e.message); }
  check('row-by-row draft stepper and Pinzi-vs-Skew comparison render cleanly', draftErrs.length === 0, draftErrs.join('; '));

  // 7g. The LaTeX export uses librocade's own keys (artisan-feedback) and weaves the same cloth
  setDesign({ format: 'panel', palette: 'hainan_festival', centreMode: 'crosses', symmetryTB: true, threadSize: 0.057, band: 'zigzag' });
  const tex313 = pinzi.generateLatex(app.globalData.design, null);
  const svg313 = pinzi.generateSvg(app.buildCurrentWoven());
  const json313 = JSON.parse(pinzi.generateJson(app.buildCurrentWoven()));
  // keys of \librocade (librocade.sty, artisan-feedback)
  const knownKeys = ['layout', 'width', 'height', 'grid', 'stitch size', 'lattice', 'technique', 'material', 'grain-shape',
    'palette', 'seed', 'symmetry', 'top-bottom', 'border', 'fringe', 'density', 'dividers', 'lower band', 'upper band',
    'belt separator', 'figure sequence', 'pane seeds', 'separator', 'figure scale', 'centre', 'field',
    'centre ground', 'chain rows', 'pane edge', 'seed spacing'];
  const texKeys = (tex313.split('\\librocade[%')[1] || '').split(/,\n/).map((x) => x.split('=')[0].trim());
  setDesign({ format: 'belt', palette: 'crayon', centreMode: 'figures', symmetryTB: false, threadSize: 0.071, band: 'frogs' });
  const texBelt = pinzi.generateLatex(app.globalData.design, null);
  check('LaTeX export uses librocade\'s own keys and sizes (patch 12 x 8 cm, belt layout), SVG and JSON records',
    tex313.indexOf('palette=hainan-festival') >= 0 &&
    tex313.indexOf('width=12cm') >= 0 && tex313.indexOf('height=8cm') >= 0 &&
    tex313.indexOf('grid=standard') >= 0 &&
    tex313.indexOf('top-bottom=structural') >= 0 &&
    tex313.indexOf('centre=field') >= 0 && tex313.indexOf('field=crosses') >= 0 &&
    tex313.indexOf('lower band=wave') >= 0 &&
    texKeys.length > 5 && texKeys.every((k) => knownKeys.indexOf(k) >= 0) &&
    texBelt.indexOf('layout=belt') >= 0 && texBelt.indexOf('stitch size=0.071cm') >= 0 &&
    texBelt.indexOf('\\DeclareLiPalette{app}') >= 0 &&
    svg313.indexOf('stroke-linecap="butt"') >= 0 &&
    json313.width_cm === 12 && json313.height_cm === 8,
    `keys=${texKeys.join('|')}`);

  // 7h. Elder / Artisan Care Mode auto-detection & persistence
  global.wx.getAppBaseInfo = () => ({ language: 'zh_CN', fontSizeScaleFactor: 1.25 });
  const autoCare = app.detectCareMode();
  app.toggleCareMode();
  const careAfter = app.globalData.careMode;
  app.persistState();
  const storageMod = require(path.join(ROOT, 'engine/storage.js'));
  const reloadedCare = storageMod.loadStudioState();
  global.wx.getAppBaseInfo = () => ({ language: 'zh_CN', fontSizeScaleFactor: 1.0 });
  check('Care Mode auto-detects WeChat fontSizeScaleFactor and persists manual toggle',
    autoCare === true && reloadedCare && reloadedCare.careMode === careAfter);

  setDesign({});
}

// ---------------------------------------------------------------- 8. Real-user feedback fixes (recognition, large doodle, responsiveness, zero dead controls)
{
  const fs = require('fs');
  const importer = require(path.join(ROOT, 'engine/importer.js'));
  const storageMod = require(path.join(ROOT, 'engine/storage.js'));

  // 8a. Screenshot 1 scenario: wide black-on-white 2-figure motif with huge top/bottom white margins
  const W = 180, H = 120;
  const rgba = new Uint8ClampedArray(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    rgba[i * 4] = 252; rgba[i * 4 + 1] = 252; rgba[i * 4 + 2] = 252; rgba[i * 4 + 3] = 255;
  }
  const fillDark = (x0, y0, x1, y1) => {
    for (let y = Math.max(0, y0); y < Math.min(H, y1); y++) {
      for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
        const p = (y * W + x) * 4;
        rgba[p] = 18; rgba[p + 1] = 18; rgba[p + 2] = 20;
      }
    }
  };
  // Two dark human figures in the middle 28% band (y = 44..76), huge white margins above & below!
  for (const fx of [28, 152]) {
    fillDark(fx - 6, 46, fx + 6, 54);   // head
    fillDark(fx - 12, 55, fx + 12, 59); // arms
    fillDark(fx - 7, 55, fx + 7, 68);   // torso
    fillDark(fx - 9, 68, fx - 3, 76);   // left leg
    fillDark(fx + 3, 68, fx + 9, 76);   // right leg
  }
  // Thin strokes in the middle between the two figures
  fillDark(66, 56, 114, 62);

  const rec = importer.rgbaToMotif(rgba, W, H, {
    gridSize: 29,
    lattice: 'pinzi',
    numColors: 1,
    cutoff: 0.32,
    autoTrim: true,
    preserveAspect: true,
    mirrorX: false,
    despeckle: false
  });
  let leftBricks = 0, rightBricks = 0;
  for (let r = 0; r < rec.h; r++) {
    for (let c = 0; c < rec.w; c++) {
      if (rec.rows[r][c] > 0) {
        if (c < rec.w * 0.35) leftBricks++;
        else if (c > rec.w * 0.65) rightBricks++;
      }
    }
  }
  check('wide black-on-white motif with large margins auto-trims and recognizes both sides cleanly',
    rec.w > rec.h && rec.trimRect.y0 >= 38 && rec.trimRect.y1 <= 84 &&
    leftBricks >= 15 && rightBricks >= 15,
    `${rec.w}x${rec.h}, L=${leftBricks} R=${rightBricks}`);

  // 8b. Large 51x51 doodle persistence + blank-margin auto-trim + hero layout
  const N51 = 51;
  const bigRows = Array.from({ length: N51 }, () => new Uint8Array(N51));
  for (let r = 18; r <= 32; r++) {
    for (let c = 20; c <= 30; c++) bigRows[r][c] = ((r + c) & 1) ? 1 : 2;
  }
  const bigSaved = storageMod.saveDoodleDraft({ size: N51, pinzi: true, mirror: true, brush: 1, activeTab: 'doodle', rows: bigRows });
  const bigLoaded = storageMod.loadDoodleDraft();
  const trimmed = importer.trimMotifGrid({ w: N51, h: N51, rows: bigRows, nativePinzi: true }, 0);
  app.globalData.customMotif = trimmed;
  setDesign({ format: 'panel', centreMode: 'figures', customLayout: 'hero', figure: 'custom', figureSequence: ['custom', 'custom', 'custom'] });
  const wHero = app.buildCurrentWoven();
  app.globalData.customMotif = null;
  check('51x51 doodle persists, trims blank margins, and weaves as full-pane hero motif',
    bigSaved && bigLoaded && bigLoaded.size === 51 && bigLoaded.rows[20][22] === bigRows[20][22] &&
    trimmed.w <= 14 && trimmed.h <= 16 && wHero.panel.figureCells.length === 1);

  // 8c. Zero dead controls on the patch (band & motif edits visibly change the cloth)
  setDesign({ format: 'panel', band: 'wave', figureSequence: ['bird', 'deer', 'bird'] });
  const hBase = app.buildCurrentWoven();
  setDesign({ format: 'panel', band: 'flowers', figureSequence: ['bird', 'deer', 'bird'] });
  const hBand = app.buildCurrentWoven();
  setDesign({ format: 'panel', band: 'wave', figureSequence: ['bird', 'frog', 'bird'] });
  const hFig = app.buildCurrentWoven();
  let bandDiff = 0, figDiff = 0;
  for (let i = 0; i < hBase.panel.grid.length; i++) {
    if (hBase.panel.grid[i] !== hBand.panel.grid[i]) bandDiff++;
    if (hBase.panel.grid[i] !== hFig.panel.grid[i]) figDiff++;
  }
  check('border band and motif changes visibly update the cloth',
    bandDiff > 100 && figDiff > 20, `bandDiff=${bandDiff}, figDiff=${figDiff}`);

  // 8d. Responsiveness check: renderer avoids slow ctx.shadowBlur on live canvas
  const rendererSrc = fs.readFileSync(path.join(ROOT, 'engine/renderer.js'), 'utf8');
  check('live canvas renderer avoids slow shadowBlur stalls', rendererSrc.indexOf('ctx.shadowBlur') < 0);

  // 8e. Two-color vivid magenta + emerald green motif on dark navy-indigo cloth
  {
    const CW = 180, CH = 124;
    const clothRgba = new Uint8ClampedArray(CW * CH * 4);
    for (let y = 0; y < CH; y++) {
      for (let x = 0; x < CW; x++) {
        const p = (y * CW + x) * 4;
        // Dark indigo-navy woven ground with subtle warp-rib texture
        const rib = (x & 1) ? 8 : -4;
        clothRgba[p] = 36 + rib;
        clothRgba[p + 1] = 26 + rib;
        clothRgba[p + 2] = 52 + rib;
        clothRgba[p + 3] = 255;
      }
    }
    const paintRect = (x0, y0, x1, y1, r, g, b) => {
      for (let y = Math.max(0, y0); y < Math.min(CH, y1); y++) {
        for (let x = Math.max(0, x0); x < Math.min(CW, x1); x++) {
          const p = (y * CW + x) * 4;
          const shade = ((x + y) & 1) ? 6 : -6;
          clothRgba[p] = Math.max(0, Math.min(255, r + shade));
          clothRgba[p + 1] = Math.max(0, Math.min(255, g + shade));
          clothRgba[p + 2] = Math.max(0, Math.min(255, b + shade));
        }
      }
    };
    // Left & right confronting vivid magenta birds (#B81E7C) + top magenta diamond
    paintRect(14, 18, 66, 94, 184, 30, 124);
    paintRect(114, 18, 166, 94, 184, 30, 124);
    paintRect(76, 8, 104, 34, 198, 34, 134);
    // Central emerald green tree (#449062)
    paintRect(84, 42, 96, 114, 68, 144, 98);
    paintRect(70, 56, 110, 64, 68, 144, 98);
    paintRect(72, 76, 108, 84, 68, 144, 98);
    paintRect(68, 98, 112, 116, 68, 144, 98);

    const scheme = importer.extractColorScheme(clothRgba, CW, CH);
    const figThreads = palettes.selectFigureThreads(
      palettes.hexToRgb(scheme.paneGround),
      scheme.threads.map((h) => palettes.hexToRgb(h))
    );
    const motif = importer.rgbaToMotif(clothRgba, CW, CH, {
      gridSize: 29,
      lattice: 'pinzi',
      numColors: scheme.detectedThreadRgbs.length,
      cutoff: 0.34,
      autoTrim: true,
      preserveAspect: true,
      mirrorX: false,
      despeckle: false,
      knownGroundRgb: scheme.groundRgb,
      knownThreadRgbs: scheme.detectedThreadRgbs
    });
    let y1 = 0, y2 = 0, y3 = 0;
    for (let r = 0; r < motif.h; r++) {
      for (let c = 0; c < motif.w; c++) {
        const v = motif.rows[r][c];
        if (v === 1) y1++;
        else if (v === 2) y2++;
        else if (v === 3) y3++;
      }
    }
    const stats = motif.stats;
    const magRgb = palettes.hexToRgb(scheme.threads[0]);
    const magKept = figThreads.length >= 2 &&
      Math.abs(figThreads[0][0] - magRgb[0]) < 1e-4 &&
      Math.abs(figThreads[0][1] - magRgb[1]) < 1e-4 &&
      Math.abs(figThreads[0][2] - magRgb[2]) < 1e-4;
    check('2-color magenta & green motif on dark cloth extracts both yarns cleanly without vanishing',
      scheme.detectedThreadRgbs.length === 2 && magKept && y1 >= 100 && y2 >= 25 && y3 === 0 && stats.level === 'good',
      `yarns=${scheme.detectedThreadRgbs.length}, y1=${y1}, y2=${y2}, y3=${y3}, level=${stats.level}`);
  }

  // 8f. Wide panoramic 3.2:1 brocade frieze (cream striped wings + terracotta mountain on textured indigo)
  {
    const FW = 320, FH = 100;
    const frieze = new Uint8ClampedArray(FW * FH * 4);
    for (let y = 0; y < FH; y++) {
      for (let x = 0; x < FW; x++) {
        const p = (y * FW + x) * 4;
        // Dark indigo ground with sunlit lighter-blue warp ribs (must NOT steal a yarn slot!)
        const sunlit = (x % 4 === 0) ? 1 : 0;
        frieze[p] = sunlit ? 78 : 26;
        frieze[p + 1] = sunlit ? 104 : 52;
        frieze[p + 2] = sunlit ? 136 : 82;
        frieze[p + 3] = 255;
      }
    }
    const dot = (x, y, r, g, b) => {
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx, yy = y + dy;
          if (xx >= 0 && xx < FW && yy >= 0 && yy < FH) {
            const p = (yy * FW + xx) * 4;
            frieze[p] = r; frieze[p + 1] = g; frieze[p + 2] = b;
          }
        }
      }
    };
    // Left & right confronting cream birds with 5 separated diagonal wing feathers
    for (const side of [0, 1]) {
      for (let f = 0; f < 5; f++) {
        for (let t = 0; t < 44; t++) {
          const bx = side === 0 ? (24 + f * 12 + Math.round(t * 0.7)) : (FW - 1 - (24 + f * 12 + Math.round(t * 0.7)));
          const by = 14 + t;
          dot(bx, by, 218, 204, 180);
        }
      }
    }
    // Central terracotta stepped triangle (#C47458)
    for (let y = 18; y < 86; y++) {
      const half = Math.round(((y - 18) / 68) * 44);
      for (const sx of [160 - half, 160 + half]) dot(sx, y, 196, 116, 88);
      if (y > 38) {
        const inner = Math.round(((y - 38) / 48) * 24);
        for (const sx of [160 - inner, 160 + inner]) dot(sx, y, 196, 116, 88);
      }
    }

    const sc = importer.extractColorScheme(frieze, FW, FH);
    const fm = importer.rgbaToMotif(frieze, FW, FH, {
      gridSize: 29, lattice: 'pinzi', numColors: sc.detectedThreadRgbs.length,
      cutoff: 0.32, autoTrim: true, preserveAspect: true, mirrorX: false, despeckle: false,
      knownGroundRgb: sc.groundRgb, knownThreadRgbs: sc.detectedThreadRgbs
    });
    // Check feather separation: horizontal transitions across left wing rows (not a single solid blob!)
    let transitions = 0;
    for (let r = Math.floor(fm.h * 0.3); r < Math.floor(fm.h * 0.75); r++) {
      for (let c = 1; c < Math.floor(fm.w * 0.36); c++) {
        if ((fm.rows[r][c] > 0) !== (fm.rows[r][c - 1] > 0)) transitions++;
      }
    }
    check('panoramic 3.2:1 frieze preserves high Pinzi resolution, open feather gaps & rejects blue cloth sheen',
      sc.detectedThreadRgbs.length === 2 && fm.w >= 75 && fm.h >= 21 && transitions >= 40,
      `yarns=${sc.detectedThreadRgbs.length}, grid=${fm.w}x${fm.h}, transitions=${transitions}`);
  }

  // 8g. Fast interactive gesture rendering & Print-HD PNG export (2400x3000)
  {
    setDesign({ format: 'panel', palette: 'hainan_indigo', threadSize: 0.08 });
    const wTest = app.buildCurrentWoven();
    const fastCtx = recordingCtx();
    const hqCtx = recordingCtx();
    const layoutInfo = renderer.renderCloth(fastCtx, wTest, 390, 760, { mode: 'face', zoomLevel: 'full', interactive: true });
    renderer.renderPostcard(hqCtx, wTest, 2400, 3000, 'Peace & Joy', 'Li Studio', 'charcoal', '#164A6C', { highQuality: true });
    const studioSrc = fs.readFileSync(path.join(ROOT, 'pages/studio/index.js'), 'utf8');
    check('interactive gesture fast-path & 2400x3000 HD PNG export render cleanly',
      typeof layoutInfo.baseCenterY === 'number' &&
      hqCtx.calls.length > fastCtx.calls.length &&
      studioSrc.indexOf('blitGestureFrame') >= 0 &&
      studioSrc.indexOf('2400') >= 0 &&
      studioSrc.indexOf('3000') >= 0,
      `fastOps=${fastCtx.calls.length}, hqOps=${hqCtx.calls.length}`);
  }

  // 8h. The centre patterns about the middle of the cloth are mirror-symmetric, brick by brick
  {
    const asymmetric = (panel) => {
      const { nc, nr, grid, isGround, lattice, layout } = panel;
      let bad = 0;
      for (let r = layout.paneLo + 2; r <= layout.paneHi - 2; r++) {
        const last = nc - 1 - (lattice === 'pinzi' ? (r & 1) : 0);
        for (let c = 6; c < last - 6; c++) {
          const v = grid[c * nr + r];
          if (v > 0 && !isGround[v] && grid[(last - c) * nr + r] !== v) { bad++; break; }
        }
      }
      return bad;
    };
    const res = [];
    for (const lattice of ['pinzi', 'square']) {
      for (const centreMode of ['diamonds', 'medallions', 'crosses']) {
        res.push(asymmetric(pinzi.composePanel({
          format: 'panel', palette: 'hainan_diamond', centreMode, lattice, threadSize: 0.057, nc: lattice === 'pinzi' ? 105 : 211, nr: 140, seed: 5
        })));
      }
    }
    check('Diamond, medallion and cross centres are mirror-symmetric on both 品字格 and 田字格', res.every((n) => n === 0), `rows=${res}`);
  }

  // 8h2. Retired cloth formats: their code is gone, and a design that names one is woven as the patch
  {
    const cells = (format, extra = {}) => {
      const p = pinzi.composePanel({ format, palette: 'hainan_indigo', lattice: 'pinzi', threadSize: 0.057, nc: 105, nr: 140, seed: 9, figureSequence: ['deer', 'frog'], ...extra });
      return `${p.format}|${p.nc}x${p.nr}|${Array.from(p.grid).join('')}`;
    };
    const patch = cells('panel');
    const retired = ['heritage_loom', 'heritage_indigo', 'heritage_diamond', 'heritage_skirt', 'scarf', 'allover', undefined];
    const src = fs.readFileSync(path.join(ROOT, 'engine/pinzi.js'), 'utf8');
    check('Designs saved in a retired cloth format are woven as the patch, and its code is gone',
      retired.every((f) => cells(f) === patch) && cells('belt') !== patch && !/heritage_|'scarf'|'allover'/.test(src));
    check('An unknown centre pattern is woven as motifs', cells('panel', { centreMode: 'no-such' }) === patch);
  }

  // 8i. Artisan 180x180 Chart Designer RLE persistence & Print-HD numbered chart renderer
  {
    const N180 = 180;
    const rows180 = Array.from({ length: N180 }, () => new Uint8Array(N180));
    // Draw a symmetric diamond on a 180x180 square chart
    for (let d = 0; d <= 30; d++) {
      rows180[90 - d][90 - (30 - d)] = 1;
      rows180[90 - d][90 + (30 - d)] = 1;
      rows180[90 + d][90 - (30 - d)] = 2;
      rows180[90 + d][90 + (30 - d)] = 2;
    }
    const saved180 = storageMod.saveDoodleDraft({ size: N180, pinzi: false, mirror: true, mirrorTB: true, brush: 1, activeTab: 'doodle', rows: rows180 });
    const loaded180 = storageMod.loadDoodleDraft();
    const chartCtx = recordingCtx();
    let chartErr = '';
    try {
      renderer.renderArtisanChart(chartCtx, { w: N180, h: N180, rows: rows180, nativePinzi: false }, 2880, 3100, { zh: true });
    } catch (e) { chartErr = e.message; }
    const hasNumbers = chartCtx.calls.some(([k, a]) => k === 'fillText' && String(a[0]) === '180');
    check('180x180 artisan chart persists via RLE and renders numbered 2880x3100 PNG chart cleanly',
      saved180 && loaded180 && loaded180.size === 180 && loaded180.mirrorTB === true &&
      loaded180.rows[60][90] === 1 && loaded180.rows[120][90] === 2 && !chartErr && hasNumbers,
      chartErr || `ops=${chartCtx.calls.length}`);
  }

  // 8j. 5-colour Pinzi/Square Draw Palette + RLE persistence + 5-colour weaving
  {
    const brushes = palettes.getPaletteBrushHexes('hainan_indigo');
    const N = 21;
    const rows5 = Array.from({ length: N }, () => new Uint8Array(N));
    for (let s = 1; s <= 5; s++) rows5[s * 2][10] = s;
    const okSave = storageMod.saveDoodleDraft({ size: N, pinzi: true, mirror: true, brush: 5, activeTab: 'doodle', rows: rows5 });
    const loaded5 = storageMod.loadDoodleDraft();
    const tile5 = pinzi.composeSingleMotif({ w: N, h: N, rows: rows5, nativePinzi: true }, 'hainan_indigo', { lattice: 'pinzi', pad: 1 });
    const distinctSlots = new Set();
    for (let i = 0; i < tile5.grid.length; i++) {
      if (tile5.grid[i] > 1) distinctSlots.add(tile5.grid[i]);
    }
    check('5-colour draw palette persists all 5 yarn colours via RLE and weaves 5 distinct yarns',
      brushes.length === 6 && okSave && loaded5 && loaded5.brush === 5 &&
      loaded5.rows[8][10] === 4 && loaded5.rows[10][10] === 5 && distinctSlots.size === 5,
      `brushes=${brushes.length - 1}, slots=${distinctSlots.size}`);
  }

  // 8k. Left-to-right backstrap loom animation & zero-glitch full-cloth zoom cache
  {
    setDesign({ format: 'panel', palette: 'hainan_indigo', threadSize: 0.08 });
    const wAnim = app.buildCurrentWoven();
    const animCtx = recordingCtx();
    let animErr = '';
    try {
      renderer.renderCloth(animCtx, wAnim, 390, 760, { mode: 'face', zoomLevel: 'full', revealRatio: 0.45 });
    } catch (e) { animErr = e.message; }
    const studioSrc = fs.readFileSync(path.join(ROOT, 'pages/studio/index.js'), 'utf8');
    const hasLoomBeater = animCtx.calls.some(([k]) => k === 'quadraticCurveTo');
    check('left-to-right loom animation renders sword beater/shuttle & full-cloth zoom cache exists',
      !animErr && hasLoomBeater && studioSrc.indexOf('ensureFullClothCache') >= 0,
      animErr || `ops=${animCtx.calls.length}`);
  }

  // 8l. Inherent symmetry auto-detection & consensus L/R + 4-way healing
  {
    const W = 21, H = 21;
    const rowsSym = Array.from({ length: H }, () => new Uint8Array(W));
    // Build a 4-way diamond with 1 missing dropout brick on right & 1 stray dust speckle
    for (let r = 2; r <= 18; r++) {
      const ay = Math.abs(r - 10);
      const u = Math.max(0, 8 - ay);
      if (10 - u >= 0) rowsSym[r][10 - u] = 1;
      if (10 + u < W) rowsSym[r][10 + u] = 1;
    }
    rowsSym[10][18] = 0; // lighting dropout on right tip
    rowsSym[1][1] = 1;   // stray 1-brick speckle dust
    const symInfo = importer.detectInherentSymmetry({ w: W, h: H, rows: rowsSym, nativePinzi: false });
    const healed = importer.mirrorGridQuad({ w: W, h: H, rows: rowsSym, nativePinzi: false });
    check('inherent symmetry detector identifies 4-way diamond and heals dropouts while removing dust',
      symInfo.suggested === 'quad' && symInfo.lrScore > 0.85 &&
      healed.rows[10][18] === 1 && healed.rows[1][1] === 0,
      `suggested=${symInfo.suggested}, lr=${symInfo.lrScore.toFixed(2)}, tb=${symInfo.tbScore.toFixed(2)}`);
  }

  // 8m. Authentic warp-faced horizontal repp ground ribs parallel to pattern weft floats
  {
    setDesign({ format: 'panel', palette: 'hainan_indigo', threadSize: 0.08 });
    const wRepp = app.buildCurrentWoven();
    const reppCtx = recordingCtx();
    renderer.renderCloth(reppCtx, wRepp, 390, 760, { mode: 'face', zoomLevel: 'full', fringe: false });
    let horizGround = 0, vertGround = 0;
    for (let i = 0; i < reppCtx.calls.length - 1; i++) {
      const a = reppCtx.calls[i], b = reppCtx.calls[i + 1];
      if (a[0] === 'moveTo' && b[0] === 'lineTo') {
        const dx = Math.abs(b[1][0] - a[1][0]);
        const dy = Math.abs(b[1][1] - a[1][1]);
        if (dx > 20 && dy < 0.01) horizGround++;
        else if (dy > 20 && dx < 0.01) vertGround++;
      }
    }
    check('warp-faced ground renders horizontal repp ridges parallel to pattern floats (not perpendicular vertical bars)',
      horizGround > 80 && vertGround === 0, `horiz=${horizGround}, vert=${vertGround}`);
  }

  // 8n. Inline vector subdivision flag rendering (🏴󠁧󠁢󠁳󠁣󠁴󠁿 Scotland Saltire) on Canvas 2D exports
  {
    setDesign({ format: 'panel', palette: 'hainan_indigo', threadSize: 0.08 });
    const wFlag = app.buildCurrentWoven();
    const flagCtx = recordingCtx();
    const scotSub = 'with \u2764\uFE0F from \uD83C\uDFF4\uDB40\uDC67\uDB40\uDC62\uDB40\uDC73\uDB40\uDC63\uDB40\uDC74\uDB40\uDC7F';
    renderer.renderPostcard(flagCtx, wFlag, 1200, 1500, 'Peace & Joy', scotSub, 'charcoal', '#164A6C');
    const drewTextPrefix = flagCtx.calls.some(([k, a]) => k === 'fillText' && String(a[0]).indexOf('with') >= 0 && String(a[0]).indexOf('\uD83C\uDFF4') < 0);
    const drewSaltireCurve = flagCtx.calls.filter(([k]) => k === 'quadraticCurveTo').length >= 4;
    check('export text renders Scotland flag 🏴󠁧󠁢󠁳󠁣󠁴󠁿 as inline vector Saltire instead of bare black flag 🏴',
      drewTextPrefix && drewSaltireCurve);
  }

  // ==================== STAGE 1 TEXTILE CAD TESTS ====================
  const fibers = require(path.join(ROOT, 'engine/fibers'));
  const thumbMod = require(path.join(ROOT, 'engine/thumb'));
  const artisanCalc = require(path.join(ROOT, 'packages/artisan/calc'));
  const specRenderer = require(path.join(ROOT, 'packages/artisan/spec-renderer'));

  // 9a. Canonical state schema & lazy-loaded artisan subpackage registration
  {
    const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
    const hasSubpkg = Array.isArray(appJson.subpackages) &&
      appJson.subpackages.some((s) => s.root === 'packages/artisan' && Array.isArray(s.pages) && s.pages.includes('spec/index'));
    setDesign({ fiberProfile: 'silk', yarnSlotOrder: [1, 2, 0, 3, 4] });
    const dNow = app.globalData.design;
    check('canonical state schema holds fiberProfile, yarnSlotOrder, gauge & registers packages/artisan subpackage',
      hasSubpkg && dNow.fiberProfile === 'silk' &&
      Array.isArray(dNow.yarnSlotOrder) && dNow.yarnSlotOrder[0] === 1 &&
      dNow.gauge && dNow.gauge.crimpPct === 12 && dNow.gauge.loomWasteCm === 40);
  }

  // 9b. All 4 yarn fiber profiles render cleanly with distinct shading/density parameters
  {
    const ids = fibers.FIBER_PROFILE_LIST.map((f) => f.id);
    let allOk = ids.length === 4;
    const sheens = new Set();
    for (const fid of ids) {
      const prof = fibers.getFiberProfile(fid);
      sheens.add(prof.sheen);
      setDesign({ format: 'panel', palette: 'hainan_indigo', fiberProfile: fid, threadSize: 0.08 });
      const wFib = app.buildCurrentWoven();
      const cFib = recordingCtx();
      renderer.renderCloth(cFib, wFib, 390, 760, { mode: 'face', zoomLevel: 'macro', fiberProfile: fid });
      if (cFib.calls.length < 20 || wFib.fiberProfile !== fid) allOk = false;
    }
    check('all 4 fiber profiles (handspun, kapok, combed, silk) render cleanly with distinct optical profiles',
      allOk && sheens.size >= 4, `ids=${ids.join(',')}, uniqueSheens=${sheens.size}`);
  }

  // 9c. O(1) yarn slot permutation & 5-dialect live colorway variant thumbnails
  {
    setDesign({ format: 'panel', palette: 'hainan_indigo', yarnSlotOrder: [0, 1, 2, 3, 4], threadSize: 0.08 });
    const wA = app.buildCurrentWoven();
    setDesign({ format: 'panel', palette: 'hainan_indigo', yarnSlotOrder: [1, 2, 3, 4, 0], threadSize: 0.08 });
    const wB = app.buildCurrentWoven();
    const sameGrid = wA.panel.grid.length === wB.panel.grid.length &&
      wA.runs.length === wB.runs.length;
    const colSwapped = palettes.rgbToHex(wA.panel.colours[3]) !== palettes.rgbToHex(wB.panel.colours[3]);
    const dialectThumbs = palettes.DIALECT_COLORWAYS.map((dc) =>
      thumbMod.renderColorwayThumb(wA.panel, palettes.PALETTES[dc.paletteId], 64)
    );
    const allPngs = dialectThumbs.length === 5 &&
      dialectThumbs.every((u) => typeof u === 'string' && u.startsWith('data:image/png;base64,') && u.length > 200);
    check('O(1) yarn slot swap remaps yarn colors without altering stitch runs & generates 5 dialect PNG previews',
      sameGrid && colSwapped && allPngs,
      `runs=${wA.runs.length}/${wB.runs.length}, col3=${palettes.rgbToHex(wA.panel.colours[3])}->${palettes.rgbToHex(wB.panel.colours[3])}, thumbs=${dialectThumbs.length}`);
  }

  // 9d. Read-only diagnostic Float Checker (Loom Mode ONLY)
  {
    setDesign({ format: 'panel', palette: 'hainan_ochre', lattice: 'pinzi', threadSize: 0.08 });
    const wDiag = app.buildCurrentWoven();
    const r3 = pinzi.scanLongFloats(wDiag, 3);
    const r5 = pinzi.scanLongFloats(wDiag, 5);
    const r7 = pinzi.scanLongFloats(wDiag, 7);
    const beforeRuns = wDiag.runs.length;
    const draftOff = recordingCtx();
    const draftOn = recordingCtx();
    renderer.renderDraft(draftOff, wDiag, 390, 620, { draftMode: 'pinzi', floatThreshold: 0 });
    renderer.renderDraft(draftOn, wDiag, 390, 620, { draftMode: 'pinzi', floatThreshold: 5, floatReport: r5 });
    check('read-only diagnostic float checker detects >3/>5/>7 floats and overlays Draft without mutating runs',
      r3.maxFloat >= 5 && r3.flaggedCount >= r5.flaggedCount && r5.flaggedCount >= r7.flaggedCount &&
      wDiag.runs.length === beforeRuns && draftOn.calls.length > draftOff.calls.length,
      `max=${r5.maxFloat}, >3:${r3.flaggedCount}, >5:${r5.flaggedCount}, >7:${r7.flaggedCount}`);
  }

  // 9e. Backstrap-loom Artisan Yarn Calculator physical accuracy & responsiveness
  {
    setDesign({ format: 'panel', palette: 'hainan_indigo', fiberProfile: 'handspun', threadSize: 0.08 });
    const wCalc = app.buildCurrentWoven();
    const spec12 = artisanCalc.calculateLoomSpec(wCalc, {
      ...app.globalData.design,
      gauge: { crimpPct: 12, loomWasteCm: 40, fringeCm: 8, maxFloatWarn: 5 }
    });
    const spec15 = artisanCalc.calculateLoomSpec(wCalc, {
      ...app.globalData.design,
      gauge: { crimpPct: 15, loomWasteCm: 50, fringeCm: 12, maxFloatWarn: 5 }
    });
    const specKapok = artisanCalc.calculateLoomSpec(wCalc, {
      ...app.globalData.design,
      fiberProfile: 'kapok',
      gauge: { crimpPct: 12, loomWasteCm: 40, fringeCm: 8, maxFloatWarn: 5 }
    });
    check('backstrap loom yarn calculator outputs physically calibrated cm/EPI/meters/grams & responds to waste/crimp/fiber',
      spec12.widthCm > 10 && spec12.widthCm < 45 &&
      spec12.epiInch > 15 && spec12.epiInch < 60 &&
      spec12.items.length >= 3 &&
      spec12.totalMeters > 100 && spec12.totalMeters < 2000 &&
      spec12.totalGrams > 10 && spec12.totalGrams < 400 &&
      spec15.totalMeters > spec12.totalMeters &&
      specKapok.totalGrams < spec12.totalGrams,
      `size=${spec12.widthCm}x${spec12.heightCm}cm, EPI=${spec12.epiInch}, ${spec12.totalMeters}m / ${spec12.totalGrams}g (kapok ${specKapok.totalGrams}g)`);
  }

  // 9f. A4 Artisan Spec Sheet PNG Renderer (1654x2339)
  {
    setDesign({ format: 'panel', palette: 'hainan_indigo', fiberProfile: 'handspun', threadSize: 0.08 });
    const wSpec = app.buildCurrentWoven();
    const specData = artisanCalc.calculateLoomSpec(wSpec, app.globalData.design);
    const specCtx = recordingCtx();
    specRenderer.renderSpecSheet(specCtx, wSpec, app.globalData.design, specData, 1654, 2339, { zh: true });
    const drewTotal = specCtx.calls.some(([k, a]) => k === 'fillText' && String(a[0]).indexOf(`${specData.totalGrams.toFixed(1)} g`) >= 0);
    check('A4 artisan spec sheet renders cloth preview, loom metrics & yarn consumption table cleanly',
      specCtx.calls.length > 200 && drewTotal, `ops=${specCtx.calls.length}`);
  }

  // 9g. Tap-to-edit Postcard Signature Seal (default empty = watermark-free; custom 1–4 char stamps chop)
  {
    setDesign({ format: 'panel', palette: 'hainan_indigo', threadSize: 0.08 });
    const wSeal = app.buildCurrentWoven();
    const cClean = recordingCtx();
    const cSigned = recordingCtx();
    renderer.renderPostcard(cClean, wSeal, 1200, 1500, '吉祥如意', '手织纪念', 'paper', '#164A6C', { sealText: '' });
    renderer.renderPostcard(cSigned, wSeal, 1200, 1500, '吉祥如意', '手织纪念', 'paper', '#164A6C', { sealText: '黎锦' });
    const cleanHasChop = cClean.calls.some(([k, a]) => k === 'fillText' && String(a[0]) === '黎');
    const signedHasChop = cSigned.calls.some(([k, a]) => k === 'fillText' && String(a[0]) === '黎');
    const hasColophon = cClean.calls.some(([k, a]) => k === 'fillText' && String(a[0]).indexOf('Li Brocade Studio') >= 0);
    check('postcard export stays watermark-free by default and stamps custom signature seal when user opts in',
      !cleanHasChop && signedHasChop && hasColophon);
  }

  // 9h. Subpackage WXML handler parity & main package size budget (< 1.5 MB)
  {
    const specWxml = fs.readFileSync(path.join(ROOT, 'packages/artisan/spec/index.wxml'), 'utf8');
    const specJs = fs.readFileSync(path.join(ROOT, 'packages/artisan/spec/index.js'), 'utf8');
    const handlers = Array.from(specWxml.matchAll(/(?:bind|catch)[a-z]+="([^"]+)"/g)).map((m) => m[1]);
    const missingSpecHandlers = handlers.filter((h) => !new RegExp(`\\b${h}\\s*\\(`).test(specJs));

    const studioWxml = fs.readFileSync(path.join(ROOT, 'pages/studio/index.wxml'), 'utf8');
    const studioJs = fs.readFileSync(path.join(ROOT, 'pages/studio/index.js'), 'utf8');
    const studioHandlers = Array.from(studioWxml.matchAll(/(?:bind|catch)[a-z]+="([^"]+)"/g)).map((m) => m[1]);
    const missingStudioHandlers = studioHandlers.filter((h) => !new RegExp(`\\b${h}\\s*\\(`).test(studioJs));

    const createWxml = fs.readFileSync(path.join(ROOT, 'pages/create/index.wxml'), 'utf8');
    const createJs = fs.readFileSync(path.join(ROOT, 'pages/create/index.js'), 'utf8');
    const createHandlers = Array.from(createWxml.matchAll(/(?:bind|catch)[a-z]+="([^"]+)"/g)).map((m) => m[1]);
    const missingCreateHandlers = createHandlers.filter((h) => !new RegExp(`\\b${h}\\s*\\(`).test(createJs));

    // Measure main package size as WeChat packs it (project.config.json packOptions: no tests,
    // cloudfunctions, Dialogs or .md files), without the artisan subpackage
    const dirBytes = (dir, skipNames = new Set()) => {
      let total = 0;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        if (skipNames.has(entry.name)) continue;
        // files of this computer only (Finder's .DS_Store, the private DevTools settings)
        if (entry.name === '.DS_Store' || entry.name === 'project.private.config.json') continue;
        if (!entry.isDirectory() && entry.name.endsWith('.md')) continue; // packOptions: .md files are not packed
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) total += dirBytes(full, skipNames);
        else total += fs.statSync(full).size;
      }
      return total;
    };
    const mainBytes = dirBytes(ROOT, new Set(['.git', 'tests', 'packages', 'node_modules', 'Dialogs', 'dist', 'cloudfunctions', 'LICENSE']));
    const mainKb = Math.round(mainBytes / 1024);
    check('all Studio, Create & Artisan subpackage WXML handlers resolve and main package stays well under 1.5 MB',
      missingSpecHandlers.length === 0 && missingStudioHandlers.length === 0 && missingCreateHandlers.length === 0 && mainBytes < 1500 * 1024,
      `main=${mainKb}KB, missingStudio=[${missingStudioHandlers.join(',')}], missingCreate=[${missingCreateHandlers.join(',')}], missingSpec=[${missingSpecHandlers.join(',')}]`);
  }

  // ==================== STAGE 2 WAIST-LOOM MECHANICS + PINZI ERASER TESTS ====================
  const crossSec = require(path.join(ROOT, 'engine/cross-section'));

  // 10a. Bamboo Pick-Up Rod Deduplication (挑花杆清单) & 4-Zone Loom Draft Peg Plan
  {
    setDesign({ format: 'panel', palette: 'hainan_ochre', lattice: 'pinzi', threadSize: 0.057, centreMode: 'figures', figureSequence: ['star', 'star', 'star'] });
    const wRod = app.buildCurrentWoven();
    const plan = pinzi.extractPatternRodPlan(wRod);
    const pegCtx = recordingCtx();
    const layout = renderer.renderDraft(pegCtx, wRod, 390, 660, {
      draftMode: 'pinzi', showPegPlan: true, highlightRodId: plan.rods[0] ? plan.rods[0].rodId : 0
    });
    check('bamboo pick-up rod deduplication computes reuse ratio and renders 4-zone warp strip + peg-plan matrix',
      plan.uniqueRods > 0 && plan.totalPatternPicks >= plan.uniqueRods &&
      plan.rods.length === plan.uniqueRods && plan.reusePct >= 20 &&
      layout && layout.chartW > 0 && layout.chartH > 0 && pegCtx.calls.length > 100,
      `unique=${plan.uniqueRods}/${plan.totalPatternPicks}, reuse=${plan.reusePct}%`);
  }

  // 10b. Scrollable 16-to-24-End Weft/Warp Cross-Section Strip (经纬截面剖视图)
  {
    setDesign({ format: 'panel', palette: 'hainan_indigo', lattice: 'pinzi', threadSize: 0.08 });
    const wX = app.buildCurrentWoven();
    const tiedRun = wX.runs.find((rn) => (rn.r & 1) === 1) || wX.runs[0];
    const startE = Math.max(0, tiedRun.a * (wX.stitch || 2) - 2);
    const secA = crossSec.buildRowCrossSection(wX, tiedRun.r, startE, 20);
    const secB = crossSec.buildRowCrossSection(wX, tiedRun.r, startE + 8, 24);
    const xCtx = recordingCtx();
    crossSec.renderCrossSection(xCtx, secA, 340, 110, { zh: true });
    const hasEllipses = xCtx.calls.filter(([k]) => k === 'ellipse').length >= 20;
    const hasBeziers = xCtx.calls.filter(([k]) => k === 'bezierCurveTo').length >= 15;
    check('scrollable 16-to-24-end weft/warp cross-section models warps, ground tabby, face floats, tie-downs & Pinzi shift',
      secA.windowEnds === 20 && secB.windowEnds === 24 && secA.isOddPinzi === true &&
      secA.faceRuns.length >= 1 && secA.tieCount >= 1 && hasEllipses && hasBeziers,
      `row=${tiedRun.r}, endsA=${secA.ends.length}, faceRuns=${secA.faceRuns.length}, ties=${secA.tieCount}, ops=${xCtx.calls.length}`);
  }

  // 10c. Warp-Stripe Sequence Builder (经纱彩条) — Selvedge & Full-Width Li Skirt modes + Yarn Calculator sync
  {
    const skirtPreset = pinzi.WARP_STRIPE_PRESETS.find((p) => p.id === 'li_skirt');
    setDesign({
      format: 'panel', palette: 'hainan_indigo', threadSize: 0.08,
      warpStripeMode: 'full', warpStripeSeq: skirtPreset.seq
    });
    const wFull = app.buildCurrentWoven();
    const { nc, warpCol } = wFull.panel;
    const distinctWarpCols = new Set(Array.from(warpCol));
    // Verify mirror symmetry of full-width warp stripes (left edge === right edge)
    let warpSym = true;
    for (let c = 0; c < Math.floor(nc / 2); c++) {
      if (warpCol[c] !== warpCol[nc - 1 - c]) { warpSym = false; break; }
    }
    const specStripe = artisanCalc.calculateLoomSpec(wFull, app.globalData.design);
    const groundEntries = specStripe.items.filter((it) => it.role === 'ground');
    check('warp-stripe sequence builder weaves mirror-symmetric full-width stripes and updates yarn calculator per colour',
      distinctWarpCols.size >= 3 && warpSym && groundEntries.length >= 3,
      `distinctWarps=${distinctWarpCols.size}, groundYarns=${groundEntries.length}, sym=${warpSym}`);
  }

  // 10d. Pinzi Draw Explicit Eraser Tool (1x1 & 3x3) + Mode Toggle
  {
    const createWxml = fs.readFileSync(path.join(ROOT, 'pages/create/index.wxml'), 'utf8');
    const createJs = fs.readFileSync(path.join(ROOT, 'pages/create/index.js'), 'utf8');
    check('Pinzi Draw exposes explicit Eraser tool (1/2/3/5 cells) with dedicated active canvas border',
      createWxml.indexOf('onToggleEraser') >= 0 &&
      (createWxml.indexOf('onSetEraserSize') >= 0 || createWxml.indexOf('onCycleEraserSize') >= 0) &&
      createWxml.indexOf('doodle-canvas-erasing') >= 0 &&
      createJs.indexOf('lastPaintBrush') >= 0 &&
      createJs.indexOf('eraserSize') >= 0);
  }

  // ==================== STAGE 3 MOBILE CHARTING & ORGANIC REACH TESTS ====================
  const mockupMod = require(path.join(ROOT, 'engine/mockup'));
  const remixQr = require(path.join(ROOT, 'engine/remix-qr'));

  // 11a. Motif Stamp Library for 181x181 Chart Designer (1x/2x scale, 4-way mirror, Pinzi parity)
  {
    const N = 181;
    const grid181 = Array.from({ length: N }, () => new Uint8Array(N));
    const stamp = motifs.getStampMotif('diamond');
    const changed = motifs.stampMotifOntoDoodleGrid(grid181, N, stamp, 40, 40, {
      pinzi: true, mirrorLR: true, mirrorTB: true, scale: 2, brush: 2
    });
    const deerStamp = motifs.getStampMotif('deer');
    const changed2 = motifs.stampMotifOntoDoodleGrid(grid181, N, deerStamp, 90, 90, {
      pinzi: true, mirrorLR: false, mirrorTB: false, scale: 1, brush: 1
    });
    // Check 4-way mirror placement: upper-left (40,40) mirrored to upper-right (40,140) and lower-left (140,40)
    const hasTopLeft = grid181[40][40] > 0;
    const hasTopRight = grid181[40][140] > 0;
    const hasBotLeft = grid181[140][40] > 0;
    check('Motif Stamp Library stamps geometric & heritage motifs cleanly onto 181x181 Pinzi chart with 4-way mirror',
      motifs.STAMP_LIBRARY.length >= 10 && changed >= 200 && changed2 >= 40 &&
      hasTopLeft && hasTopRight && hasBotLeft,
      `stamps=${motifs.STAMP_LIBRARY.length}, changed=${changed}+${changed2}`);
  }

  // 11b. Soft Product Mockups (Wall Frame, Draped Scarf, Cushion Pillow) on Postcard Export
  {
    setDesign({ format: 'panel', palette: 'hainan_indigo', fiberProfile: 'silk', threadSize: 0.08 });
    const wMock = app.buildCurrentWoven();
    const code = remixQr.encodeRemixCode(app.globalData.design);
    let allScenesOk = mockupMod.MOCKUP_SCENES.length === 3;
    const opsList = [];
    for (const sc of mockupMod.MOCKUP_SCENES) {
      const mCtx = recordingCtx();
      mockupMod.renderProductMockup(mCtx, wMock, 1200, 1500, sc.id, {
        bgStyle: 'paper', clothGroundHex: '#164A6C', highQuality: true,
        title: '海南黎锦', subtitle: '文创实物预览', sealText: '黎锦',
        showRemixQr: true, remixCode: code
      });
      opsList.push(`${sc.id}:${mCtx.calls.length}`);
      if (mCtx.calls.length < 200) allScenesOk = false;
    }
    check('all 3 soft product mockup scenes (frame, scarf, pillow) render cleanly with seal & QR badge',
      allScenesOk, opsList.join(', '));
  }

  // 11c. Compact <=32-Char Remix Code round-trip encoding, checksum & app.applyQuery(?remix=...)
  {
    const sampleDesign = {
      format: 'scarf',
      palette: 'hainan_festival',
      technique: 'brocade',
      lattice: 'pinzi',
      symmetryLR: true,
      symmetryTB: true,
      fiberProfile: 'kapok',
      warpStripeMode: 'full',
      warpStripeSeq: pinzi.WARP_STRIPE_PRESETS.find((p) => p.id === 'li_skirt').seq,
      paneSeeds: true,
      centreMode: 'figures',
      band: 'diamond',
      threadSize: 0.10,
      seed: 421,
      yarnSlotOrder: [2, 0, 4, 1, 3],
      figure: 'peacock',
      figureSequence: ['peacock', 'deer', 'frog']
    };
    const code = remixQr.encodeRemixCode(sampleDesign);
    const decoded = remixQr.decodeRemixCode(`https://librocade.app/r/${code}`);
    const badDecoded = remixQr.decodeRemixCode(code.slice(0, -1) + (code.endsWith('0') ? '1' : '0'));
    check('<=32-char Remix Code round-trips full canonical state & rejects tampered checksums',
      code.length <= 32 && decoded !== null && badDecoded === null &&
      decoded.format === 'scarf' && decoded.palette === 'hainan_festival' &&
      decoded.fiberProfile === 'kapok' && decoded.warpStripeMode === 'full' &&
      decoded.symmetryTB === true && decoded.seed === 421 &&
      JSON.stringify(decoded.yarnSlotOrder) === JSON.stringify([2, 0, 4, 1, 3]) &&
      JSON.stringify(decoded.figureSequence) === JSON.stringify(['peacock', 'deer', 'frog']),
      `code=${code} (len=${code.length})`);
  }

  // 11d. ISO/IEC 18004 Version 3-L (29x29) Pure-JS QR Matrix & Postcard QR Badge rendering
  {
    const code = remixQr.encodeRemixCode(app.globalData.design);
    const qr = remixQr.makeQrMatrix(`https://librocade.app/r/${code}`);
    // Verify 3 corner 7x7 finder centers, alignment center (22,22), dark module (21,8) & timing patterns
    const finderOk = qr.size === 29 &&
      qr.modules[3][3] === 1 && qr.modules[3][25] === 1 && qr.modules[25][3] === 1 &&
      qr.modules[1][1] === 0 && qr.modules[22][22] === 1 && qr.modules[21][8] === 1 &&
      qr.modules[6][8] === 1 && qr.modules[6][9] === 0;
    const pcCtx = recordingCtx();
    setDesign({ format: 'panel', palette: 'hainan_indigo', threadSize: 0.08 });
    const wQr = app.buildCurrentWoven();
    renderer.renderPostcard(pcCtx, wQr, 1200, 1500, '织锦续织', '扫码同款', 'paper', '#164A6C', {
      showRemixQr: true, remixCode: code
    });
    const drewCodeTxt = pcCtx.calls.some(([k, a]) => k === 'fillText' && String(a[0]) === code);
    check('pure-JS Version 3-L (29x29) QR matrix meets ISO finder/alignment/timing spec and stamps onto postcards',
      finderOk && drewCodeTxt, `size=${qr.size}x${qr.size}, code=${code}`);
  }

  setDesign({});
}

// 9. Symmetric binding points: a design that is symmetric on the grid stays
//    symmetric once woven (preview and exports), not only in the drawing.
{
  // 9a. Every float, every limit, every tie pattern: palindromic binding points,
  //     never on an end cell, and no float left longer than the limit.
  let palindrome = true, inside = true, short = true, cases = 0;
  for (const pattern of ['twill', 'satin', 'tabby', 'none']) {
    for (let maxFloat = 2; maxFloat <= 6; maxFloat++) {
      for (let len = 1; len <= 40; len++) {
        for (let r = 0; r < 6; r++) {
          const a = 3, b = a + len - 1;
          const ties = pinzi.symmetricTies(a, b, r, maxFloat, pattern);
          cases++;
          const set = new Set(ties);
          for (const t of ties) {
            if (!set.has(a + b - t)) palindrome = false;
            if (t <= a || t >= b) inside = false;
          }
          let prev = a - 1;
          for (const t of [...ties, b + 1]) { if (t - prev - 1 > maxFloat) short = false; prev = t; }
        }
      }
    }
  }
  check('binding points of every float are a palindrome', palindrome, `${cases} floats`);
  check('binding points never fall on the end cells of a float', inside);
  check('symmetric binding leaves no float longer than the limit', short);

  // 9b. Symmetric figures woven alone: every face and back binding point has its mirror.
  const mirrored = (panel, w) => {
    const { nc, nr, grid } = panel;
    const face = new Set(), back = new Set();
    for (const run of w.runs) for (const t of run.ties) face.add(t * nr + run.r);
    for (const f of w.backFloats || []) for (const t of f.ties) back.add(t * nr + f.r);
    let bad = 0, total = 0;
    for (let r = 0; r < nr; r++) {
      let lo = Infinity, hi = -Infinity;
      for (let c = 0; c < nc; c++) if (grid[c * nr + r] > 1) { lo = Math.min(lo, c); hi = Math.max(hi, c); }
      if (hi < lo) continue;
      for (const set of [face, back]) {
        for (let c = lo; c <= hi; c++) {
          if (!set.has(c * nr + r)) continue;
          total++;
          if (!set.has((lo + hi - c) * nr + r)) bad++;
        }
      }
    }
    return { bad, total };
  };
  let bad = 0, total = 0;
  for (const fig of ['star', 'frog', 'human']) {
    for (const lattice of ['pinzi', 'square']) {
      for (const opts of [{}, { tiePattern: 'tabby' }, { tiePattern: 'satin' }, { technique: 'embroidery' }]) {
        const panel = pinzi.composeSingleMotif(motifs.getFigure(fig), 'hainan_indigo', { pad: 2, lattice });
        const res = mirrored(panel, pinzi.weavePanel(panel, opts));
        bad += res.bad; total += res.total;
      }
    }
  }
  check('symmetric figures keep mirrored binding points once woven (face and back)',
    bad === 0 && total > 0, `${total} binding points, ${bad} unmirrored`);
}

// 10. Extended vector & industrial exporters (PDF 1.4, flat CAD SVG, 1-bit TIFF, 24-bit BMP, Tajima DST)
{
  const exporters = require('../engine/exporters');
  setDesign({ format: 'panel', palette: 'hainan_indigo', lattice: 'pinzi' });
  const woven = app.buildCurrentWoven();
  const { nc, nr } = woven.panel;

  // 10a. Native vector PDF 1.4
  const pdfBuf = exporters.generatePdf(woven, { title: 'Heritage Indigo Chart' });
  const pdfStr = Buffer.from(pdfBuf).toString('ascii');
  check('vector PDF 1.4 generates valid header, xref, EOF and vector bricks without NaN',
    pdfBuf.byteLength > 2000 &&
    pdfStr.startsWith('%PDF-1.4\n') &&
    pdfStr.includes('xref\n') &&
    pdfStr.trimEnd().endsWith('%%EOF') &&
    !pdfStr.includes('NaN'),
    `${pdfBuf.byteLength} bytes`);

  // 10b. Flat-colour CAD SVG (no gradients, grouped by yarn channel, strict XML + full H/V grid)
  const cadSvg = exporters.generateVectorChartSvg(woven, 'Heritage CAD & Chart');
  const hasBareAmp = /&(?!amp;|lt;|gt;|quot;|apos;|#\d+;|#x[0-9a-fA-F]+;)/.test(cadSvg);
  check('CAD vector SVG is well-formed XML with flat yarn blocks, H/V cell grid & zero gradients',
    cadSvg.startsWith('<?xml') &&
    !hasBareAmp &&
    cadSvg.includes('id="yarn-') &&
    cadSvg.includes('id="weft-grid"') &&
    cadSvg.includes('id="warp-grid"') &&
    cadSvg.includes('shape-rendering="crispEdges"') &&
    !cadSvg.includes('<linearGradient') &&
    !cadSvg.includes('<radialGradient'),
    `${cadSvg.length} chars`);

  // 10c. 24-bit uncompressed Windows BMP
  const bmpBuf = exporters.generateBmp(woven, { scale: 1 });
  const bmpView = new DataView(bmpBuf);
  const expectedStride = (nc * 3 + 3) & ~3;
  check('24-bit Jacquard BMP has valid BM header, dimensions and exact file size',
    bmpView.getUint8(0) === 0x42 && bmpView.getUint8(1) === 0x4D &&
    bmpView.getInt32(18, true) === nc && bmpView.getInt32(22, true) === nr &&
    bmpView.getUint16(28, true) === 24 &&
    bmpBuf.byteLength === 54 + expectedStride * nr,
    `${nc}x${nr}, ${bmpBuf.byteLength} bytes`);

  // 10d. 1-bit monochrome TIFF 6.0 (300 DPI)
  const tifBuf = exporters.generateTiff1Bit(woven);
  const tifView = new DataView(tifBuf);
  const tifBytes = new Uint8Array(tifBuf);
  const rowBytes = Math.ceil(nc / 8);
  let setBits = 0;
  for (let i = 176; i < tifBytes.length; i++) {
    let v = tifBytes[i];
    while (v) { setBits += v & 1; v >>= 1; }
  }
  check('1-bit monochrome TIFF 6.0 has valid II* header, 12 IFD tags and non-empty pattern plane',
    tifBytes[0] === 0x49 && tifBytes[1] === 0x49 &&
    tifView.getUint16(2, true) === 42 &&
    tifView.getUint16(8, true) === 12 &&
    tifBuf.byteLength === 176 + rowBytes * nr &&
    setBits > 100,
    `${nc}x${nr}, ${tifBuf.byteLength} bytes, ${setBits} pattern bits`);

  // 10e. Tajima DST balanced-ternary round-trip & full file structure
  let ternaryOk = true;
  for (let dx = -121; dx <= 121; dx += 11) {
    for (let dy = -121; dy <= 121; dy += 11) {
      const [b0, b1, b2] = exporters.encodeDstRecord(dx, dy, 'stitch');
      const dec = exporters.decodeDstRecord(b0, b1, b2);
      if (dec.dx !== dx || dec.dy !== dy || dec.flag !== 'stitch') ternaryOk = false;
    }
  }
  const dstBuf = exporters.generateDst(woven, 'HERITAGE INDIGO');
  const dstBytes = new Uint8Array(dstBuf);
  const dstHdr = Buffer.from(dstBuf, 0, 512).toString('ascii');
  const nRec = (dstBuf.byteLength - 512) / 3;
  const lastEnd = dstBytes[dstBytes.length - 3] === 0x00 &&
    dstBytes[dstBytes.length - 2] === 0x00 &&
    dstBytes[dstBytes.length - 1] === 0xF3;
  check('Tajima DST encoder round-trips balanced-ternary steps and emits valid 512B header + EOF',
    ternaryOk && dstHdr.startsWith('LA:HERITAGE INDIGO') &&
    dstHdr.includes('ST:') && dstHdr.includes('CO:') &&
    Number.isInteger(nRec) && nRec > 50 && lastEnd,
    `${nRec} stitch records, ${dstBuf.byteLength} bytes`);

  // 10f. Visual chart fidelity: daylight gradient OFF by default & dark separators between adjacent bricks
  let linearGradCalls = 0;
  let vertSepSegments = 0;
  const baseCtx = recordingCtx();
  let lastM = null;
  const probeCtx = new Proxy(baseCtx, {
    get(target, k) {
      if (k === 'createLinearGradient') {
        return (...a) => { linearGradCalls++; return target.createLinearGradient(...a); };
      }
      if (k === 'moveTo') return (x, y) => { lastM = [x, y]; return target.moveTo(x, y); };
      if (k === 'lineTo') {
        return (x, y) => {
          if (lastM && Math.abs(x - lastM[0]) < 0.01 && Math.abs(y - lastM[1]) > 0.5 && Math.abs(y - lastM[1]) < 15) {
            vertSepSegments++;
          }
          lastM = [x, y];
          return target.lineTo(x, y);
        };
      }
      return target[k];
    }
  });
  renderer.renderCloth(probeCtx, woven, 800, 800, { detail: 3, bgStyle: 'none', shadow: false });
  const wovenGrads = linearGradCalls;
  vertSepSegments = 0;
  renderer.renderCloth(probeCtx, woven, 800, 800, { look: 'chart', detail: 3, bgStyle: 'none', shadow: false });
  check('cloth daylight gradient is OFF by default and chart look draws crisp brick separator lines',
    wovenGrads === 0 && vertSepSegments > 200,
    `gradients=${wovenGrads}, chartVertSeparators=${vertSepSegments}`);

  // 10g. Phase 2.1: 2-level motif taxonomy (传统纹样 6 subcats + 创新纹样 自主创新纹样) & creator credit persistence
  const storageMod = require('../engine/storage');
  const trad = motifs.MOTIF_TAXONOMY.find((p) => p.id === 'traditional');
  const inno = motifs.MOTIF_TAXONOMY.find((p) => p.id === 'innovative');
  const allTaxIds = new Set();
  for (const p of motifs.MOTIF_TAXONOMY) {
    for (const s of p.subcategories) for (const id of s.figureIds) allTaxIds.add(id);
  }
  const customTax = motifs.getMotifTaxonomy('custom', { creator: '阿婆符氏', primaryCat: 'innovative', subCat: 'innovative_original' });
  const ser = storageMod.deserializeMotif(storageMod.serializeMotif({
    w: 3, h: 3, rows: [[1, 0, 1], [0, 1, 0], [1, 0, 1]],
    nameZh: '手绘测试', creator: '阿婆符氏', primaryCat: 'innovative', subCat: 'innovative_original'
  }));
  check('2-level motif taxonomy covers all 91 figures with 6 traditional subcategories & persists creator credit',
    trad && trad.subcategories.length === 6 &&
    inno && inno.subcategories.length === 1 &&
    allTaxIds.size === 91 &&
    customTax.labelZh.includes('阿婆符氏') &&
    ser && ser.creator === '阿婆符氏' && ser.primaryCat === 'innovative',
    `traditionalSubs=${trad ? trad.subcategories.length : 0}, uniqueFigures=${allTaxIds.size}`);

  // 10h. Phase 2.2: Dot / Vector render styles & reusable motif unit library
  let arcCount = 0;
  const dotCtx = new Proxy(recordingCtx(), {
    get(target, k) {
      if (k === 'arc') return (...a) => { arcCount++; return target.arc(...a); };
      return target[k];
    }
  });
  renderer.renderCloth(dotCtx, woven, 800, 800, { detail: 3, bgStyle: 'none', shadow: false, renderStyle: 'dot' });
  const vecCtx = recordingCtx();
  renderer.renderCloth(vecCtx, woven, 800, 800, { detail: 3, bgStyle: 'none', shadow: false, renderStyle: 'vector' });
  storageMod.saveMotifUnit({ w: 3, h: 3, rows: [[1, 0, 1], [0, 2, 0], [1, 0, 1]], nameZh: '菱花单元', creator: '黎族织娘' });
  const u2 = storageMod.saveMotifUnit({ w: 3, h: 3, rows: [[1, 0, 1], [0, 2, 0], [1, 0, 1]], nameZh: '菱花单元', creator: '黎族织娘' }); // dedup
  const unitsAfterSave = storageMod.loadMotifUnits();
  const unitFound = unitsAfterSave.length === 1 && unitsAfterSave[0].id === u2.id && unitsAfterSave[0].creator === '黎族织娘';
  storageMod.deleteMotifUnit(u2.id);
  const unitsAfterDel = storageMod.loadMotifUnits();
  check('Dot & Vector 3-view modes render cleanly and motif unit library saves, deduplicates & deletes',
    arcCount > 200 && vecCtx.calls.length > 50 && unitFound && unitsAfterDel.length === 0,
    `dotArcs=${arcCount}, vectorOps=${vecCtx.calls.length}, savedUnits=${unitsAfterSave.length}`);

  // 10i. Phase 2.3: Additional embroidery machine formats (EXP, PES, JEF, VP3)
  const expBuf = exporters.generateExp(woven);
  const expB = new Uint8Array(expBuf);
  const expOk = expB.length > 100 && expB[expB.length - 2] === 0x80 && expB[expB.length - 1] === 0x10;

  const pesBuf = exporters.generatePes(woven, 'HERITAGE');
  const pesStr = Buffer.from(pesBuf, 0, 8).toString('ascii');
  const pesView = new DataView(pesBuf);
  const pesOk = pesStr === '#PES0001' && pesView.getUint32(8, true) === 46 && pesBuf.byteLength > 1000;

  const jefBuf = exporters.generateJef(woven);
  const jefView = new DataView(jefBuf);
  const jefB = new Uint8Array(jefBuf);
  const jefStOff = jefView.getUint32(0, true);
  const jefOk = jefStOff >= 124 && jefView.getUint32(4, true) === 0x0A &&
    jefB[jefB.length - 2] === 0x80 && jefB[jefB.length - 1] === 0x10;

  const vp3Buf = exporters.generateVp3(woven, 'HERITAGE');
  const vp3Magic = Buffer.from(vp3Buf, 0, 5).toString('ascii');
  const vp3B = new Uint8Array(vp3Buf);
  const vp3Ok = vp3Magic === '%vsm%' && vp3Buf.byteLength > 500 &&
    vp3B[vp3B.length - 2] === 0x80 && vp3B[vp3B.length - 1] === 0x03;

  check('Embroidery encoders emit valid EXP, PES (#PES0001), JEF and VP3 (%vsm%) binary files',
    expOk && pesOk && jefOk && vp3Ok,
    `EXP=${expBuf.byteLength}B, PES=${pesBuf.byteLength}B, JEF=${jefBuf.byteLength}B, VP3=${vp3Buf.byteLength}B`);

  // 10j. Jacquard industrial formats (EP, WEA, S01, DAT)
  const epBuf = exporters.generateEp(woven, 'HERITAGE');
  const epMagic = Buffer.from(epBuf, 0, 4).toString('ascii');
  const weaStr = exporters.generateWea(woven, 'HERITAGE');
  const s01Buf = exporters.generateS01(woven, 'HERITAGE');
  const s01Magic = Buffer.from(s01Buf, 0, 4).toString('ascii');
  const datBuf = exporters.generateDat(woven, 'HERITAGE');
  const datMagic = Buffer.from(datBuf, 0, 4).toString('ascii');
  check('Jacquard encoders emit valid EP, WEA, S01 and DAT files',
    epMagic === 'EPJC' && epBuf.byteLength > 100 &&
    weaStr.includes('[WEA_HEADER]') && weaStr.includes('[WEAVE_MATRIX]') &&
    s01Magic === 'S01 ' && s01Buf.byteLength > 100 &&
    datMagic === 'JDAT' && datBuf.byteLength > nc * nr,
    `EP=${epBuf.byteLength}B, WEA=${weaStr.length}ch, S01=${s01Buf.byteLength}B, DAT=${datBuf.byteLength}B`);

  // 10k. Phase 3: Auth/License traceability store & 4-Tab app.json configuration
  const fsMod = require('fs');
  const pathMod = require('path');
  const auth = require('../engine/auth');
  const appJson = JSON.parse(fsMod.readFileSync(pathMod.join(__dirname, '..', 'app.json'), 'utf8'));
  const tabPaths = (appJson.tabBar && appJson.tabBar.list || []).map((t) => t.pagePath);
  const prof = auth.saveProfile({ nickname: '符阿婆', role: 'artisan', region: '五指山', agreedPrivacy: true });
  const loadedProf = auth.loadProfile();
  const lic = auth.submitLicenseRequest({
    usageType: 'commercial',
    orgName: '海南织锦文创工作室',
    contact: 'wx:hainan_li',
    workTitle: '鸟鹿多层锦',
    creator: '符阿婆',
    remixCode: 'LB3-TEST-CODE',
    purpose: '小批量提花围巾试产'
  });
  const voucher = auth.formatLicenseSummary(lic, true);
  auth.logoutProfile();
  check('Mode 3 3-Tab bar (Draw/Loom/Mine, Culture & Learn disabled) & traceable Auth/License store work end-to-end',
    tabPaths.length === 3 &&
    tabPaths[0] === 'pages/create/index' &&
    tabPaths[1] === 'pages/studio/index' &&
    tabPaths[2] === 'pages/mine/index' &&
    !tabPaths.includes('pages/culture/index') &&
    !tabPaths.includes('pages/learn/index') &&
    prof && loadedProf && loadedProf.nickname === '符阿婆' &&
    lic && lic.id.startsWith('LIC-') && voucher.includes('LB3-TEST-CODE'),
    `tabs=${tabPaths.length}, licenseId=${lic ? lic.id : 'none'}`);

  // 10l. Axial symmetry across Pinzi doodle 1-2-1 mapping, trimMotifGrid, resampleMotif & Pinzi/Square stamp
  {
    const { DOODLE_TEMPLATES } = require('../engine/motifs');
    const { trimMotifGrid } = require('../engine/importer');
    const { composePanel: composePanelSym } = require('../engine/pinzi');
    const tpl = DOODLE_TEMPLATES.kapok;
    const N = 21;
    const dRows = Array.from({ length: N }, () => new Uint8Array(N));
    const rOff = Math.max(0, Math.floor((N - tpl.h) / 2)) & ~1;
    const cOff = Math.max(0, Math.floor((N - tpl.w) / 2));
    for (let r = 0; r < tpl.h; r++) {
      const src = tpl.rows[r], dr = rOff + r;
      if ((dr & 1) === 0) {
        for (let c = 0; c < tpl.w; c++) dRows[dr][cOff + c] = src[c];
      } else {
        for (let k = -1; k < tpl.w; k++) {
          const dc = cOff + k;
          if (dc < 0 || dc >= N - 1) continue;
          const v0 = (k >= 0 && k < tpl.w) ? src[k] : 0;
          const v1 = (k + 1 >= 0 && k + 1 < tpl.w) ? src[k + 1] : 0;
          const s = (v0 > 0 && v1 > 0) ? Math.min(v0, v1) : (v0 || v1);
          if (s > 0) dRows[dr][dc] = s;
        }
      }
    }
    const trimmed = trimMotifGrid({ w: N, h: N, rows: dRows, nativePinzi: true }, 0);
    let pinziAsym = 0, squareAsym = 0;
    for (const lat of ['pinzi', 'square']) {
      const ncTest = lat === 'pinzi' ? 147 : 137;
      const pTest = composePanelSym({
        format: 'panel', palette: 'indigo', lattice: lat, centreMode: 'figures',
        figure: 'custom', figureSequence: ['custom'], customLayout: 'hero',
        band: 'diamond', symmetryLR: true, symmetryTB: false, nc: ncTest, nr: 99, seed: 21
      }, trimmed);
      let asym = 0;
      for (let r = 28; r <= 70; r++) {
        const maxC = (lat === 'pinzi' && (r & 1) === 1) ? pTest.nc - 1 : pTest.nc;
        for (let c = 6; c < maxC - 6; c++) {
          if (pTest.grid[c * pTest.nr + r] !== pTest.grid[(maxC - 1 - c) * pTest.nr + r]) asym++;
        }
      }
      if (lat === 'pinzi') pinziAsym = asym;
      else squareAsym = asym;
    }
    check('nativePinzi custom motif stays 100% axially symmetric after trim, resample & stamp on Pinzi and Square',
      pinziAsym === 0 && squareAsym === 0,
      `trimmed=${trimmed.w}x${trimmed.h}, pinziAsym=${pinziAsym}, squareAsym=${squareAsym}`);
  }

  // 10m. Warp Jacquard (经线提花 · 双层经线 · 田字格) locks column colours & renders complementary front/back
  {
    const { composePanel: cpWj, weavePanel: wpWj, WARP_JACQUARD_PRESETS } = require('../engine/pinzi');
    const wjPanel = cpWj({
      format: 'panel', palette: 'indigo', technique: 'warp_jacquard',
      warpJacquardPreset: 'festival_dual', centreMode: 'figures',
      figure: 'star', figureSequence: ['star', 'star', 'star'],
      band: 'diamond', symmetryLR: true, nc: 137, nr: 99, seed: 21
    });
    const wjWoven = wpWj(wjPanel, { technique: 'warp_jacquard', stitch: 2, maxFloat: 3 });
    let columnLocked = true;
    const distinctUpper = new Set();
    const distinctLower = new Set();
    for (let c = 0; c < wjPanel.nc; c++) {
      const up = wjPanel.warpUpperCol[c];
      const lo = wjPanel.warpLowerCol[c];
      distinctUpper.add(up);
      distinctLower.add(lo);
      for (let r = 0; r < wjPanel.nr; r++) {
        const v = wjPanel.grid[c * wjPanel.nr + r];
        if (v !== up && v !== lo) { columnLocked = false; break; }
      }
      if (!columnLocked) break;
    }
    const frontCtx = recordingCtx();
    const backCtx = recordingCtx();
    renderer.renderCloth(frontCtx, wjWoven, 800, 600, { mode: 'face', detail: 2, bgStyle: 'none', shadow: false });
    renderer.renderCloth(backCtx, wjWoven, 800, 600, { mode: 'back', detail: 2, bgStyle: 'none', shadow: false });
    check('Warp Jacquard (经线提花) locks to Square grid, enforces pre-wound dual-layer column colours & renders complementary back',
      WARP_JACQUARD_PRESETS.length >= 3 &&
      wjPanel.lattice === 'square' &&
      wjPanel.technique === 'warp_jacquard' &&
      columnLocked &&
      distinctUpper.size >= 3 &&
      distinctLower.size >= 3 &&
      wjWoven.backPasses.length === 0 &&
      frontCtx.calls.length > 50 &&
      backCtx.calls.length > 50,
      `presets=${WARP_JACQUARD_PRESETS.length}, upperCols=${distinctUpper.size}, lowerCols=${distinctLower.size}, locked=${columnLocked}`);
  }

  // 10n. Chart Designer Warp-Jacquard column colour lock (buildWarpJacquardColumnHexes + composeSingleMotif)
  {
    const { buildWarpJacquardColumnHexes, composeSingleMotif } = require('../engine/pinzi');
    const { getFigure } = require('../engine/motifs');
    const map = buildWarpJacquardColumnHexes(21, 'festival_dual');
    let symCols = true;
    for (let c = 0; c < 21; c++) {
      if (map.upperHex[c] !== map.upperHex[20 - c] || map.lowerHex[c] !== map.lowerHex[20 - c]) {
        symCols = false; break;
      }
    }
    const tile = composeSingleMotif(getFigure('star'), 'cobalt', {
      lattice: 'square',
      technique: 'warp_jacquard',
      warpJacquardPreset: 'festival_dual',
      pad: 1
    });
    let tileLocked = true;
    for (let c = 0; c < tile.nc; c++) {
      const u = tile.warpUpperCol[c];
      const l = tile.warpLowerCol[c];
      for (let r = 0; r < tile.nr; r++) {
        const v = tile.grid[c * tile.nr + r];
        if (v !== u && v !== l) { tileLocked = false; break; }
      }
    }
    check('Chart Designer Warp-Jacquard column hexes are symmetric and composeSingleMotif locks every cell per column',
      symCols && tileLocked && tile.technique === 'warp_jacquard' && tile.lattice === 'square',
      `symCols=${symCols}, tileLocked=${tileLocked}, nc=${tile.nc}`);
  }

  // 10o. On-device Traditional Symbol Recognizer (engine/symbol-recognizer.js)
  {
    const { recognizeTraditionalSymbol } = require('../engine/symbol-recognizer');
    const { getFigure } = require('../engine/motifs');
    const mFrog = recognizeTraditionalSymbol(getFigure('frog'), 3);
    const mStar = recognizeTraditionalSymbol(getFigure('star'), 3);
    const mDeer = recognizeTraditionalSymbol(getFigure('deer'), 3);
    check('On-device symbol recognizer accurately identifies documented traditional motifs (frog, star, deer) as Top-1',
      mFrog.length === 3 && mFrog[0].id === 'frog' && mFrog[0].scorePct >= 90 &&
      mStar.length === 3 && mStar[0].id === 'star' && mStar[0].scorePct >= 90 &&
      mDeer.length === 3 && mDeer[0].id === 'deer' && mDeer[0].scorePct >= 90 &&
      !!mFrog[0].meaningZh && !!mFrog[0].meaningEn,
      `frog=${mFrog[0] && mFrog[0].id}(${mFrog[0] && mFrog[0].scorePct}%), star=${mStar[0] && mStar[0].id}(${mStar[0] && mStar[0].scorePct}%), deer=${mDeer[0] && mDeer[0].id}(${mDeer[0] && mDeer[0].scorePct}%)`);
  }

  // 10p. Upgraded Creator Registration: Phone, Certs, Visibility & Auto-Tiering
  {
    const auth = require('../engine/auth');
    const savedCert = auth.saveProfile({
      nickname: '王老师',
      phone: '13800138000',
      role: 'designer',
      region: '五指山',
      certType: 'inheritor',
      certImage: '/tmp/cert_inheritor.jpg',
      isPublic: false,
      agreedPrivacy: true
    });
    const loadedCert = auth.loadProfile();
    const tierFree = auth.evaluateLicenseTier(loadedCert);
    const tierComm = auth.evaluateLicenseTier({ role: 'enterprise', certType: 'none' });
    auth.logoutProfile();
    check('Auth persists phone, certType/image & visibility, and auto-tiers inheritor/skill/teacher certs to Free Open-Source',
      savedCert && loadedCert &&
      loadedCert.phone === '13800138000' &&
      auth.maskPhone(loadedCert.phone) === '138****8000' &&
      auth.isValidPhone('13800138000') && !auth.isValidPhone('123') &&
      loadedCert.certType === 'inheritor' &&
      loadedCert.certImage === '/tmp/cert_inheritor.jpg' &&
      loadedCert.isPublic === false &&
      tierFree.tier === 'free_open_source' &&
      tierComm.tier === 'commercial_recommended',
      `tierFree=${tierFree.tier}, tierComm=${tierComm.tier}`);
  }

  // 10q. 3-Tier Work Archive (Private / Public Free / Public Paid)
  {
    const wPriv = storageMod.saveArchiveWork({ titleZh: '私密习作', visibility: 'private', design: { format: 'panel', palette: 'cobalt' } });
    const wFree = storageMod.saveArchiveWork({ titleZh: '公益共享', visibility: 'public_free', design: { format: 'panel', palette: 'hainan_indigo' } });
    const wPaid = storageMod.saveArchiveWork({ titleZh: '付费授权', visibility: 'public_paid', priceCny: 299, licenseNote: '含SVG/PDF', design: { format: 'panel', palette: 'hainan_festival' } });
    const paidList = storageMod.loadArchiveWorks('public_paid');
    const updated = storageMod.updateArchiveWorkVisibility(wPriv.id, 'public_paid', 188, '文创联名');
    const afterUpdate = storageMod.loadArchiveWorks('public_paid');
    storageMod.deleteArchiveWork(wPriv.id);
    storageMod.deleteArchiveWork(wFree.id);
    storageMod.deleteArchiveWork(wPaid.id);
    check('3-tier work archive supports private, public_free & public_paid with pricing, filtering and updates',
      wPriv && wFree && wPaid &&
      wPaid.priceCny === 299 &&
      paidList.some((w) => w.id === wPaid.id) &&
      updated && updated.visibility === 'public_paid' && updated.priceCny === 188 &&
      afterUpdate.length >= 2,
      `paid=${paidList.length}, afterUpdate=${afterUpdate.length}`);
  }

  // 10r. Member UGC Submission & Platform Review Workflow (engine/ugc.js)
  {
    const ugc = require('../engine/ugc');
    const cSub = ugc.submitUgcItem({ channel: 'culture', title: '润方言双面绣口述史', summary: '记录白沙润方言双面绣织造口诀', author: '符阿婆' });
    const lSub = ugc.submitUgcItem({ channel: 'learn', title: '双层经线整经技巧', summary: '防止经线缠绕的三步法', author: '王芳' });
    const cultOnly = ugc.loadUgcSubmissions('culture');
    const learnOnly = ugc.loadUgcSubmissions('learn');
    const approved = ugc.updateUgcStatus(cSub.id, 'approved', '已通过审核');
    ugc.deleteUgcSubmission(cSub.id);
    ugc.deleteUgcSubmission(lSub.id);
    check('UGC engine handles Culture & Learn submissions, channel filtering and pending->approved review status',
      cSub && lSub && cSub.status === 'pending_review' &&
      cultOnly.some((x) => x.id === cSub.id) &&
      learnOnly.some((x) => x.id === lSub.id) &&
      approved && approved.status === 'approved',
      `culture=${cultOnly.length}, learn=${learnOnly.length}`);
  }

  // 10s. Team Credits, Filing Notice, Dialogs Isolation & 4-Tab Bilingual/Handler Parity
  {
    const fs = require('fs');
    const path = require('path');
    const mineWxml = fs.readFileSync(path.join(ROOT, 'pages/mine/index.wxml'), 'utf8');
    const cultureWxml = fs.readFileSync(path.join(ROOT, 'pages/culture/index.wxml'), 'utf8');
    const learnJs = fs.readFileSync(path.join(ROOT, 'pages/learn/index.js'), 'utf8');
    const cultureJs = fs.readFileSync(path.join(ROOT, 'pages/culture/index.js'), 'utf8');
    const gitignore = fs.readFileSync(path.join(ROOT, '.gitignore'), 'utf8');
    const projCfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'project.config.json'), 'utf8'));
    const ignoreRules = (projCfg.packOptions && projCfg.packOptions.ignore) || [];
    const dialogsIgnored = ignoreRules.some((r) => r && r.value === 'Dialogs');

    // Verify every WXML tap/input handler on culture, learn, mine exists in its page JS
    const missingHandlers = [];
    for (const pg of ['culture', 'learn', 'mine', 'create']) {
      const wxml = fs.readFileSync(path.join(ROOT, `pages/${pg}/index.wxml`), 'utf8');
      const js = fs.readFileSync(path.join(ROOT, `pages/${pg}/index.js`), 'utf8');
      const re = /(?:bind|catch)(?:tap|input|change|changing|touchstart|touchmove|touchend)="([^"]+)"/g;
      let m;
      while ((m = re.exec(wxml))) {
        const fn = m[1];
        if (!new RegExp(`\\b${fn}\\s*\\(`).test(js)) missingHandlers.push(`${pg}.${fn}`);
      }
    }

    check('Team credits (Hasan T Abbas, 唐劭岩, 符桂英, 王芳, 杨美娇), ICP filing, Dialogs isolation & all WXML handlers verified',
      mineWxml.includes('Hasan T Abbas') && mineWxml.includes('唐劭岩') &&
      mineWxml.includes('符桂英') && mineWxml.includes('王芳') && mineWxml.includes('杨美娇') &&
      mineWxml.includes('备案') && cultureWxml.includes('唐劭岩') &&
      learnJs.includes('descEn:') && cultureJs.includes('eraEn:') &&
      gitignore.includes('Dialogs/') && dialogsIgnored &&
      missingHandlers.length === 0,
      missingHandlers.length ? `missing=${missingHandlers.join(',')}` : 'all credits, bilingual fields & handlers ok');

    // 10t. RequestDialogs_02 updates: Back button removed from Studio UI; Draft has zero phantom black backties & supports 90deg rotation
    const studioWxml = fs.readFileSync(path.join(ROOT, 'pages/studio/index.wxml'), 'utf8');
    const studioJs = fs.readFileSync(path.join(ROOT, 'pages/studio/index.js'), 'utf8');
    setDesign({ format: 'panel', palette: 'cobalt', centreMode: 'crosses', threadSize: 0.07, lattice: 'pinzi', technique: 'brocade' });
    const wCross = app.buildCurrentWoven();
    const dCtxFlat = recordingCtx();
    const dCtxRot = recordingCtx();
    const layFlat = renderer.renderDraft(dCtxFlat, wCross, 390, 760, { draftMode: 'pinzi', rotate90: false, topInset: 90, bottomInset: 150 });
    const layRot = renderer.renderDraft(dCtxRot, wCross, 390, 760, { draftMode: 'pinzi', rotate90: true, userScale: 1.5, topInset: 90, bottomInset: 150 });
    const blackDotsFlat = dCtxFlat.calls.filter((c) => c[0] === 'arc').length;
    const hasRotateCall = dCtxRot.calls.some((c) => c[0] === 'rotate');
    const rotMethodMatch = /onToggleRotate\s*\(\)\s*\{[\s\S]*?\n\s*\},/.exec(studioJs);
    const rotKeepsDraft = !!(rotMethodMatch && !rotMethodMatch[0].includes("viewMode:"));
    check('Studio removes Back button; Draft matches front cloth (zero phantom black backties) & rotates 90deg cleanly',
      !studioWxml.includes('onToggleBack') &&
      rotKeepsDraft &&
      blackDotsFlat === 0 &&
      hasRotateCall &&
      layRot.rotate90 === true &&
      layRot.localW > layFlat.localW &&
      layRot.cellW > layFlat.cellW,
      `backBtnRemoved=${!studioWxml.includes('onToggleBack')}, rotKeepsDraft=${rotKeepsDraft}, blackDots=${blackDotsFlat}, flatCellW=${layFlat.cellW.toFixed(2)}, rotCellW=${layRot.cellW.toFixed(2)}`);

    // 10u. RequestDialogs_03: Vertical Narrow-Belt Weaving & User-Selectable Weave Direction (auto / horizontal / vertical)
    setDesign({ format: 'belt', palette: 'cobalt', figure: 'deer', figureSequence: ['deer', 'bird', 'frog', 'star', 'deer'], threadSize: 0.09, weaveDir: 'auto', fringeDir: 'auto', lattice: 'pinzi', technique: 'brocade' });
    const pBeltVert = app.buildCurrentWoven().panel;
    const beltCells = pBeltVert.figureCells || [];
    let vertMonotonic = beltCells.length >= 3;
    for (let i = 1; i < beltCells.length; i++) {
      if (!(beltCells[i].r0 > beltCells[i - 1].r0)) vertMonotonic = false;
    }
    const beltVertFDir = app.resolveFringeDir('auto', 'belt', 'auto');

    setDesign({ format: 'belt', palette: 'cobalt', figure: 'deer', figureSequence: ['deer', 'bird', 'frog', 'star', 'deer'], threadSize: 0.09, weaveDir: 'horizontal', fringeDir: 'auto', lattice: 'pinzi', technique: 'brocade' });
    const pBeltHoriz = app.buildCurrentWoven().panel;
    const beltHorizFDir = app.resolveFringeDir('auto', 'belt', 'horizontal');

    setDesign({ format: 'panel', palette: 'cobalt', figure: 'deer', threadSize: 0.09, weaveDir: 'vertical', fringeDir: 'auto', lattice: 'pinzi', technique: 'brocade' });
    const pPanelVert = app.buildCurrentWoven().panel;

    // librocade's layouts: a belt is always woven lengthwise (4 x 24 cm) with its motifs
    // stacked along it; the panel (12 x 8 cm) across. A requested direction does not turn
    // the cloth (the loom view can still be rotated on screen).
    const beltSpec = app.getThreadSpec(0.09, 'belt', 'pinzi');
    check('Belt is woven lengthwise (4 x 24 cm) with motifs stacked bottom to top, whatever direction is asked; the patch is 12 x 8 cm',
      pBeltVert.weaveDir === 'vertical' &&
      pBeltVert.nc < pBeltVert.nr &&
      beltVertFDir === 'vertical' &&
      vertMonotonic &&
      pBeltHoriz.weaveDir === 'vertical' &&
      pBeltHoriz.nc === pBeltVert.nc && pBeltHoriz.nr === pBeltVert.nr &&
      beltHorizFDir === 'vertical' &&
      pPanelVert.weaveDir === 'horizontal' &&
      pPanelVert.nc * 2 > pPanelVert.nr &&
      beltSpec.widthCm === 4 && beltSpec.heightCm === 24,
      `belt=${pBeltVert.nc}x${pBeltVert.nr}(cells=${beltCells.length}), asked horizontal=${pBeltHoriz.nc}x${pBeltHoriz.nr}, panel=${pPanelVert.nc}x${pPanelVert.nr}`);

    // 10v. macOS / Laptop WeChat Adaptation (Compact 414px Mac, Wide 1280x800 MacBook Split-Pane, Native wx.saveFileToDisk & Top-Bar Safety)
    const prevDevInfo = global.wx.getDeviceInfo;
    const prevWinInfo = global.wx.getWindowInfo;
    const prevPreview = global.wx.previewImage;
    const prevChooseMedia = global.wx.chooseMedia;
    const prevSaveDisk = global.wx.saveFileToDisk;
    let previewCalled = false;
    let savedToDiskPaths = [];
    let pickedSources = null;
    global.wx.getDeviceInfo = () => ({ platform: 'mac' });
    global.wx.getWindowInfo = () => ({ windowWidth: 414, windowHeight: 736, statusBarHeight: 0, pixelRatio: 2 });
    global.wx.previewImage = (opts) => { previewCalled = true; if (opts && opts.success) opts.success(); };
    global.wx.chooseMedia = (opts) => { pickedSources = opts && opts.sourceType; if (opts && opts.success) opts.success({ tempFiles: [{ tempFilePath: '/tmp/mac.png' }] }); };
    global.wx.saveFileToDisk = (opts) => { savedToDiskPaths.push(opts.filePath); if (opts && opts.success) opts.success(); };

    // Compact Mac window (414x736) vs Wide MacBook Pro window (1280x800) vs Mobile rotated phone (667x375)
    const macCompactNav = app.computeNavMetrics({ size: { windowWidth: 414, windowHeight: 736 } });
    const macWideNav = app.computeNavMetrics({ size: { windowWidth: 1280, windowHeight: 800 } });

    let saveSmartOk = false;
    app.saveImageSmart('/tmp/test.png', true, (ok) => { saveSmartOk = ok; });
    app.saveFileSmart('/tmp/librocade-pinzi.pdf', 'librocade-pinzi.pdf', { zh: true, isBinary: true, fmt: 'pdf' });
    let pickedPath = '';
    app.pickImageSmart('camera', (p) => { pickedPath = p; });

    // Also check previewImage fallback when wx.saveFileToDisk is absent
    global.wx.saveFileToDisk = undefined;
    app.saveImageSmart('/tmp/fallback.png', true, () => {});

    global.wx.getDeviceInfo = () => ({ platform: 'ios' });
    global.wx.getWindowInfo = () => ({ windowWidth: 667, windowHeight: 375, statusBarHeight: 0, pixelRatio: 2 });
    const phoneLandNav = app.computeNavMetrics({ size: { windowWidth: 667, windowHeight: 375 } });

    global.wx.getDeviceInfo = prevDevInfo;
    global.wx.getWindowInfo = prevWinInfo;
    global.wx.previewImage = prevPreview;
    global.wx.chooseMedia = prevChooseMedia;
    global.wx.saveFileToDisk = prevSaveDisk;
    app.computeNavMetrics({ size: { windowWidth: 390, windowHeight: 844 } });

    const desktopPagesOk = ['studio', 'create', 'culture', 'learn', 'mine'].every((pg) => {
      const wxml = fs.readFileSync(path.join(ROOT, `pages/${pg}/index.wxml`), 'utf8');
      const wxss = fs.readFileSync(path.join(ROOT, `pages/${pg}/index.wxss`), 'utf8');
      const js = fs.readFileSync(path.join(ROOT, `pages/${pg}/index.js`), 'utf8');
      return wxml.includes('is-desktop') && wxml.includes('is-wide-desktop') &&
             wxss.includes('.is-desktop') && wxss.includes('.is-wide-desktop') &&
             /onResize\s*\(/.test(js);
    });
    const specWxss = fs.readFileSync(path.join(ROOT, 'packages/artisan/spec/index.wxss'), 'utf8');
    const studioWxss = fs.readFileSync(path.join(ROOT, 'pages/studio/index.wxss'), 'utf8');

    check('macOS / Laptop WeChat adaptation (compact 414px vs wide 1280px split-pane, zero mobile-landscape collision, native wx.saveFileToDisk Finder export & all pages responsive)',
      macCompactNav.isMac === true &&
      macCompactNav.isDesktop === true &&
      macCompactNav.isWideDesktop === false &&
      macCompactNav.isLandscape === false &&
      macWideNav.isMac === true &&
      macWideNav.isDesktop === true &&
      macWideNav.isWideDesktop === true &&
      macWideNav.isLandscape === false &&
      phoneLandNav.isLandscape === true &&
      phoneLandNav.isDesktop === false &&
      saveSmartOk === true &&
      savedToDiskPaths.includes('/tmp/test.png') &&
      savedToDiskPaths.includes('/tmp/librocade-pinzi.pdf') &&
      previewCalled === true &&
      Array.isArray(pickedSources) && pickedSources.length === 1 && pickedSources[0] === 'album' &&
      pickedPath === '/tmp/mac.png' &&
      desktopPagesOk &&
      specWxss.includes('.is-wide-desktop') &&
      studioJs.includes('onResetView') &&
      studioJs.includes('onWindowResize') &&
      studioWxss.includes('flex-shrink: 1') &&
      studioWxss.includes('calc(100vw - 416px)'),
      `mac414=(desk:${macCompactNav.isDesktop},wide:${macCompactNav.isWideDesktop}), mac1280=(wide:${macWideNav.isWideDesktop},land:${macWideNav.isLandscape}), saveToDisk=${savedToDiskPaths.length}, allPagesWideCSS=${desktopPagesOk}`);

    // 10w. RequestDialogs_04 Mode 3 Compliance, Verbatim Bilingual Terms of Use, HAIDAOTIANSHU Brand & 6 Crisp Tab Icons
    const terms = require('../engine/terms');
    terms.clearTermsAcceptance();
    const beforeAccept = terms.hasAcceptedTerms();
    const acceptedRec = terms.acceptTerms();
    const afterAccept = terms.hasAcceptedTerms();
    terms.clearTermsAcceptance();
    const tabIconFiles = ['draw.png', 'draw-active.png', 'loom.png', 'loom-active.png', 'mine.png', 'mine-active.png'];
    const allIconsExist = tabIconFiles.every((f) => {
      const fp = path.join(ROOT, 'assets', 'tabs', f);
      return fs.existsSync(fp) && fs.statSync(fp).size > 200;
    });
    const mineNoPay = !mineWxml.includes('public_paid') && !mineWxml.includes('ugcSubmissions');
    const appJsonCur = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
    check('Mode 3 compliance: Culture/Learn disabled, zero payments/UGC in Mine, verbatim bilingual Terms of Use & 6 PNG tab icons verified',
      terms.FEATURE_FLAGS.mode === 3 &&
      terms.FEATURE_FLAGS.enableCulture === false &&
      terms.FEATURE_FLAGS.enableLearn === false &&
      terms.FEATURE_FLAGS.enablePayment === false &&
      terms.BRAND.nameZh === '海岛天书' &&
      terms.TERMS_ZH.items.length === 4 &&
      terms.TERMS_EN.items.length === 4 &&
      terms.TERMS_ZH.items[0].includes('宗教迷信') &&
      terms.TERMS_ZH.items[3].includes('标注原作者') &&
      terms.TERMS_EN.items[0].includes('superstitious or cult symbols') &&
      terms.TERMS_EN.items[3].includes('open-source license') &&
      !beforeAccept && afterAccept && acceptedRec.version === terms.TERMS_VERSION &&
      allIconsExist &&
      mineNoPay &&
      !appJsonCur.pages.includes('pages/culture/index') &&
      !appJsonCur.pages.includes('pages/learn/index'),
      `brand=${terms.BRAND.nameZh}, zhClauses=${terms.TERMS_ZH.items.length}, enClauses=${terms.TERMS_EN.items.length}, icons=${allIconsExist}, mineNoPay=${mineNoPay}`);

    // 10x. 8bit-Painter Grade Pixel Chart Engine (Pinzi & Square Flood Fill, Eyedropper, Undo/Redo History & Motif Import)
    const pixelOps = require('../engine/pixel-ops');
    const Nsq = 11;
    const sqRows = Array.from({ length: Nsq }, () => new Uint8Array(Nsq));
    for (let i = 2; i <= 8; i++) { sqRows[2][i] = 1; sqRows[8][i] = 1; sqRows[i][2] = 1; sqRows[i][8] = 1; }
    const sqFilled = pixelOps.floodFillGrid(sqRows, Nsq, 5, 5, 3, { pinzi: false });
    // Square (Warp-Jacquard) locks fillVal to binary 1 (lift upper warp)
    const sqInsideLocked = sqRows[5][5] === 1 && sqRows[0][0] === 0;

    const Npz = 11;
    const pzRows = Array.from({ length: Npz }, () => new Uint8Array(Npz));
    for (let c = 2; c <= 8; c++) { pzRows[2][c] = 1; pzRows[8][c] = 1; }
    for (let r = 2; r <= 8; r++) { pzRows[r][2] = 1; pzRows[r][r & 1 ? 7 : 8] = 1; }
    const pzFilled = pixelOps.floodFillGrid(pzRows, Npz, 5, 4, 4, { pinzi: true });
    const pickedColor = pixelOps.samplePixelColor(pzRows, Npz, 5, 4, true);

    const hist = pixelOps.createHistoryStack(10);
    hist.push(Npz, pzRows);
    pzRows[0][0] = 5;
    const uSnap = hist.undo(Npz, pzRows);
    const rSnap = hist.redo(uSnap.size, uSnap.rows);
    const imp = pixelOps.importMotifToGrid({ w: 5, h: 5, rows: Array.from({ length: 5 }, () => Uint8Array.from([1, 2, 1, 2, 1])) }, 21, true);
    const starterPz = pixelOps.createCleanDiamondStarter(21, true);
    const convSq = pixelOps.convertGridLattice(starterPz, 21, true, false);
    let sqSymOk = true;
    for (let r = 0; r < 21; r++) {
      for (let c = 0; c < 21; c++) {
        if (convSq[r][c] !== convSq[r][20 - c]) { sqSymOk = false; break; }
      }
    }
    const createWxmlCheck = fs.readFileSync(path.join(ROOT, 'pages/create/index.wxml'), 'utf8');
    const stampSizesOk = pixelOps.getStampOffsets(1).length === 1 &&
      pixelOps.getStampOffsets(2).length === 4 &&
      pixelOps.getStampOffsets(3).length === 9 &&
      pixelOps.getStampOffsets(5).length === 25;
    check('8bit-Painter pixel engine: Pinzi/Square flood fill, eyedropper, undo/redo, symmetric lattice conversion & classic Pen/Eraser size+colour trays verified',
      sqFilled === 25 && sqInsideLocked &&
      pzFilled > 15 && pickedColor === 4 &&
      uSnap.rows[0][0] === 0 && rSnap.rows[0][0] === 5 &&
      imp.size === 21 && imp.rows[8][8] === 1 &&
      sqSymOk && stampSizesOk &&
      createWxmlCheck.includes('onRedoDoodle') &&
      createWxmlCheck.includes('onZoomSliderChanging') &&
      createWxmlCheck.includes('onCycleEyeMode') &&
      createWxmlCheck.includes('onToggleColorTray') &&
      createWxmlCheck.includes('onTapPenTool') &&
      createWxmlCheck.includes('onSetBrushSize') &&
      createWxmlCheck.includes('onSetEraserSize') &&
      createWxmlCheck.includes('onPickClassicColor') &&
      createWxmlCheck.includes('onSetLatticeMode'),
      `sqFilled=${sqFilled}, pzFilled=${pzFilled}, eyedropper=${pickedColor}, redoOk=${rSnap.rows[0][0] === 5}, convSym=${sqSymOk}, sizesOk=${stampSizesOk}`);

    // 10y. Conversational Tour-Guide Onboarding, Bottom-Right Next/Export CTAs & Zero Technical Jargon in Guides
    const guideMod = require('../engine/guide');
    guideMod.resetAllGuides();
    const wGuideZh = guideMod.getWelcomeGuide(true);
    const dGuideZh = guideMod.getDrawGuide(true);
    const lGuideZh = guideMod.getLoomGuide(true);
    const mGuideZh = guideMod.getMineGuide(true);
    const allGuideText = JSON.stringify([wGuideZh, dGuideZh, lGuideZh, mGuideZh]);
    const jargonFree = !allGuideText.includes('Tab 1') && !allGuideText.includes('1bit TIFF') && !allGuideText.includes('WIF') && !allGuideText.includes('VP3');
    guideMod.markGuideSeen('welcome');
    const seenAfter = guideMod.hasSeenGuide('welcome') && !guideMod.hasSeenGuide('loom');
    guideMod.resetAllGuides();
    const studioWxmlLatest = fs.readFileSync(path.join(ROOT, 'pages/studio/index.wxml'), 'utf8');
    check('3-step tour-guide onboarding is jargon-free and matches the redesigned 3-zone Loom UI',
      wGuideZh.steps.length === 3 &&
      dGuideZh.steps.length >= 4 &&
      lGuideZh.steps.length >= 4 &&
      jargonFree &&
      seenAfter &&
      createWxmlCheck.includes('next-step-btn') &&
      createWxmlCheck.includes('下一步') &&
      !studioWxmlLatest.includes('品字手绘') &&
      studioWxmlLatest.includes('seg-mode-pill') &&
      studioWxmlLatest.includes('top-export-pill') &&
      studioWxmlLatest.includes('view-strip-bar') &&
      studioWxmlLatest.includes('onSaveToMine') &&
      !JSON.stringify(lGuideZh).includes('回去改草稿'),
      `jargonFree=${jargonFree}, seenTracking=${seenAfter}`);

    // 10z. Hand-drawn 1:1 Custom Motif Fidelity (Zero unintended inflation distortion on Loom!)
    const figW = 17, figH = 37;
    const figRows = Array.from({ length: figH }, () => new Uint8Array(figW));
    let expectedBricks = 0;
    for (let r = 0; r < figH; r++) {
      const isOdd = (r & 1) === 1;
      const wRow = isOdd ? (figW - 1) : figW;
      const mid = Math.floor(wRow / 2);
      figRows[r][mid] = 1;
      expectedBricks++;
      if (isOdd) {
        const partner = wRow - 1 - mid;
        if (partner !== mid) { figRows[r][partner] = 1; expectedBricks++; }
      }
      if (r === 10 || r === 26) {
        figRows[r][2] = 1;
        figRows[r][wRow - 1 - 2] = 1;
        expectedBricks += 2;
      }
    }
    const exactPanel = pinzi.composePanel({
      format: 'panel',
      palette: 'hainan_indigo',
      centreMode: 'figures',
      customLayout: 'hero',
      customFitMode: 'exact',
      figure: 'custom',
      figureSequence: ['custom'],
      band: 'none',
      paneSeeds: false,
      lattice: 'pinzi',
      technique: 'brocade',
      nc: 44,
      nr: 99
    }, { w: figW, h: figH, rows: figRows, nativePinzi: true });
    // Count pattern bricks strictly inside center motif pane (figureCells[0])
    const fc0 = exactPanel.figureCells[0];
    let wovenMotifBricks = 0;
    for (let r = fc0.r0; r <= fc0.r1; r++) {
      for (let c = fc0.c0; c <= fc0.c1; c++) {
        const ci = exactPanel.grid[c * exactPanel.nr + r];
        if (ci > 0 && !exactPanel.isGround[ci]) wovenMotifBricks++;
      }
    }
    check('Hand-drawn Pinzi custom motif weaves 1:1 stitch-for-stitch without inflation distortion',
      wovenMotifBricks === expectedBricks,
      `drawn=${expectedBricks}, woven=${wovenMotifBricks}`);

    // 10aa. Official LIBROCODE Brand Assets, Welcome Cover Launch & Auth-Gating for Export/Photo
    const brandDir = path.join(ROOT, 'assets/brand');
    const heroStat = fs.statSync(path.join(brandDir, 'hero-bg.jpg'));
    const lightStat = fs.statSync(path.join(brandDir, 'logo-light.png'));
    const colorStat = fs.statSync(path.join(brandDir, 'logo-color.png'));
    const brandBytes = heroStat.size + lightStat.size + colorStat.size;
    const welcomeJs = fs.readFileSync(path.join(ROOT, 'pages/welcome/index.js'), 'utf8');
    const welcomeWxml = fs.readFileSync(path.join(ROOT, 'pages/welcome/index.wxml'), 'utf8');
    const createJsLatest = fs.readFileSync(path.join(ROOT, 'pages/create/index.js'), 'utf8');
    const studioJsLatest = fs.readFileSync(path.join(ROOT, 'pages/studio/index.js'), 'utf8');
    const appJsonLatest = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
    check('Official LIBROCODE brand assets (<110KB), Welcome launch cover & photo/export auth-gating verified',
      terms.BRAND.nameEn === 'LIBROCODE' &&
      appJsonLatest.pages[0] === 'pages/welcome/index' &&
      brandBytes > 10000 && brandBytes < 115000 &&
      welcomeWxml.includes('logo-light.png') &&
      welcomeWxml.includes('hero-bg.jpg') &&
      welcomeWxml.includes('进入绘图') &&
      welcomeJs.includes('onSubmitRegister') &&
      createJsLatest.includes("guideRegistrationIfNeeded(zh, zh ? '拍照识纹'") &&
      studioJsLatest.includes("guideRegistrationIfNeeded(zh, zh ? '拍照换纹'"),
      `brandBytes=${brandBytes}, launch=${appJsonLatest.pages[0]}`);

    // 10ab. Local Account Register / VerifyCode / Login Flow
    const vc = auth.requestVerifyCode('13800138000');
    const vcOk = vc.ok && auth.verifyCode('13800138000', vc.code);
    const regRes = auth.registerAccount({
      nickname: '王阿妹',
      contact: '13800138000',
      password: 'li2026pass',
      confirmPassword: 'li2026pass',
      role: 'artisan',
      agreedPrivacy: true
    });
    auth.logoutProfile();
    const badLogin = auth.loginAccount({ contact: '13800138000', password: 'wrong' });
    const goodLogin = auth.loginAccount({ contact: '13800138000', password: 'li2026pass' });
    check('Local account verify-code, register & password login flow works cleanly',
      vcOk && regRes.ok && !badLogin.ok && badLogin.reason === 'wrong_password' && goodLogin.ok && goodLogin.profile.nickname === '王阿妹',
      `code=${vc.code}, loggedIn=${goodLogin.ok && goodLogin.profile.nickname}`);

    // 10ac. Hasan Weaving Booklet PDFs (Color & B&W Symbols), Blank A4 Brick Paper & Symmetry Diagnostic
    const exportersMod = require('../engine/exporters');
    const sampleWoven = pinzi.weavePanel(exactPanel, { maxFloat: 6, tiePattern: 'twill' });
    const colorBooklet = Buffer.from(exportersMod.generateWeavingBookletPdf(sampleWoven, { monochrome: false })).toString('latin1');
    const bwBooklet = Buffer.from(exportersMod.generateWeavingBookletPdf(sampleWoven, { monochrome: true })).toString('latin1');
    const blankPinziPdf = Buffer.from(exportersMod.generateBlankPaperPdf({ lattice: 'pinzi', cols: 60, rows: 40 })).toString('latin1');
    const blankSqPdf = Buffer.from(exportersMod.generateBlankPaperPdf({ lattice: 'square', cols: 60, rows: 40 })).toString('latin1');

    const symGrid = pixelOps.createCleanDiamondStarter(15, true);
    const beforeBreak = pixelOps.analyzeGridSymmetry(symGrid, 15, true);
    symGrid[4][1] = 2; // inject asymmetric cell on left
    const afterBreak = pixelOps.analyzeGridSymmetry(symGrid, 15, true);
    const fixedCnt = pixelOps.fixGridLeftRightSymmetry(symGrid, 15, true);
    const afterFix = pixelOps.analyzeGridSymmetry(symGrid, 15, true);

    check('Weaving Booklet PDFs (Color & B&W Symbols), Blank A4 Grid Paper & Symmetry Diagnostic work cleanly',
      colorBooklet.startsWith('%PDF-1.4') && colorBooklet.includes('Before You Weave') && colorBooklet.includes('Quarter-Turned Chart') && colorBooklet.includes('Pass-by-Pass Checklist') && colorBooklet.includes('%%EOF') &&
      bwBooklet.startsWith('%PDF-1.4') && bwBooklet.includes('Black & White Symbol Edition') && bwBooklet.includes('%%EOF') &&
      blankPinziPdf.startsWith('%PDF-1.4') && blankPinziPdf.includes('Blank Pinzi Brick Paper') &&
      blankSqPdf.startsWith('%PDF-1.4') && blankSqPdf.includes('Blank Square Grid Paper') &&
      beforeBreak.isLR && !afterBreak.isLR && afterBreak.lrDiffPairs === 1 && fixedCnt === 1 && afterFix.isLR,
      `colorPdf=${colorBooklet.length}B, bwPdf=${bwBooklet.length}B, blankPdf=${blankPinziPdf.length}B, symFix=${fixedCnt}`);

    // 10ad. Toggle-Ready WeChat Official Phone Quick-Verify Component + CloudBase Function
    const cfIdxPath = path.join(ROOT, 'cloudfunctions/getPhoneNumber/index.js');
    const cfPkgPath = path.join(ROOT, 'cloudfunctions/getPhoneNumber/package.json');
    const cfCode = fs.readFileSync(cfIdxPath, 'utf8');
    const quickRes = auth.completeWechatPhoneLogin({ phone: '13912345678', nickname: '黎锦织娘', role: 'artisan', agreedPrivacy: true });
    const welcomeWxmlNow = fs.readFileSync(path.join(ROOT, 'pages/welcome/index.wxml'), 'utf8');
    check('WeChat Quick-Phone Verify button, CloudBase function & toggle flag ready for verified entity',
      terms.FEATURE_FLAGS.enableWxPhoneQuickVerify === false &&
      fs.existsSync(cfPkgPath) &&
      cfCode.includes('cloud.openapi.phonenumber.getPhoneNumber') &&
      welcomeWxmlNow.includes('open-type="getPhoneNumber"') &&
      welcomeWxmlNow.includes('onWechatPhoneQuickVerify') &&
      quickRes.ok && quickRes.profile.phone === '13912345678',
      `defaultEnabled=${terms.FEATURE_FLAGS.enableWxPhoneQuickVerify}, phone=${quickRes.profile && quickRes.profile.phone}`);

    // 10ae. Guard WeChat wx.showModal 4-Chinese-character limit on confirmText/cancelText across all pages
    const modalFiles = ['app.js', 'pages/welcome/index.js', 'pages/create/index.js', 'pages/studio/index.js', 'pages/mine/index.js'];
    const badModalBtns = [];
    for (const rel of modalFiles) {
      const src = fs.readFileSync(path.join(ROOT, rel), 'utf8');
      const re = /(confirmText|cancelText)\s*:\s*[^,\n]+/g;
      let m;
      while ((m = re.exec(src))) {
        const lits = m[0].match(/'([^']*)'/g) || [];
        for (const lit of lits) {
          const txt = lit.slice(1, -1);
          const hasCjk = /[\u4e00-\u9fff]/.test(txt);
          if ((hasCjk && txt.length > 4) || (!hasCjk && txt.length > 8)) {
            badModalBtns.push(`${rel}:${txt}`);
          }
        }
      }
    }
    check('All wx.showModal confirmText/cancelText labels obey WeChat <=4 CJK / <=8 ASCII char limit',
      badModalBtns.length === 0,
      badModalBtns.length === 0 ? 'all modal buttons <=4 CJK' : `too long: ${badModalBtns.join(', ')}`);

    // 10af. Built-in Developer Test Account (works on fresh device via 1-tap or credentials)
    auth.logoutProfile();
    const devBad = auth.loginAccount({ contact: '13800000000', password: 'wrong' });
    const devByPhone = auth.loginAccount({ contact: '13800000000', password: auth.DEV_TEST_ACCOUNT.password });
    auth.logoutProfile();
    const devByEmail = auth.loginAccount({ contact: 'dev@librocode.cn', password: auth.DEV_TEST_ACCOUNT.password });
    auth.logoutProfile();
    const devOneTap = auth.loginDeveloperAccount();
    check('Built-in developer test account supports 1-tap quick login and phone/email credentials',
      !devBad.ok &&
      devByPhone.ok && devByPhone.profile.uid === 'LB-DEV01' &&
      devByEmail.ok && devByEmail.profile.uid === 'LB-DEV01' &&
      devOneTap.ok && devOneTap.profile.nickname.includes('硕糖'),
      `uid=${devOneTap.profile && devOneTap.profile.uid}, name=${devOneTap.profile && devOneTap.profile.nickname}`);

    // 10ag. Starter shapes (diamond + templates) scale proportionally with grid size & stay 100% symmetric
    {
      const d21 = pixelOps.createCleanDiamondStarter(21, true);
      const d181 = pixelOps.createCleanDiamondStarter(181, true);
      const h21 = pixelOps.scaleTemplateToGrid(motifs.DOODLE_TEMPLATES.heart, 21, true);
      const h181 = pixelOps.scaleTemplateToGrid(motifs.DOODLE_TEMPLATES.heart, 181, true);
      const countFilled = (rows) => rows.reduce((acc, r) => acc + r.reduce((s, v) => s + (v > 0 ? 1 : 0), 0), 0);
      const symDia181 = pixelOps.analyzeGridSymmetry(d181, 181, true).isLR;
      const symHeart181 = pixelOps.analyzeGridSymmetry(h181.rows, 181, true).isLR;
      const fitZ181 = pixelOps.computeStarterFitZoom(181, h181.spanW);
      const legHeart181 = pixelOps.placeTemplateUnscaled(motifs.DOODLE_TEMPLATES.heart, 181, true);
      const legDia181 = pixelOps.createLegacyDiamondStarter(181, true);
      // Verify non-destructive custom-grid shrink (181 -> 21 preserves silhouette instead of slicing a solid block)
      const shrunk21 = pixelOps.resampleGridToSize(h181.rows, 181, 21, true);
      const oddSlotClean = shrunk21.every((row, r) => (r & 1) === 0 || row[20] === 0);
      const shrunkHasOutline = shrunk21.some((row) => row.includes(1));
      check('Doodle starter shapes scale proportionally with grid size (21 -> 181), keep 100% symmetry & resize custom grids non-destructively',
        countFilled(d181) > countFilled(d21) * 5 &&
        h21.spanW === 13 &&
        h181.spanW >= 95 && h181.spanW <= 115 &&
        symDia181 && symHeart181 &&
        fitZ181 >= 1.0 && fitZ181 <= 1.8 &&
        countFilled(legHeart181) < countFilled(h181.rows) / 20 &&
        countFilled(legDia181) < countFilled(d181) / 5 &&
        oddSlotClean && shrunkHasOutline,
        `heart21=${h21.spanW}, heart181=${h181.spanW}, fitZ=${fitZ181}x, sym=(${symDia181},${symHeart181}), oddClean=${oddSlotClean}`);
    }

    // 10ah. Dense default STORIES (0.057 cm standard gauge), full-pane multi-register Warp Ikat & rich standard borders
    {
      const allDenseStories = motifs.STORIES.every((s) => s.config && s.config.threadSize <= 0.06 && s.config.fieldDensity === 'dense');
      setDesign({ format: 'panel', palette: 'indigo', centreMode: 'ikat', technique: 'ikat', ikat: true, fieldDensity: 'dense', band: 'wave', threadSize: 0.057, symmetryLR: true, symmetryTB: true, seed: 5 });
      const wIkat = app.buildCurrentWoven();
      const pIk = wIkat.panel;
      const L = pIk.layout || {};
      const paneLo = L.paneLo || 30, paneHi = L.paneHi || (pIk.nr - 31);
      const midR = Math.floor((paneLo + paneHi) / 2);
      let topDyed = 0, botDyed = 0, totalDyed = 0, paneCells = 0;
      for (let c = 5; c < pIk.nc - 5; c++) {
        for (let r = paneLo + 1; r <= paneHi - 1; r++) {
          paneCells++;
          if (pIk.warpDyed[c * pIk.nr + r] > 0) {
            totalDyed++;
            if (r > midR + 12) topDyed++;
            if (r < midR - 12) botDyed++;
          }
        }
      }
      const ikatCov = paneCells > 0 ? totalDyed / paneCells : 0;
      const hasChainAtStd = !!(L.budget && L.budget.chainRows && L.budget.chainRows !== 'none');
      check('Default STORIES use standard 0.057 cm dense gauge; Warp Ikat fills upper/lower bays densely & keeps inner chain row',
        allDenseStories && hasChainAtStd && ikatCov >= 0.48 && topDyed >= 250 && botDyed >= 250,
        `cov=${(ikatCov * 100).toFixed(1)}%, top=${topDyed}, bot=${botDyed}, chain=${L.budget && L.budget.chainRows}`);
    }

    // 10ai. Review of the 21 Dec updates: symmetric patches, true sizes, speed, LaTeX export, undo
    {
      const composer = require('../engine/composer');
      const calcMod = require('../packages/artisan/calc');
      const base = { format: 'panel', palette: 'hainan_indigo', lattice: 'pinzi', technique: 'brocade', centreMode: 'figures', ikat: false, fieldDensity: 'dense', paneSeeds: true, band: 'wave', symmetryLR: true, symmetryTB: false, seed: 5, separator: 'diamonds', border: 'dotted', customLayout: 'repeat', yarnSlotOrder: [0, 1, 2, 3, 4] };
      let unequal = 0, cordHits = 0, cloths = 0;
      for (const lattice of ['pinzi', 'square']) {
        for (const threadSize of [0.042, 0.05, 0.057, 0.07, 0.083, 0.1]) {
          for (const seq of [['bird', 'deer', 'bird'], ['frog', 'star', 'frog']]) {
            setDesign({ ...base, lattice, threadSize, figure: seq[0], figureSequence: seq });
            const p = app.buildCurrentWoven().panel;
            cloths++;
            const [a, b] = p.layout.fit.seps;
            if (a.on !== b.on || (a.on && a.level !== b.level)) unequal++;
            // the cord is drawn about row + 0.5: it must stay within the plain margin
            const side = composer.layoutSide(p.layout.budget, true);
            const first = side.border >= 0 ? side.border : side.band - 6;
            if (p.twinedCord.rowBottom + 1 > first + 0.5 || p.twinedCord.rowTop + 0.5 < p.nr - first - 0.5) cordHits++;
          }
        }
      }
      check('Paired separators are woven alike and the twined cord stays clear of border and bands at every thread size',
        unequal === 0 && cordHits === 0, `cloths=${cloths}, unequal=${unequal}, cordHits=${cordHits}`);

      const sizes = [];
      for (const o of [{}, { format: 'belt' }, { lattice: 'square' }, { threadSize: 0.083 }]) {
        setDesign({ ...base, threadSize: 0.057, figure: 'bird', figureSequence: ['bird', 'deer', 'bird'], ...o });
        const spec = calcMod.calculateLoomSpec(app.buildCurrentWoven(), app.globalData.design);
        sizes.push([spec.widthCm, spec.heightCm]);
      }
      check('Artisan spec sheet gives the true cloth size (patch 12 x 8 cm, belt 4 x 24 cm)',
        [[12, 8], [4, 24], [12, 8], [12, 8]].every((t, k) => Math.abs(sizes[k][0] - t[0]) <= 0.3 && Math.abs(sizes[k][1] - t[1]) <= 0.1),
        sizes.map((x) => x.join('x')).join(' '));

      // one fill per grain made a redraw about 20 times slower
      setDesign({ ...base, threadSize: 0.042, figure: 'bird', figureSequence: ['bird', 'deer', 'bird'] });
      const wFast = app.buildCurrentWoven();
      const cFast = recordingCtx();
      renderer.renderCloth(cFast, wFast, 780, 1400, { zoomLevel: 'full', padTop: 200, padBot: 200 });
      const nFill = cFast.calls.filter((x) => x[0] === 'fill').length;
      check('A full redraw fills grains together by tone (far fewer fills than grains)',
        nFill > 0 && nFill < wFast.runs.length * 0.25, `fills=${nFill}, grains=${wFast.runs.length}`);

      const five = { w: 5, h: 3, nativePinzi: false, rows: [[1, 2, 3, 4, 5], [5, 4, 3, 2, 1], [1, 2, 3, 4, 5]] };
      const tFive = pinzi.generateLatex({ ...base, threadSize: 0.057, figure: 'custom', figureSequence: ['custom', 'deer', 'custom'] }, five);
      const chartRows = (tFive.split('{custom}{')[1] || '').split('}')[0].split(',').map((x) => x.trim());
      const fieldsOk = ['key', 'waves', 'stones'].every((id) => {
        const t = pinzi.generateLatex({ ...base, threadSize: 0.057, centreMode: id }, null);
        return t.indexOf(`\\DeclareLiShader{field:app${id}}`) >= 0 && t.indexOf(`field=field:app${id}`) >= 0;
      });
      const tCoarse = pinzi.generateLatex({ ...base, threadSize: 0.083, figureSequence: ['bird', 'deer', 'bird'] }, null);
      check("LaTeX export keeps every stitch of a five-colour chart, declares the app's own fields and writes the rows the app keeps",
        chartRows.length === 3 && chartRows.every((r) => /^[abcd]{5}$/.test(r)) && fieldsOk &&
        tFive.indexOf('figure sequence={custom, deer, custom}') >= 0 &&
        tCoarse.indexOf('border=none') >= 0 && tCoarse.indexOf('chain rows=none') >= 0,
        `rows=${chartRows.join('/')}, fields=${fieldsOk}`);

      const hist = pixelOps.createHistoryStack(4);
      hist.push(11, [new Uint8Array(11)], true);
      const back = hist.undo(11, [new Uint8Array(11)], false);
      const fwd = hist.redo(11, [new Uint8Array(11)], true);
      check('Undo and redo bring back the grid (品字格 or 田字格) that the drawing was made on',
        back.pinzi === true && fwd.pinzi === false);
    }
  }

  setDesign({});
}

// ---------------------------------------------------------------- v3.16
(async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const spec316 = require(path.join(ROOT, 'packages/artisan/calc.js'));
  const variationsMod = require(path.join(ROOT, 'engine/variations.js'));
  const thumb316 = require(path.join(ROOT, 'engine/thumb.js'));
  const composer316 = require(path.join(ROOT, 'engine/composer.js'));
  const trio = { format: 'panel', centreMode: 'figures', figure: 'deer', figureSequence: ['deer', 'frog', 'deer'], symmetryLR: true };

  // The instructions, read as a weaver reads them, give back the chart row by row.
  {
    const readBack = (woven, text, { fromRight, ends }) => {
      const { nc, nr, grid, colours, isGround } = woven.panel;
      const yarns = pinzi.patternYarns(woven);
      const unit = ends ? woven.stitch : 1;
      const rows = new Array(nr).fill(null);
      const expand = (body) => {
        const flat = body.replace(/[（(]([^（）()]*)[）)]\s*[×x](\d+)/g, (_, t, k) => new Array(Number(k)).fill(t).join(' '));
        const out = [];
        for (const tok of flat.trim().split(/\s+/)) {
          let m;
          if ((m = /^(?:地|G)(\d+)$/.exec(tok))) for (let i = 0; i < m[1] / unit; i++) out.push('');
          else if ((m = /^(?:花|Y)(\d+)[×:](\d+)$/.exec(tok))) for (let i = 0; i < m[2] / unit; i++) out.push(yarns[m[1] - 1].hex);
          else throw new Error('unreadable: ' + tok);
        }
        return fromRight ? out.reverse() : out;
      };
      const plain = new Array(nc).fill('');
      for (const line of text.split('\n')) {
        let m;
        if ((m = /^\[ \] (?:第|Picks?) ?(\d+)(?:[–-](\d+))?(?: 行：|: )(?:纯素地平纹|plain ground)/.exec(line))) {
          for (let r = Number(m[1]); r <= Number(m[2] || m[1]); r++) rows[r - 1] = plain;
        } else if ((m = /^\[ \] (?:第|Pick) ?(\d+)(?: 行：|: )(?:同第|repeat pick) ?(\d+)/.exec(line))) {
          rows[m[1] - 1] = rows[m[2] - 1];
        } else if ((m = /^\[ \] (?:第|Pick) ?(\d+)(?: 行：|: )(.*?)(?: ?[（(](?:错半格|shift|x\d|杆|rod)[^（）()]*[）)])?$/.exec(line))) {
          rows[m[1] - 1] = expand(m[2]);
        }
      }
      let wrong = 0;
      for (let r = 0; r < nr; r++) {
        if (!rows[r] || rows[r].length !== nc) { wrong++; continue; }
        for (let c = 0; c < nc; c++) {
          const ci = grid[c * nr + r];
          const hex = ci > 0 && !isGround[ci] ? palettes.rgbToHex(colours[ci]) : '';
          if (rows[r][c] !== hex) { wrong++; break; }
        }
      }
      return wrong;
    };
    const res = [];
    for (const d of [{ ...trio }, { ...trio, lattice: 'square', threadSize: 0.083 }, { ...trio, threadSize: 0.042, fieldDensity: 'dense', paneSeeds: true },
      { format: 'belt', figure: 'frog', figureSequence: ['frog', 'deer'] }, { ...trio, centreMode: 'diamonds' }]) {
      setDesign(d);
      const woven = app.buildCurrentWoven();
      const sheet = spec316.calculateLoomSpec(woven, app.globalData.design);
      for (const o of [{ zh: true }, { zh: false, countFrom: 'right', counts: 'ends' }]) {
        res.push(readBack(woven, spec316.weavingInstructions(woven, sheet, o), { fromRight: o.countFrom === 'right', ends: o.counts === 'ends' }));
      }
    }
    check('The row-by-row instructions give back every row of the cloth (patch, belt, both grids, both directions)',
      res.length === 10 && res.every((n) => n === 0), `wrong rows=${res}`);

    setDesign({ ...trio });
    const woven = app.buildCurrentWoven();
    const sheet = spec316.calculateLoomSpec(woven, app.globalData.design);
    const text = spec316.weavingInstructions(woven, sheet, { zh: true });
    const pattern = sheet.items.filter((it) => it.role === 'pattern');
    check('Yarn numbers and lengths are the same in the instructions and in the yarn list, and unused yarns are left out',
      pattern.length > 0 && pattern.length === pinzi.patternYarns(woven).length
      && pattern.every((it, i) => it.labelZh === `花纬 ${i + 1}` && text.indexOf(`花${i + 1}（${it.hex}）`) >= 0 && text.indexOf(`备线 ${it.meters} m`) >= 0)
      && text.indexOf('：0 格') < 0);

    const { checks } = spec316.weavingChecks(woven);
    const by = (id, list = checks) => list.find((c) => c.id === id);
    const loose = pinzi.weavePanel({ ...woven.panel, lattice: 'square' }, { maxFloat: 60, threadSize: 0.1, warpAspect: 2 });
    check('The checks before weaving: the cloth holds together, and rods, bobbin passes and long floats are held against their guides',
      checks.length === 4 && by('hangs').level === 'ok' && by('float').level === 'ok' && by('rods').level === 'high'
      && by('rods').valueZh === `${woven.screening.sheds} 根` && by('float', spec316.weavingChecks(loose).checks).level === 'high',
      `rods=${by('rods').valueEn}, passes=${by('passes').valueEn}, loose=${by('float', spec316.weavingChecks(loose).checks).valueEn}`);
  }

  // A motif and its mirror image take mirrored bricks on 品字格.
  {
    let uneven = 0;
    let cloths = 0;
    for (const st of [0.042, 0.057, 0.07, 0.083]) {
      for (const fig of ['frog', 'turtle', 'crab', 'ox']) {
        for (const separator of ['diamonds', 'none']) {
          const { nc, nr } = composer316.clothStitches(12, 8, st, 'pinzi');
          const grid = new Int16Array(nc * nr).fill(1);
          const info = composer316.composeLatexLayout({
            nc, nr, lattice: 'pinzi', grid, gground: new Int16Array(nc * nr).fill(1), isGround: [false, true, true], warpCol: [], warpDyed: new Int16Array(nc * nr)
          }, { ground: 1, centre: 2, threads: [3, 4, 5, 6], figThreads: [3, 4, 5, 6] }, {
            layout: 'panel', layoutBudget: 'auto', stcCm: st, xs: 5, border: 'dotted', chainRows: 'inner', dividers: true, paneEdge: 'teeth', density: 'medium',
            separator, lowerBand: 'wave', upperBand: 'wave', symmetryLR: true, figures: ['deer', fig, fig, 'deer'], nCells: 4, figureScale: 1, seeds: false, rng: () => 0.3
          });
          cloths++;
          for (let r = info.paneLo; r <= info.paneHi; r++) {
            const last = nc - 1 - (r & 1);
            for (let c = 5; c < last / 2 - 3; c++) if ((grid[c * nr + r] > 2) !== (grid[(last - c) * nr + r] > 2)) uneven++;
          }
        }
      }
    }
    check('On 品字格 the right half of the pane mirrors the left brick by brick', cloths === 32 && uneven === 0, `cloths=${cloths}, uneven bricks=${uneven}`);
  }

  // Variations keep what was chosen and change what surrounds it.
  {
    const rand = (() => { let x = 7; return () => { x = (x * 16807) % 2147483647; return x / 2147483647; }; })();
    let bad = '';
    for (const main of ['deer', 'coconut', 'human', 'trex', 'qpsk', 'lens']) {
      for (const n of [2, 3, 4, 5]) {
        const d = { ...baseDesign, format: 'panel', centreMode: 'figures', figure: main, figureSequence: new Array(n).fill(main), symmetryLR: true, band: 'wave', seed: 12 };
        const frozen = JSON.stringify(d);
        const vs = variationsMod.makeVariations(d, 3, rand);
        const looks = new Set(vs.map((v) => v.band + v.figureSequence.join()));
        if (JSON.stringify(d) !== frozen) bad += ` ${main}: changed the design`;
        if (looks.size !== 3 || new Set(vs.map((v) => v.seed)).size !== 3) bad += ` ${main}${n}: alike`;
        for (const v of vs) {
          if (Object.keys(v).sort().join() !== 'band,figure,figureSequence,seed') bad += ` ${main}: sets ${Object.keys(v)}`;
          if (v.figureSequence.length !== n || v.band === 'wave' || v.figureSequence.some((f) => !motifs.FIGURE_META[f])) bad += ` ${main}${n}: wrong`;
          if (n > 2 && (v.figureSequence.indexOf(main) < 0 || v.figureSequence.join() !== v.figureSequence.slice().reverse().join())) bad += ` ${main}${n}: ${v.figureSequence}`;
        }
      }
    }
    const own = variationsMod.makeVariations({ ...baseDesign, figure: 'custom', figureSequence: ['custom', 'deer', 'custom'], band: 'wave' }, 3, rand);
    check('Variations keep the main motif, the number of motifs and a drawing of one\'s own, and differ from each other',
      bad === '' && own.every((v) => v.figureSequence.join() === 'custom,deer,custom'), bad);

    const size = (uri) => { const b = Buffer.from(uri.split(',')[1], 'base64'); return [b.readUInt32BE(16), b.readUInt32BE(20)]; };
    const shapes = [];
    for (const [d, opts, want] of [[{ ...trio }, {}, 1.5], [{ ...trio, lattice: 'square' }, {}, 1.5], [{ format: 'belt' }, { maxHeightRatio: 1.4 }, 1 / 1.4]]) {
      setDesign(d);
      const [w, h] = size(thumb316.renderClothThumb(app.composeCurrentPanel(), opts));
      shapes.push(Math.abs(w / h - want) < 0.03);
    }
    check('Cloth thumbnails have the proportions of the cloth (patch 3:2 on both grids; the middle of a belt)', shapes.every(Boolean), `${shapes}`);
  }

  // The strip on the loom page: draw, pick, undo, new batch, and following the other choices.
  {
    const chain = {};
    for (const k of ['in', 'select', 'selectAll', 'fields', 'boundingClientRect', 'node']) chain[k] = () => chain;
    chain.exec = (cb) => { if (cb) cb([null]); };
    const keep = { q: wx.createSelectorQuery, P: global.Page };
    wx.createSelectorQuery = () => chain;
    let cfg = null;
    global.Page = (c) => { cfg = c; };
    const file = path.join(ROOT, 'pages/studio/index.js');
    delete require.cache[file];
    require(file);
    const page = Object.create(cfg);
    page.data = JSON.parse(JSON.stringify(cfg.data));
    page.undoStack = [];
    page.setData = function (patch, cb) {
      for (const k of Object.keys(patch)) {
        const parts = k.replace(/\[(\d+)\]/g, '.$1').split('.');
        let o = this.data;
        while (parts.length > 1) o = o[parts.shift()];
        o[parts[0]] = patch[k];
      }
      if (cb) cb.call(this);
    };
    page.redraw = () => {};
    page.queuePersist = () => {};
    setDesign({ ...trio, palette: 'hainan_indigo', band: 'wave', seed: 42 });
    page.syncState();
    const idle = page.data.variations.length === 0;
    page.onOpenSheet({ currentTarget: { dataset: { sheet: 'style' } } });
    for (let i = 0; i < 100 && !page.data.variations.every((v) => v.thumb); i++) await wait(20);
    const on = () => page.data.variations.findIndex((v) => v.on);
    const drawn = page.data.variations.length === 4 && page.data.variations.every((v) => /^data:image\/png/.test(v.thumb)) && on() === 0;
    const before = JSON.stringify(app.globalData.design);
    page.onPickVariation({ currentTarget: { dataset: { idx: 2 } } });
    const d = app.globalData.design;
    const picked = on() === 2 && d.palette === 'hainan_indigo' && d.figureSequence.indexOf('deer') >= 0 && JSON.stringify(d) !== before && page.undoStack.length === 1;
    page.onUndo();
    const undone = on() === 0 && JSON.stringify(app.globalData.design) === before;
    const seeds = page._variations.items.map((v) => v.seed).join();
    const old = page.data.variations[1].thumb;
    app.globalData.design.palette = 'hainan_festival';
    page.syncState();
    for (let i = 0; i < 100 && !page.data.variations.every((v) => v.thumb); i++) await wait(20);
    const follows = page._variations.items.map((v) => v.seed).join() === seeds && page.data.variations[1].thumb !== old;
    page.onNewVariations();
    const fresh = page._variations.items.map((v) => v.seed).join() !== seeds && page._variations.items[0].seed === 42 && on() === 0;
    page.stopAnim && page.stopAnim();
    if (page._variationTimer) clearTimeout(page._variationTimer);
    check('Variations strip: four live thumbnails, a tap weaves one, undo brings the design back, colours follow, 换一批 starts afresh',
      idle && drawn && picked && undone && follows && fresh, `idle=${idle} drawn=${drawn} picked=${picked} undone=${undone} follows=${follows} fresh=${fresh}`);
    wx.createSelectorQuery = keep.q;
    global.Page = keep.P;
  }

  // The exported draft and the cloth of a drawing have the colours on the paper.
  {
    const chain = {};
    for (const k of ['in', 'select', 'fields']) chain[k] = () => chain;
    let node = null;
    chain.exec = (cb) => cb([node]);
    const keep = { q: wx.createSelectorQuery, P: global.Page, sw: wx.switchTab, c: wx.canvasToTempFilePath, g: app.guideRegistrationIfNeeded };
    wx.createSelectorQuery = () => chain;
    wx.switchTab = () => {};
    wx.canvasToTempFilePath = () => {};
    app.guideRegistrationIfNeeded = (zh, what, go) => go();
    let cfg = null;
    global.Page = (c) => { cfg = c; };
    const file = path.join(ROOT, 'pages/create/index.js');
    delete require.cache[file];
    require(file);
    const open = () => {
      const p = Object.create(cfg);
      p.data = JSON.parse(JSON.stringify(cfg.data));
      p.setData = function (patch, cb) { Object.assign(this.data, patch); if (cb) cb.call(this); };
      p.drawDoodleAll = () => {};
      p.drawDoodlePadOnly = () => {};
      p.scheduleDoodleSave = () => {};
      return p;
    };
    const pick = (p, slot, hex) => { p.setData({ doodleBrush: slot }); p.onPickClassicColor({ currentTarget: { dataset: { hex } } }); };
    // colours the chart paints its cells in: { hex: number of cells }
    const chart = (p) => {
      const cells = {};
      let n = 0;
      const ctx = new Proxy({}, {
        get: (o, k) => (k in o ? o[k] : (k === 'beginPath' ? () => { n = 0; } : k === 'rect' ? () => { n++; } : k === 'fill' ? () => { if (n) cells[o.fillStyle] = (cells[o.fillStyle] || 0) + n; n = 0; } : () => {})),
        set: (o, k, v) => { o[k] = v; return true; }
      });
      node = { node: { getContext: () => ctx } };
      p.onDownloadDoodleChart();
      node = null;
      return cells;
    };
    const cloth = (p) => {
      p.onWeaveDoodleIntoCloth();
      const panel = app.composeCurrentPanel();
      const seen = {};
      for (const v of panel.grid) { const h = palettes.rgbToHex(panel.colours[v]).toUpperCase(); seen[h] = (seen[h] || 0) + 1; }
      return seen;
    };
    // five bands, of 1, 2, 3, 4 and 5 rows, each in its own colour
    const rows = [];
    for (let s = 1; s <= 5; s++) for (let i = 0; i < s; i++) rows.push(new Uint8Array(15).fill(s));
    const draw = (p, only) => { p.setData({ doodleSize: 15, doodlePinzi: false, doodleInk: false }); p.doodleRows = rows.map((r) => r.map((v) => (!only || only.indexOf(v) >= 0 ? v : 0))); };
    const right = (seen, cols) => cols.every((h) => seen[h] > 0);
    const inks = ['#1E3F66', '#C23E32', '#D49226', '#2B7A57', '#6E4B9E'];
    const bad = [];
    for (const [name, slot, hex] of [['untouched'], ['navy', 1, '#1E3F66'], ['black', 2, '#232326'], ['azure', 5, '#2E77B8']]) {
      setDesign({ palette: 'hainan_forest', yarnSlotOrder: [2, 0, 1, 3, 4] });
      const p = open();
      draw(p);
      const want = inks.slice();
      if (hex) { pick(p, slot, hex); want[slot - 1] = hex; }
      const seen = chart(p);
      want.forEach((h, i) => { if (seen[h] !== 15 * (i + 1)) bad.push(`${name}: chart colour ${i + 1}`); });
      if (!right(cloth(p), want)) bad.push(`${name}: cloth`);
      const pal = palettes.getPaletteBrushHexes('photo');
      if (pal.slice(1).join() !== want.join()) bad.push(`${name}: order ${pal}`);
      const g = palettes.hexToRgb(pal[0]);
      const near = Math.min(...want.map((h) => { const t = palettes.hexToRgb(h); return Math.sqrt(((t[0] - g[0]) ** 2 + (t[1] - g[1]) ** 2 + (t[2] - g[2]) ** 2) / 3); }));
      if (near < 0.24) bad.push(`${name}: a yarn is lost on the ground (${near.toFixed(2)})`);
      app.restorePersistedState();
      if (palettes.getPaletteBrushHexes('photo').join() !== pal.join()) bad.push(`${name}: not the same after a restart`);
    }
    check('A drawing keeps its five colours, in order, in the exported draft and in the cloth, on a ground that shows them', bad.length === 0, bad.join('; '));

    const p = open();
    draw(p, [2, 3]);
    const dark = p.doodlePalette().paneGround === '#162C46';
    pick(p, 4, '#E07A28');
    p.saveDoodleNow();
    const saved = require(path.join(ROOT, 'engine/storage.js')).loadDoodleDraft();
    const kept = saved.colors.join() === p.data.paperColors.join() && saved.colors[4] === '#E07A28';
    setDesign({ palette: 'hainan_festival' });
    p.setData({ photoColors: true });
    p.onWeaveDoodleIntoCloth();
    const photo = app.globalData.design.palette === 'hainan_festival';
    check('A drawing without navy stays on the indigo ground; its colours are saved with it; a photo motif keeps the photo\'s colours until one is picked',
      dark && kept && photo, `dark=${dark} kept=${kept} photo=${photo}`);
    app.globalData.customMotif = null;
    delete memStore.librocade_doodle_v1;
    wx.createSelectorQuery = keep.q;
    wx.switchTab = keep.sw;
    wx.canvasToTempFilePath = keep.c;
    app.guideRegistrationIfNeeded = keep.g;
    global.Page = keep.P;
  }

  setDesign({});
  console.log(`\n${passed} of ${passed + failed} checks passed`);
  process.exit(failed ? 1 : 0);
})().catch((e) => {
  console.log('FAIL  the v3.16 checks stopped: ' + (e && e.stack));
  process.exit(1);
});
