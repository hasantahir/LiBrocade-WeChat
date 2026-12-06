// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
const app = getApp();
const { PALETTES, PALETTE_LIST } = require('../../engine/palettes');
const {
  CENTRE_MODES, FIGURE_CATEGORIES, FIGURE_META, FIGURE_LIST,
  getFigure, BANDS, STORIES, BLESSINGS, SUBTITLE_PRESETS
} = require('../../engine/motifs');
const {
  composeSingleMotif, weavePanel,
  generateWif, generateSvg, generateChart, generateJson, generateLatex
} = require('../../engine/pinzi');
const {
  renderCloth, renderDraft, renderWallpaper, renderPostcard, renderShareCard
} = require('../../engine/renderer');
const storage = require('../../engine/storage');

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

Page({
  data: {
    zh: true,
    canvasReady: false,
    navTop: 48,
    navHeight: 32,
    navRightPad: 100,
    isLandscape: false,
    isRotated: false,
    canUndo: false,
    showSharedBanner: false,
    hasPreviousDraft: false,
    design: {},
    viewMode: 'face',
    zoomLevel: 'full',
    draftMode: 'pinzi',
    activeSheet: '',
    sheetTitle: '',
    craftTab: 'format',
    exportTab: 'visual',
    activeGroundHex: '#2C5A80',
    activeThreadHex: '#E8DFB8',
    stories: [],
    recentDesigns: [],
    centreModes: CENTRE_MODES,
    centreLabel: '纹样列',
    centreDesc: '',
    activeSlot: -1, // -1 = All slots, 0..n-1 = specific middle-pane cell
    slotItems: [],
    activeSlotFigure: 'coconut',
    categories: FIGURE_CATEGORIES,
    activeCategory: 'heritage',
    recentMotifItems: [],
    visibleFigures: FIGURE_CATEGORIES[0].figures,
    displayedPalettes: [],
    totalPaletteCount: PALETTE_LIST.length,
    showAllPalettes: false,
    bands: BANDS,
    blessings: BLESSINGS,
    subtitlePresets: SUBTITLE_PRESETS,
    exportKind: 'postcard',
    exportBg: 'paper',
    exportBgList: EXPORT_BG_LIST,
    blessingId: 'coconut',
    subtitlePresetId: 'pinzi',
    customTitle: '椰风海韵',
    customSubtitle: '海南黎锦 · 踞腰织机品字斜格',
    showCustomTextInput: false,
    savingPng: false,
    sharingImg: false,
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
  lastWoven: null,
  mixIdx: 0,
  undoStack: [],
  shareImageUrl: '',
  shareImageKey: '',
  shareRenderTimer: null,
  sliderRedrawTimer: null,
  exportThumbTimer: null,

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
    this.setData({
      ...nav,
      zh,
      stories: enrichedStories,
      viewMode: ui.viewMode || 'face',
      zoomLevel: ui.zoomLevel || 'full',
      exportKind: pc.exportKind || 'postcard',
      exportBg: pc.exportBg || 'paper',
      blessingId,
      subtitlePresetId,
      customTitle,
      customSubtitle,
      showSharedBanner: !!app.globalData.launchedFromShare,
      hasPreviousDraft: !!app.globalData.previousDraft
    });
  },

  onShow() {
    const nav = app.computeNavMetrics();
    const patch = { ...nav };
    if (app.globalData.pendingStudioMode) {
      patch.viewMode = app.globalData.pendingStudioMode;
      app.globalData.pendingStudioMode = '';
      this.panX = 0;
      this.panY = 0;
      this.userScale = 1.0;
    }
    this.setData(patch);
    this.syncState();
    this.initAndDraw();
  },

  onHide() {
    this.stopAnim();
    this.flushPersist(true);
  },

  onUnload() {
    this.stopAnim();
    if (this.shareRenderTimer) clearTimeout(this.shareRenderTimer);
    if (this.sliderRedrawTimer) clearTimeout(this.sliderRedrawTimer);
    if (this.exportThumbTimer) clearTimeout(this.exportThumbTimer);
    this.flushPersist(true);
  },

  getPostcardState() {
    return {
      exportKind: this.data.exportKind,
      exportBg: this.data.exportBg,
      blessingId: this.data.blessingId,
      subtitlePresetId: this.data.subtitlePresetId,
      customTitle: this.data.customTitle,
      customSubtitle: this.data.customSubtitle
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
      figureSequence: Array.isArray(d.figureSequence) ? d.figureSequence.slice() : []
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

  /**
   * Handle portrait <-> landscape rotation and iPad/foldable window resizing cleanly.
   */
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

  getMotifShortName(figId, zh) {
    if (figId === 'custom') {
      const cm = app.globalData.customMotif;
      return cm ? (zh ? (cm.nameZh || '自定') : (cm.nameEn || 'Custom')) : (zh ? '自定' : 'Custom');
    }
    const meta = FIGURE_META[figId];
    return meta ? (zh ? meta.nameZh : meta.nameEn) : figId;
  },

  buildRecentMotifItems() {
    const ids = storage.loadRecentMotifs();
    return ids
      .map((id) => FIGURE_META[id])
      .filter(Boolean)
      .map((m) => ({ id: m.id, nameZh: m.nameZh, nameEn: m.nameEn }));
  },

  syncState() {
    const zh = app.globalData.lang === 'zh';
    const d = app.globalData.design;
    const seq = app.ensureFigureSequence(d);
    const pal = PALETTES[d.palette] || PALETTES.cobalt;
    const cm = app.globalData.customMotif;
    const spec = app.getThreadSpec(d.threadSize, d.format, d.lattice);

    let activeSlot = this.data.activeSlot;
    if (activeSlot >= seq.length) activeSlot = -1;
    const activeSlotFigure = activeSlot >= 0 ? seq[activeSlot] : seq[0];

    const recentMotifItems = this.buildRecentMotifItems();
    let catId = this.data.activeCategory;
    let visibleFigures = [];
    if (catId === 'recent' && recentMotifItems.length > 0) {
      visibleFigures = recentMotifItems;
    } else {
      if (activeSlotFigure && activeSlotFigure !== 'custom' && FIGURE_META[activeSlotFigure] && catId !== 'recent') {
        catId = FIGURE_META[activeSlotFigure].category;
      }
      const catObj = FIGURE_CATEGORIES.find((c) => c.id === catId) || FIGURE_CATEGORIES[0];
      catId = catObj.id;
      visibleFigures = catObj.figures;
    }

    const displayedPalettes = this.data.showAllPalettes
      ? PALETTE_LIST
      : PALETTE_LIST.filter((p) => p.id === 'photo' || CORE_PALETTE_IDS.indexOf(p.id) >= 0);

    const cmObj = CENTRE_MODES.find((m) => m.id === d.centreMode) || CENTRE_MODES[0];
    const sepMapZh = { diamonds: '菱形', stripes: '经条', none: '无' };
    const sepMapEn = { diamonds: 'Diamonds', stripes: 'Stripes', none: 'None' };
    const sep = d.separator || 'diamonds';
    const recentDesigns = storage.loadRecentDesigns();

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
      activeCategory: catId,
      recentMotifItems,
      visibleFigures,
      displayedPalettes,
      totalPaletteCount: PALETTE_LIST.length,
      recentDesigns,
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
            const patch = { screening: wovenTile.screening };
            if (!this.data.canvasReady) patch.canvasReady = true;
            this.setData(patch);
          } else {
            const wovenField = app.buildCurrentWoven({
              lattice: draftMode === 'square' ? 'square' : 'pinzi',
              skewTest: draftMode === 'skewed'
            });
            renderDraft(ctx, wovenField, w, h, {
              draftMode,
              guides: 8,
              highlightPinzi: false
            });
            const patch = { screening: wovenField.screening };
            if (!this.data.canvasReady) patch.canvasReady = true;
            this.setData(patch);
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

        const patch = {};
        if (!this.data.canvasReady) patch.canvasReady = true;
        if (this.data.isRotated !== rotate90) {
          patch.screening = woven.screening;
          patch.isRotated = rotate90;
        } else if (this.lastWoven !== woven) {
          patch.screening = woven.screening;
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
    this.shareRenderTimer = setTimeout(() => {
      this.shareRenderTimer = null;
      this.prepareShareCardImage();
    }, 280);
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
        const outH = 480; // exact 5:4 WeChat chat card ratio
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

  // -------------------- NAVIGATION & SHEETS --------------------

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
    this.scheduleShareCardRender();
    this.queuePersist();
    if (this.data.activeSheet) {
      this.setData({ sheetTitle: this.getSheetTitle(this.data.activeSheet) });
      if (this.data.activeSheet === 'export' && this.data.exportTab === 'visual') {
        setTimeout(() => this.drawExportThumb(), 50);
      }
    }
  },

  getSheetTitle(key) {
    const zh = app.globalData.lang === 'zh';
    const map = {
      style:  zh ? '精选风格 · 一键套用' : 'Curated Styles',
      motif:  zh ? '中心织面 · 纹样与满地锦纹' : 'Middle Pane · Motifs & Fields',
      yarn:   zh ? '纱线配色' : 'Yarn Palettes',
      craft:  zh ? '幅面、粗细与工艺' : 'Format, Gauge & Craft',
      export: zh ? '分享卡片与导出' : 'Share & Export'
    };
    return map[key] || '';
  },

  onOpenSheet(e) {
    app.haptic();
    const key = e.currentTarget.dataset.sheet;
    if (key === 'style') {
      this.setData({ recentDesigns: storage.loadRecentDesigns() });
    }
    this.setData({ activeSheet: key, sheetTitle: this.getSheetTitle(key) });
  },

  onOpenExport() {
    app.haptic();
    this.setData({
      activeSheet: 'export',
      exportTab: 'visual',
      sheetTitle: this.getSheetTitle('export')
    }, () => {
      setTimeout(() => {
        this.drawExportThumb();
        this.prepareShareCardImage();
      }, 50);
    });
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
    this.setData({ viewMode: next }, () => {
      this.redraw(1);
      this.queuePersist();
    });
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
    this.pushUndoSnapshot();
    const mode = e.currentTarget.dataset.mode;
    const d = app.globalData.design;
    if (String(d.format || '').startsWith('heritage_')) {
      d.format = 'panel';
    }
    d.centreMode = mode;
    d.ikat = mode === 'ikat';
    this.syncState();
    this.redraw(1);
    this.queuePersist();
  },

  onSelectSlot(e) {
    app.haptic();
    const slot = Number(e.currentTarget.dataset.slot);
    this.setData({ activeSlot: slot }, () => this.syncState());
  },

  onMixMotifs() {
    app.haptic('medium');
    this.pushUndoSnapshot();
    const d = app.globalData.design;
    const preset = MIX_PRESETS[this.mixIdx % MIX_PRESETS.length];
    this.mixIdx++;
    const spec = app.getThreadSpec(d.threadSize, d.format, d.lattice);
    d.centreMode = 'figures';
    d.ikat = false;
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
      const spec = app.getThreadSpec(d.threadSize, d.format, d.lattice);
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
    this.queuePersist(true);
  },

  onSelectCategory(e) {
    app.haptic();
    const id = e.currentTarget.dataset.id;
    if (id === 'recent') {
      const items = this.buildRecentMotifItems();
      this.setData({ activeCategory: 'recent', recentMotifItems: items, visibleFigures: items });
      return;
    }
    const cat = FIGURE_CATEGORIES.find((c) => c.id === id) || FIGURE_CATEGORIES[0];
    this.setData({ activeCategory: cat.id, visibleFigures: cat.figures });
  },

  onSelectFigure(e) {
    app.haptic();
    this.pushUndoSnapshot();
    const fid = e.currentTarget.dataset.id;
    const d = app.globalData.design;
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
    if (fid !== 'custom') storage.pushRecentMotif(fid);
    this.syncState();
    this.redraw(1);
    this.queuePersist(true);
  },

  onSelectPalette(e) {
    app.haptic();
    this.pushUndoSnapshot();
    app.globalData.design.palette = e.currentTarget.dataset.id;
    this.syncState();
    this.redraw(1);
    this.queuePersist(true);
  },

  onToggleAllPalettes() {
    app.haptic();
    this.setData({ showAllPalettes: !this.data.showAllPalettes }, () => this.syncState());
  },

  onSelectFormat(e) {
    app.haptic();
    this.pushUndoSnapshot();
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
    app.globalData.design.band = e.currentTarget.dataset.id;
    this.syncState();
    this.redraw(1);
    this.queuePersist();
  },

  applyThreadGauge(valInt, withHaptic = true, deferredRedraw = false) {
    if (withHaptic) app.haptic();
    const ts = Math.max(0.06, Math.min(0.16, Number(valInt) / 100));
    const rounded = Math.round(ts * 100) / 100;
    app.globalData.design.threadSize = rounded;

    if (deferredRedraw) {
      // Immediate numeric readout for perceived speed; throttle expensive cloth reweave
      const spec = app.getThreadSpec(rounded, app.globalData.design.format, app.globalData.design.lattice);
      const zh = this.data.zh;
      this.setData({
        threadSliderVal: Math.round(spec.threadSize * 100),
        threadSizeText: `${spec.threadSize.toFixed(2)} cm`,
        resolutionText: zh ? `${spec.nc}×${spec.nr} 针` : `${spec.nc}×${spec.nr} st`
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
    if (key === 'lattice') d.lattice = d.lattice === 'pinzi' ? 'square' : 'pinzi';
    else d[key] = !d[key];
    this.syncState();
    this.redraw(1);
    this.queuePersist();
  },

  onCycleSeparator() {
    app.haptic();
    this.pushUndoSnapshot();
    const order = ['diamonds', 'stripes', 'none'];
    const cur = app.globalData.design.separator || 'diamonds';
    app.globalData.design.separator = order[(order.indexOf(cur) + 1) % order.length];
    this.syncState();
    this.redraw(1);
    this.queuePersist();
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
    this.flushPersist(false);
    this.setData({ activeSheet: '' });
    wx.navigateTo({ url: '/pages/create/index' });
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

    if (kind === 'card') {
      const meta = app.getShareMeta({
        customTitle: this.data.customTitle,
        blessingId: this.data.blessingId
      });
      renderShareCard(ctx, woven, w, h, {
        bgStyle,
        clothGroundHex,
        title: meta.cardTitle,
        subtitle: meta.cardSubtitle
      });
    } else if (kind === 'wallpaper') {
      renderWallpaper(ctx, woven, w, h, clothGroundHex, bgStyle);
    } else if (kind === 'draft') {
      renderDraft(ctx, woven, w, h, {
        draftMode: app.globalData.design.lattice === 'pinzi' ? 'pinzi' : 'square',
        guides: 8,
        highlightPinzi: false,
        seal: true
      });
    } else {
      renderPostcard(ctx, woven, w, h, this.data.customTitle, this.data.customSubtitle, bgStyle, clothGroundHex);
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
      this.renderExportToCtx(ctx, res[0].width, res[0].height);
    });
  },

  renderHdTempFile(cb) {
    const kind = this.data.exportKind;
    const outW = kind === 'wallpaper' ? 1080 : (kind === 'card' ? 1000 : 1200);
    const outH = kind === 'wallpaper' ? 2340 : (kind === 'card' ? 800 : (kind === 'draft' ? 960 : 1500));

    const q = wx.createSelectorQuery().in(this);
    q.select('#hdExportCanvas').fields({ node: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) { cb(null); return; }
      try {
        const canvas = res[0].node;
        const ctx = canvas.getContext('2d');
        canvas.width = outW;
        canvas.height = outH;
        this.renderExportToCtx(ctx, outW, outH);
        wx.canvasToTempFilePath({
          canvas,
          x: 0, y: 0, width: outW, height: outH,
          destWidth: outW, destHeight: outH,
          fileType: 'png',
          success: (tmp) => cb(tmp && tmp.tempFilePath ? tmp.tempFilePath : null),
          fail: () => cb(null)
        });
      } catch (err) {
        console.error('[librocade] HD render error:', err);
        cb(null);
      }
    });
  },

  /**
   * Native WeChat full-screen image preview on thumbnail tap (supports native pinch & long-press save).
   */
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

  /**
   * Native WeChat Share Image Menu (zero upfront album-permission wall: user can send directly to
   * a chat, favorite, or save to album from WeChat's built-in sheet).
   */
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
      if (wx.showShareImageMenu) {
        wx.showShareImageMenu({
          path: filePath,
          fail: (err) => {
            if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) return;
            wx.previewImage({ current: filePath, urls: [filePath] });
          }
        });
      } else {
        wx.previewImage({ current: filePath, urls: [filePath] });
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
      wx.saveImageToPhotosAlbum({
        filePath,
        success: () => {
          this.setData({ savingPng: false });
          wx.showToast({ title: this.data.zh ? '已保存到相册' : 'Saved to album', icon: 'success' });
        },
        fail: (err) => {
          this.setData({ savingPng: false });
          app.explainPermissionFailure(err, this.data.zh);
        }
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
