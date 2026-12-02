// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
const app = getApp();
const { PALETTES, PALETTE_LIST } = require('../../engine/palettes');
const {
  CENTRE_MODES, FIGURE_CATEGORIES, FIGURE_META, FIGURE_LIST,
  getFigure, BANDS, STORIES, BLESSINGS
} = require('../../engine/motifs');
const {
  composeSingleMotif, weavePanel,
  generateWif, generateSvg, generateChart, generateJson, generateLatex
} = require('../../engine/pinzi');
const { renderCloth, renderDraft, renderWallpaper, renderPostcard } = require('../../engine/renderer');

const CORE_PALETTE_IDS = ['hainan_indigo', 'hainan_ochre', 'hainan_forest', 'hainan_festival', 'madder', 'porcelain'];
const EXPORT_BG_LIST = [
  { id: 'bamboo',   nameZh: '竹席', nameEn: 'Bamboo',   preview: '#DCD1BE' },
  { id: 'paper',    nameZh: '宣纸', nameEn: 'Paper',    preview: '#F7F3EC' },
  { id: 'cloth',    nameZh: '锦底', nameEn: 'Cloth',    preview: '#164A6C' },
  { id: 'charcoal', nameZh: '玄墨', nameEn: 'Charcoal', preview: '#1E2430' },
  { id: 'white',    nameZh: '素白', nameEn: 'White',    preview: '#FFFFFF' }
];
const MIX_PRESETS = [
  ['coconut', 'hill', 'coconut', 'deer', 'frog'],
  ['human', 'frog', 'deer', 'human', 'peacock'],
  ['peacock', 'deer', 'turtle', 'frog', 'bird'],
  ['trex', 'triceratops', 'stegosaurus', 'raptor', 'brachiosaurus'],
  ['sunflower', 'metalens', 'zoneplate', 'phc', 'prism']
];

Page({
  data: {
    zh: true,
    navTop: 48,
    navHeight: 32,
    navRightPad: 100,
    isLandscape: false,
    isRotated: false,
    design: {},
    viewMode: 'face',
    zoomLevel: 'full',
    draftMode: 'pinzi',
    activeSheet: '',
    sheetTitle: '',
    activeGroundHex: '#2C5A80',
    activeThreadHex: '#E8DFB8',
    stories: [],
    centreModes: CENTRE_MODES,
    centreLabel: '纹样列',
    centreDesc: '',
    activeSlot: -1, // -1 = All slots, 0..n-1 = specific middle-pane cell
    slotItems: [],
    activeSlotFigure: 'coconut',
    categories: FIGURE_CATEGORIES,
    activeCategory: 'heritage',
    visibleFigures: FIGURE_CATEGORIES[0].figures,
    displayedPalettes: [],
    showAllPalettes: false,
    bands: BANDS,
    blessings: BLESSINGS,
    exportKind: 'postcard',
    exportBg: 'paper',
    exportBgList: EXPORT_BG_LIST,
    blessingId: 'coconut',
    customTitle: '椰风海韵',
    customSubtitle: '海南黎锦 · 踞腰织机品字斜格',
    stampName: 'HT Abbas',
    hasCustomMotif: false,
    customMotifName: '我的纹样',
    formatLabel: '标准锦片',
    sepLabel: '菱形',
    threadSliderVal: 10,
    threadSizeText: '0.10 cm',
    resolutionText: '104×64 针',
    screening: { sheds: 0, longest: 5, colours: 3 }
  },

  canvasNode: null,
  canvasCtx: null,
  canvasDpr: 2,
  canvasW: 375,
  canvasH: 760,
  panX: 0,
  panY: 0,
  userScale: 1.0,
  lastTouch: null,
  pinchStartDist: 0,
  pinchStartScale: 1.0,
  lastTapTime: 0,
  manualRotate: null, // null = auto (rotate tall cloths in landscape), true/false = user override
  animTimer: null,
  rafPending: false,
  mixIdx: 0,

  onLoad(query) {
    if (query && Object.keys(query).length > 0) {
      app.applyQuery(query);
    }
    const enrichedStories = STORIES.map((s) => {
      const p = PALETTES[s.config.palette] || PALETTES.cobalt;
      return { ...s, swatchBg: p.ground, swatchFg: p.threads[0] };
    });
    const nav = app.computeNavMetrics();
    this.setData({
      ...nav,
      stories: enrichedStories
    });
  },

  onShow() {
    const nav = app.computeNavMetrics();
    this.setData(nav);
    this.syncState();
    this.initAndDraw();
  },

  /**
   * Handle portrait <-> landscape rotation and iPad/foldable window resizing cleanly.
   */
  onResize(res) {
    const nav = app.computeNavMetrics(res);
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    this.manualRotate = null; // return to smart auto-orientation on every device rotation
    this.setData({ ...nav, isRotated: false }, () => {
      // Wait one layout tick for WeChat to apply the new canvas viewport dimensions
      setTimeout(() => {
        this.resizeAndRedraw();
        if (this.data.activeSheet === 'export') {
          this.drawExportThumb();
        }
      }, 80);
    });
  },

  resizeAndRedraw() {
    const q = wx.createSelectorQuery().in(this);
    q.select('#studioCanvas').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node || res[0].width <= 0 || res[0].height <= 0) return;
      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      const dpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio) || 2;
      canvas.width = Math.round(res[0].width * dpr);
      canvas.height = Math.round(res[0].height * dpr);
      this.canvasNode = canvas;
      this.canvasCtx = ctx;
      this.canvasDpr = dpr;
      this.canvasW = res[0].width;
      this.canvasH = res[0].height;
      this.redraw(1);
    });
  },

  onHide() {
    this.stopAnim();
  },

  getMotifShortName(figId, zh) {
    if (figId === 'custom') {
      const cm = app.globalData.customMotif;
      return cm ? (zh ? (cm.nameZh || '自定') : (cm.nameEn || 'Custom')) : (zh ? '自定' : 'Custom');
    }
    const meta = FIGURE_META[figId];
    return meta ? (zh ? meta.nameZh : meta.nameEn) : figId;
  },

  syncState() {
    const zh = app.globalData.lang === 'zh';
    const d = app.globalData.design;
    const seq = app.ensureFigureSequence(d);
    const pal = PALETTES[d.palette] || PALETTES.cobalt;
    const cm = app.globalData.customMotif;
    const spec = app.getThreadSpec(d.threadSize, d.format);

    let activeSlot = this.data.activeSlot;
    if (activeSlot >= seq.length) activeSlot = -1;
    const activeSlotFigure = activeSlot >= 0 ? seq[activeSlot] : seq[0];

    let catId = this.data.activeCategory;
    if (activeSlotFigure && activeSlotFigure !== 'custom' && FIGURE_META[activeSlotFigure]) {
      catId = FIGURE_META[activeSlotFigure].category;
    }
    const catObj = FIGURE_CATEGORIES.find((c) => c.id === catId) || FIGURE_CATEGORIES[0];
    const displayedPalettes = this.data.showAllPalettes
      ? PALETTE_LIST
      : PALETTE_LIST.filter((p) => p.id === 'photo' || CORE_PALETTE_IDS.indexOf(p.id) >= 0);

    const cmObj = CENTRE_MODES.find((m) => m.id === d.centreMode) || CENTRE_MODES[0];
    const sepMapZh = { diamonds: '菱形', stripes: '经条', none: '无' };
    const sepMapEn = { diamonds: 'Diamonds', stripes: 'Stripes', none: 'None' };
    const sep = d.separator || 'diamonds';

    this.setData({
      zh,
      design: { ...d, figureSequence: seq.slice() },
      activeGroundHex: pal.ground,
      activeThreadHex: pal.threads[0],
      centreLabel: zh ? cmObj.nameZh : cmObj.nameEn,
      centreDesc: zh ? cmObj.descZh : cmObj.descEn,
      activeSlot,
      activeSlotFigure,
      slotItems: seq.map((fid) => ({ id: fid, label: this.getMotifShortName(fid, zh) })),
      activeCategory: catObj.id,
      visibleFigures: catObj.figures,
      displayedPalettes,
      hasCustomMotif: !!cm,
      customMotifName: cm ? (zh ? (cm.nameZh || '我的纹样') : (cm.nameEn || 'My Motif')) : '',
      formatLabel: zh ? spec.formatZh : spec.formatEn,
      sepLabel: zh ? sepMapZh[sep] : sepMapEn[sep],
      threadSliderVal: Math.round(spec.threadSize * 100),
      threadSizeText: `${spec.threadSize.toFixed(2)} cm`,
      resolutionText: zh ? `${spec.nc}×${spec.nr} 针` : `${spec.nc}×${spec.nr} st`
    });
  },

  initAndDraw(revealRatio = 1) {
    if (this.canvasNode && this.canvasCtx) {
      this.redraw(revealRatio);
      return;
    }
    const q = wx.createSelectorQuery().in(this);
    q.select('#studioCanvas').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) return;
      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      const dpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio) || 2;
      canvas.width = Math.round(res[0].width * dpr);
      canvas.height = Math.round(res[0].height * dpr);
      this.canvasNode = canvas;
      this.canvasCtx = ctx;
      this.canvasDpr = dpr;
      this.canvasW = res[0].width;
      this.canvasH = res[0].height;
      this.redraw(revealRatio);
    });
  },

  redraw(revealRatio = 1) {
    if (!this.canvasNode || !this.canvasCtx) {
      this.initAndDraw(revealRatio);
      return;
    }
    if (this.rafPending && revealRatio >= 1) return;
    this.rafPending = true;

    const drawNow = () => {
      this.rafPending = false;
      try {
        const ctx = this.canvasCtx;
        const dpr = this.canvasDpr || 2;
        const w = this.canvasW;
        const h = this.canvasH;
        const { viewMode, zoomLevel, draftMode } = this.data;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        if (viewMode === 'draft') {
          const d = app.globalData.design;
          const activeFig = (d.figureSequence && d.figureSequence[0]) || d.figure || 'coconut';
          if (d.centreMode === 'figures') {
            const motif = (activeFig === 'custom' && app.globalData.customMotif)
              ? app.globalData.customMotif
              : getFigure(activeFig);
            const tile = composeSingleMotif(motif, d.palette, {
              lattice: draftMode === 'square' ? 'square' : 'pinzi',
              skewTest: draftMode === 'skewed',
              pad: 2,
              seed: d.seed
            });
            const wovenTile = weavePanel(tile, { maxFloat: 5, tiePattern: 'twill' });
            renderDraft(ctx, wovenTile, w, h, {
              draftMode,
              guides: 8,
              highlightPinzi: draftMode === 'pinzi'
            });
            this.setData({ screening: wovenTile.screening });
          } else {
            // For non-motif middle-pane fields, show full cloth draft!
            const wovenField = app.buildCurrentWoven({
              lattice: draftMode === 'square' ? 'square' : 'pinzi',
              skewTest: draftMode === 'skewed'
            });
            renderDraft(ctx, wovenField, w, h, {
              draftMode,
              guides: 8,
              highlightPinzi: false
            });
            this.setData({ screening: wovenField.screening });
          }
          return;
        }

        const woven = app.buildCurrentWoven();
        const isLand = w > h;
        const fDir = woven.fringeDir || woven.panel.fringeDir || 'vertical';
        const fSpan = fDir === 'none' ? 0 : (fDir === 'horizontal' ? Math.max(5.5, woven.panel.nc * 0.072) : Math.max(5.5, woven.panel.nr * 0.068));
        const spanW = (woven.panel.nc + (fDir === 'horizontal' ? fSpan * 2 : 0)) * (woven.warpAspect || 0.8);
        const spanH = woven.panel.nr + (fDir === 'vertical' ? fSpan * 2 : 0);
        const autoRot = isLand && (spanH > spanW);
        const rotate90 = this.manualRotate !== null ? this.manualRotate : autoRot;

        renderCloth(ctx, woven, w, h, {
          mode: viewMode,
          zoomLevel,
          rotate90,
          userScale: this.userScale,
          fringe: zoomLevel === 'full' && this.userScale <= 1.25,
          revealRatio,
          panX: this.panX,
          panY: this.panY
        });
        if (this.data.isRotated !== rotate90) {
          this.setData({ screening: woven.screening, isRotated: rotate90 });
        } else {
          this.setData({ screening: woven.screening });
        }
      } catch (err) {
        console.error('[librocade] redraw error:', err);
      }
    };

    if (this.canvasNode.requestAnimationFrame) {
      this.canvasNode.requestAnimationFrame(drawNow);
    } else {
      drawNow();
    }
  },

  // -------------------- NAVIGATION & SHEETS --------------------

  onToggleLang() {
    app.haptic();
    const newLang = app.toggleLang();
    const zh = newLang === 'zh';
    const patch = {};
    if (this.data.blessingId) {
      const b = BLESSINGS.find((x) => x.id === this.data.blessingId);
      if (b) patch.customTitle = zh ? b.zh : b.en;
    }
    if (this.data.customSubtitle === '海南黎锦 · 踞腰织机品字斜格' || this.data.customSubtitle === 'Hainan Li Brocade · Pinzi') {
      patch.customSubtitle = zh ? '海南黎锦 · 踞腰织机品字斜格' : 'Hainan Li Brocade · Pinzi';
    }
    if (Object.keys(patch).length > 0) this.setData(patch);
    this.syncState();
    if (this.data.activeSheet) {
      this.setData({ sheetTitle: this.getSheetTitle(this.data.activeSheet) });
      if (this.data.activeSheet === 'export') setTimeout(() => this.drawExportThumb(), 50);
    }
  },

  getSheetTitle(key) {
    const zh = app.globalData.lang === 'zh';
    const map = {
      style:  zh ? '精选风格 · 一键套用' : 'Curated Styles',
      motif:  zh ? '中心织面 · 纹样与满地锦纹' : 'Middle Pane · Motifs & Fields',
      yarn:   zh ? '纱线配色' : 'Yarn Palettes',
      craft:  zh ? '幅面、粗细与工艺' : 'Format, Gauge & Craft',
      export: zh ? '导出与分享（6 格式）' : 'Export Suite (6 Formats)'
    };
    return map[key] || '';
  },

  onOpenSheet(e) {
    app.haptic();
    const key = e.currentTarget.dataset.sheet;
    this.setData({ activeSheet: key, sheetTitle: this.getSheetTitle(key) });
  },

  onOpenExport() {
    app.haptic();
    this.setData({ activeSheet: 'export', sheetTitle: this.getSheetTitle('export') }, () => {
      setTimeout(() => this.drawExportThumb(), 60);
    });
  },

  onCloseSheet() {
    this.setData({ activeSheet: '' });
  },

  onTapCanvas() {
    if (this.data.activeSheet) {
      this.onCloseSheet();
      return;
    }
    const now = Date.now();
    if (now - this.lastTapTime < 280) {
      app.haptic();
      this.panX = 0;
      this.panY = 0;
      this.userScale = 1.0;
      this.redraw(1);
    }
    this.lastTapTime = now;
  },

  // -------------------- CANVAS CONTROLS & PINCH-TO-ZOOM --------------------

  onToggleRotate() {
    app.haptic();
    const nextRot = !this.data.isRotated;
    this.manualRotate = nextRot;
    this.panX = 0;
    this.panY = 0;
    this.setData({ isRotated: nextRot, viewMode: this.data.viewMode === 'draft' ? 'face' : this.data.viewMode }, () => this.redraw(1));
  },

  onCycleZoom() {
    app.haptic();
    const order = ['hero', 'full', 'macro'];
    const next = order[(order.indexOf(this.data.zoomLevel) + 1) % order.length];
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    this.setData({ zoomLevel: next, viewMode: this.data.viewMode === 'draft' ? 'face' : this.data.viewMode }, () => this.redraw(1));
  },

  onToggleBack() {
    app.haptic();
    const next = this.data.viewMode === 'back' ? 'face' : 'back';
    this.setData({ viewMode: next }, () => this.redraw(1));
  },

  onToggleDraft() {
    app.haptic();
    const next = this.data.viewMode === 'draft' ? 'face' : 'draft';
    this.setData({ viewMode: next }, () => this.redraw(1));
  },

  onSetDraftMode(e) {
    app.haptic();
    this.setData({ draftMode: e.currentTarget.dataset.dmode }, () => this.redraw(1));
  },

  onCanvasTouchStart(e) {
    if (!e.touches) return;
    if (e.touches.length === 2) {
      const dx = e.touches[0].x - e.touches[1].x;
      const dy = e.touches[0].y - e.touches[1].y;
      this.pinchStartDist = Math.hypot(dx, dy) || 1;
      this.pinchStartScale = this.userScale;
      this.lastTouch = null;
    } else if (e.touches.length === 1) {
      this.pinchStartDist = 0;
      this.lastTouch = { x: e.touches[0].x, y: e.touches[0].y };
    }
  },

  onCanvasTouchMove(e) {
    if (this.data.viewMode === 'draft' || !e.touches) return;
    if (e.touches.length === 2 && this.pinchStartDist > 0) {
      const dx = e.touches[0].x - e.touches[1].x;
      const dy = e.touches[0].y - e.touches[1].y;
      const dist = Math.hypot(dx, dy);
      this.userScale = Math.max(0.55, Math.min(3.2, this.pinchStartScale * (dist / this.pinchStartDist)));
      this.redraw(1);
    } else if (e.touches.length === 1 && this.lastTouch) {
      const t = e.touches[0];
      this.panX = Math.max(-420, Math.min(420, this.panX + (t.x - this.lastTouch.x)));
      this.panY = Math.max(-340, Math.min(340, this.panY + (t.y - this.lastTouch.y)));
      this.lastTouch = { x: t.x, y: t.y };
      this.redraw(1);
    }
  },

  onCanvasTouchEnd() {
    this.lastTouch = null;
    this.pinchStartDist = 0;
  },

  // -------------------- MIDDLE PANE & DESIGN ACTIONS --------------------

  onSelectCentreMode(e) {
    app.haptic();
    const mode = e.currentTarget.dataset.mode;
    const d = app.globalData.design;
    // Switch from fixed multi-register heritage presets to customizable panel when choosing a middle-pane field
    if (String(d.format || '').startsWith('heritage_')) {
      d.format = 'panel';
    }
    d.centreMode = mode;
    d.ikat = mode === 'ikat';
    this.syncState();
    this.redraw(1);
  },

  onSelectSlot(e) {
    app.haptic();
    const slot = Number(e.currentTarget.dataset.slot);
    this.setData({ activeSlot: slot }, () => this.syncState());
  },

  onMixMotifs() {
    app.haptic('medium');
    const d = app.globalData.design;
    const preset = MIX_PRESETS[this.mixIdx % MIX_PRESETS.length];
    this.mixIdx++;
    const spec = app.getThreadSpec(d.threadSize, d.format);
    d.centreMode = 'figures';
    d.ikat = false;
    d.figureSequence = Array.from({ length: spec.cells }, (_, i) => preset[i % preset.length]);
    d.figure = d.figureSequence[0];
    this.syncState();
    this.redraw(1);
  },

  onSelectFieldDensity(e) {
    app.haptic();
    app.globalData.design.fieldDensity = e.currentTarget.dataset.fd;
    this.syncState();
    this.redraw(1);
  },

  onNewSeed() {
    app.haptic();
    app.globalData.design.seed = Math.floor(Math.random() * 999) + 1;
    this.syncState();
    this.redraw(1);
  },

  onSurprise() {
    app.haptic('medium');
    this.stopAnim();
    const d = app.globalData.design;
    d.seed = Math.floor(Math.random() * 999) + 1;
    d.palette = PALETTE_LIST[Math.floor(Math.random() * PALETTE_LIST.length)].id;
    d.band = BANDS[Math.floor(Math.random() * BANDS.length)].id;
    if (d.centreMode === 'figures' && d.figure !== 'custom') {
      const fA = FIGURE_LIST[Math.floor(Math.random() * FIGURE_LIST.length)].id;
      const fB = FIGURE_LIST[Math.floor(Math.random() * FIGURE_LIST.length)].id;
      const spec = app.getThreadSpec(d.threadSize, d.format);
      d.figureSequence = Array.from({ length: spec.cells }, (_, i) => (i === 1 || i === spec.cells - 2) ? fB : fA);
      d.figure = fA;
    }
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    this.syncState();
    this.redraw(1);
  },

  onTapStory(e) {
    app.haptic();
    const found = STORIES.find((s) => s.id === e.currentTarget.dataset.id);
    if (!found) return;
    const cfg = found.config;
    const seq = cfg.figureSequence ? cfg.figureSequence.slice() : [cfg.figure || 'coconut', cfg.figure || 'coconut', cfg.figure || 'coconut'];
    app.globalData.design = {
      ...app.globalData.design,
      format: 'panel',
      centreMode: cfg.ikat ? 'ikat' : 'figures',
      paneSeeds: false,
      separator: 'diamonds',
      threadSize: 0.10,
      ...cfg,
      figureSequence: seq,
      skewTest: false
    };
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    this.setData({ viewMode: 'face', activeSheet: '', activeSlot: -1 });
    this.syncState();
    this.redraw(1);
  },

  onSelectCategory(e) {
    app.haptic();
    const cat = FIGURE_CATEGORIES.find((c) => c.id === e.currentTarget.dataset.id) || FIGURE_CATEGORIES[0];
    this.setData({ activeCategory: cat.id, visibleFigures: cat.figures });
  },

  onSelectFigure(e) {
    app.haptic();
    const fid = e.currentTarget.dataset.id;
    const d = app.globalData.design;
    // If currently on all-over meander diamond, switch cleanly to editable standard panel so user sees their chosen motif
    if (d.format === 'heritage_diamond' || d.format === 'allover') {
      d.format = 'panel';
    }
    const seq = app.ensureFigureSequence(d);
    d.centreMode = 'figures';
    d.ikat = false;
    if (this.data.activeSlot >= 0 && this.data.activeSlot < seq.length) {
      seq[this.data.activeSlot] = fid;
    } else {
      for (let i = 0; i < seq.length; i++) seq[i] = fid;
    }
    d.figureSequence = seq;
    d.figure = seq[0];
    this.syncState();
    this.redraw(1);
  },

  onSelectPalette(e) {
    app.haptic();
    app.globalData.design.palette = e.currentTarget.dataset.id;
    this.syncState();
    this.redraw(1);
  },

  onToggleAllPalettes() {
    app.haptic();
    this.setData({ showAllPalettes: !this.data.showAllPalettes }, () => this.syncState());
  },

  onSelectFormat(e) {
    app.haptic();
    const fmt = e.currentTarget.dataset.fmt;
    const d = app.globalData.design;
    d.format = fmt;
    if (fmt === 'heritage_indigo') d.palette = 'hainan_indigo';
    else if (fmt === 'heritage_diamond') d.palette = 'hainan_ochre';
    else if (fmt === 'heritage_loom') d.palette = 'hainan_forest';
    else if (fmt === 'heritage_skirt') d.palette = 'hainan_festival';
    else if (fmt === 'allover' && d.centreMode === 'figures') {
      d.centreMode = 'diamonds';
      d.ikat = false;
    }
    app.ensureFigureSequence(d);
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    this.syncState();
    this.redraw(1);
  },

  onSelectFringeDir(e) {
    app.haptic();
    app.globalData.design.fringeDir = e.currentTarget.dataset.fdir;
    this.syncState();
    this.redraw(1);
  },

  onSelectBand(e) {
    app.haptic();
    app.globalData.design.band = e.currentTarget.dataset.id;
    this.syncState();
    this.redraw(1);
  },

  applyThreadGauge(valInt, withHaptic = true) {
    if (withHaptic) app.haptic();
    const ts = Math.max(0.06, Math.min(0.16, Number(valInt) / 100));
    app.globalData.design.threadSize = Math.round(ts * 100) / 100;
    this.syncState();
    this.redraw(1);
  },

  onThreadSliderChanging(e) {
    this.applyThreadGauge(e.detail.value, false);
  },

  onThreadSliderChange(e) {
    this.applyThreadGauge(e.detail.value, true);
  },

  onPickThreadPreset(e) {
    this.applyThreadGauge(e.currentTarget.dataset.ts, true);
  },

  onToggleOption(e) {
    app.haptic();
    const key = e.currentTarget.dataset.key;
    const d = app.globalData.design;
    if (key === 'lattice') d.lattice = d.lattice === 'pinzi' ? 'square' : 'pinzi';
    else d[key] = !d[key];
    this.syncState();
    this.redraw(1);
  },

  onCycleSeparator() {
    app.haptic();
    const order = ['diamonds', 'stripes', 'none'];
    const cur = app.globalData.design.separator || 'diamonds';
    app.globalData.design.separator = order[(order.indexOf(cur) + 1) % order.length];
    this.syncState();
    this.redraw(1);
  },

  stopAnim() {
    if (this.animTimer) { clearInterval(this.animTimer); this.animTimer = null; }
  },

  onWeaveAnimate() {
    app.haptic();
    this.stopAnim();
    this.setData({ activeSheet: '', viewMode: 'face' });
    let step = 0;
    const total = 26;
    this.animTimer = setInterval(() => {
      step++;
      this.redraw(step / total);
      if (step >= total) this.stopAnim();
    }, 30);
  },

  onGoCreate() {
    app.haptic();
    this.setData({ activeSheet: '' });
    wx.navigateTo({ url: '/pages/create/index' });
  },

  // -------------------- EXPORT SUITE --------------------

  onSetExportKind(e) {
    app.haptic();
    const kind = e.currentTarget.dataset.kind;
    this.setData({ exportKind: kind }, () => this.drawExportThumb());
  },

  onSelectExportBg(e) {
    app.haptic();
    this.setData({ exportBg: e.currentTarget.dataset.bg }, () => this.drawExportThumb());
  },

  onSelectBlessing(e) {
    app.haptic();
    const bid = e.currentTarget.dataset.id;
    const b = BLESSINGS.find((x) => x.id === bid) || BLESSINGS[0];
    this.setData({
      blessingId: bid,
      customTitle: this.data.zh ? b.zh : b.en
    }, () => this.drawExportThumb());
  },

  onPostcardTitleInput(e) {
    this.setData({
      blessingId: '',
      customTitle: e.detail.value
    });
    this.scheduleExportThumb();
  },

  onPostcardSubtitleInput(e) {
    this.setData({ customSubtitle: e.detail.value });
    this.scheduleExportThumb();
  },

  onStampNameInput(e) {
    this.setData({ stampName: e.detail.value });
    this.scheduleExportThumb();
  },

  onClearPostcardText() {
    app.haptic();
    this.setData({
      blessingId: '',
      customTitle: '',
      customSubtitle: ''
    }, () => this.drawExportThumb());
  },

  scheduleExportThumb() {
    if (this.exportThumbTimer) clearTimeout(this.exportThumbTimer);
    this.exportThumbTimer = setTimeout(() => this.drawExportThumb(), 120);
  },

  renderExportToCtx(ctx, w, h) {
    const woven = app.buildCurrentWoven();
    const pal = PALETTES[app.globalData.design.palette] || PALETTES.hainan_indigo || PALETTES.cobalt;
    const clothGroundHex = pal.paneGround || pal.ground;
    const kind = this.data.exportKind;
    const bgStyle = this.data.exportBg || 'paper';

    if (kind === 'wallpaper') {
      renderWallpaper(ctx, woven, w, h, clothGroundHex, bgStyle);
    } else if (kind === 'draft') {
      renderDraft(ctx, woven, w, h, {
        draftMode: app.globalData.design.lattice === 'pinzi' ? 'pinzi' : 'square',
        guides: 8,
        highlightPinzi: false
      });
    } else {
      renderPostcard(ctx, woven, w, h, this.data.customTitle, this.data.customSubtitle, bgStyle, clothGroundHex, this.data.stampName);
    }
  },

  drawExportThumb() {
    const q = wx.createSelectorQuery().in(this);
    q.select('#exportThumbCanvas').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) return;
      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      const dpr = this.canvasDpr || 2;
      canvas.width = Math.round(res[0].width * dpr);
      canvas.height = Math.round(res[0].height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.renderExportToCtx(ctx, res[0].width, res[0].height);
    });
  },

  onSaveToAlbum() {
    const kind = this.data.exportKind;
    const outW = kind === 'wallpaper' ? 1080 : 1200;
    const outH = kind === 'wallpaper' ? 2340 : (kind === 'draft' ? 960 : 1500);

    wx.showLoading({ title: this.data.zh ? '正在织造高清图...' : 'Rendering HD...' });
    const q = wx.createSelectorQuery().in(this);
    q.select('#hdExportCanvas').fields({ node: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) { wx.hideLoading(); return; }
      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      canvas.width = outW;
      canvas.height = outH;
      this.renderExportToCtx(ctx, outW, outH);

      wx.canvasToTempFilePath({
        canvas, x: 0, y: 0, width: outW, height: outH, destWidth: outW, destHeight: outH, fileType: 'png',
        success: (tmp) => {
          wx.saveImageToPhotosAlbum({
            filePath: tmp.tempFilePath,
            success: () => { wx.hideLoading(); wx.showToast({ title: this.data.zh ? '已保存到相册' : 'Saved', icon: 'success' }); },
            fail: (err) => {
              wx.hideLoading();
              if (err && err.errMsg && err.errMsg.indexOf('auth deny') >= 0) {
                wx.showModal({
                  title: this.data.zh ? '需要相册权限' : 'Permission Needed',
                  content: this.data.zh ? '请在设置中允许保存到相册' : 'Allow album access in Settings.',
                  success: (m) => { if (m.confirm) wx.openSetting(); }
                });
              }
            }
          });
        },
        fail: () => { wx.hideLoading(); wx.showToast({ title: this.data.zh ? '导出失败' : 'Failed', icon: 'none' }); }
      });
    });
  },

  onExportFile(e) {
    app.haptic();
    const fmt = e.currentTarget.dataset.fmt;
    try {
      const woven = app.buildCurrentWoven();
      let content = '';
      let fileName = `librocade-pinzi.${fmt}`;
      if (fmt === 'wif') content = generateWif(woven, 'Li Brocade Pinzi Draft');
      else if (fmt === 'svg') content = generateSvg(woven, 'Li Brocade Pinzi Cloth');
      else if (fmt === 'txt') content = generateChart(woven, 'txt');
      else if (fmt === 'csv') content = generateChart(woven, 'csv');
      else if (fmt === 'json') content = generateJson(woven, 'Li Brocade Pinzi Cloth');
      else return;

      const fs = wx.getFileSystemManager();
      const filePath = `${wx.env.USER_DATA_PATH}/${fileName}`;
      fs.writeFileSync(filePath, content, 'utf8');

      wx.shareFileMessage({
        filePath,
        fileName,
        fail: () => {
          wx.setClipboardData({
            data: content.slice(0, 6000),
            success: () => wx.showToast({ title: this.data.zh ? `${fmt.toUpperCase()} 已复制` : `${fmt.toUpperCase()} copied`, icon: 'none' })
          });
        }
      });
    } catch (err) {
      console.error('[librocade] export file error:', err);
      wx.showToast({ title: this.data.zh ? '导出失败' : 'Export failed', icon: 'none' });
    }
  },

  onCopyLatex() {
    app.haptic();
    const code = generateLatex(app.globalData.design, app.globalData.customMotif);
    wx.setClipboardData({
      data: code,
      success: () => wx.showToast({ title: this.data.zh ? 'LaTeX 已复制' : 'LaTeX copied', icon: 'success' })
    });
  },

  onShareAppMessage() {
    return {
      title: '来看看我刚织好的海南黎锦！',
      path: `/pages/studio/index?${app.getShareQuery()}`
    };
  }
});
