// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
const app = getApp();
const { PALETTES, PALETTE_LIST, DIALECT_COLORWAYS, applyYarnSlotOrder, getPaletteBrushHexes } = require('../../engine/palettes');
const { FIBER_PROFILE_LIST } = require('../../engine/fibers');
const {
  CENTRE_MODES, FIGURE_CATEGORIES, FIGURE_META, FIGURE_LIST,
  MOTIF_TAXONOMY, getTaxonomyFigures, getMotifTaxonomy,
  getFigure, getMotifCulture, BANDS, STORIES, BLESSINGS, SUBTITLE_PRESETS
} = require('../../engine/motifs');
const {
  WARP_STRIPE_PRESETS, WARP_JACQUARD_PRESETS,
  composeSingleMotif, weavePanel, scanLongFloats, extractPatternRodPlan, countRow,
  generateWif, generateSvg, generateChart, generateJson, generateLatex
} = require('../../engine/pinzi');
const {
  generatePdf, generateWeavingBookletPdf, generateBlankPaperPdf,
  generateVectorChartSvg, generateBmp, generateTiff1Bit,
  generateDst, generateExp, generatePes, generateJef, generateVp3,
  generateEp, generateWea, generateS01, generateDat
} = require('../../engine/exporters');
const { buildRowCrossSection, renderCrossSection } = require('../../engine/cross-section');
const {
  renderCloth, renderDraft, renderDraftCompare,
  renderWallpaper, renderPostcard, renderShareCard
} = require('../../engine/renderer');
const { MOCKUP_SCENES, renderProductMockup } = require('../../engine/mockup');
const { encodeRemixCode, decodeRemixCode } = require('../../engine/remix-qr');
const { renderMotifThumb, renderColorwayThumb, renderClothThumb } = require('../../engine/thumb');
const { makeVariations, variationKey, variationOf, sameVariation } = require('../../engine/variations');
const storage = require('../../engine/storage');
const terms = require('../../engine/terms');
const guide = require('../../engine/guide');
const auth = require('../../engine/auth');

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
const MAX_UNDO = 15;

function formatTodaySubtitle(zh) {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return zh ? `${y}.${m}.${d} · 手织纪念` : `${y}.${m}.${d} · Woven Keepsake`;
}

function resolveSubtitlePreset(presetId, zh) {
  const p = SUBTITLE_PRESETS.find((x) => x.id === presetId) || SUBTITLE_PRESETS[0];
  if (p.empty) return '';
  if (p.dynamicDate) return formatTodaySubtitle(zh);
  return zh ? p.zh : p.en;
}

function classifyScreening(screening, technique, zh) {
  if (technique === 'embroidery') {
    return {
      level: 'good',
      label: zh ? '双面绣 · 正反同纹' : 'Double-Face · Identical Back'
    };
  }
  if (technique === 'warp_jacquard') {
    return {
      level: 'good',
      label: zh ? '经线提花 · 上下双层经锁色（田字格）' : 'Warp Pick-Up · Dual-Layer Locked'
    };
  }
  if (technique === 'ikat') {
    return {
      level: 'good',
      label: zh ? '经纱扎染 · 平纹织造' : 'Warp Ikat · Plain Weave'
    };
  }
  const s = screening || { sheds: 0, longest: 3, colours: 2 };
  if (s.colours <= 3 && s.sheds <= 36 && s.longest <= 4) {
    return { level: 'good', label: zh ? '✓ 适合手工踞腰织造' : '✓ Hand-Loom Friendly' };
  }
  if (s.colours <= 4 && s.sheds <= 72) {
    return { level: 'moderate', label: zh ? '● 中等复杂花本' : '● Moderate Pattern Rods' };
  }
  return { level: 'complex', label: zh ? '▲ 高复杂度花本' : '▲ Complex Multi-Rod Cloth' };
}

// The active row as it is counted, from the left: how many bricks of which yarn.
function draftRowRuns(woven, rowIdx) {
  return countRow(woven, rowIdx).map((run, i) => ({ i, count: run.count, hex: run.hex }));
}

function computeDraftRowSummary(woven, rowIdx, zh) {
  if (!woven || !woven.panel) return '';
  const { panel, rodOfRow } = woven;
  const { nc, nr, grid, isGround } = panel;
  const r = Math.max(0, Math.min(nr - 1, rowIdx));
  let lifts = 0;
  const colors = new Set();
  for (let c = 0; c < nc; c++) {
    const ci = grid[c * nr + r];
    if (ci > 0 && !isGround[ci]) {
      lifts++;
      colors.add(ci);
    }
  }
  const rod = rodOfRow[r] || 0;
  if (lifts === 0) {
    return zh ? '平纹地纬（无需挑花）' : 'Plain ground pick (no lifts)';
  }
  return zh
    ? `挑花杆 #${rod} · 挑起 ${lifts} 针 · ${colors.size} 色`
    : `Rod #${rod} · ${lifts} lifts · ${colors.size} yarn${colors.size > 1 ? 's' : ''}`;
}

Page({
  data: {
    zh: true,
    careMode: false,
    isDevtools: false,
    canvasReady: false,
    navTop: 48,
    navHeight: 32,
    navRightPad: 100,
    isLandscape: false,
    isDesktop: false,
    isWideDesktop: false,
    isMac: false,
    isRotated: false,
    uiZen: false,
    showMoreMenu: false,
    showViewMenu: false,
    canUndo: false,
    showSharedBanner: false,
    hasPreviousDraft: false,
    design: {},
    viewMode: 'face',
    renderStyle: 'stitch', // 'stitch' (针迹) | 'dot' (点阵) | 'vector' (矢量)
    zoomLevel: 'full',
    showTutorialModal: false,
    loomGuideData: guide.getLoomGuide(true),
    showTermsModal: false,
    termsAgreedCheck: false,
    termsData: terms.TERMS_ZH,
    savedMotifUnits: [],
    draftMode: 'pinzi',
    draftStepMode: false,
    draftActiveRow: 0,
    draftTotalRows: 19,
    draftRowSummary: '',
    draftRowRuns: [],
    variations: [],
    variationsTall: false,
    draftPanelMode: '', // '' | 'rods' | 'cross'
    rodPlanUnique: 0,
    rodPlanReusePct: 0,
    rodPlanList: [],
    highlightRodId: 0,
    crossSectionStartEnd: 0,
    crossSectionRange: '#1–#20',
    floatThreshold: 0,
    floatMaxLen: 0,
    floatFlaggedCount: 0,
    activeSheet: '',
    sheetTitle: '',
    yarnTab: 'palettes',
    craftTab: 'format',
    exportTab: 'visual',
    activeGroundHex: '#2C5A80',
    activeThreadHex: '#E8DFB8',
    fiberProfiles: FIBER_PROFILE_LIST,
    activeYarnSwatches: [],
    selectedSwapSlot: -1,
    yarnSlotsPermuted: false,
    dialectVariants: [],
    warpStripePresets: WARP_STRIPE_PRESETS,
    warpJacquardPresets: WARP_JACQUARD_PRESETS,
    warpStripeItems: [],
    stripePaletteSwatches: [],
    stripePickColor: 2,
    stripePickEnds: 2,
    stripeEndOpts: [1, 2, 4, 6],
    activeStripePresetId: 'default',
    stories: [],
    recentDesigns: [],
    centreModes: CENTRE_MODES,
    centreLabel: '纹样列',
    centreDesc: '',
    techniqueLabel: '踞腰织锦',
    activeSlot: -1, // -1 = All slots, 0..n-1 = specific middle-pane cell
    slotItems: [],
    activeSlotFigure: 'coconut',
    motifCulture: getMotifCulture('deer'),
    motifTaxonomy: getMotifTaxonomy('deer'),
    categories: FIGURE_CATEGORIES,
    activeCategory: 'heritage',
    taxonomyPrimaryList: MOTIF_TAXONOMY,
    activePrimaryCat: 'traditional',
    activeSubList: MOTIF_TAXONOMY[0].subcategories,
    activeSubCat: MOTIF_TAXONOMY[0].subcategories[0].id,
    recentMotifItems: [],
    visibleFigures: [],
    displayedPalettes: [],
    totalPaletteCount: PALETTE_LIST.length,
    showAllPalettes: false,
    bands: BANDS,
    blessings: BLESSINGS,
    subtitlePresets: SUBTITLE_PRESETS,
    exportKind: 'postcard',
    exportImgFormat: 'png',
    mockupScene: 'frame',
    mockupScenes: MOCKUP_SCENES,
    showRemixQr: false,
    exportBg: 'paper',
    exportBgList: EXPORT_BG_LIST,
    blessingId: 'coconut',
    subtitlePresetId: 'pinzi',
    customTitle: '椰风海韵',
    customSubtitle: '海南黎锦 · 踞腰织机品字斜格',
    sealText: '',
    showSealInput: false,
    showCustomTextInput: false,
    savingPng: false,
    sharingImg: false,
    hasCustomMotif: false,
    customMotifName: '我的纹样',
    customMotifThumb: '',
    formatLabel: '标准锦片',
    sepLabel: '菱形',
    threadSliderVal: 10,
    threadSizeText: '0.10 cm',
    resolutionText: '104×64 针',
    screening: { sheds: 0, longest: 5, colours: 3 },
    screeningLevel: 'good',
    screeningLevelLabel: '✓ 适合手工踞腰织造'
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
  pinchMidX: 0,
  pinchMidY: 0,
  pinchStartPanX: 0,
  pinchStartPanY: 0,
  isInteracting: false,
  interactEndTimer: null,
  gestureCacheCanvas: null,
  gestureCacheCtx: null,
  gestureSnapshot: null,
  lastBaseCenterY: 380,
  lastTapTime: 0,
  manualRotate: null,
  animTimer: null,
  rafPending: false,
  lastWoven: null,
  lastDraftWoven: null,
  lastDraftLayout: null,
  cellRects: [],
  mixIdx: 0,
  undoStack: [],
  shareImageUrl: '',
  shareImageKey: '',
  shareRenderTimer: null,
  sliderRedrawTimer: null,
  exportThumbTimer: null,
  _lastThumbKey: '',
  _lastPaletteKey: '',
  _lastDialectKey: '',

  onLoad(query) {
    if (wx.showShareMenu) {
      wx.showShareMenu({
        withShareTicket: true,
        menus: ['shareAppMessage', 'shareTimeline']
      });
    }

    if (query && app.hasDesignQuery(query) && !app.globalData.launchedFromShare) {
      app.globalData.previousDraft = {
        design: { ...app.globalData.design, figureSequence: (app.globalData.design.figureSequence || []).slice() },
        customMotif: app.globalData.customMotif
      };
      app.applyQuery(query);
      app.globalData.launchedFromShare = true;
    }

    const enrichedStories = STORIES.map((s) => {
      const p = PALETTES[s.config.palette] || PALETTES.cobalt;
      return { ...s, swatchBg: p.ground, swatchFg: p.threads[0] };
    });

    const zh = app.globalData.lang === 'zh';
    const ui = app.globalData.uiPrefs || {};
    const pc = ui.postcard || {};
    const sharedBlessing = app.globalData.sharedBlessingId || '';
    const blessingId = sharedBlessing && BLESSINGS.some((b) => b.id === sharedBlessing)
      ? sharedBlessing
      : (pc.blessingId !== undefined ? pc.blessingId : 'coconut');
    const bObj = BLESSINGS.find((x) => x.id === blessingId);
    const customTitle = sharedBlessing && bObj
      ? (bObj.empty ? '' : (zh ? bObj.zh : bObj.en))
      : (pc.customTitle !== undefined ? pc.customTitle : (bObj && !bObj.empty ? (zh ? bObj.zh : bObj.en) : ''));
    const subtitlePresetId = pc.subtitlePresetId || 'pinzi';
    const customSubtitle = pc.customSubtitle !== undefined
      ? pc.customSubtitle
      : resolveSubtitlePreset(subtitlePresetId, zh);

    const nav = app.computeNavMetrics();
    let isDevtools = false;
    try {
      const dev = wx.getDeviceInfo ? wx.getDeviceInfo() : (wx.getSystemInfoSync ? wx.getSystemInfoSync() : null);
      isDevtools = !!(dev && dev.platform === 'devtools');
    } catch (e) {}
    this.setData({
      ...nav,
      zh,
      isDevtools,
      careMode: !!app.globalData.careMode,
      stories: enrichedStories,
      viewMode: (ui.viewMode === 'draft' ? 'draft' : 'face'),
      zoomLevel: ui.zoomLevel || 'full',
      exportKind: pc.exportKind || 'postcard',
      exportBg: pc.exportBg || 'paper',
      blessingId,
      subtitlePresetId,
      customTitle,
      customSubtitle,
      sealText: typeof pc.sealText === 'string' ? pc.sealText.slice(0, 4) : '',
      mockupScene: pc.mockupScene === 'scarf' || pc.mockupScene === 'pillow' ? pc.mockupScene : 'frame',
      showRemixQr: !!pc.showRemixQr,
      showSharedBanner: !!app.globalData.launchedFromShare,
      hasPreviousDraft: !!app.globalData.previousDraft
    });

    if (typeof wx.onWindowResize === 'function') {
      this._onWinResize = (res) => {
        if (this._winResizeTimer) clearTimeout(this._winResizeTimer);
        this._winResizeTimer = setTimeout(() => {
          this._winResizeTimer = null;
          this.onResize(res);
        }, 90);
      };
      wx.onWindowResize(this._onWinResize);
    }
  },

  onShow() {
    app.syncTabBarLang();
    const nav = app.computeNavMetrics();
    const patch = { ...nav, careMode: !!app.globalData.careMode };
    if (app.globalData.pendingStudioMode) {
      patch.viewMode = app.globalData.pendingStudioMode === 'draft' ? 'draft' : 'face';
      app.globalData.pendingStudioMode = '';
      this.panX = 0;
      this.panY = 0;
      this.userScale = 1.0;
    }
    const isZh = app.globalData.lang !== 'en';
    const needTerms = !terms.hasAcceptedTerms();
    const needLoomGuide = !needTerms && !guide.hasSeenGuide('loom');
    this.setData({
      ...patch,
      showTermsModal: needTerms,
      termsData: terms.getTermsContent(isZh),
      showTutorialModal: needLoomGuide,
      loomGuideData: guide.getLoomGuide(isZh)
    }, () => {
      this.syncState();
      if (!this.data.showTermsModal && !this.data.showTutorialModal) {
        if (!this.canvasNode || (this.canvasW || 0) < 32 || (this.canvasH || 0) < 32) {
          this.resizeAndRedraw();
        } else {
          this.initAndDraw();
        }
      }
    });
  },

  onToggleTermsCheck() {
    app.haptic();
    this.setData({ termsAgreedCheck: !this.data.termsAgreedCheck });
  },

  onConfirmTerms() {
    if (!this.data.termsAgreedCheck) {
      wx.showToast({ title: this.data.zh ? '请先勾选同意使用须知' : 'Please check the box to agree', icon: 'none' });
      return;
    }
    app.haptic('medium');
    terms.acceptTerms();
    const needLoomGuide = !guide.hasSeenGuide('loom');
    if (needLoomGuide) {
      this.setData({
        showTermsModal: false,
        showTutorialModal: true,
        loomGuideData: guide.getLoomGuide(this.data.zh)
      });
    } else {
      this.setData({ showTermsModal: false }, () => {
        setTimeout(() => this.resizeAndRedraw(), 60);
      });
    }
  },

  onSwitchTermsLang() {
    app.haptic();
    app.toggleLang();
    const zh = app.globalData.lang === 'zh';
    this.setData({
      zh,
      termsData: terms.getTermsContent(zh),
      loomGuideData: guide.getLoomGuide(zh)
    });
    this.syncState();
  },

  onHide() {
    this.stopAnim();
    this.flushPersist(true);
  },

  onUnload() {
    this.stopAnim();
    if (this._onWinResize && typeof wx.offWindowResize === 'function') {
      try { wx.offWindowResize(this._onWinResize); } catch (e) {}
      this._onWinResize = null;
    }
    if (this._winResizeTimer) clearTimeout(this._winResizeTimer);
    if (this.shareRenderTimer) clearTimeout(this.shareRenderTimer);
    if (this.sliderRedrawTimer) clearTimeout(this.sliderRedrawTimer);
    if (this.exportThumbTimer) clearTimeout(this.exportThumbTimer);
    if (this._variationTimer) clearTimeout(this._variationTimer);
    if (this.interactEndTimer) clearTimeout(this.interactEndTimer);
    this.flushPersist(true);
  },

  getPostcardState() {
    return {
      exportKind: this.data.exportKind,
      exportBg: this.data.exportBg,
      blessingId: this.data.blessingId,
      subtitlePresetId: this.data.subtitlePresetId,
      customTitle: this.data.customTitle,
      customSubtitle: this.data.customSubtitle,
      sealText: this.data.sealText || '',
      mockupScene: this.data.mockupScene || 'frame',
      showRemixQr: !!this.data.showRemixQr
    };
  },

  flushPersist(recordRecent = false) {
    app.persistState({
      viewMode: this.data.viewMode,
      zoomLevel: this.data.zoomLevel,
      postcard: this.getPostcardState(),
      recordRecent
    });
  },

  queuePersist(recordRecent = false) {
    app.schedulePersist({
      viewMode: this.data.viewMode,
      zoomLevel: this.data.zoomLevel,
      postcard: this.getPostcardState(),
      recordRecent
    });
  },

  pushUndoSnapshot() {
    const d = app.globalData.design;
    const snap = {
      ...d,
      figureSequence: Array.isArray(d.figureSequence) ? d.figureSequence.slice() : [],
      yarnSlotOrder: Array.isArray(d.yarnSlotOrder) ? d.yarnSlotOrder.slice() : [0, 1, 2, 3, 4],
      warpStripeSeq: Array.isArray(d.warpStripeSeq) ? d.warpStripeSeq.map((s) => ({ ...s })) : [],
      gauge: d.gauge ? { ...d.gauge } : undefined
    };
    this.undoStack.push(snap);
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    if (!this.data.canUndo) this.setData({ canUndo: true });
  },

  onUndo() {
    if (!this.undoStack.length) return;
    app.haptic();
    const prev = this.undoStack.pop();
    app.globalData.design = prev;
    this.setData({ canUndo: this.undoStack.length > 0 });
    this.syncState();
    this.redraw(1);
    this.queuePersist();
  },

  onRestorePreviousDraft() {
    app.haptic('medium');
    if (app.restorePreviousDraft()) {
      this.panX = 0;
      this.panY = 0;
      this.userScale = 1.0;
      this.setData({ showSharedBanner: false, hasPreviousDraft: false });
      this.syncState();
      this.redraw(1);
      wx.showToast({ title: this.data.zh ? '已恢复你的草稿' : 'Draft restored', icon: 'none' });
    }
  },

  onDismissSharedBanner() {
    app.globalData.launchedFromShare = false;
    this.setData({ showSharedBanner: false });
  },

  onResize(res) {
    const nav = app.computeNavMetrics(res);
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    this.manualRotate = null;
    this.setData({ ...nav, isRotated: false }, () => {
      setTimeout(() => {
        this.resizeAndRedraw();
        if (this.data.activeSheet === 'export' && this.data.exportTab === 'visual') {
          this.drawExportThumb();
        }
      }, 80);
    });
  },

  resizeAndRedraw(retry = 0) {
    if (this.data.showTermsModal || this.data.showTutorialModal) return;
    this.gestureSnapshot = null;
    const q = wx.createSelectorQuery().in(this);
    q.select('#studioCanvas').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) return;
      if (!res[0].width || !res[0].height || res[0].width < 32 || res[0].height < 32) {
        if (retry < 6 && !this.data.showTermsModal) {
          setTimeout(() => this.resizeAndRedraw(retry + 1), 90);
        }
        return;
      }
      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      const rawDpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio) || 2;
      const dpr = Math.min(2, Math.max(1, rawDpr));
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

  getMotifShortName(figId, zh) {
    if (figId === 'custom') {
      const cm = app.globalData.customMotif;
      return cm ? (zh ? (cm.nameZh || '自定') : (cm.nameEn || 'Custom')) : (zh ? '自定' : 'Custom');
    }
    const meta = FIGURE_META[figId];
    return meta ? (zh ? meta.nameZh : meta.nameEn) : figId;
  },

  decorateFiguresWithThumbs(list, pal) {
    return (list || []).map((item) => ({
      ...item,
      thumb: renderMotifThumb(item.id, getFigure(item.id), pal, 28)
    }));
  },

  buildRecentMotifItems() {
    const ids = storage.loadRecentMotifs();
    return ids
      .map((id) => FIGURE_META[id])
      .filter(Boolean)
      .map((m) => ({ id: m.id, nameZh: m.nameZh, nameEn: m.nameEn }));
  },

  syncState(forceSheetData = false) {
    const zh = app.globalData.lang === 'zh';
    const d = app.globalData.design;
    const seq = app.ensureFigureSequence(d);
    const pal = PALETTES[d.palette] || PALETTES.cobalt;
    const cm = app.globalData.customMotif;
    const spec = app.getThreadSpec(d.threadSize, d.format, d.lattice, d.weaveDir);

    let activeSlot = this.data.activeSlot;
    if (activeSlot >= seq.length) activeSlot = -1;
    const activeSlotFigure = activeSlot >= 0 ? seq[activeSlot] : seq[0];

    const cmObj = CENTRE_MODES.find((m) => m.id === d.centreMode) || CENTRE_MODES[0];
    const sepMapZh = { diamonds: '菱形', stripes: '经条', none: '无' };
    const sepMapEn = { diamonds: 'Diamonds', stripes: 'Stripes', none: 'None' };
    const sep = d.separator || 'diamonds';

    // Lightweight core payload (< 1 KB) — avoids serializing base64 motif PNGs across the WeChat bridge on every tap!
    const patch = {
      zh,
      careMode: !!app.globalData.careMode,
      design: { ...d, figureSequence: seq.slice() },
      activeGroundHex: pal.ground,
      activeThreadHex: pal.threads[0],
      centreLabel: zh ? cmObj.nameZh : cmObj.nameEn,
      centreDesc: zh ? cmObj.descZh : cmObj.descEn,
      activeSlot,
      activeSlotFigure,
      motifCulture: getMotifCulture(activeSlotFigure),
      motifTaxonomy: getMotifTaxonomy(activeSlotFigure, cm),
      slotItems: seq.map((fid) => ({ id: fid, label: this.getMotifShortName(fid, zh) })),
      hasCustomMotif: !!cm,
      customMotifName: cm ? (zh ? (cm.nameZh || '我的纹样') : (cm.nameEn || 'My Motif')) : '',
      formatLabel: zh ? spec.formatZh : spec.formatEn,
      sepLabel: zh ? sepMapZh[sep] : sepMapEn[sep],
      threadSliderVal: Math.round(spec.threadSize * 1000),
      threadSizeText: zh ? `${spec.threadSize.toFixed(3)} 厘米 · ${spec.stitchesPerCm} 针/厘米` : `${spec.threadSize.toFixed(3)} cm · ${spec.stitchesPerCm}/cm`,
      resolutionText: zh ? `${spec.sizeText} · ${spec.nc}×${spec.nr} 针` : `${spec.sizeText} · ${spec.nc}×${spec.nr} st`,
      clothNote: this.clothNote(zh)
    };

    // Only compute & transfer motif thumbnails when Motif sheet is actually open and cache key changed
    const sheet = this.data.activeSheet;
    if (sheet === 'motif' || forceSheetData === 'motif') {
      const recentMotifItems = this.buildRecentMotifItems();
      let priId = this.data.activePrimaryCat || 'traditional';
      let subId = this.data.activeSubCat || 'traditional_animal';
      let rawFigures = [];
      let activeSubList = MOTIF_TAXONOMY[0].subcategories;

      if (priId === 'recent' && recentMotifItems.length > 0) {
        rawFigures = recentMotifItems;
        activeSubList = [];
      } else {
        if (priId === 'recent') priId = 'traditional';
        const priObj = MOTIF_TAXONOMY.find((p) => p.id === priId) || MOTIF_TAXONOMY[0];
        priId = priObj.id;
        activeSubList = priObj.subcategories;
        const subObj = activeSubList.find((s) => s.id === subId) || activeSubList[0];
        subId = subObj.id;
        rawFigures = getTaxonomyFigures(priId, subId);
      }

      patch.activePrimaryCat = priId;
      patch.activeSubCat = subId;
      patch.activeSubList = activeSubList;
      patch.recentMotifItems = recentMotifItems;
      const units = storage.loadMotifUnits();
      const thumbKey = `${priId}|${subId}|${d.palette}|${pal.ground}|${pal.threads[0]}|${cm ? cm.w + 'x' + cm.h : 0}|${recentMotifItems.length}|${units.length}`;
      if (thumbKey !== this._lastThumbKey) {
        this._lastThumbKey = thumbKey;
        patch.visibleFigures = this.decorateFiguresWithThumbs(rawFigures, pal);
        patch.customMotifThumb = cm ? renderMotifThumb('custom', cm, pal, 28) : '';
        patch.savedMotifUnits = units.map((u) => ({
          id: u.id,
          nameZh: u.nameZh || '纹样单元',
          nameEn: u.nameEn || 'Motif Unit',
          creator: u.creator || '',
          thumb: renderMotifThumb(u.id, u, pal, 28)
        }));
      }
    }

    // Only transfer palette grid, yarn slot swatches & 5-dialect thumbnails when Yarn sheet is open
    if (sheet === 'yarn' || forceSheetData === 'yarn' || !this._lastPaletteKey) {
      const palKey = `${this.data.showAllPalettes ? 'all' : 'core'}|${PALETTE_LIST.length}|${PALETTES.photo ? PALETTES.photo.ground + PALETTES.photo.threads.join('') : ''}`;
      if (palKey !== this._lastPaletteKey) {
        this._lastPaletteKey = palKey;
        patch.displayedPalettes = this.data.showAllPalettes
          ? PALETTE_LIST
          : PALETTE_LIST.filter((p) => p.id === 'photo' || CORE_PALETTE_IDS.indexOf(p.id) >= 0);
        patch.totalPaletteCount = PALETTE_LIST.length;
      }

      const rawSwatches = getPaletteBrushHexes(pal).slice(1);
      const slotOrder = Array.isArray(d.yarnSlotOrder) ? d.yarnSlotOrder : [0, 1, 2, 3, 4];
      const orderedSwatches = applyYarnSlotOrder(rawSwatches, slotOrder);
      patch.activeYarnSwatches = orderedSwatches;
      patch.yarnSlotsPermuted = slotOrder.some((v, idx) => v !== idx);

      // Stage 2 Warp-Stripe Builder state
      const stripeSwatches = [pal.ground].concat(orderedSwatches);
      const curSeq = Array.isArray(d.warpStripeSeq) ? d.warpStripeSeq : [];
      patch.stripePaletteSwatches = stripeSwatches;
      patch.warpStripeItems = curSeq.map((item) => ({
        colorIdx: item.colorIdx,
        ends: item.ends,
        hex: stripeSwatches[item.colorIdx] || pal.ground
      }));
      const matchedPreset = WARP_STRIPE_PRESETS.find((pr) =>
        pr.mode === (d.warpStripeMode || 'selvedge') &&
        JSON.stringify(pr.seq) === JSON.stringify(curSeq)
      );
      patch.activeStripePresetId = matchedPreset ? matchedPreset.id : '';

      if (sheet === 'yarn' || forceSheetData === 'yarn') {
        const dialectKey = `${d.format}|${d.centreMode}|${(d.figureSequence || []).join(',')}|${d.band}|${d.lattice}|${d.seed}|${d.threadSize}|${d.warpStripeMode}|${JSON.stringify(curSeq)}|${cm ? cm.w + 'x' + cm.h : 0}`;
        if (dialectKey !== this._lastDialectKey) {
          this._lastDialectKey = dialectKey;
          const woven = this.lastWoven || app.buildCurrentWoven();
          const panel = woven && woven.panel;
          patch.dialectVariants = DIALECT_COLORWAYS.map((dc) => {
            const palId = dc.paletteId || dc.id;
            const targetPal = PALETTES[palId] || pal;
            return {
              ...dc,
              paletteId: palId,
              nameZh: (targetPal && targetPal.nameZh) || dc.roleZh || dc.dialectZh || '',
              nameEn: (targetPal && targetPal.nameEn) || dc.roleEn || dc.dialectEn || '',
              thumb: panel ? renderColorwayThumb(panel, targetPal, 64) : ''
            };
          });
        }
      }
    }

    this.setData(patch);
    this.refreshVariations();
  },

  initAndDraw(revealRatio = 1) {
    if (this.data.showTermsModal || this.data.showTutorialModal) return;
    if (this.canvasNode && this.canvasCtx && (this.canvasW || 0) >= 32 && (this.canvasH || 0) >= 32) {
      this.redraw(revealRatio);
      return;
    }
    this.canvasNode = null;
    this.canvasCtx = null;
    const q = wx.createSelectorQuery().in(this);
    q.select('#studioCanvas').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) return;
      if (!res[0].width || !res[0].height || res[0].width < 32 || res[0].height < 32) {
        if (!this.data.showTermsModal) {
          setTimeout(() => this.initAndDraw(revealRatio), 80);
        }
        return;
      }
      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      const rawDpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio) || 2;
      const dpr = Math.min(2, Math.max(1, rawDpr));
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
        const { viewMode, zoomLevel, draftMode, draftStepMode, activeSheet, activeSlot, zh } = this.data;

        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, h);

        if (viewMode === 'draft') {
          const d = app.globalData.design;
          const activeFig = (d.figureSequence && d.figureSequence[activeSlot >= 0 ? activeSlot : 0]) || d.figure || 'coconut';

          if (draftMode === 'compare') {
            const motif = (activeFig === 'custom' && app.globalData.customMotif)
              ? app.globalData.customMotif
              : getFigure(activeFig);
            const tilePinzi = composeSingleMotif(motif, d.palette, { lattice: 'pinzi', skewTest: false, pad: 2, seed: d.seed });
            const tileSkew = composeSingleMotif(motif, d.palette, { lattice: 'pinzi', skewTest: true, pad: 2, seed: d.seed });
            const wovenP = weavePanel(tilePinzi, { maxFloat: 5, tiePattern: 'twill' });
            const wovenS = weavePanel(tileSkew, { maxFloat: 5, tiePattern: 'twill' });
            const totalRows = wovenP.panel.nr;
            const activeRow = draftStepMode ? Math.max(0, Math.min(totalRows - 1, this.data.draftActiveRow)) : -1;
            renderDraftCompare(ctx, wovenP, wovenS, w, h, { zh, activeRow });
            this.lastDraftWoven = wovenP;
            const sc = classifyScreening(wovenP.screening, d.technique, zh);
            this.setData({
              canvasReady: true,
              screening: wovenP.screening,
              screeningLevel: sc.level,
              screeningLevelLabel: sc.label,
              draftTotalRows: totalRows,
              draftActiveRow: activeRow >= 0 ? activeRow : this.data.draftActiveRow,
              draftRowSummary: activeRow >= 0 ? computeDraftRowSummary(wovenP, activeRow, zh) : '',
              draftRowRuns: activeRow >= 0 ? draftRowRuns(wovenP, activeRow) : []
            });
            return;
          }

          // Always build the EXACT full active cloth for the weaver's draft so the grid matches the front cloth 1:1!
          const wovenDraft = app.buildCurrentWoven({
            lattice: draftMode === 'square' ? 'square' : 'pinzi',
            skewTest: draftMode === 'skewed'
          });
          const isLand = w > h;
          const fDir = wovenDraft.fringeDir || wovenDraft.panel.fringeDir || 'vertical';
          const fSpan = fDir === 'none' ? 0 : (fDir === 'horizontal' ? Math.max(5.5, wovenDraft.panel.nc * 0.072) : Math.max(5.5, wovenDraft.panel.nr * 0.068));
          const spanW = (wovenDraft.panel.nc + (fDir === 'horizontal' ? fSpan * 2 : 0)) * (wovenDraft.warpAspect || 0.8);
          const spanH = wovenDraft.panel.nr + (fDir === 'vertical' ? fSpan * 2 : 0);
          const autoRot = (isLand && h < 500 && spanH > spanW * 1.15);
          const rotate90 = this.manualRotate !== null ? this.manualRotate : autoRot;

          const totalRows = wovenDraft.panel.nr;
          const draftPanelMode = this.data.draftPanelMode || '';
          const safeActiveRow = Math.max(0, Math.min(totalRows - 1, this.data.draftActiveRow));
          const activeRow = (draftStepMode || draftPanelMode === 'cross') ? safeActiveRow : -1;
          const floatThreshold = this.data.floatThreshold || 0;
          const floatReport = scanLongFloats(wovenDraft, floatThreshold > 0 ? floatThreshold : 5);
          const highlightRodId = draftPanelMode === 'rods' ? (this.data.highlightRodId || 0) : 0;
          const topInset = this.data.isDevtools ? 4 : ((this.data.navTop || 48) + (this.data.navHeight || 32) + 30);
          const baseBottom = this.data.isDevtools ? 4 : (120 + (draftStepMode ? (draftPanelMode === 'cross' ? 44 : 80) : 0));
          const subPanelExtra = this.data.isDevtools ? 0 : (draftPanelMode === 'cross' ? 136 : (draftPanelMode === 'rods' ? 92 : 0));
          const draftLayout = renderDraft(ctx, wovenDraft, w, h, {
            draftMode,
            guides: 8,
            highlightPinzi: false,
            rotate90,
            userScale: this.userScale || 1.0,
            panX: this.panX || 0,
            panY: this.panY || 0,
            topInset,
            activeRow,
            floatThreshold,
            floatReport: floatThreshold > 0 ? floatReport : null,
            showPegPlan: draftPanelMode === 'rods',
            highlightRodId,
            bottomInset: baseBottom + subPanelExtra
          });
          this.lastDraftWoven = wovenDraft;
          this.lastDraftLayout = draftLayout;
          const sc = classifyScreening(wovenDraft.screening, d.technique, zh);
          const draftPatch = {
            canvasReady: true,
            isRotated: rotate90,
            screening: wovenDraft.screening,
            screeningLevel: sc.level,
            screeningLevelLabel: sc.label,
            floatMaxLen: floatReport.maxFloat,
            floatFlaggedCount: floatThreshold > 0 ? floatReport.flaggedCount : 0,
            draftTotalRows: totalRows,
            draftActiveRow: safeActiveRow,
            draftRowSummary: activeRow >= 0 ? computeDraftRowSummary(wovenDraft, activeRow, zh) : '',
            draftRowRuns: draftStepMode && draftPanelMode !== 'cross' ? draftRowRuns(wovenDraft, activeRow) : []
          };
          if (draftPanelMode === 'rods') {
            const rodPlan = extractPatternRodPlan(wovenDraft);
            draftPatch.rodPlanUnique = rodPlan.uniqueRods;
            draftPatch.rodPlanReusePct = rodPlan.reusePct;
            draftPatch.rodPlanList = rodPlan.rods.slice(0, 60);
          }
          this.setData(draftPatch, () => {
            if (draftPanelMode === 'cross') this.drawCrossSectionStrip();
          });
          return;
        }

        const woven = app.buildCurrentWoven();
        const isLand = w > h;
        const fDir = woven.fringeDir || woven.panel.fringeDir || 'vertical';
        const fSpan = fDir === 'none' ? 0 : (fDir === 'horizontal' ? Math.max(5.5, woven.panel.nc * 0.072) : Math.max(5.5, woven.panel.nr * 0.068));
        const spanW = (woven.panel.nc + (fDir === 'horizontal' ? fSpan * 2 : 0)) * (woven.warpAspect || 0.8);
        const spanH = woven.panel.nr + (fDir === 'vertical' ? fSpan * 2 : 0);
        const autoRot = (isLand && h < 500 && spanH > spanW * 1.15);
        const rotate90 = this.manualRotate !== null ? this.manualRotate : autoRot;
        const highlightSlot = (activeSheet === 'motif' && app.globalData.design.centreMode === 'figures') ? activeSlot : -1;
        const clothPadTop = this.data.isDevtools
          ? 6
          : (this.data.uiZen ? 18 : ((this.data.navTop || 48) + (this.data.navHeight || 32) + 32));
        const clothPadBot = this.data.isDevtools
          ? 4
          : (this.data.uiZen ? 12 : (isLand ? 58 : 106));

        const layout = renderCloth(ctx, woven, w, h, {
          pixelRatio: dpr,
          mode: viewMode,
          renderStyle: this.data.renderStyle || 'stitch',
          zoomLevel,
          rotate90,
          userScale: this.userScale,
          fringe: zoomLevel === 'full' && this.userScale <= 1.25,
          scaleBar: false,
          showMacroInset: !this.data.uiZen && !this.isInteracting,
          zh,
          padTop: clothPadTop,
          padBot: clothPadBot,
          padX: isLand ? 14 : 4,
          revealRatio,
          panX: this.panX,
          panY: this.panY,
          highlightSlot,
          interactive: this.isInteracting || revealRatio < 0.999
        });
        this.cellRects = (layout && layout.cellRects) || [];
        if (layout && typeof layout.baseCenterY === 'number') {
          this.lastBaseCenterY = layout.baseCenterY;
        }
        // Cache the FULL uncropped cloth (scale=1, pan=0, transparent bg) once per design so
        // 2-finger pinch (zoom IN & OUT) and 1-finger pan run at 60 FPS with ZERO cut-off glitches!
        if (!this.isInteracting && revealRatio >= 1 && viewMode !== 'draft') {
          this.ensureFullClothCache(w, h, dpr, woven, rotate90);
        }

        const patch = {};
        if (!this.data.canvasReady) patch.canvasReady = true;
        if (this.data.isRotated !== rotate90) {
          patch.isRotated = rotate90;
        }
        if (this.lastWoven !== woven) {
          const sc = classifyScreening(woven.screening, app.globalData.design.technique, zh);
          patch.screening = woven.screening;
          patch.screeningLevel = sc.level;
          patch.screeningLevelLabel = sc.label;
        }
        if (Object.keys(patch).length > 0) this.setData(patch);

        if (this.lastWoven !== woven) {
          this.lastWoven = woven;
          this.scheduleShareCardRender();
        }
      } catch (err) {
        console.error('[librocade] redraw error:', err);
        if (!this.data.canvasReady) this.setData({ canvasReady: true });
      }
    };

    if (this.canvasNode.requestAnimationFrame) {
      this.canvasNode.requestAnimationFrame(drawNow);
    } else {
      drawNow();
    }
  },

  // -------------------- BESPOKE 5:4 WECHAT CHAT SHARE CARD PRE-RENDER --------------------

  scheduleShareCardRender() {
    if (this.shareRenderTimer) clearTimeout(this.shareRenderTimer);
    // Defer heavy PNG encoding until the user has been idle for 2.2s with no sheet open
    // so tapping controls never competes with canvasToTempFilePath on Android!
    this.shareRenderTimer = setTimeout(() => {
      this.shareRenderTimer = null;
      if (!this.data.activeSheet) {
        this.prepareShareCardImage();
      }
    }, 2200);
  },

  prepareShareCardImage() {
    const meta = app.getShareMeta({
      customTitle: this.data.customTitle,
      blessingId: this.data.blessingId
    });
    const key = `${meta.query}|${this.data.exportBg}|${meta.cardTitle}|${app.globalData.lang}`;
    if (this.shareImageUrl && this.shareImageKey === key) return;

    const q = wx.createSelectorQuery().in(this);
    q.select('#shareCardCanvas').fields({ node: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) return;
      try {
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        const outW = 600;
        const outH = 480;
        canvas.width = outW;
        canvas.height = outH;
        const woven = app.buildCurrentWoven();
        const pal = PALETTES[app.globalData.design.palette] || PALETTES.hainan_indigo || PALETTES.cobalt;
        renderShareCard(ctx, woven, outW, outH, {
          bgStyle: this.data.exportBg || 'paper',
          clothGroundHex: pal.paneGround || pal.ground,
          title: meta.cardTitle,
          subtitle: meta.cardSubtitle
        });
        wx.canvasToTempFilePath({
          canvas,
          x: 0, y: 0, width: outW, height: outH,
          destWidth: outW, destHeight: outH,
          fileType: 'png',
          success: (tmp) => {
            if (tmp && tmp.tempFilePath) {
              this.shareImageUrl = tmp.tempFilePath;
              this.shareImageKey = key;
            }
          }
        });
      } catch (e) {}
    });
  },

  // -------------------- NAVIGATION, SHEETS & TAP-ON-CLOTH SLOT PICKING --------------------

  onToggleLang() {
    app.haptic();
    const newLang = app.toggleLang();
    const zh = newLang === 'zh';
    const patch = {};
    if (this.data.blessingId) {
      const b = BLESSINGS.find((x) => x.id === this.data.blessingId);
      if (b) patch.customTitle = b.empty ? '' : (zh ? b.zh : b.en);
    }
    if (this.data.subtitlePresetId) {
      patch.customSubtitle = resolveSubtitlePreset(this.data.subtitlePresetId, zh);
    }
    if (Object.keys(patch).length > 0) this.setData(patch);
    this.syncState();
    this.redraw(1);
    this.scheduleShareCardRender();
    this.queuePersist();
    if (this.data.activeSheet) {
      this.setData({ sheetTitle: this.getSheetTitle(this.data.activeSheet) });
      if (this.data.activeSheet === 'export' && this.data.exportTab === 'visual') {
        setTimeout(() => this.drawExportThumb(), 50);
      }
    }
  },

  onToggleCareMode() {
    app.haptic('medium');
    const next = app.toggleCareMode();
    this.setData({ careMode: next });
    wx.showToast({
      title: next
        ? (this.data.zh ? '已开启大字关怀模式' : 'Care large-text mode ON')
        : (this.data.zh ? '已切回标准字号' : 'Standard text size'),
      icon: 'none'
    });
  },

  getSheetTitle(key) {
    const zh = app.globalData.lang === 'zh';
    const map = {
      style:  zh ? '精选风格 · 一键套用' : 'Curated Styles',
      motif:  zh ? '中心织面 · 纹样与满地锦纹' : 'Middle Pane · Motifs & Fields',
      yarn:   zh ? '纱线配色' : 'Yarn Palettes',
      craft:  zh ? '流派、幅面与工艺' : 'Craft, Format & Gauge',
      export: zh ? '分享卡片与导出' : 'Share & Export'
    };
    return map[key] || '';
  },

  onOpenSheet(e) {
    app.haptic();
    if (this.shareRenderTimer) { clearTimeout(this.shareRenderTimer); this.shareRenderTimer = null; }
    const key = e.currentTarget.dataset.sheet;
    const hadSheet = !!this.data.activeSheet;
    const patch = { activeSheet: key, sheetTitle: this.getSheetTitle(key), showMoreMenu: false, showViewMenu: false, uiZen: false };
    if (key === 'style') {
      patch.recentDesigns = storage.loadRecentDesigns();
    }
    this.setData(patch, () => {
      if (key === 'motif' || key === 'yarn') this.syncState(key);
      if (key === 'style') this.refreshVariations();
      if (this.data.isWideDesktop && !hadSheet) {
        setTimeout(() => this.resizeAndRedraw(), 90);
      } else if (key === 'motif') {
        this.redraw(1);
      }
    });
  },

  onOpenExport() {
    app.haptic();
    const openSheet = () => {
      const hadSheet = !!this.data.activeSheet;
      this.setData({
        activeSheet: 'export',
        exportTab: 'visual',
        sheetTitle: this.getSheetTitle('export')
      }, () => {
        if (this.data.isWideDesktop && !hadSheet) {
          setTimeout(() => this.resizeAndRedraw(), 90);
        }
        setTimeout(() => {
          this.drawExportThumb();
          this.prepareShareCardImage();
        }, 60);
      });
    };
    app.guideRegistrationIfNeeded(this.data.zh, this.data.zh ? '导出作品' : 'exporting', openSheet);
  },

  onSwitchCraftTab(e) {
    app.haptic();
    this.setData({ craftTab: e.currentTarget.dataset.tab });
  },

  onSwitchExportTab(e) {
    app.haptic();
    const tab = e.currentTarget.dataset.tab;
    this.setData({ exportTab: tab }, () => {
      if (tab === 'visual') setTimeout(() => this.drawExportThumb(), 40);
    });
  },

  onCloseSheet() {
    const wasOpen = !!this.data.activeSheet;
    this.setData({ activeSheet: '', showMoreMenu: false, showViewMenu: false }, () => {
      if ((this.data.isWideDesktop || this.data.isDevtools) && wasOpen) {
        setTimeout(() => this.resizeAndRedraw(), 60);
      } else if (wasOpen) {
        this.redraw(1);
      }
    });
  },

  onResetView() {
    app.haptic();
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    this.manualRotate = null;
    this.setData({ isRotated: false, zoomLevel: 'full' }, () => {
      this.redraw(1);
    });
  },

  hitTestCell(x, y) {
    const rects = this.cellRects || [];
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h) return r;
    }
    return null;
  },

  onTapCanvas(e) {
    const tx = e && e.detail ? e.detail.x : -1;
    const ty = e && e.detail ? e.detail.y : -1;

    // Direct Tap-on-Cloth Slot Picking when Motif sheet is open!
    if (this.data.activeSheet === 'motif' && app.globalData.design.centreMode === 'figures' && this.data.viewMode === 'face') {
      const hit = this.hitTestCell(tx, ty);
      if (hit) {
        app.haptic('medium');
        this.setData({ activeSlot: hit.slot }, () => {
          this.syncState();
          this.redraw(1);
        });
        wx.showToast({
          title: this.data.zh ? `已选中第 ${hit.slot + 1} 格纹样` : `Slot ${hit.slot + 1} selected`,
          icon: 'none',
          duration: 1100
        });
        return;
      }
    }

    if (this.data.showMoreMenu || this.data.showViewMenu) {
      this.setData({ showMoreMenu: false, showViewMenu: false });
      return;
    }
    if (this.data.activeSheet) {
      this.onCloseSheet();
      return;
    }

    // Direct Tap-on-Row inside Loom Mode (织稿) to inspect that weft pick's Cross-Section Strip (supports rotated & zoomed drafts!)
    if (this.data.viewMode === 'draft' && this.data.draftMode !== 'compare' && this.lastDraftLayout && this.lastDraftWoven) {
      const L = this.lastDraftLayout;
      const sc = L.userScale || 1;
      const dx = (tx - (L.cx + (L.panX || 0))) / sc;
      const dy = (ty - (L.cy + (L.panY || 0))) / sc;
      // Inverse of +PI/2 rotation: (x', y') = (dy, -dx)
      const lx = (L.rotate90 ? dy : dx) + (L.localW || 0) / 2;
      const ly = (L.rotate90 ? -dx : dy) + (L.localH || 0) / 2;
      if (lx >= L.ox && lx <= L.ox + L.chartW && ly >= L.oy && ly <= L.oy + L.chartH) {
        const pickedRow = Math.max(0, Math.min(L.nr - 1, Math.floor((L.oy + L.chartH - ly) / L.cellH)));
        const pickedCol = Math.max(0, Math.min(L.nc - 1, Math.floor((lx - L.ox) / L.cellW)));
        const b = this.lastDraftWoven.stitch || 2;
        const startEnd = Math.max(0, pickedCol * b - 10);
        app.haptic();
        this.setData({
          draftActiveRow: pickedRow,
          crossSectionStartEnd: startEnd,
          draftPanelMode: this.data.draftPanelMode || 'cross'
        }, () => this.redraw(1));
        return;
      }
    }

    const now = Date.now();
    if (now - this.lastTapTime < 280) {
      if (this._zenTapTimer) { clearTimeout(this._zenTapTimer); this._zenTapTimer = null; }
      app.haptic();
      this.panX = 0;
      this.panY = 0;
      this.userScale = 1.0;
      this.setData({ uiZen: false }, () => this.redraw(1));
    } else {
      if (this._zenTapTimer) clearTimeout(this._zenTapTimer);
      this._zenTapTimer = setTimeout(() => {
        this._zenTapTimer = null;
        if (this.data.activeSheet || this.data.showMoreMenu || this.data.showViewMenu) return;
        const nextZen = !this.data.uiZen;
        this.gestureSnapshot = null;
        this.setData({ uiZen: nextZen }, () => this.redraw(1));
      }, 290);
    }
    this.lastTapTime = now;
  },

  /**
   * Long-press any motif cell directly on the cloth to open the Motif picker on that exact slot!
   */
  onLongPressCanvas(e) {
    if (this.data.viewMode !== 'face' || app.globalData.design.centreMode !== 'figures') return;
    const tx = e && e.detail ? e.detail.x : -1;
    const ty = e && e.detail ? e.detail.y : -1;
    const hit = this.hitTestCell(tx, ty);
    if (!hit) return;
    app.haptic('medium');
    this.setData({
      activeSlot: hit.slot,
      activeSheet: 'motif',
      sheetTitle: this.getSheetTitle('motif')
    }, () => {
      this.syncState();
      this.redraw(1);
    });
  },

  // -------------------- CANVAS CONTROLS, POPOVERS & ROW-BY-ROW DRAFT STEPPER --------------------

  onToggleMoreMenu() {
    app.haptic();
    const zh = this.data.zh;
    const isDesk = !!this.data.isDesktop;
    if (typeof wx !== 'undefined' && typeof wx.showActionSheet === 'function') {
      const items = zh
        ? ['保存到「我的」', '品字格手绘草稿', isDesk ? '导入本地图片' : '拍照识纹', '随机织造灵感', '切换 English', '织机使用说明']
        : ['Save to Mine', 'Edit Sketch', isDesk ? 'Import Image' : 'Scan Pattern', 'Surprise Me', 'Switch to 中文', 'Loom Guide'];
      wx.showActionSheet({
        itemList: items,
        success: (res) => {
          const idx = res && res.tapIndex;
          if (idx === 0) this.onSaveToMine();
          else if (idx === 1) this.onGoDoodle();
          else if (idx === 2) this.onGoPhoto();
          else if (idx === 3) this.onSurprise();
          else if (idx === 4) this.onToggleLang();
          else if (idx === 5) this.onOpenTutorial();
        }
      });
      return;
    }
    this.setData({
      showMoreMenu: !this.data.showMoreMenu,
      showViewMenu: false,
      uiZen: false
    });
  },

  onToggleViewMenu() {
    app.haptic();
    this.setData({
      showViewMenu: !this.data.showViewMenu,
      showMoreMenu: false,
      uiZen: false
    });
  },

  onClosePopovers() {
    if (this.data.showMoreMenu || this.data.showViewMenu) {
      this.setData({ showMoreMenu: false, showViewMenu: false });
    }
  },

  onSetViewModeCloth() {
    if (this.data.viewMode !== 'draft') return;
    this.setData({ showViewMenu: false, showMoreMenu: false });
    this.onToggleDraft();
  },

  onSetViewModeDraft() {
    if (this.data.viewMode === 'draft') return;
    this.setData({ showViewMenu: false, showMoreMenu: false });
    this.onToggleDraft();
  },

  onMenuAction(e) {
    const act = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.act;
    this.setData({ showMoreMenu: false, showViewMenu: false });
    if (act === 'lang') this.onToggleLang();
    else if (act === 'surprise') this.onSurprise();
    else if (act === 'tutorial') this.onOpenTutorial();
    else if (act === 'save') this.onSaveToMine();
    else if (act === 'doodle') this.onGoDoodle();
    else if (act === 'photo') this.onGoPhoto();
    else if (act === 'rotate') this.onToggleRotate();
    else if (act === 'zoom') this.onCycleZoom();
    else if (act === 'back') this.onToggleBack();
    else if (act === 'style') this.onCycleRenderStyle();
    else if (act === 'reset') this.onResetView();
  },

  onToggleRotate() {
    app.haptic();
    const nextRot = !this.data.isRotated;
    this.manualRotate = nextRot;
    this.panX = 0;
    this.panY = 0;
    this.setData({ isRotated: nextRot }, () => this.redraw(1));
  },

  onStepZoom(e) {
    app.haptic();
    const dir = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.dir;
    const factor = dir === 'out' ? (1 / 1.35) : 1.35;
    const prev = this.userScale || 1.0;
    const next = Math.max(0.5, Math.min(6.0, +(prev * factor).toFixed(3)));
    if (Math.abs(next - prev) < 0.001) return;
    const ratio = next / prev;
    this.userScale = next;
    const maxPanX = Math.max(180, this.canvasW * 0.65 * next);
    const maxPanY = Math.max(180, this.canvasH * 0.55 * next);
    this.panX = Math.max(-maxPanX, Math.min(maxPanX, this.panX * ratio));
    this.panY = Math.max(-maxPanY, Math.min(maxPanY, this.panY * ratio));
    this.redraw(1);
  },

  onCycleRenderStyle() {
    app.haptic();
    const order = ['stitch', 'dot', 'vector'];
    const next = order[(order.indexOf(this.data.renderStyle || 'stitch') + 1) % order.length];
    this.gestureSnapshot = null;
    this.setData({
      renderStyle: next,
      viewMode: this.data.viewMode === 'draft' ? 'face' : this.data.viewMode
    }, () => this.redraw(1));
  },

  onOpenTutorial() {
    app.haptic();
    this.setData({
      showTutorialModal: true,
      loomGuideData: guide.getLoomGuide(this.data.zh)
    });
  },

  onCloseTutorial() {
    app.haptic();
    guide.markGuideSeen('loom');
    this.setData({ showTutorialModal: false }, () => {
      setTimeout(() => this.resizeAndRedraw(), 50);
    });
  },

  onSaveToMine() {
    app.haptic('medium');
    const zh = this.data.zh;
    const doSave = () => {
      const d = app.globalData.design;
      const pal = PALETTES[d.palette] || PALETTES.hainan_indigo || PALETTES.cobalt;
      const meta = app.getShareMeta();
      const title = zh ? `${meta.formatZh} · ${meta.motifSummaryZh}` : `${meta.formatEn} · ${meta.motifSummaryEn}`;
      let remixCode = '';
      try { remixCode = encodeRemixCode(d); } catch (err) {}
      const profile = auth.loadProfile();
      storage.saveArchiveWork({
        titleZh: title,
        titleEn: title,
        visibility: 'private',
        priceCny: 0,
        licenseNote: '',
        creator: profile ? profile.nickname : '',
        remixCode,
        swatchBg: pal.ground,
        swatchFg: (pal.threads && pal.threads[0]) || '#E8DFB8',
        design: { ...d, figureSequence: (d.figureSequence || []).slice() }
      });
      app.persistState({ recordRecent: true });
      app.globalData.justSavedWorkTitle = title;
      this.setData({ activeSheet: '' });
      wx.switchTab({ url: '/pages/mine/index' });
    };
    app.guideRegistrationIfNeeded(zh, zh ? '保存到我的作品' : 'saving your work', doSave);
  },

  onNoop() {},

  onSelectMotifUnit(e) {
    app.haptic();
    const unitId = e.currentTarget.dataset.id;
    const units = storage.loadMotifUnits();
    const target = units.find((u) => u.id === unitId);
    if (!target) return;
    this.pushUndo();
    app.globalData.customMotif = target;
    const d = app.globalData.design;
    d.centreMode = 'figures';
    d.ikat = false;
    const seq = app.ensureFigureSequence(d);
    if (this.data.activeSlot >= 0 && this.data.activeSlot < seq.length) {
      seq[this.data.activeSlot] = 'custom';
    } else {
      for (let i = 0; i < seq.length; i++) seq[i] = 'custom';
    }
    d.figureSequence = seq;
    d.figure = 'custom';
    this._lastThumbKey = '';
    this.syncState();
    this.redraw(1);
    this.queuePersist(true);
    wx.showToast({ title: this.data.zh ? `已复用「${target.nameZh}」` : `Applied ${target.nameEn}`, icon: 'none' });
  },

  onCycleZoom() {
    app.haptic();
    const order = ['hero', 'full', 'macro'];
    const next = order[(order.indexOf(this.data.zoomLevel) + 1) % order.length];
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    this.setData({ zoomLevel: next, viewMode: this.data.viewMode === 'draft' ? 'face' : this.data.viewMode }, () => {
      this.redraw(1);
      this.queuePersist();
    });
  },

  onToggleBack() {
    app.haptic();
    const next = this.data.viewMode === 'back' ? 'face' : 'back';
    this.setData({ viewMode: next }, () => {
      this.redraw(1);
      this.queuePersist();
    });
  },

  onToggleDraft() {
    app.haptic();
    const next = this.data.viewMode === 'draft' ? 'face' : 'draft';
    const d = app.globalData.design || {};
    const isSquareCloth = d.technique === 'warp_jacquard' || d.technique === 'embroidery' || d.lattice === 'square';
    const patch = { viewMode: next };
    if (next === 'draft' && this.data.draftMode !== 'compare') {
      patch.draftMode = isSquareCloth ? 'square' : 'pinzi';
    }
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    this.setData(patch, () => {
      this.redraw(1);
      this.queuePersist();
    });
  },

  onSetDraftMode(e) {
    app.haptic();
    this.setData({ draftMode: e.currentTarget.dataset.dmode }, () => this.redraw(1));
  },

  onToggleDraftStep() {
    app.haptic();
    const next = !this.data.draftStepMode;
    this.setData({
      draftStepMode: next,
      draftActiveRow: next ? Math.min(this.data.draftActiveRow, Math.max(0, this.data.draftTotalRows - 1)) : 0
    }, () => this.redraw(1));
  },

  onStepDraftRow(e) {
    app.haptic();
    const delta = Number(e.currentTarget.dataset.delta) || 0;
    const total = Math.max(1, this.data.draftTotalRows || 1);
    const nextRow = (this.data.draftActiveRow + delta + total) % total;
    this.setData({ draftActiveRow: nextRow }, () => this.redraw(1));
  },

  onCycleFloatThreshold() {
    app.haptic();
    const order = [0, 5, 3, 7];
    const cur = this.data.floatThreshold || 0;
    const next = order[(order.indexOf(cur) + 1) % order.length];
    if (next > 0 && app.globalData.design && app.globalData.design.gauge) {
      app.globalData.design.gauge.maxFloatWarn = next;
    }
    this.setData({ floatThreshold: next }, () => this.redraw(1));
  },

  onToggleDraftPanel(e) {
    app.haptic();
    const panel = e.currentTarget.dataset.panel;
    const next = this.data.draftPanelMode === panel ? '' : panel;
    const patch = { draftPanelMode: next };
    if (next !== 'rods') patch.highlightRodId = 0;
    this.setData(patch, () => this.redraw(1));
  },

  onSelectHighlightRod(e) {
    app.haptic();
    const rid = Number(e.currentTarget.dataset.rod) || 0;
    const next = this.data.highlightRodId === rid ? 0 : rid;
    this.setData({ highlightRodId: next }, () => this.redraw(1));
  },

  onClearHighlightRod() {
    app.haptic();
    this.setData({ highlightRodId: 0 }, () => this.redraw(1));
  },

  onShiftCrossSection(e) {
    app.haptic();
    const delta = Number(e.currentTarget.dataset.shift) || 0;
    const woven = this.lastDraftWoven;
    const totalEnds = woven && woven.panel ? woven.panel.nc * (woven.stitch || 2) : 40;
    const maxStart = Math.max(0, totalEnds - 20);
    const nextStart = Math.max(0, Math.min(maxStart, (this.data.crossSectionStartEnd || 0) + delta));
    this.setData({ crossSectionStartEnd: nextStart }, () => this.drawCrossSectionStrip());
  },

  drawCrossSectionStrip() {
    if (this.data.viewMode !== 'draft' || this.data.draftPanelMode !== 'cross') return;
    const woven = this.lastDraftWoven;
    if (!woven) return;
    const section = buildRowCrossSection(woven, this.data.draftActiveRow || 0, this.data.crossSectionStartEnd || 0, 20);
    const rangeTxt = `#${section.startEnd + 1}–#${section.startEnd + section.windowEnds}`;
    if (rangeTxt !== this.data.crossSectionRange || section.startEnd !== this.data.crossSectionStartEnd) {
      this.setData({ crossSectionRange: rangeTxt, crossSectionStartEnd: section.startEnd });
    }
    const q = wx.createSelectorQuery().in(this);
    q.select('#crossSectionCanvas').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node || res[0].width <= 0 || res[0].height <= 0) return;
      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      const dpr = Math.min(2, this.canvasDpr || 2);
      canvas.width = Math.round(res[0].width * dpr);
      canvas.height = Math.round(res[0].height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      renderCrossSection(ctx, section, res[0].width, res[0].height, { zh: this.data.zh });
    });
  },

  ensureFullClothCache(w, h, dpr, woven, rotate90) {
    if (!wx.createOffscreenCanvas) return;
    const viewMode = this.data.viewMode;
    const zoomLevel = this.data.zoomLevel;
    const snap = this.gestureSnapshot;
    if (snap && snap.woven === woven && snap.viewMode === viewMode &&
        snap.zoomLevel === zoomLevel && snap.rotate90 === rotate90 &&
        snap.w === w && snap.h === h) {
      return;
    }
    try {
      const cacheDpr = Math.min(2, dpr || 2);
      const pw = Math.round(w * cacheDpr);
      const ph = Math.round(h * cacheDpr);
      if (!this.gestureCacheCanvas) {
        this.gestureCacheCanvas = wx.createOffscreenCanvas({ type: '2d', width: pw, height: ph });
        this.gestureCacheCtx = this.gestureCacheCanvas.getContext('2d');
      }
      if (this.gestureCacheCanvas.width !== pw || this.gestureCacheCanvas.height !== ph) {
        this.gestureCacheCanvas.width = pw;
        this.gestureCacheCanvas.height = ph;
      }
      const cctx = this.gestureCacheCtx;
      cctx.setTransform(cacheDpr, 0, 0, cacheDpr, 0, 0);
      cctx.clearRect(0, 0, w, h);
      // Always render FULL uncropped cloth at 1.0x with transparent backdrop so zooming OUT never clips!
      const isLandC = w > h;
      const cachePadTop = this.data.isDevtools
        ? 6
        : (this.data.uiZen ? 18 : ((this.data.navTop || 48) + (this.data.navHeight || 32) + 32));
      const cachePadBot = this.data.isDevtools
        ? 4
        : (this.data.uiZen ? 12 : (isLandC ? 58 : 106));
      const info = renderCloth(cctx, woven, w, h, {
        pixelRatio: cacheDpr,
        mode: viewMode,
        renderStyle: this.data.renderStyle || 'stitch',
        zoomLevel,
        rotate90,
        userScale: 1.0,
        fringe: zoomLevel === 'full',
        scaleBar: false,
        showMacroInset: false,
        centerYOverride: this.lastBaseCenterY,
        padTop: cachePadTop,
        padBot: cachePadBot,
        padX: isLandC ? 14 : 4,
        revealRatio: 1,
        panX: 0,
        panY: 0,
        bgStyle: 'transparent',
        interactive: true
      });
      this.gestureSnapshot = {
        baseCenterY: (info && typeof info.baseCenterY === 'number') ? info.baseCenterY : this.lastBaseCenterY,
        woven,
        viewMode,
        zoomLevel,
        rotate90,
        w,
        h
      };
    } catch (e) {
      this.gestureSnapshot = null;
    }
  },

  blitGestureFrame() {
    if (!this.canvasNode || !this.canvasCtx) return;
    if (this.rafPending) return;
    this.rafPending = true;

    const paint = () => {
      this.rafPending = false;
      const snap = this.gestureSnapshot;
      const w = this.canvasW;
      const h = this.canvasH;
      const dpr = this.canvasDpr || 2;
      const ctx = this.canvasCtx;

      // GPU-accelerated full-cloth bitmap transform (<1.5ms/frame = locked 60 FPS, zero clipping on zoom-out or pan!)
      if (snap && this.gestureCacheCanvas && snap.woven === this.lastWoven &&
          snap.viewMode === this.data.viewMode && snap.zoomLevel === this.data.zoomLevel) {
        try {
          const baseCX = w / 2;
          const baseCY = snap.baseCenterY;
          const newCX = w / 2 + this.panX;
          const newCY = snap.baseCenterY + this.panY;

          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.fillStyle = '#F2ECE2';
          ctx.fillRect(0, 0, w, h);
          ctx.save();
          ctx.translate(newCX, newCY);
          ctx.scale(this.userScale, this.userScale);
          ctx.translate(-baseCX, -baseCY);
          ctx.drawImage(this.gestureCacheCanvas, 0, 0, w, h);
          ctx.restore();
          return;
        } catch (e) {
          // Fall through to lightweight vector interactive render
        }
      }
      this.redraw(1);
    };

    if (this.canvasNode.requestAnimationFrame) {
      this.canvasNode.requestAnimationFrame(paint);
    } else {
      paint();
    }
  },

  getTouchPt(t) {
    if (!t) return { x: 0, y: 0 };
    return {
      x: t.x !== undefined ? t.x : (t.clientX !== undefined ? t.clientX : (t.pageX || 0)),
      y: t.y !== undefined ? t.y : (t.clientY !== undefined ? t.clientY : (t.pageY || 0))
    };
  },

  onCanvasTouchStart(e) {
    if ((this.data.viewMode === 'draft' && this.data.draftMode === 'compare') || !e.touches) return;
    if (this.interactEndTimer) { clearTimeout(this.interactEndTimer); this.interactEndTimer = null; }
    if (e.touches.length >= 2) {
      const p0 = this.getTouchPt(e.touches[0]);
      const p1 = this.getTouchPt(e.touches[1]);
      const dx = p0.x - p1.x;
      const dy = p0.y - p1.y;
      this.pinchStartDist = Math.max(12, Math.hypot(dx, dy));
      this.pinchStartScale = this.userScale;
      this.pinchMidX = 0.5 * (p0.x + p1.x);
      this.pinchMidY = 0.5 * (p0.y + p1.y);
      this.pinchStartPanX = this.panX;
      this.pinchStartPanY = this.panY;
      this.lastTouch = null;
      this.isInteracting = true;
    } else if (e.touches.length === 1) {
      this.pinchStartDist = 0;
      this.lastTouch = this.getTouchPt(e.touches[0]);
    }
  },

  onCanvasTouchMove(e) {
    if ((this.data.viewMode === 'draft' && this.data.draftMode === 'compare') || !e.touches) return;
    if (e.touches.length >= 2) {
      // 2-finger pinch strictly zooms IN & OUT around the midpoint between both fingers
      const p0 = this.getTouchPt(e.touches[0]);
      const p1 = this.getTouchPt(e.touches[1]);
      const dx = p0.x - p1.x;
      const dy = p0.y - p1.y;
      const dist = Math.max(12, Math.hypot(dx, dy));
      const mx = 0.5 * (p0.x + p1.x);
      const my = 0.5 * (p0.y + p1.y);
      if (this.pinchStartDist <= 0) {
        this.pinchStartDist = dist;
        this.pinchStartScale = this.userScale;
        this.pinchMidX = mx;
        this.pinchMidY = my;
        this.pinchStartPanX = this.panX;
        this.pinchStartPanY = this.panY;
        this.lastTouch = null;
      }
      this.isInteracting = true;
      const nextScale = Math.max(0.5, Math.min(6.0, this.pinchStartScale * (dist / this.pinchStartDist)));
      const sRatio = nextScale / Math.max(0.1, this.pinchStartScale);
      const cx0 = this.canvasW / 2;
      const cy0 = this.lastBaseCenterY || (this.canvasH / 2);
      const maxPanX = Math.max(180, this.canvasW * 0.65 * nextScale);
      const maxPanY = Math.max(180, this.canvasH * 0.55 * nextScale);

      this.userScale = nextScale;
      this.panX = Math.max(-maxPanX, Math.min(maxPanX, (mx - cx0) - (this.pinchMidX - cx0 - this.pinchStartPanX) * sRatio));
      this.panY = Math.max(-maxPanY, Math.min(maxPanY, (my - cy0) - (this.pinchMidY - cy0 - this.pinchStartPanY) * sRatio));
      this.blitGestureFrame();
    } else if (e.touches.length === 1 && this.lastTouch && this.pinchStartDist === 0) {
      // 1-finger drag pans smoothly across the cloth (4px deadzone prevents micro-jiggle on tap)
      const pt = this.getTouchPt(e.touches[0]);
      const ddx = pt.x - this.lastTouch.x;
      const ddy = pt.y - this.lastTouch.y;
      if (!this.isInteracting && Math.hypot(ddx, ddy) < 4) return;
      if (Math.abs(ddx) + Math.abs(ddy) < 0.8) return;
      this.isInteracting = true;
      const maxPanX = Math.max(180, this.canvasW * 0.65 * this.userScale);
      const maxPanY = Math.max(180, this.canvasH * 0.55 * this.userScale);
      this.panX = Math.max(-maxPanX, Math.min(maxPanX, this.panX + ddx));
      this.panY = Math.max(-maxPanY, Math.min(maxPanY, this.panY + ddy));
      this.lastTouch = pt;
      this.blitGestureFrame();
    }
  },

  onCanvasTouchEnd(e) {
    const remaining = (e && e.touches) ? e.touches.length : 0;
    if (remaining === 1) {
      // Clean handoff from 2-finger pinch to 1-finger pan with zero jump
      this.pinchStartDist = 0;
      this.lastTouch = this.getTouchPt(e.touches[0]);
      return;
    }
    this.lastTouch = null;
    this.pinchStartDist = 0;
    if (this.isInteracting) {
      if (this.interactEndTimer) clearTimeout(this.interactEndTimer);
      this.interactEndTimer = setTimeout(() => {
        this.interactEndTimer = null;
        this.isInteracting = false;
        this.redraw(1);
      }, 85);
    }
  },

  // -------------------- MIDDLE PANE, DIALECT CRAFT & DESIGN ACTIONS --------------------

  onSelectTechnique(e) {
    app.haptic('medium');
    this.pushUndoSnapshot();
    const tech = e.currentTarget.dataset.tech;
    const d = app.globalData.design;
    d.technique = tech;
    let tip = '';
    if (tech === 'warp_jacquard') {
      d.lattice = 'square';
      d.ikat = false;
      d.warpJacquardPreset = d.warpJacquardPreset || 'festival_dual';
      if (d.centreMode === 'ikat') d.centreMode = 'figures';
      tip = this.data.zh ? '经线提花（田字格）：双层经线按列锁色，点「背面」看阴阳双面' : 'Warp Pick-Up (Square): dual-layer warp colours locked by column';
    } else if (tech === 'embroidery') {
      d.lattice = 'square';
      d.ikat = false;
      if (d.centreMode === 'ikat') d.centreMode = 'figures';
    } else if (tech === 'ikat') {
      d.lattice = 'pinzi';
      d.centreMode = 'ikat';
      d.ikat = true;
    } else {
      d.lattice = 'pinzi';
      d.ikat = false;
      if (d.centreMode === 'ikat') d.centreMode = 'figures';
      tip = this.data.zh ? '单面织（纬线显花 · 品字格）：花纬可随时自由换色' : 'Weft Brocade (Pinzi): freely swap pattern weft colours';
    }
    this.syncState();
    this.redraw(1);
    this.queuePersist(true);
    if (tip) wx.showToast({ title: tip, icon: 'none', duration: 2200 });
  },

  onSelectWarpJacquardPreset(e) {
    app.haptic();
    this.pushUndoSnapshot();
    const pid = e.currentTarget.dataset.preset;
    const d = app.globalData.design;
    d.technique = 'warp_jacquard';
    d.lattice = 'square';
    d.warpJacquardPreset = pid;
    this.syncState();
    this.redraw(1);
    this.queuePersist(true);
  },

  onSelectCentreMode(e) {
    app.haptic();
    this.pushUndoSnapshot();
    const mode = e.currentTarget.dataset.mode;
    if (!mode) return;
    const d = app.globalData.design;
    d.centreMode = mode;
    d.ikat = mode === 'ikat';
    if (mode === 'ikat') d.technique = 'ikat';
    else if (d.technique === 'ikat') d.technique = 'brocade';
    if (this.data.viewMode === 'draft' && this.data.draftMode === 'compare' && mode !== 'figures') {
      this.setData({ draftMode: 'pinzi' });
    }
    this.gestureSnapshot = null;
    this.syncState('motif');
    this.redraw(1);
    this.queuePersist(true);
  },

  onSelectSlot(e) {
    app.haptic();
    const slot = Number(e.currentTarget.dataset.slot);
    this.setData({ activeSlot: slot }, () => {
      this.syncState();
      this.redraw(1);
    });
  },

  onMixMotifs() {
    app.haptic('medium');
    this.pushUndoSnapshot();
    const d = app.globalData.design;
    const preset = MIX_PRESETS[this.mixIdx % MIX_PRESETS.length];
    this.mixIdx++;
    const spec = app.getThreadSpec(d.threadSize, d.format, d.lattice, d.weaveDir);
    d.centreMode = 'figures';
    d.ikat = false;
    if (d.technique === 'ikat') d.technique = 'brocade';
    d.figureSequence = Array.from({ length: spec.cells }, (_, i) => preset[i % preset.length]);
    d.figure = d.figureSequence[0];
    this.syncState();
    this.redraw(1);
    this.queuePersist(true);
  },

  onSelectFieldDensity(e) {
    app.haptic();
    this.pushUndoSnapshot();
    app.globalData.design.fieldDensity = e.currentTarget.dataset.fd;
    this.syncState();
    this.redraw(1);
    this.queuePersist();
  },

  onNewSeed() {
    app.haptic();
    this.pushUndoSnapshot();
    app.globalData.design.seed = Math.floor(Math.random() * 999) + 1;
    this.syncState();
    this.redraw(1);
    this.queuePersist();
  },

  // -------------------- VARIATIONS (变化 · 换一批) --------------------
  // Four live thumbnails on the Style sheet: the design as it is, and three near it. They
  // follow every other choice (colours, thread, cloth); 换一批 starts again from the design
  // as it is now.
  refreshVariations(fresh = false) {
    if (this.data.activeSheet !== 'style') return;
    const d = app.globalData.design;
    app.ensureFigureSequence(d);
    const key = variationKey(d);
    const batch = this._variations;
    const known = batch && batch.key === key && batch.items.some((v) => sameVariation(v, d));
    if (fresh || !known) {
      this._variations = { key, items: [variationOf(d)].concat(makeVariations(d, 3)), thumbs: [], look: '' };
    }
    const b = this._variations;
    // what the four have in common: when it changes, all thumbnails are drawn again
    const pal = PALETTES[d.palette] || {};
    const look = JSON.stringify([{ ...d, seed: 0, band: '', figure: '', figureSequence: [], gauge: 0 }, pal.ground, pal.paneGround, pal.threads]);
    if (look !== b.look || b.motif !== app.globalData.customMotif) {
      b.look = look;
      b.motif = app.globalData.customMotif;
      b.thumbs = [];
    }
    this.setData({
      variationsTall: d.format === 'belt',
      variations: b.items.map((v, i) => ({ id: i, on: sameVariation(v, d), thumb: b.thumbs[i] || '' }))
    });
    this.drawNextVariation();
  },

  // One thumbnail at a time, so that the page stays quick to the touch.
  drawNextVariation() {
    if (this._variationTimer) clearTimeout(this._variationTimer);
    this._variationTimer = null;
    const b = this._variations;
    if (!b || this.data.activeSheet !== 'style') return;
    const i = b.items.findIndex((_, k) => !b.thumbs[k]);
    if (i < 0) return;
    this._variationTimer = setTimeout(() => {
      this._variationTimer = null;
      if (b !== this._variations || this.data.activeSheet !== 'style') return;
      const v = b.items[i];
      const panel = app.composeCurrentPanel({ ...v, figureSequence: v.figureSequence.slice() });
      b.thumbs[i] = renderClothThumb(panel, { maxHeightRatio: panel.format === 'belt' ? 1.4 : 0 }) || ' ';
      this.setData({ [`variations[${i}].thumb`]: b.thumbs[i] });
      this.drawNextVariation();
    }, 16);
  },

  onNewVariations() {
    app.haptic();
    this.refreshVariations(true);
  },

  onPickVariation(e) {
    const v = this._variations && this._variations.items[Number(e.currentTarget.dataset.idx)];
    const d = app.globalData.design;
    if (!v || sameVariation(v, d)) return;
    app.haptic();
    this.stopAnim();
    this.pushUndoSnapshot();
    Object.assign(d, v, { figureSequence: v.figureSequence.slice() });
    this.syncState();
    this.redraw(1);
    this.queuePersist(true);
  },

  onSurprise() {
    app.haptic('medium');
    this.stopAnim();
    this.pushUndoSnapshot();
    const d = app.globalData.design;
    d.seed = Math.floor(Math.random() * 999) + 1;
    d.palette = PALETTE_LIST[Math.floor(Math.random() * PALETTE_LIST.length)].id;
    d.band = BANDS[Math.floor(Math.random() * BANDS.length)].id;
    if (d.centreMode === 'figures' && d.figure !== 'custom') {
      const fA = FIGURE_LIST[Math.floor(Math.random() * FIGURE_LIST.length)].id;
      const fB = FIGURE_LIST[Math.floor(Math.random() * FIGURE_LIST.length)].id;
      const spec = app.getThreadSpec(d.threadSize, d.format, d.lattice, d.weaveDir);
      d.figureSequence = Array.from({ length: spec.cells }, (_, i) => (i === 1 || i === spec.cells - 2) ? fB : fA);
      d.figure = fA;
    }
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    this.syncState();
    this.redraw(1);
    this.queuePersist(true);
  },

  onTapRecentDesign(e) {
    const idx = Number(e.currentTarget.dataset.idx);
    const list = this.data.recentDesigns || [];
    const item = list[idx];
    if (!item || !item.design) return;
    app.haptic();
    this.pushUndoSnapshot();
    app.globalData.design = {
      ...app.globalData.design,
      ...item.design,
      figureSequence: Array.isArray(item.design.figureSequence) ? item.design.figureSequence.slice() : app.globalData.design.figureSequence,
      skewTest: false
    };
    app.ensureFigureSequence(app.globalData.design);
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    this.setData({ viewMode: 'face', activeSheet: '', activeSlot: -1 });
    this.syncState();
    this.redraw(1);
    this.queuePersist();
  },

  onTapStory(e) {
    app.haptic();
    const found = STORIES.find((s) => s.id === e.currentTarget.dataset.id);
    if (!found) return;
    this.pushUndoSnapshot();
    const cfg = found.config;
    const seq = cfg.figureSequence ? cfg.figureSequence.slice() : [cfg.figure || 'coconut', cfg.figure || 'coconut', cfg.figure || 'coconut'];
    app.globalData.design = {
      ...app.globalData.design,
      format: 'panel',
      technique: cfg.technique || (cfg.ikat ? 'ikat' : 'brocade'),
      centreMode: cfg.ikat ? 'ikat' : 'figures',
      fieldDensity: cfg.fieldDensity || 'dense',
      paneSeeds: cfg.paneSeeds !== undefined ? !!cfg.paneSeeds : true,
      separator: cfg.separator || 'diamonds',
      threadSize: app.threadPresets().standard,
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
    this.queuePersist(true);
  },

  onSelectPrimaryCat(e) {
    app.haptic();
    const id = e.currentTarget.dataset.id;
    const pal = PALETTES[app.globalData.design.palette] || PALETTES.cobalt;
    this._lastThumbKey = '';
    if (id === 'recent') {
      const items = this.buildRecentMotifItems();
      this.setData({
        activePrimaryCat: 'recent',
        activeSubList: [],
        recentMotifItems: items,
        visibleFigures: this.decorateFiguresWithThumbs(items, pal)
      });
      return;
    }
    const pri = MOTIF_TAXONOMY.find((p) => p.id === id) || MOTIF_TAXONOMY[0];
    const sub = pri.subcategories[0];
    this.setData({
      activePrimaryCat: pri.id,
      activeSubList: pri.subcategories,
      activeSubCat: sub.id,
      visibleFigures: this.decorateFiguresWithThumbs(getTaxonomyFigures(pri.id, sub.id), pal)
    });
  },

  onSelectSubCat(e) {
    app.haptic();
    const subId = e.currentTarget.dataset.id;
    const priId = this.data.activePrimaryCat === 'innovative' ? 'innovative' : 'traditional';
    const pal = PALETTES[app.globalData.design.palette] || PALETTES.cobalt;
    this._lastThumbKey = '';
    this.setData({
      activeSubCat: subId,
      visibleFigures: this.decorateFiguresWithThumbs(getTaxonomyFigures(priId, subId), pal)
    });
  },

  onSelectCategory(e) {
    app.haptic();
    const id = e.currentTarget.dataset.id;
    const pal = PALETTES[app.globalData.design.palette] || PALETTES.cobalt;
    this._lastThumbKey = '';
    if (id === 'recent') {
      const items = this.buildRecentMotifItems();
      this.setData({
        activeCategory: 'recent',
        recentMotifItems: items,
        visibleFigures: this.decorateFiguresWithThumbs(items, pal)
      });
      return;
    }
    const cat = FIGURE_CATEGORIES.find((c) => c.id === id) || FIGURE_CATEGORIES[0];
    this.setData({
      activeCategory: cat.id,
      visibleFigures: this.decorateFiguresWithThumbs(cat.figures, pal)
    });
  },

  /**
   * What the composer had to do to fit the design (librocade's design check): no room for
   * the pane at this thread size, or motifs drawn smaller to keep clear of each other.
   */
  clothNote(zh) {
    let woven = null;
    try { woven = app.buildCurrentWoven(); } catch (e) { return ''; }
    const L = woven && woven.panel && woven.panel.layout;
    if (!L) return '';
    if (L.noPane) {
      return zh ? '这块布在此纱线粗细下没有放纹样的空间：请选更细的纱线。' : 'At this thread size the cloth has no room for its motifs: choose a finer thread.';
    }
    if (L.fit && L.fit.least < L.fit.u0) {
      return zh ? '为了不碰到花带和隔条，部分纹样织小了一号；更细的纱线或更少的格子可以织大。' : 'Some motifs were woven a size smaller to keep clear of the bands and separators; a finer thread or fewer cells gives them room.';
    }
    return '';
  },

  onSelectFigure(e) {
    app.haptic();
    this.pushUndoSnapshot();
    const fid = e.currentTarget.dataset.id;
    const d = app.globalData.design;
    if (fid !== 'custom') d.customLayout = 'repeat';
    const seq = app.ensureFigureSequence(d);
    d.centreMode = 'figures';
    d.ikat = false;
    if (d.technique === 'ikat') d.technique = 'brocade';
    if (this.data.activeSlot >= 0 && this.data.activeSlot < seq.length) {
      seq[this.data.activeSlot] = fid;
    } else {
      for (let i = 0; i < seq.length; i++) seq[i] = fid;
    }
    d.figureSequence = seq;
    d.figure = seq[0];
    if (fid !== 'custom') storage.pushRecentMotif(fid);
    this.syncState();
    this.redraw(1);
    this.queuePersist(true);
  },

  onSelectPalette(e) {
    const nextId = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id;
    if (!nextId || !PALETTES[nextId]) return;
    app.haptic();
    this.pushUndoSnapshot();
    app.globalData.design.palette = nextId;
    this.setData({ selectedSwapSlot: -1 });
    this.syncState('yarn');
    this.redraw(1);
    this.queuePersist(true);
  },

  onSelectFiber(e) {
    app.haptic();
    const fid = e.currentTarget.dataset.fiber;
    if (!fid || app.globalData.design.fiberProfile === fid) return;
    this.pushUndoSnapshot();
    app.globalData.design.fiberProfile = fid;
    this.gestureSnapshot = null;
    this.syncState('yarn');
    this.redraw(1);
    this.queuePersist(true);
  },

  onTapYarnSlot(e) {
    app.haptic();
    const slot = Number(e.currentTarget.dataset.slot);
    if (Number.isNaN(slot) || slot < 0 || slot > 4) return;
    const prev = this.data.selectedSwapSlot;
    if (prev < 0) {
      this.setData({ selectedSwapSlot: slot });
      return;
    }
    if (prev === slot) {
      this.setData({ selectedSwapSlot: -1 });
      return;
    }
    this.pushUndoSnapshot();
    const cur = Array.isArray(app.globalData.design.yarnSlotOrder)
      ? app.globalData.design.yarnSlotOrder.slice()
      : [0, 1, 2, 3, 4];
    const tmp = cur[prev];
    cur[prev] = cur[slot];
    cur[slot] = tmp;
    app.globalData.design.yarnSlotOrder = cur;
    this.gestureSnapshot = null;
    this.setData({ selectedSwapSlot: -1 });
    this.syncState('yarn');
    this.redraw(1);
    this.queuePersist(true);
  },

  onRotateYarnSlots() {
    app.haptic();
    this.pushUndoSnapshot();
    const cur = Array.isArray(app.globalData.design.yarnSlotOrder)
      ? app.globalData.design.yarnSlotOrder.slice()
      : [0, 1, 2, 3, 4];
    const rotated = cur.slice(1).concat(cur[0]);
    app.globalData.design.yarnSlotOrder = rotated;
    this.gestureSnapshot = null;
    this.setData({ selectedSwapSlot: -1 });
    this.syncState('yarn');
    this.redraw(1);
    this.queuePersist(true);
  },

  onResetYarnSlots() {
    app.haptic();
    this.pushUndoSnapshot();
    app.globalData.design.yarnSlotOrder = [0, 1, 2, 3, 4];
    this.gestureSnapshot = null;
    this.setData({ selectedSwapSlot: -1 });
    this.syncState('yarn');
    this.redraw(1);
    this.queuePersist(true);
  },

  // -------------------- STAGE 2: WARP-STRIPE SEQUENCE BUILDER --------------------

  onSwitchYarnTab(e) {
    app.haptic();
    this.setData({ yarnTab: e.currentTarget.dataset.tab || 'palettes' }, () => this.syncState('yarn'));
  },

  onSetWarpStripeMode(e) {
    app.haptic();
    const mode = e.currentTarget.dataset.mode === 'full' ? 'full' : 'selvedge';
    this.pushUndoSnapshot();
    app.globalData.design.warpStripeMode = mode;
    // If user switches to Full-Width Stripes while empty, apply the authentic Li Skirt preset immediately
    if (mode === 'full' && (!Array.isArray(app.globalData.design.warpStripeSeq) || app.globalData.design.warpStripeSeq.length === 0)) {
      const skirt = WARP_STRIPE_PRESETS.find((p) => p.id === 'li_skirt');
      if (skirt) app.globalData.design.warpStripeSeq = skirt.seq.map((s) => ({ ...s }));
    }
    this.gestureSnapshot = null;
    this.syncState('yarn');
    this.redraw(1);
    this.queuePersist(true);
  },

  onApplyWarpStripePreset(e) {
    app.haptic();
    const pid = e.currentTarget.dataset.preset;
    const preset = WARP_STRIPE_PRESETS.find((p) => p.id === pid);
    if (!preset) return;
    this.pushUndoSnapshot();
    app.globalData.design.warpStripeMode = preset.mode;
    app.globalData.design.warpStripeSeq = preset.seq.map((s) => ({ ...s }));
    this.gestureSnapshot = null;
    this.syncState('yarn');
    this.redraw(1);
    this.queuePersist(true);
  },

  onPickStripeColor(e) {
    app.haptic();
    const cidx = Math.max(0, Math.min(5, Number(e.currentTarget.dataset.cidx) || 0));
    this.setData({ stripePickColor: cidx });
  },

  onPickStripeEnds(e) {
    app.haptic();
    const ends = Math.max(1, Math.min(12, Number(e.currentTarget.dataset.ends) || 2));
    this.setData({ stripePickEnds: ends });
  },

  onAddWarpStripe() {
    app.haptic();
    this.pushUndoSnapshot();
    const seq = Array.isArray(app.globalData.design.warpStripeSeq)
      ? app.globalData.design.warpStripeSeq.map((s) => ({ ...s }))
      : [];
    if (seq.length >= 16) {
      wx.showToast({ title: this.data.zh ? '最多添加 16 段色条' : 'Max 16 stripe segments', icon: 'none' });
      return;
    }
    seq.push({ colorIdx: this.data.stripePickColor || 0, ends: this.data.stripePickEnds || 2 });
    app.globalData.design.warpStripeSeq = seq;
    this.gestureSnapshot = null;
    this.syncState('yarn');
    this.redraw(1);
    this.queuePersist(true);
  },

  onStepWarpStripeEnds(e) {
    app.haptic();
    const idx = Number(e.currentTarget.dataset.idx);
    const seq = Array.isArray(app.globalData.design.warpStripeSeq)
      ? app.globalData.design.warpStripeSeq.map((s) => ({ ...s }))
      : [];
    if (idx < 0 || idx >= seq.length) return;
    this.pushUndoSnapshot();
    const cycle = [1, 2, 4, 6];
    const cur = seq[idx].ends || 1;
    const next = cycle[(cycle.indexOf(cur) + 1) % cycle.length];
    seq[idx].ends = next;
    app.globalData.design.warpStripeSeq = seq;
    this.gestureSnapshot = null;
    this.syncState('yarn');
    this.redraw(1);
    this.queuePersist(true);
  },

  onRemoveWarpStripe(e) {
    app.haptic();
    const idx = Number(e.currentTarget.dataset.idx);
    const seq = Array.isArray(app.globalData.design.warpStripeSeq)
      ? app.globalData.design.warpStripeSeq.map((s) => ({ ...s }))
      : [];
    if (idx < 0 || idx >= seq.length) return;
    this.pushUndoSnapshot();
    seq.splice(idx, 1);
    app.globalData.design.warpStripeSeq = seq;
    this.gestureSnapshot = null;
    this.syncState('yarn');
    this.redraw(1);
    this.queuePersist(true);
  },

  onClearWarpStripes() {
    app.haptic();
    this.pushUndoSnapshot();
    app.globalData.design.warpStripeSeq = [];
    app.globalData.design.warpStripeMode = 'selvedge';
    this.gestureSnapshot = null;
    this.syncState('yarn');
    this.redraw(1);
    this.queuePersist(true);
  },

  onToggleAllPalettes() {
    app.haptic();
    this._lastPaletteKey = '';
    this.setData({ showAllPalettes: !this.data.showAllPalettes }, () => this.syncState('yarn'));
  },

  onSelectFormat(e) {
    app.haptic();
    this.pushUndoSnapshot();
    const d = app.globalData.design;
    d.format = app.knownFormat(e.currentTarget.dataset.fmt);
    app.ensureFigureSequence(d);
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    if (d.format === 'belt') this.manualRotate = false;
    this.syncState();
    this.redraw(1);
    this.queuePersist(true);
  },

  onSelectWeaveDir(e) {
    app.haptic();
    this.pushUndoSnapshot();
    const wdir = e.currentTarget.dataset.wdir || 'auto';
    app.globalData.design.weaveDir = wdir;
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    this.manualRotate = false;
    this.syncState();
    this.redraw(1);
    this.queuePersist(true);
  },

  onSelectFringeDir(e) {
    app.haptic();
    this.pushUndoSnapshot();
    app.globalData.design.fringeDir = e.currentTarget.dataset.fdir;
    this.syncState();
    this.redraw(1);
    this.queuePersist();
  },

  onSelectBand(e) {
    app.haptic();
    this.pushUndoSnapshot();
    const d = app.globalData.design;
    d.band = e.currentTarget.dataset.id;
    let switched = false;
    // a belt has no side bands (librocade's layout=belt): show the band on the patch
    if (d.format === 'belt') {
      d.format = 'panel';
      switched = true;
    }
    this.syncState();
    this.redraw(1);
    this.queuePersist();
    if (switched) {
      wx.showToast({ title: this.data.zh ? '已切换标准锦片以显示所选花带' : 'Switched to Panel to show border band', icon: 'none', duration: 1500 });
    }
  },

  applyThreadGauge(valInt, withHaptic = true, deferredRedraw = false) {
    if (withHaptic) app.haptic();
    // the slider and presets give thousandths of a cm (librocade's stitch size)
    const tp = app.threadPresets();
    const ts = Math.max(tp.min, Math.min(tp.max, Number(valInt) / 1000));
    const rounded = Math.round(ts * 1000) / 1000;
    app.globalData.design.threadSize = rounded;

    if (deferredRedraw) {
      const spec = app.getThreadSpec(rounded, app.globalData.design.format, app.globalData.design.lattice, app.globalData.design.weaveDir);
      const zh = this.data.zh;
      this.setData({
        threadSliderVal: Math.round(spec.threadSize * 1000),
        threadSizeText: zh ? `${spec.threadSize.toFixed(3)} 厘米 · ${spec.stitchesPerCm} 针/厘米` : `${spec.threadSize.toFixed(3)} cm · ${spec.stitchesPerCm}/cm`,
        resolutionText: zh ? `${spec.sizeText} · ${spec.nc}×${spec.nr} 针` : `${spec.sizeText} · ${spec.nc}×${spec.nr} st`
      });
      if (!this.sliderRedrawTimer) {
        this.sliderRedrawTimer = setTimeout(() => {
          this.sliderRedrawTimer = null;
          this.redraw(1);
        }, 75);
      }
      return;
    }

    if (this.sliderRedrawTimer) {
      clearTimeout(this.sliderRedrawTimer);
      this.sliderRedrawTimer = null;
    }
    this.syncState();
    this.redraw(1);
    this.queuePersist();
  },

  onThreadSliderChanging(e) {
    this.applyThreadGauge(e.detail.value, false, true);
  },

  onThreadSliderChange(e) {
    this.applyThreadGauge(e.detail.value, true, false);
  },

  onPickThreadPreset(e) {
    this.pushUndoSnapshot();
    this.applyThreadGauge(e.currentTarget.dataset.ts, true, false);
  },

  onToggleOption(e) {
    app.haptic();
    this.pushUndoSnapshot();
    const key = e.currentTarget.dataset.key;
    const d = app.globalData.design;
    let switchedMsg = '';
    if (key === 'lattice') {
      d.lattice = d.lattice === 'pinzi' ? 'square' : 'pinzi';
      if (d.lattice === 'pinzi' && d.technique === 'warp_jacquard') {
        d.technique = 'brocade';
      }
    } else if (key === 'customFitMode') {
      d.customFitMode = d.customFitMode === 'stretch' ? 'exact' : 'stretch';
      switchedMsg = d.customFitMode === 'exact'
        ? (this.data.zh ? '已切回按你画的格子一比一原样织出' : 'Exact 1:1 stitch-for-stitch mode')
        : (this.data.zh ? '已切换为自动放大铺满织面' : 'Auto-stretch to fill cloth');
    } else {
      d[key] = !d[key];
      if (key === 'paneSeeds' && d.centreMode !== 'figures') {
        d.format = 'panel';
        d.centreMode = 'figures';
        d.ikat = false;
        switchedMsg = this.data.zh ? '已切至标准纹样片以显示地纹小花' : 'Switched to Panel Motifs for Pane Seeds';
      } else if (key === 'symmetryTB' && d.format === 'belt') {
        d.format = 'panel';
        switchedMsg = this.data.zh ? '已切至标准锦片以对比上下对称' : 'Switched to Patch to show T-B Symmetry';
      }
    }
    this.syncState();
    this.redraw(1);
    this.queuePersist();
    if (switchedMsg) {
      wx.showToast({ title: switchedMsg, icon: 'none', duration: 1500 });
    }
  },

  onCycleSeparator() {
    app.haptic();
    this.pushUndoSnapshot();
    const d = app.globalData.design;
    const order = ['diamonds', 'stripes', 'none'];
    const cur = d.separator || 'diamonds';
    d.separator = order[(order.indexOf(cur) + 1) % order.length];
    let switched = false;
    if (d.centreMode !== 'figures') {
      d.centreMode = 'figures';
      d.ikat = false;
      d.customLayout = 'repeat';
      switched = true;
    }
    this.syncState();
    this.redraw(1);
    this.queuePersist();
    if (switched) {
      wx.showToast({ title: this.data.zh ? '已切至纹样列以显示格位分隔' : 'Switched to Motifs to show dividers', icon: 'none', duration: 1500 });
    }
  },

  stopAnim() {
    if (this.animTimer) { clearInterval(this.animTimer); this.animTimer = null; }
  },

  onWeaveAnimate() {
    app.haptic('medium');
    this.stopAnim();
    this.panX = 0;
    this.panY = 0;
    this.userScale = 1.0;
    this.isInteracting = false;
    this.setData({ activeSheet: '', viewMode: 'face', zoomLevel: 'full' });
    let step = 0;
    const total = 56;
    this.animTimer = setInterval(() => {
      step++;
      this.redraw(step / total);
      if (step >= total) this.stopAnim();
    }, 36);
  },

  onGoDoodle() {
    app.haptic();
    this.flushPersist(false);
    this.setData({ activeSheet: '' });
    app.globalData.pendingCreateTab = 'doodle';
    wx.switchTab({ url: '/pages/create/index' });
  },

  onGoPhoto() {
    app.haptic();
    const zh = this.data.zh;
    app.guideRegistrationIfNeeded(zh, zh ? '拍照换纹' : 'photo scanning', () => {
      this.flushPersist(false);
      this.setData({ activeSheet: '' });
      app.globalData.pendingCreateTab = 'upload';
      wx.switchTab({ url: '/pages/create/index' });
    });
  },

  // -------------------- EXPORT & ZERO-TYPING SHARE SUITE --------------------

  onSetExportKind(e) {
    app.haptic();
    const kind = e.currentTarget.dataset.kind;
    this.setData({ exportKind: kind }, () => {
      setTimeout(() => this.drawExportThumb(), 40);
      this.queuePersist();
    });
  },

  onSelectExportBg(e) {
    app.haptic();
    this.setData({ exportBg: e.currentTarget.dataset.bg }, () => {
      this.drawExportThumb();
      this.scheduleShareCardRender();
      this.queuePersist();
    });
  },

  onSelectBlessing(e) {
    app.haptic();
    const bid = e.currentTarget.dataset.id;
    const b = BLESSINGS.find((x) => x.id === bid) || BLESSINGS[0];
    this.setData({
      blessingId: bid,
      customTitle: b.empty ? '' : (this.data.zh ? b.zh : b.en)
    }, () => {
      this.drawExportThumb();
      this.scheduleShareCardRender();
      this.queuePersist();
    });
  },

  onSelectSubtitlePreset(e) {
    app.haptic();
    const pid = e.currentTarget.dataset.id;
    this.setData({
      subtitlePresetId: pid,
      customSubtitle: resolveSubtitlePreset(pid, this.data.zh)
    }, () => {
      this.drawExportThumb();
      this.queuePersist();
    });
  },

  onToggleCustomTextInput() {
    app.haptic();
    this.setData({ showCustomTextInput: !this.data.showCustomTextInput });
  },

  onPostcardTitleInput(e) {
    this.setData({
      blessingId: '',
      customTitle: e.detail.value
    });
    this.scheduleExportThumb();
    this.scheduleShareCardRender();
    this.queuePersist();
  },

  onPostcardSubtitleInput(e) {
    this.setData({
      subtitlePresetId: '',
      customSubtitle: e.detail.value
    });
    this.scheduleExportThumb();
    this.queuePersist();
  },

  onClearPostcardText() {
    app.haptic();
    this.setData({
      blessingId: 'none',
      subtitlePresetId: 'none',
      customTitle: '',
      customSubtitle: ''
    }, () => {
      this.drawExportThumb();
      this.scheduleShareCardRender();
      this.queuePersist();
    });
  },

  onSetSealPreset(e) {
    app.haptic();
    const val = String(e.currentTarget.dataset.seal || '').slice(0, 4);
    this.setData({
      sealText: val,
      showSealInput: false
    }, () => {
      this.drawExportThumb();
      this.queuePersist();
    });
  },

  onToggleSealInput() {
    app.haptic();
    this.setData({ showSealInput: !this.data.showSealInput });
  },

  onSealTextInput(e) {
    const val = String((e && e.detail && e.detail.value) || '').slice(0, 4);
    this.setData({ sealText: val });
    this.scheduleExportThumb();
    this.queuePersist();
  },

  onOpenArtisanSpec() {
    app.haptic();
    this.flushPersist(false);
    this.setData({ activeSheet: '' });
    wx.navigateTo({ url: '/packages/artisan/spec/index' });
  },

  onSelectMockupScene(e) {
    app.haptic();
    const sc = e.currentTarget.dataset.scene;
    if (!sc) return;
    this.setData({ mockupScene: sc }, () => {
      this.drawExportThumb();
      this.queuePersist();
    });
  },

  onToggleRemixQr() {
    app.haptic();
    this.setData({ showRemixQr: !this.data.showRemixQr }, () => {
      this.drawExportThumb();
      this.queuePersist();
    });
  },

  onCopyRemixCode() {
    app.haptic('medium');
    const zh = this.data.zh;
    const code = encodeRemixCode(app.globalData.design);
    wx.setClipboardData({
      data: code,
      success: () => {
        wx.showToast({
          title: zh ? `已复制续织码：${code.slice(0, 12)}…` : `Copied ${code.slice(0, 12)}…`,
          icon: 'none',
          duration: 2000
        });
      }
    });
  },

  onImportRemixCode() {
    app.haptic();
    const zh = this.data.zh;
    wx.showModal({
      title: zh ? '输入好友 32 位续织码' : 'Load 32-Char Remix Code',
      editable: true,
      placeholderText: 'LB3-XXXX-XXXX-XXXX-XXXX-XXXX',
      confirmText: zh ? '立即续织' : 'Load',
      success: (res) => {
        if (!res.confirm) return;
        const decoded = decodeRemixCode(String(res.content || '').trim());
        if (!decoded) {
          wx.showToast({
            title: zh ? '续织码无效，请检查是否完整复制' : 'Invalid remix code — please check and retry',
            icon: 'none'
          });
          return;
        }
        this.pushUndoSnapshot();
        Object.assign(app.globalData.design, decoded);
        app.ensureFigureSequence(app.globalData.design);
        this.gestureSnapshot = null;
        this.panX = 0;
        this.panY = 0;
        this.userScale = 1.0;
        this.setData({ activeSheet: '' });
        this.syncState();
        this.redraw(1);
        this.queuePersist(true);
        wx.showToast({
          title: zh ? '已加载好友同款黎锦 ✨' : 'Loaded shared brocade ✨',
          icon: 'success'
        });
      }
    });
  },

  scheduleExportThumb() {
    if (this.exportThumbTimer) clearTimeout(this.exportThumbTimer);
    this.exportThumbTimer = setTimeout(() => this.drawExportThumb(), 120);
  },

  renderExportToCtx(ctx, w, h, highQuality = false) {
    const woven = app.buildCurrentWoven();
    const pal = PALETTES[app.globalData.design.palette] || PALETTES.hainan_indigo || PALETTES.cobalt;
    const clothGroundHex = pal.paneGround || pal.ground;
    const kind = this.data.exportKind;
    const bgStyle = this.data.exportBg || 'paper';
    const remixCode = this.data.showRemixQr ? encodeRemixCode(app.globalData.design) : '';

    if (kind === 'card') {
      const meta = app.getShareMeta({
        customTitle: this.data.customTitle,
        blessingId: this.data.blessingId
      });
      renderShareCard(ctx, woven, w, h, {
        bgStyle,
        clothGroundHex,
        title: meta.cardTitle,
        subtitle: meta.cardSubtitle,
        highQuality
      });
    } else if (kind === 'mockup') {
      renderProductMockup(ctx, woven, w, h, this.data.mockupScene || 'frame', {
        bgStyle,
        clothGroundHex,
        highQuality,
        title: this.data.customTitle,
        subtitle: this.data.customSubtitle,
        sealText: this.data.sealText || '',
        showRemixQr: !!this.data.showRemixQr,
        remixCode
      });
    } else if (kind === 'wallpaper') {
      renderWallpaper(ctx, woven, w, h, clothGroundHex, bgStyle, { highQuality });
    } else if (kind === 'draft') {
      renderDraft(ctx, woven, w, h, {
        draftMode: app.globalData.design.lattice === 'pinzi' ? 'pinzi' : 'square',
        guides: 8,
        highlightPinzi: false
      });
    } else {
      renderPostcard(ctx, woven, w, h, this.data.customTitle, this.data.customSubtitle, bgStyle, clothGroundHex, {
        highQuality,
        sealText: this.data.sealText || '',
        showRemixQr: !!this.data.showRemixQr,
        remixCode
      });
    }
  },

  drawExportThumb() {
    const q = wx.createSelectorQuery().in(this);
    q.select('#exportThumbCanvas').fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node || res[0].width <= 0) return;
      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      const dpr = this.canvasDpr || 2;
      canvas.width = Math.round(res[0].width * dpr);
      canvas.height = Math.round(res[0].height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.renderExportToCtx(ctx, res[0].width, res[0].height, false);
    });
  },

  onSetExportImgFormat(e) {
    app.haptic();
    const fmt = e.currentTarget.dataset.fmt === 'jpg' ? 'jpg' : 'png';
    this.setData({ exportImgFormat: fmt });
  },

  renderHdTempFile(cb, imgFmtOverride) {
    const kind = this.data.exportKind;
    const fileType = (imgFmtOverride || this.data.exportImgFormat) === 'jpg' ? 'jpg' : 'png';
    // Print/Retina Ultra-HD output dimensions (4x pixel count vs earlier 1200x1500, within 4096px GPU texture cap)
    const outW = kind === 'wallpaper' ? 1620 : (kind === 'card' ? 2000 : 2400);
    const outH = kind === 'wallpaper' ? 3510 : (kind === 'card' ? 1600 : (kind === 'draft' ? 1920 : 3000));

    const q = wx.createSelectorQuery().in(this);
    q.select('#hdExportCanvas').fields({ node: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) { cb(null); return; }
      try {
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        canvas.width = outW;
        canvas.height = outH;
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, outW, outH);
        this.renderExportToCtx(ctx, outW, outH, true);
        wx.canvasToTempFilePath({
          canvas,
          x: 0, y: 0, width: outW, height: outH,
          destWidth: outW, destHeight: outH,
          fileType,
          quality: fileType === 'jpg' ? 0.95 : 1,
          success: (tmp) => cb(tmp && tmp.tempFilePath ? tmp.tempFilePath : null),
          fail: () => cb(null)
        });
      } catch (err) {
        console.error('[librocade] HD render error:', err);
        cb(null);
      }
    });
  },

  onPreviewExportImage() {
    app.haptic();
    this.renderHdTempFile((filePath) => {
      if (!filePath) return;
      wx.previewImage({
        current: filePath,
        urls: [filePath]
      });
    });
  },

  onQuickShareImage() {
    if (this.data.sharingImg) return;
    app.haptic();
    this.setData({ sharingImg: true });
    this.renderHdTempFile((filePath) => {
      this.setData({ sharingImg: false });
      if (!filePath) {
        wx.showToast({ title: this.data.zh ? '生成失败' : 'Failed', icon: 'none' });
        return;
      }
      if (!app.globalData.isDesktop && wx.showShareImageMenu) {
        wx.showShareImageMenu({
          path: filePath,
          fail: (err) => {
            if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) return;
            wx.previewImage({ current: filePath, urls: [filePath] });
          }
        });
      } else {
        app.saveImageSmart(filePath, this.data.zh);
      }
    });
  },

  onSaveToAlbum() {
    if (this.data.savingPng) return;
    app.haptic();
    this.setData({ savingPng: true });
    this.renderHdTempFile((filePath) => {
      if (!filePath) {
        this.setData({ savingPng: false });
        wx.showToast({ title: this.data.zh ? '导出失败' : 'Failed', icon: 'none' });
        return;
      }
      app.saveImageSmart(filePath, this.data.zh, (ok) => {
        this.setData({ savingPng: false });
        if (ok && !app.globalData.isDesktop) {
          wx.showToast({ title: this.data.zh ? '已保存到相册' : 'Saved to album', icon: 'success' });
        }
      });
    });
  },

  onExportJpg() {
    if (this.data.sharingImg) return;
    app.haptic();
    this.setData({ sharingImg: true });
    this.renderHdTempFile((filePath) => {
      this.setData({ sharingImg: false });
      if (!filePath) {
        wx.showToast({ title: this.data.zh ? 'JPG 生成失败' : 'JPG failed', icon: 'none' });
        return;
      }
      if (!app.globalData.isDesktop && wx.showShareImageMenu) {
        wx.showShareImageMenu({
          path: filePath,
          fail: (err) => {
            if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) return;
            wx.previewImage({ current: filePath, urls: [filePath] });
          }
        });
      } else {
        app.saveImageSmart(filePath, this.data.zh);
      }
    }, 'jpg');
  },

  onExportFile(e) {
    app.haptic();
    const fmt = e.currentTarget.dataset.fmt;
    try {
      const woven = app.buildCurrentWoven();
      const meta = app.getShareMeta();
      const title = meta.formatEn || 'Li Brocade Pinzi Cloth';
      let content = null;
      let isBinary = false;
      let fileName = `librocade-pinzi.${fmt}`;

      if (fmt === 'booklet-color') {
        content = generateWeavingBookletPdf(woven, { title: `${title} - Weaving Booklet`, monochrome: false });
        isBinary = true;
        fileName = 'librocade-weaving-booklet-color.pdf';
      } else if (fmt === 'booklet-bw') {
        content = generateWeavingBookletPdf(woven, { title: `${title} - B&W Symbol Booklet`, monochrome: true });
        isBinary = true;
        fileName = 'librocade-weaving-booklet-bw.pdf';
      } else if (fmt === 'blank-paper') {
        const lat = (woven && woven.panel && woven.panel.lattice) || 'pinzi';
        content = generateBlankPaperPdf({ lattice: lat, cols: 60, rows: 40 });
        isBinary = true;
        fileName = lat === 'pinzi' ? 'librocade-blank-pinzi-paper.pdf' : 'librocade-blank-square-paper.pdf';
      } else if (fmt === 'pdf') {
        content = generatePdf(woven, { title: `${title} - Vector Chart`, showGrid: true });
        isBinary = true;
      } else if (fmt === 'svg-cad') {
        content = generateVectorChartSvg(woven, `${title} CAD Vector`, { showGrid: true });
        fileName = 'librocade-cad-vector.svg';
      } else if (fmt === 'svg') {
        content = generateSvg(woven, title);
      } else if (fmt === 'wif') {
        content = generateWif(woven, 'Li Brocade Pinzi Draft');
      } else if (fmt === 'tif') {
        content = generateTiff1Bit(woven);
        isBinary = true;
        fileName = 'librocade-1bit.tif';
      } else if (fmt === 'bmp') {
        content = generateBmp(woven, { scale: 1 });
        isBinary = true;
        fileName = 'librocade-jacquard.bmp';
      } else if (fmt === 'ep') {
        content = generateEp(woven, title);
        isBinary = true;
        fileName = 'librocade-jacquard.ep';
      } else if (fmt === 'wea') {
        content = generateWea(woven, title);
        fileName = 'librocade-weave.wea';
      } else if (fmt === 's01') {
        content = generateS01(woven, title);
        isBinary = true;
        fileName = 'librocade-card.s01';
      } else if (fmt === 'dat') {
        content = generateDat(woven, title);
        isBinary = true;
        fileName = 'librocade-matrix.dat';
      } else if (fmt === 'dst') {
        content = generateDst(woven, title);
        isBinary = true;
        fileName = 'librocade-embroidery.dst';
      } else if (fmt === 'pes') {
        content = generatePes(woven, title);
        isBinary = true;
        fileName = 'librocade-brother.pes';
      } else if (fmt === 'exp') {
        content = generateExp(woven);
        isBinary = true;
        fileName = 'librocade-melco.exp';
      } else if (fmt === 'jef') {
        content = generateJef(woven);
        isBinary = true;
        fileName = 'librocade-janome.jef';
      } else if (fmt === 'vp3') {
        content = generateVp3(woven, title);
        isBinary = true;
        fileName = 'librocade-pfaff.vp3';
      } else if (fmt === 'txt') {
        content = generateChart(woven, 'txt');
      } else if (fmt === 'csv') {
        content = generateChart(woven, 'csv');
      } else if (fmt === 'json') {
        content = generateJson(woven, title);
      } else {
        return;
      }

      const fs = wx.getFileSystemManager();
      const filePath = `${wx.env.USER_DATA_PATH}/${fileName}`;
      if (isBinary) {
        fs.writeFileSync(filePath, content);
      } else {
        fs.writeFileSync(filePath, content, 'utf8');
      }

      app.saveFileSmart(filePath, fileName, {
        zh: this.data.zh,
        isBinary,
        textContent: isBinary ? null : content,
        fmt: (fmt === 'booklet-color' || fmt === 'booklet-bw' || fmt === 'blank-paper') ? 'pdf' : fmt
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
      success: () => wx.showToast({ title: this.data.zh ? 'LaTeX 已复制' : 'LaTeX copied', icon: 'success' }),
      fail: (err) => app.explainPermissionFailure(err, this.data.zh)
    });
  },

  onShareAppMessage() {
    this.flushPersist(true);
    const meta = app.getShareMeta({
      customTitle: this.data.customTitle,
      blessingId: this.data.blessingId
    });
    const res = {
      title: meta.shareTitle,
      path: meta.path
    };
    if (this.shareImageUrl) res.imageUrl = this.shareImageUrl;
    return res;
  },

  onShareTimeline() {
    this.flushPersist(true);
    const meta = app.getShareMeta({
      customTitle: this.data.customTitle,
      blessingId: this.data.blessingId
    });
    const res = {
      title: meta.shareTitle,
      query: meta.query
    };
    if (this.shareImageUrl) res.imageUrl = this.shareImageUrl;
    return res;
  }
});
