// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// app.js — Global state, heritage cloth formats, thread/fringe specs, and portrait/landscape layout metrics.
const { composePanel, weavePanel } = require('./engine/pinzi');

const FORMAT_BASE = {
  heritage_indigo:  { nc: 156, nr: 132, cells: 3, defaultFringe: 'vertical',   nameZh: '鸟鹿多层锦', nameEn: 'Indigo Narrative' },
  heritage_diamond: { nc: 156, nr: 184, cells: 3, defaultFringe: 'vertical',   nameZh: '满地回纹锦', nameEn: 'Meander Diamond' },
  heritage_loom:    { nc: 132, nr: 164, cells: 2, defaultFringe: 'vertical',   nameZh: '墨绿织机锦', nameEn: 'Forest Loom' },
  heritage_skirt:   { nc: 176, nr: 124, cells: 5, defaultFringe: 'horizontal', nameZh: '彩条筒裙锦', nameEn: 'Festival Skirt' },
  panel:            { nc: 148, nr: 98,  cells: 3, defaultFringe: 'vertical',   nameZh: '标准锦片',   nameEn: 'Panel' },
  scarf:            { nc: 168, nr: 112, cells: 4, defaultFringe: 'vertical',   nameZh: '宽幅围巾',   nameEn: 'Wide Scarf' },
  allover:          { nc: 144, nr: 136, cells: 3, defaultFringe: 'vertical',   nameZh: '满地菱格',   nameEn: 'All-Over' },
  belt:             { nc: 164, nr: 52,  cells: 5, defaultFringe: 'horizontal', nameZh: '织锦腰带',   nameEn: 'Belt' }
};

const VALID_CENTRE_MODES = ['figures', 'medallions', 'diamonds', 'key', 'waves', 'stones', 'ikat'];
const VALID_FRINGE_DIRS = ['auto', 'vertical', 'horizontal', 'none'];

App({
  globalData: {
    lang: 'zh',
    navTop: 48,
    navHeight: 32,
    navRightPad: 100,
    isLandscape: false,
    design: {
      palette: 'hainan_indigo',
      centreMode: 'figures',
      figure: 'deer',
      figureSequence: ['bird', 'deer', 'bird'],
      fieldDensity: 'medium',
      paneSeeds: false,
      separator: 'diamonds',
      band: 'zigzag',
      format: 'heritage_indigo',
      fringeDir: 'auto', // 'auto' | 'vertical' | 'horizontal' | 'none'
      seed: 15,
      symmetryLR: true,
      symmetryTB: false,
      lattice: 'pinzi',
      threadSize: 0.08,  // cm: 0.06 (ultra-fine) .. 0.16 (chunky handspun)
      ikat: false,
      skewTest: false
    },
    customMotif: null
  },

  onLaunch(options) {
    this.computeNavMetrics();
    if (options && options.query) {
      this.applyQuery(options.query);
    }
  },

  computeNavMetrics(resizeInfo) {
    try {
      const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const winW = (resizeInfo && resizeInfo.size && resizeInfo.size.windowWidth) || win.windowWidth || 375;
      const winH = (resizeInfo && resizeInfo.size && resizeInfo.size.windowHeight) || win.windowHeight || 667;
      const isLandscape = winW > winH;
      this.globalData.isLandscape = isLandscape;

      const menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      if (menu && menu.height > 0 && menu.left > 0 && menu.left < winW) {
        this.globalData.navTop = Math.max(8, menu.top);
        this.globalData.navHeight = menu.height;
        this.globalData.navRightPad = Math.max(92, (winW - menu.left) + 12);
      } else {
        this.globalData.navTop = isLandscape ? 10 : ((win.statusBarHeight || 24) + 6);
        this.globalData.navHeight = 32;
        this.globalData.navRightPad = 104;
      }
    } catch (e) {
      this.globalData.isLandscape = false;
      this.globalData.navTop = 44;
      this.globalData.navHeight = 32;
      this.globalData.navRightPad = 104;
    }
    return {
      navTop: this.globalData.navTop,
      navHeight: this.globalData.navHeight,
      navRightPad: this.globalData.navRightPad,
      isLandscape: this.globalData.isLandscape
    };
  },

  haptic(style = 'light') {
    try {
      wx.vibrateShort({ type: style });
    } catch (e) {}
  },

  resolveFringeDir(fringeDir, format) {
    if (fringeDir && fringeDir !== 'auto' && VALID_FRINGE_DIRS.indexOf(fringeDir) >= 0) {
      return fringeDir;
    }
    const base = FORMAT_BASE[format] || FORMAT_BASE.panel;
    return base.defaultFringe || 'vertical';
  },

  ensureFigureSequence(d) {
    const base = FORMAT_BASE[d.format] || FORMAT_BASE.panel;
    const n = base.cells;
    const fallback = d.figure || 'deer';
    let seq = Array.isArray(d.figureSequence) ? d.figureSequence.slice() : [];
    while (seq.length < n) seq.push(seq.length > 0 ? seq[seq.length % seq.length] : fallback);
    if (seq.length > n) seq = seq.slice(0, n);
    d.figureSequence = seq;
    return seq;
  },

  applyQuery(q) {
    if (!q) return;
    const d = this.globalData.design;
    if (q.palette) d.palette = q.palette;
    if (q.figure) {
      d.figure = q.figure;
      d.figureSequence = [q.figure, q.figure, q.figure];
    }
    if (q.seq) {
      const list = String(q.seq).split(',').filter(Boolean);
      if (list.length > 0) {
        d.figureSequence = list;
        d.figure = list[0];
      }
    }
    if (q.cm && VALID_CENTRE_MODES.indexOf(q.cm) >= 0) {
      d.centreMode = q.cm;
      d.ikat = q.cm === 'ikat';
    }
    if (q.fd === 'sparse' || q.fd === 'medium' || q.fd === 'dense') d.fieldDensity = q.fd;
    if (q.seeds !== undefined) d.paneSeeds = q.seeds === '1' || q.seeds === 'true';
    if (q.sep === 'diamonds' || q.sep === 'stripes' || q.sep === 'none') d.separator = q.sep;
    if (q.band) d.band = q.band;
    if (q.fmt && FORMAT_BASE[q.fmt]) d.format = q.fmt;
    if (q.fdir && VALID_FRINGE_DIRS.indexOf(q.fdir) >= 0) d.fringeDir = q.fdir;
    if (q.seed) d.seed = parseInt(q.seed, 10) || 15;
    if (q.lattice === 'square' || q.lattice === 'pinzi') d.lattice = q.lattice;
    if (q.ikat !== undefined && !q.cm) {
      d.ikat = q.ikat === '1' || q.ikat === 'true';
      if (d.ikat) d.centreMode = 'ikat';
    }
    if (q.symLR !== undefined) d.symmetryLR = q.symLR !== '0';
    if (q.symTB !== undefined) d.symmetryTB = q.symTB !== '0';
    if (q.ts) {
      const ts = parseFloat(q.ts);
      if (!isNaN(ts) && ts >= 0.05 && ts <= 0.20) d.threadSize = Math.round(ts * 100) / 100;
    }
    this.ensureFigureSequence(d);
  },

  getThreadSpec(threadSize, format) {
    const fmt = FORMAT_BASE[format] ? format : 'panel';
    const base = FORMAT_BASE[fmt];
    const ts = Math.max(0.06, Math.min(0.16, Number(threadSize) || 0.08));
    const ratio = 0.08 / ts;
    const nc = Math.max(72, Math.min(220, Math.round((base.nc * ratio) / 2) * 2));
    const nr = Math.max(36, Math.min(216, Math.round((base.nr * ratio) / 2) * 2));
    const stitch = ts >= 0.145 ? 1 : (ts <= 0.07 ? 3 : 2);
    const maxFloat = ts >= 0.13 ? 2 : (ts >= 0.08 ? 3 : 4);
    return {
      format: fmt,
      cells: base.cells,
      defaultFringe: base.defaultFringe,
      formatZh: base.nameZh,
      formatEn: base.nameEn,
      threadSize: Math.round(ts * 100) / 100,
      ratio,
      nc,
      nr,
      stitch,
      maxFloat
    };
  },

  getShareQuery() {
    const d = this.globalData.design;
    const seq = this.ensureFigureSequence(d).map((f) => (f === 'custom' ? 'deer' : f)).join(',');
    const cm = d.centreMode || (d.ikat ? 'ikat' : 'figures');
    return `palette=${d.palette}&cm=${cm}&seq=${seq}&fd=${d.fieldDensity || 'medium'}&seeds=${d.paneSeeds ? 1 : 0}&sep=${d.separator || 'diamonds'}&band=${d.band}&fmt=${d.format || 'heritage_indigo'}&fdir=${d.fringeDir || 'auto'}&seed=${d.seed}&lattice=${d.lattice}&symLR=${d.symmetryLR ? 1 : 0}&symTB=${d.symmetryTB ? 1 : 0}&ts=${d.threadSize || 0.08}`;
  },

  buildCurrentWoven(extraOpts = {}) {
    const d = { ...this.globalData.design, ...extraOpts };
    this.ensureFigureSequence(d);
    const spec = this.getThreadSpec(d.threadSize, d.format);
    const effectiveFringeDir = this.resolveFringeDir(d.fringeDir, d.format);
    const panel = composePanel({
      ...d,
      nc: d.nc || spec.nc,
      nr: d.nr || spec.nr,
      motifScale: spec.ratio,
      fringeDir: effectiveFringeDir
    }, this.globalData.customMotif);
    return weavePanel(panel, {
      stitch: spec.stitch,
      maxFloat: spec.maxFloat,
      tiePattern: 'twill',
      backCarry: Math.round(10 * spec.ratio),
      threadSize: spec.threadSize,
      fringeDir: effectiveFringeDir
    });
  },

  toggleLang() {
    this.globalData.lang = this.globalData.lang === 'zh' ? 'en' : 'zh';
    return this.globalData.lang;
  }
});
