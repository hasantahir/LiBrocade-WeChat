// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
const app = getApp();
const { PALETTES, setPhotoPalette, makeDrawnPalette } = require('../../engine/palettes');
const { DOODLE_TEMPLATES, SAMPLE_TXT_CHART, BANDS, STAMP_LIBRARY, getStampMotif, stampMotifOntoDoodleGrid } = require('../../engine/motifs');
const { composeSingleMotif, composeBandPreview, weavePanel, WARP_JACQUARD_PRESETS, buildWarpJacquardColumnHexes } = require('../../engine/pinzi');
const { renderCloth, renderDraft, renderArtisanChart } = require('../../engine/renderer');
const {
  analyzePhotoQuality,
  extractColorScheme,
  detectBorderBand,
  cropRgbaRegion,
  rgbaToMotif,
  trimMotifGrid,
  parseMotifFile,
  generateSampleBitmap,
  evaluateMotifWeavability,
  despeckleGrid,
  detectInherentSymmetry,
  mirrorGridX,
  mirrorGridQuad
} = require('../../engine/importer');
const storage = require('../../engine/storage');
const terms = require('../../engine/terms');
const guide = require('../../engine/guide');
const { recognizeTraditionalSymbol } = require('../../engine/symbol-recognizer');
const {
  samplePixelColor,
  floodFillGrid,
  createHistoryStack,
  importMotifToGrid,
  convertGridLattice,
  gridSignature,
  createCleanDiamondStarter,
  scaleTemplateToGrid,
  placeTemplateUnscaled,
  createLegacyDiamondStarter,
  resampleGridToSize,
  computeStarterFitZoom,
  getStampOffsets,
  analyzeGridSymmetry,
  fixGridLeftRightSymmetry
} = require('../../engine/pixel-ops');
const { generateBlankPaperPdf } = require('../../engine/exporters');

const MAX_DOODLE_UNDO = 24;
const MIN_DOODLE_SIZE = 11;
const MAX_DOODLE_SIZE = 181;
// High-contrast artisanal graph-paper ink colours (crystal clear on warm cream #FAF6EE paper)
const PAPER_INK_COLORS = ['#FAF6EE', '#1E3F66', '#C23E32', '#D49226', '#2B7A57', '#6E4B9E'];
const PAPER_INK_NAMES_ZH = ['底纸', '靛蓝', '朱砂', '姜黄', '翠绿', '绛紫'];
const PAPER_INK_NAMES_EN = ['Paper', 'Indigo', 'Crimson', 'Ochre', 'Jade', 'Plum'];
const CLASSIC_PEN_COLORS = [
  { hex: '#1E3F66', nameZh: '靛蓝', nameEn: 'Indigo' },
  { hex: '#232326', nameZh: '墨黑', nameEn: 'Ink' },
  { hex: '#C23E32', nameZh: '朱砂', nameEn: 'Crimson' },
  { hex: '#D94B78', nameZh: '玫红', nameEn: 'Rose' },
  { hex: '#E07A28', nameZh: '橘橙', nameEn: 'Orange' },
  { hex: '#D49226', nameZh: '姜黄', nameEn: 'Ochre' },
  { hex: '#2B7A57', nameZh: '翠绿', nameEn: 'Jade' },
  { hex: '#5E9B3C', nameZh: '草绿', nameEn: 'Leaf' },
  { hex: '#2E77B8', nameZh: '海蓝', nameEn: 'Azure' },
  { hex: '#6E4B9E', nameZh: '绛紫', nameEn: 'Plum' }
];
const WARP_INK_OPTIONS = [
  { hex: '#1E3F66', nameZh: '靛蓝', nameEn: 'Indigo' },
  { hex: '#232326', nameZh: '墨黑', nameEn: 'Black' },
  { hex: '#C23E32', nameZh: '朱砂', nameEn: 'Red' },
  { hex: '#7C462A', nameZh: '赭棕', nameEn: 'Brown' },
  { hex: '#2B7A57', nameZh: '翠绿', nameEn: 'Green' }
];
const TOOL_SIZE_OPTIONS = [1, 2, 3, 5];

Page({
  data: {
    zh: true,
    careMode: false,
    navTop: 48,
    navHeight: 32,
    navRightPad: 100,
    isLandscape: false,
    isDesktop: false,
    isWideDesktop: false,
    isMac: false,
    activeTab: 'doodle',
    showTermsModal: false,
    termsAgreedCheck: false,
    termsData: terms.TERMS_ZH,
    showTourModal: false,
    tourStep: 'welcome', // 'welcome' | 'draw'
    tourData: guide.getWelcomeGuide(true),
    editorTool: 'pen', // 'pen' | 'eraser' | 'eyedropper' | 'fill' | 'pan' | 'stamp'
    eyeMode: 'grid', // 'grid' | 'cloth' | 'clean'
    showMoreDrawer: false,
    showSizePopover: false,
    activeTray: '', // '' | 'pen' | 'eraser' | 'color'
    showColorTray: false,
    warpColorizePaper: false,
    paperColors: PAPER_INK_COLORS.slice(),
    paperColorNamesZh: PAPER_INK_NAMES_ZH,
    paperColorNamesEn: PAPER_INK_NAMES_EN,
    classicPenColors: CLASSIC_PEN_COLORS,
    warpInkOptions: WARP_INK_OPTIONS,
    warpInkHex: '#1E3F66',
    toolSizeOptions: TOOL_SIZE_OPTIONS,
    brushSize: 1, // 1 | 2 | 3 | 5
    photoColors: false, // a motif from a photo, woven in the photo's colours until a colour is picked
    zoomSliderVal: 10, // 10..120 -> 1.0x..12.0x
    doodleZoomText: '1.0×',
    canRedoDoodle: false,
    sourceKind: 'image',
    sampleId: 'swatch',
    sourceNameZh: '黎锦实物样',
    sourceNameEn: 'Brocade Swatch',
    motifCreator: '',
    motifPrimaryCat: 'innovative',

    // Pre-capture tip modal (shown once, or via ? Tips)
    showGuideModal: false,
    guideHelpOnly: false,
    pendingSource: 'camera', // 'camera' | 'album'

    // Localized inline analyzing banner
    analyzingPhoto: false,
    qualityWarn: '',

    // 3-Part Extraction State (higher fidelity defaults + auto-trim + zero mirror clobber)
    cropMode: 'motif', // 'motif' (full image + tight auto-trim) | 'brocade' (center swatch crop)
    weaveLayout: 'hero', // 'hero' (single big centerpiece, zero blank space) | 'repeat' (3-slot row)
    showFineTune: false,
    gridSize: 25,
    numColors: 2,
    cutoffPct: 32,
    autoTrim: true,
    autoBg: true,
    invert: false,
    despeckle: false,
    mirrorX: false,
    symmetryMode: 'none', // 'none' | 'lr' | 'quad'
    symmetryHint: '',
    extractedGridText: '25×25',
    recognizedSymbols: [],
    doodleRecognizedSymbols: [],
    stats: { bricks: 0, maxColorsRow: 2, level: 'good', labelZh: '很好织 · 品字对齐', labelEn: 'Pinzi Ready' },

    // Item 2: Border Band
    bands: BANDS,
    selectedBand: 'crosses',
    detectedBandLabel: '交叉花',
    bandReasonText: '',

    // Item 3: Colour Scheme
    extractedScheme: null,
    colorChoice: 'photo', // 'photo' | 'nearest' | 'current'
    activeColorModeLabel: '照片原色',
    activeGroundHex: '#203E60',
    activeThreadHexes: ['#EED898', '#D44438', '#EEC860'],

    // Artisan Chart Designer state (11..180 cells, Pinzi or Square, L/R + T/B mirror, 1x..8x zoom + chart PNG download)
    doodleSize: 21,
    doodlePinzi: true,
    // 经线提花 (warp patterning) is a technique chosen on the square grid, not the grid itself:
    // the drawing keeps its colours on either grid; with warp patterning the paper shows ink
    // and the woven preview takes each warp column's colour
    doodleWarpPick: false,
    doodleInk: false,
    doodleWarpPreset: 'festival_dual',
    warpJacquardPresets: WARP_JACQUARD_PRESETS,
    doodleMirror: true,
    doodleMirrorTB: false,
    doodleBrush: 1,
    lastPaintBrush: 1,
    eraserSize: 1, // 1 = single brick, 3 = 3x3 area eraser
    doodleStampMode: false,
    doodleStampId: 'diamond',
    doodleStampScale: 1,
    stampLibrary: STAMP_LIBRARY,
    doodleZoom: 1, // 1 | 2 | 4 | 8
    doodlePanMode: false,
    savingChart: false,
    canUndoDoodle: false,
    // Symmetry diagnostic banner & red-outline markers
    symCheckBanner: '',
    symDiffCount: 0,
    // Tracing photo underlay (垫底图照着描)
    hasTraceUnderlay: false,
    traceOpacity: 0.35
  },

  currentRgba: null,
  currentCroppedRgba: null,
  currentFileGrid: null,
  currentImportedMotif: null,
  doodleRows: null,
  doodleUndoStack: [],
  doodlePadRect: null,
  doodlePanX: 0,
  doodlePanY: 0,
  doodleLastPanTouch: null,
  doodlePinchDist: 0,
  doodlePinchStartZoom: 1,
  canvasCache: null,
  doodleSaveTimer: null,
  doodlePreviewTimer: null,
  cutoffTimer: null,
  symErrorCells: null,
  traceImgPath: '',
  traceImgObj: null,

  onLoad(query) {
    if (wx.showShareMenu) {
      wx.showShareMenu({
        withShareTicket: true,
        menus: ['shareAppMessage']
      });
    }
    this.canvasCache = {};
    this.doodleHistory = createHistoryStack(MAX_DOODLE_UNDO);

    const savedDoodle = storage.loadDoodleDraft();
    const reqTab = query && (query.tab === 'doodle' || query.tab === 'upload') ? query.tab : '';
    const initialTab = reqTab || 'doodle';
    const initSize = (savedDoodle && savedDoodle.size >= MIN_DOODLE_SIZE && savedDoodle.size <= MAX_DOODLE_SIZE)
      ? savedDoodle.size
      : 21;

    this.setData({
      careMode: !!app.globalData.careMode,
      navTop: app.globalData.navTop,
      navHeight: app.globalData.navHeight,
      navRightPad: app.globalData.navRightPad,
      isLandscape: app.globalData.isLandscape,
      isDesktop: !!app.globalData.isDesktop,
      isWideDesktop: !!app.globalData.isWideDesktop,
      isMac: !!app.globalData.isMac,
      activeTab: initialTab,
      doodleSize: initSize,
      doodlePinzi: savedDoodle ? savedDoodle.pinzi : true,
      doodleWarpPick: !!(savedDoodle && savedDoodle.warpPick && !savedDoodle.pinzi),
      doodleInk: !!(savedDoodle && savedDoodle.warpPick && !savedDoodle.pinzi),
      doodleWarpPreset: (savedDoodle && savedDoodle.warpPreset) || (app.globalData.design && app.globalData.design.warpJacquardPreset) || 'festival_dual',
      doodleMirror: savedDoodle ? savedDoodle.mirror : true,
      doodleMirrorTB: savedDoodle ? !!savedDoodle.mirrorTB : false,
      doodleBrush: savedDoodle ? savedDoodle.brush : 1,
      paperColors: (savedDoodle && savedDoodle.colors) || PAPER_INK_COLORS.slice(),
      photoColors: !!(savedDoodle && savedDoodle.photoColors)
    });

    const initPinzi = savedDoodle ? savedDoodle.pinzi : true;
    if (savedDoodle && savedDoodle.rows && savedDoodle.rows.length === initSize) {
      this.doodleRows = savedDoodle.rows;
      const detected = this.detectStarterId(this.doodleRows, initSize, initPinzi);
      if (detected && detected.isLegacy && initSize > 21) {
        // Automatically upgrade pre-v36g unscaled starter drafts saved on larger grids (e.g., 13x13 heart on 181x181)
        const upgraded = this.buildStarterForSize(detected.id, initSize, initPinzi);
        this.doodleRows = upgraded.rows;
        this._activeStarter = { id: detected.id, sig: gridSignature(this.doodleRows) };
        const fitZ = computeStarterFitZoom(initSize, upgraded.span);
        this.setData({
          doodleZoom: fitZ,
          zoomSliderVal: Math.round(fitZ * 10),
          doodleZoomText: `${fitZ.toFixed(1)}×`
        });
        this.scheduleDoodleSave();
      } else {
        this._activeStarter = detected ? { id: detected.id, sig: detected.sig } : null;
        if (detected && initSize > 41) {
          const span = detected.id === 'diamond'
            ? (Math.max(4, Math.min(Math.floor((initSize - 5) / 2), Math.floor(initSize * 0.28))) * 2 + 1)
            : Math.round(initSize * 0.58);
          const fitZ = computeStarterFitZoom(initSize, span);
          this.setData({
            doodleZoom: fitZ,
            zoomSliderVal: Math.round(fitZ * 10),
            doodleZoomText: `${fitZ.toFixed(1)}×`
          });
        }
      }
    } else {
      const fresh = this.buildStarterForSize('diamond', initSize, initPinzi);
      this.doodleRows = fresh.rows;
      this._activeStarter = { id: 'diamond', sig: gridSignature(this.doodleRows) };
    }
    this.loadSample('swatch');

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
    const zh = app.globalData.lang !== 'en';
    const needTerms = !terms.hasAcceptedTerms();
    const needTour = !needTerms && (!guide.hasSeenGuide('welcome') || !guide.hasSeenGuide('draw'));
    const initTourStep = !guide.hasSeenGuide('welcome') ? 'welcome' : 'draw';
    const patch = {
      zh,
      careMode: !!app.globalData.careMode,
      navTop: nav.navTop,
      navHeight: nav.navHeight,
      navRightPad: nav.navRightPad,
      isLandscape: nav.isLandscape,
      isDesktop: nav.isDesktop,
      isWideDesktop: nav.isWideDesktop,
      isMac: nav.isMac,
      showTermsModal: needTerms,
      termsData: terms.getTermsContent(zh),
      showTourModal: needTour,
      tourStep: initTourStep,
      tourData: initTourStep === 'welcome' ? guide.getWelcomeGuide(zh) : guide.getDrawGuide(zh)
    };
    if (app.globalData.pendingCreateTab === 'doodle' || app.globalData.pendingCreateTab === 'upload') {
      patch.activeTab = app.globalData.pendingCreateTab;
      app.globalData.pendingCreateTab = '';
      this.canvasCache = {};
    }
    this.setData(patch, () => {
      if (this.data.activeTab === 'upload') this.recomputeUpload();
      else if (!this.data.showTermsModal && !this.data.showTourModal) this.drawDoodleAll();
    });
  },

  onToggleLang() {
    app.haptic();
    app.toggleLang();
    const zh = app.globalData.lang !== 'en';
    const step = this.data.tourStep || 'welcome';
    this.setData({
      zh,
      termsData: terms.getTermsContent(zh),
      tourData: step === 'welcome' ? guide.getWelcomeGuide(zh) : guide.getDrawGuide(zh)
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
    this.canvasCache = {};
    const zh = this.data.zh;
    const needTour = !guide.hasSeenGuide('welcome') || !guide.hasSeenGuide('draw');
    if (needTour) {
      this.setData({
        showTermsModal: false,
        showTourModal: true,
        tourStep: 'welcome',
        tourData: guide.getWelcomeGuide(zh)
      });
    } else {
      this.setData({ showTermsModal: false }, () => {
        setTimeout(() => this.drawDoodleAll(), 60);
      });
    }
  },

  onOpenDrawTour() {
    app.haptic();
    const zh = this.data.zh;
    this.setData({
      showTourModal: true,
      showMoreDrawer: false,
      showSizePopover: false,
      showColorTray: false,
      tourStep: 'draw',
      tourData: guide.getDrawGuide(zh)
    });
  },

  onTourNextStep() {
    app.haptic();
    const zh = this.data.zh;
    if (this.data.tourStep === 'welcome') {
      guide.markGuideSeen('welcome');
      this.setData({
        tourStep: 'draw',
        tourData: guide.getDrawGuide(zh)
      });
    } else {
      guide.markGuideSeen('welcome');
      guide.markGuideSeen('draw');
      this.canvasCache = {};
      this.setData({ showTourModal: false }, () => {
        setTimeout(() => this.drawDoodleAll(), 60);
      });
    }
  },

  onTourBackToWelcome() {
    app.haptic();
    this.setData({
      tourStep: 'welcome',
      tourData: guide.getWelcomeGuide(this.data.zh)
    });
  },

  onDismissTour() {
    app.haptic();
    guide.markGuideSeen('welcome');
    guide.markGuideSeen('draw');
    this.canvasCache = {};
    this.setData({ showTourModal: false }, () => {
      setTimeout(() => this.drawDoodleAll(), 60);
    });
  },

  onHide() {
    this.saveDoodleNow();
  },

  onUnload() {
    if (this._onWinResize && typeof wx.offWindowResize === 'function') {
      try { wx.offWindowResize(this._onWinResize); } catch (e) {}
      this._onWinResize = null;
    }
    if (this._winResizeTimer) clearTimeout(this._winResizeTimer);
    if (this.doodleSaveTimer) { clearTimeout(this.doodleSaveTimer); this.doodleSaveTimer = null; }
    if (this.doodlePreviewTimer) { clearTimeout(this.doodlePreviewTimer); this.doodlePreviewTimer = null; }
    if (this.cutoffTimer) { clearTimeout(this.cutoffTimer); this.cutoffTimer = null; }
    this.saveDoodleNow();
  },

  saveDoodleNow() {
    if (!this.doodleRows) return;
    storage.saveDoodleDraft({
      size: this.data.doodleSize,
      pinzi: this.data.doodlePinzi,
      warpPick: !!this.data.doodleWarpPick,
      warpPreset: this.data.doodleWarpPreset,
      mirror: this.data.doodleMirror,
      mirrorTB: this.data.doodleMirrorTB,
      brush: this.data.doodleBrush,
      colors: this.data.paperColors,
      photoColors: this.data.photoColors,
      activeTab: this.data.activeTab,
      rows: this.doodleRows
    });
  },

  scheduleDoodleSave() {
    if (this.doodleSaveTimer) clearTimeout(this.doodleSaveTimer);
    this.doodleSaveTimer = setTimeout(() => {
      this.doodleSaveTimer = null;
      this.saveDoodleNow();
    }, 350);
  },

  onResize(res) {
    const nav = app.computeNavMetrics(res);
    this.canvasCache = {};
    this.setData({
      navTop: nav.navTop,
      navHeight: nav.navHeight,
      navRightPad: nav.navRightPad,
      isLandscape: nav.isLandscape,
      isDesktop: nav.isDesktop,
      isWideDesktop: nav.isWideDesktop,
      isMac: nav.isMac
    }, () => {
      setTimeout(() => {
        if (this.data.activeTab === 'upload') this.recomputeUpload();
        else this.drawDoodleAll();
      }, 80);
    });
  },

  onGoBack() {
    this.saveDoodleNow();
    wx.switchTab({ url: '/pages/studio/index' });
  },

  onNoop() {},

  onSwitchTab(e) {
    app.haptic();
    const tab = e.currentTarget.dataset.tab;
    this.canvasCache = {};
    this.setData({ activeTab: tab }, () => {
      this.scheduleDoodleSave();
      setTimeout(() => {
        if (tab === 'upload') this.recomputeUpload();
        else this.drawDoodleAll();
      }, 40);
    });
  },

  // -------------------- FIRST-TIME GUIDE & 1-TAP CAPTURE --------------------

  onOpenGuideHelp() {
    app.haptic();
    this.setData({ showGuideModal: true, guideHelpOnly: true });
  },

  onRequestCapture(e) {
    app.haptic();
    const source = e.currentTarget.dataset.source || 'camera';
    const zh = this.data.zh;
    app.guideRegistrationIfNeeded(zh, zh ? '拍照识纹' : 'photo scanning', () => {
      if (storage.getFlag('captureGuideSeen', false)) {
        this.launchMediaPicker(source);
        return;
      }
      this.setData({ showGuideModal: true, guideHelpOnly: false, pendingSource: source });
    });
  },

  onQuickRetake() {
    app.haptic();
    const zh = this.data.zh;
    app.guideRegistrationIfNeeded(zh, zh ? '拍照或导入图片' : 'photo import', () => {
      wx.showActionSheet({
        itemList: zh
          ? ['📸 拍照识别', '🖼️ 从相册选图', '📄 从微信聊天选织稿文件']
          : ['📸 Take Photo', '🖼️ Choose from Album', '📄 Pick Chart File from Chat'],
        success: (res) => {
          if (res.tapIndex === 0) this.launchMediaPicker('camera');
          else if (res.tapIndex === 1) this.launchMediaPicker('album');
          else if (res.tapIndex === 2) this.onChooseFile();
        }
      });
    });
  },

  onDismissGuide() {
    this.setData({ showGuideModal: false, guideHelpOnly: false });
  },

  onProceedCapture() {
    storage.setFlag('captureGuideSeen', true);
    const helpOnly = this.data.guideHelpOnly;
    const source = this.data.pendingSource || 'camera';
    this.setData({ showGuideModal: false, guideHelpOnly: false });
    if (!helpOnly) {
      this.launchMediaPicker(source);
    }
  },

  launchMediaPicker(source) {
    const handleTempPath = (filePath) => {
      if (!filePath) return;
      this.decodeImageReliably(filePath);
    };
    app.pickImageSmart(source, handleTempPath, (err) => {
      if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) return;
      if (app.explainPermissionFailure(err, this.data.zh)) return;
      wx.showToast({
        title: this.data.zh
          ? (this.data.isDesktop ? '未选择本地图片文件' : '未获得相机或相册权限')
          : (this.data.isDesktop ? 'No local image selected' : 'Camera/Album permission denied'),
        icon: 'none'
      });
    });
  },

  /**
   * Aspect-ratio preserving image decoder on hidden DOM Canvas 2D (#photoDecodeCanvas):
   * Fits the ENTIRE photo inside 180x180 without cropping off wide horizontal or tall vertical motifs!
   */
  decodeImageReliably(filePath) {
    const zh = this.data.zh;
    this.setData({ analyzingPhoto: true });

    wx.getImageInfo({
      src: filePath,
      success: (info) => {
        const natW = info.width || 0;
        const natH = info.height || 0;
        const normPath = info.path || filePath;

        const q = wx.createSelectorQuery().in(this);
        q.select('#photoDecodeCanvas').fields({ node: true }).exec((res) => {
          if (!res || !res[0] || !res[0].node) {
            this.setData({ analyzingPhoto: false });
            wx.showToast({ title: zh ? '画布未就绪，请重试' : 'Canvas not ready', icon: 'none' });
            return;
          }
          const canvas = res[0].node;
          const img = canvas.createImage();

          img.onload = () => {
            try {
              const iw = img.width || natW || 360;
              const ih = img.height || natH || 360;
              const maxSide = 360;
              const scale = Math.min(maxSide / iw, maxSide / ih, 1);
              const dw = Math.max(24, Math.round(iw * scale));
              const dh = Math.max(24, Math.round(ih * scale));
              canvas.width = dw;
              canvas.height = dh;
              const ctx = canvas.getContext('2d');
              ctx.setTransform(1, 0, 0, 1, 0, 0);
              ctx.clearRect(0, 0, dw, dh);
              // Paint white behind transparent PNGs so dark-line PNG stickers decode cleanly
              ctx.fillStyle = '#FFFFFF';
              ctx.fillRect(0, 0, dw, dh);
              ctx.drawImage(img, 0, 0, iw, ih, 0, 0, dw, dh);

              const imgData = ctx.getImageData(0, 0, dw, dh);
              const quality = analyzePhotoQuality(imgData.data, dw, dh, natW, natH);
              this.setData({ analyzingPhoto: false });

              if (!quality.ok) {
                wx.showModal({
                  title: zh ? '照片不太清晰，建议重拍' : 'Photo Needs Retake',
                  content: (zh ? quality.issuesZh : quality.issuesEn).join('\n'),
                  confirmText: zh ? '重新拍摄' : 'Retake',
                  cancelText: zh ? '仍要查看' : 'View',
                  success: (m) => {
                    if (m.confirm) {
                      this.launchMediaPicker('camera');
                    } else {
                      this.ingestDecodedPhoto(imgData.data, dw, dh, quality);
                    }
                  }
                });
                return;
              }

              this.ingestDecodedPhoto(imgData.data, dw, dh, quality);
            } catch (err) {
              this.setData({ analyzingPhoto: false });
              console.error('[librocade] photo decode error:', err);
              wx.showToast({ title: zh ? '图片读取失败，请换一张' : 'Decode failed, try another', icon: 'none' });
            }
          };

          img.onerror = () => {
            this.setData({ analyzingPhoto: false });
            wx.showToast({ title: zh ? '无法加载此图片格式' : 'Unsupported image format', icon: 'none' });
          };
          img.src = normPath;
        });
      },
      fail: () => {
        this.setData({ analyzingPhoto: false });
        wx.showToast({ title: zh ? '无法读取图片信息' : 'Could not read image', icon: 'none' });
      }
    });
  },

  ingestDecodedPhoto(rgbaData, width, height, quality) {
    const zh = this.data.zh;
    this.currentRgba = { width, height, data: rgbaData };
    this.currentFileGrid = null;

    const scheme = extractColorScheme(rgbaData, width, height);
    setPhotoPalette(scheme);
    const bandInfo = detectBorderBand(rgbaData, width, height, scheme.groundRgb);
    const warnText = quality && quality.issuesZh && quality.issuesZh.length > 0
      ? (zh ? quality.issuesZh[0] : quality.issuesEn[0])
      : '';

    const detectedCount = Array.isArray(scheme.detectedThreadRgbs) ? scheme.detectedThreadRgbs.length : 1;
    const autoNumColors = Math.max(1, Math.min(3, detectedCount));

    // Probe inherent symmetry of the uploaded motif so bilateral/4-way Li brocades heal lighting dropouts cleanly!
    const probe = rgbaToMotif(rgbaData, width, height, {
      gridSize: 29,
      lattice: 'pinzi',
      numColors: autoNumColors,
      cutoff: 0.32,
      autoTrim: true,
      preserveAspect: true,
      autoBg: true,
      despeckle: false,
      symmetryMode: 'none',
      knownGroundRgb: scheme.groundRgb,
      knownThreadRgbs: scheme.detectedThreadRgbs
    });
    const sym = probe.detectedSymmetry || { lrScore: 0, tbScore: 0, suggested: 'none' };
    const autoSym = sym.suggested || 'none';
    const symPct = Math.round(Math.max(sym.lrScore, sym.tbScore) * 100);
    const symmetryHint = autoSym === 'quad'
      ? (zh ? `已检测到四向对称 (${symPct}%)` : `4-way symmetry detected (${symPct}%)`)
      : (autoSym === 'lr'
        ? (zh ? `已检测到左右对称 (${symPct}%)` : `L/R symmetry detected (${symPct}%)`)
        : '');

    this.setData({
      sourceKind: 'image',
      sampleId: 'photo',
      sourceNameZh: '实拍纹样',
      sourceNameEn: 'Photo Motif',
      qualityWarn: warnText,
      extractedScheme: scheme,
      colorChoice: 'photo',
      selectedBand: bandInfo.bandId,
      bandReasonText: zh ? bandInfo.reasonZh : bandInfo.reasonEn,
      cropMode: 'motif',
      autoTrim: true,
      mirrorX: autoSym !== 'none',
      symmetryMode: autoSym,
      symmetryHint,
      despeckle: false,
      cutoffPct: 32,
      numColors: autoNumColors,
      gridSize: 29,
      weaveLayout: 'hero'
    }, () => {
      this.recomputeUpload();
      wx.showToast({
        title: zh ? '已精准识别纹样 · 点底部即可织入' : 'Motif extracted — tap Weave below',
        icon: 'none',
        duration: 1800
      });
    });
  },

  // -------------------- SAMPLES & CHART FILES --------------------

  loadSample(id) {
    const zh = this.data.zh;
    if (id === 'txt') {
      const parsed = parseMotifFile(SAMPLE_TXT_CHART, 'coconut-sample.txt', 33);
      this.currentRgba = null;
      this.currentCroppedRgba = null;
      this.currentFileGrid = { w: parsed.w, h: parsed.h, rows: parsed.rows };
      this.setData({
        sourceKind: 'file',
        sampleId: 'txt',
        sourceNameZh: '椰树织稿',
        sourceNameEn: 'Palm Chart',
        qualityWarn: '',
        extractedScheme: null,
        colorChoice: 'current',
        selectedBand: app.globalData.design.band || 'crosses',
        bandReasonText: zh ? '织稿文件不含花带信息，沿用当前花带（可点选更换）' : 'Chart file contains motif only — pick any border band below'
      }, () => this.recomputeUpload());
      return;
    }

    const bmp = generateSampleBitmap(id, 96);
    const names = {
      swatch: ['黎锦实物样', 'Brocade Swatch'],
      kapok: ['木棉花', 'Kapok'],
      butterfly: ['蝴蝶剪纸', 'Butterfly']
    };
    const [nz, ne] = names[id] || ['自定义纹', 'Custom'];
    this.currentRgba = bmp;
    this.currentFileGrid = null;

    const scheme = extractColorScheme(bmp.data, bmp.width, bmp.height);
    setPhotoPalette(scheme);
    const bandInfo = detectBorderBand(bmp.data, bmp.width, bmp.height, scheme.groundRgb);

    this.setData({
      sourceKind: 'image',
      sampleId: id,
      sourceNameZh: nz,
      sourceNameEn: ne,
      qualityWarn: '',
      extractedScheme: scheme,
      colorChoice: 'photo',
      selectedBand: bandInfo.bandId,
      bandReasonText: zh ? bandInfo.reasonZh : bandInfo.reasonEn,
      cropMode: id === 'swatch' ? 'brocade' : 'motif',
      autoTrim: true,
      mirrorX: false,
      despeckle: false,
      gridSize: 25
    }, () => this.recomputeUpload());
  },

  onTapSample(e) {
    app.haptic();
    this.loadSample(e.currentTarget.dataset.id);
  },

  onChooseFile() {
    app.haptic();
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      extension: ['txt', 'csv', 'wif', 'json'],
      fail: (err) => {
        if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) return;
        app.explainPermissionFailure(err, this.data.zh);
      },
      success: (res) => {
        const file = res.tempFiles && res.tempFiles[0];
        if (!file) return;
        if (file.size > 512 * 1024) {
          wx.showToast({ title: this.data.zh ? '文件请小于 512KB' : 'File must be < 512KB', icon: 'none' });
          return;
        }
        const fs = wx.getFileSystemManager();
        fs.readFile({
          filePath: file.path,
          encoding: 'utf8',
          success: (r) => {
            const parsed = parseMotifFile(r.data, file.name, 45);
            this.currentRgba = null;
            this.currentCroppedRgba = null;
            this.currentFileGrid = { w: parsed.w, h: parsed.h, rows: parsed.rows };
            const baseName = (file.name || 'file').replace(/\.[^.]+$/, '').slice(0, 6);
            this.setData({
              sourceKind: 'file',
              sampleId: 'file',
              sourceNameZh: baseName || '导入纹样',
              sourceNameEn: baseName || 'Imported',
              qualityWarn: '',
              extractedScheme: null,
              colorChoice: 'current',
              selectedBand: app.globalData.design.band || 'crosses',
              bandReasonText: this.data.zh ? '已导入织稿文件，可点选花带与配色后织入' : 'Chart imported — adjust band & colours or weave directly'
            }, () => this.recomputeUpload());
          },
          fail: () => wx.showToast({ title: this.data.zh ? '读取文件失败' : 'Failed to read file', icon: 'none' })
        });
      }
    });
  },

  // -------------------- COMPUTE & DRAW ALL 3 PREVIEWS --------------------

  getEffectivePaletteId() {
    const { colorChoice, extractedScheme } = this.data;
    if (colorChoice === 'photo' && extractedScheme && PALETTES.photo) return 'photo';
    if (colorChoice === 'nearest' && extractedScheme) return extractedScheme.nearestPaletteId;
    return app.globalData.design.palette || 'cobalt';
  },

  recomputeUpload() {
    const zh = this.data.zh;
    const palId = this.getEffectivePaletteId();
    const pal = PALETTES[palId] || PALETTES.cobalt;
    const bandMeta = BANDS.find((b) => b.id === this.data.selectedBand) || BANDS[0];

    let motif;
    if (this.data.sourceKind === 'image' && this.currentRgba) {
      const cropped = cropRgbaRegion(this.currentRgba.data, this.currentRgba.width, this.currentRgba.height, this.data.cropMode);
      this.currentCroppedRgba = cropped;
      motif = rgbaToMotif(cropped.data, cropped.width, cropped.height, {
        gridSize: this.data.gridSize,
        lattice: 'pinzi',
        numColors: this.data.numColors,
        cutoff: this.data.cutoffPct / 100,
        autoTrim: this.data.autoTrim,
        preserveAspect: true,
        autoBg: this.data.autoBg,
        invert: this.data.invert,
        despeckle: this.data.despeckle,
        symmetryMode: this.data.symmetryMode || 'none',
        palette: palId,
        knownGroundRgb: this.data.extractedScheme ? this.data.extractedScheme.groundRgb : null,
        knownThreadRgbs: this.data.extractedScheme ? this.data.extractedScheme.detectedThreadRgbs : null
      });
    } else if (this.currentFileGrid) {
      let g = {
        w: this.currentFileGrid.w,
        h: this.currentFileGrid.h,
        rows: this.currentFileGrid.rows.map((r) => new Uint8Array(r))
      };
      if (this.data.symmetryMode === 'quad') g = mirrorGridQuad(g);
      else if (this.data.symmetryMode === 'lr' || this.data.mirrorX) g = mirrorGridX(g);
      if (this.data.despeckle) g = despeckleGrid(g);
      motif = { ...g, stats: evaluateMotifWeavability(g) };
    } else {
      return;
    }

    this.currentImportedMotif = motif;
    const recognizedSymbols = recognizeTraditionalSymbol(motif, 3);
    this.setData({
      stats: motif.stats,
      extractedGridText: `${motif.w}×${motif.h}`,
      recognizedSymbols,
      detectedBandLabel: zh ? bandMeta.nameZh : bandMeta.nameEn,
      activeColorModeLabel: zh ? pal.nameZh : pal.nameEn,
      activeGroundHex: pal.paneGround || pal.ground,
      activeThreadHexes: pal.threads.slice(0, 3)
    });

    this.drawUploadPreviews(motif, palId);
    this.drawBandPreview(this.data.selectedBand, palId);
  },

  drawUploadPreviews(motif, palId) {
    // 1. Source preview preserving aspect ratio + dashed detected foreground box
    this.withCachedCanvas('#srcPreviewCanvas', (ctx, w, h) => {
      ctx.fillStyle = '#F7F3EC';
      ctx.fillRect(0, 0, w, h);
      const bmp = this.currentCroppedRgba || this.currentRgba;
      if (this.data.sourceKind === 'image' && bmp) {
        const scale = Math.min((w - 6) / bmp.width, (h - 6) / bmp.height);
        const drawW = bmp.width * scale;
        const drawH = bmp.height * scale;
        const ox = (w - drawW) / 2;
        const oy = (h - drawH) / 2;
        const step = Math.max(1, Math.floor(Math.max(bmp.width, bmp.height) / 56));
        for (let y = 0; y < bmp.height; y += step) {
          for (let x = 0; x < bmp.width; x += step) {
            const i = (y * bmp.width + x) * 4;
            ctx.fillStyle = `rgb(${bmp.data[i]},${bmp.data[i + 1]},${bmp.data[i + 2]})`;
            ctx.fillRect(ox + x * scale, oy + y * scale, scale * step + 0.6, scale * step + 0.6);
          }
        }
        // Highlight auto-trimmed motif box so the artisan can confirm exact framing
        if (motif && motif.trimRect) {
          const tr = motif.trimRect;
          ctx.strokeStyle = '#B7473A';
          ctx.lineWidth = 1.4;
          ctx.setLineDash([3, 2]);
          ctx.strokeRect(
            ox + tr.x0 * scale,
            oy + tr.y0 * scale,
            (tr.x1 - tr.x0) * scale,
            (tr.y1 - tr.y0) * scale
          );
          ctx.setLineDash([]);
        }
      } else {
        const tile = composeSingleMotif(motif, palId, { lattice: 'pinzi', pad: 1 });
        const woven = weavePanel(tile, { maxFloat: 0 });
        renderDraft(ctx, woven, w, h, { draftMode: 'pinzi', guides: 8, showRods: false, highlightPinzi: false });
      }
    });

    // 2. Pinzi woven motif preview (autoRotateLandscape: false prevents 90-degree sideways bug!)
    const pinziTile = composeSingleMotif(motif, palId, { lattice: 'pinzi', pad: 1 });
    const pinziWoven = weavePanel(pinziTile, { maxFloat: 5, tiePattern: 'twill' });

    this.withCachedCanvas('#wovenPreviewCanvas', (ctx, w, h) => {
      renderCloth(ctx, pinziWoven, w, h, {
        mode: 'face',
        zoomLevel: 'full',
        fringe: false,
        autoRotateLandscape: false,
        pad: 4,
        lighting: false
      });
    });

    // 3. Pinzi brick chart preview
    this.withCachedCanvas('#draftPreviewCanvas', (ctx, w, h) => {
      renderDraft(ctx, pinziWoven, w, h, { draftMode: 'pinzi', guides: 8, showRods: false, highlightPinzi: false });
    });
  },

  drawBandPreview(bandId, palId) {
    const bandPanel = composeBandPreview(bandId, palId, app.globalData.design.seed || 21);
    const wovenBand = weavePanel(bandPanel, { maxFloat: 5, tiePattern: 'twill' });
    this.withCachedCanvas('#bandPreviewCanvas', (ctx, w, h) => {
      renderCloth(ctx, wovenBand, w, h, {
        mode: 'face',
        zoomLevel: 'full',
        fringe: false,
        autoRotateLandscape: false,
        pad: 4,
        lighting: false
      });
    });
  },

  // -------------------- ADJUSTMENT & 1-TAP APPLY --------------------

  onSetCropMode(e) {
    app.haptic();
    this.setData({ cropMode: e.currentTarget.dataset.crop }, () => this.recomputeUpload());
  },

  onSetWeaveLayout(e) {
    app.haptic();
    this.setData({ weaveLayout: e.currentTarget.dataset.layout });
  },

  onSetSymmetryMode(e) {
    app.haptic();
    const mode = e.currentTarget.dataset.sym || 'none';
    this.setData({ symmetryMode: mode, mirrorX: mode !== 'none' }, () => this.recomputeUpload());
  },

  onToggleFineTune() {
    app.haptic();
    this.setData({ showFineTune: !this.data.showFineTune });
  },

  onSetGridSize(e) {
    app.haptic();
    this.setData({ gridSize: Number(e.currentTarget.dataset.val) }, () => this.recomputeUpload());
  },

  onSetNumColors(e) {
    app.haptic();
    this.setData({ numColors: Number(e.currentTarget.dataset.val) }, () => this.recomputeUpload());
  },

  onCutoffChanging(e) {
    this.setData({ cutoffPct: e.detail.value });
    if (!this.cutoffTimer) {
      this.cutoffTimer = setTimeout(() => {
        this.cutoffTimer = null;
        this.recomputeUpload();
      }, 90);
    }
  },

  onCutoffChange(e) {
    if (this.cutoffTimer) { clearTimeout(this.cutoffTimer); this.cutoffTimer = null; }
    this.setData({ cutoffPct: e.detail.value }, () => this.recomputeUpload());
  },

  onToggleImportOpt(e) {
    app.haptic();
    const key = e.currentTarget.dataset.key;
    this.setData({ [key]: !this.data[key] }, () => this.recomputeUpload());
  },

  onSelectDetectedBand(e) {
    app.haptic();
    this.setData({ selectedBand: e.currentTarget.dataset.band }, () => this.recomputeUpload());
  },

  onSelectColorChoice(e) {
    app.haptic();
    this.setData({ colorChoice: e.currentTarget.dataset.choice }, () => this.recomputeUpload());
  },

  onMotifCreatorInput(e) {
    this.setData({ motifCreator: String((e && e.detail && e.detail.value) || '').slice(0, 24) });
  },

  onSetMotifPrimaryCat(e) {
    app.haptic();
    const pri = e.currentTarget.dataset.pri === 'traditional' ? 'traditional' : 'innovative';
    this.setData({ motifPrimaryCat: pri });
  },

  onConfirmAndWeave() {
    this.applyConfirmedToStudio();
  },

  onApplyRecognizedSymbol(e) {
    const figId = e.currentTarget.dataset.fig;
    const nameZh = e.currentTarget.dataset.zh || figId;
    const nameEn = e.currentTarget.dataset.en || figId;
    if (!figId) return;
    app.haptic('medium');
    const d = app.globalData.design;
    d.centreMode = 'figures';
    d.figure = figId;
    d.figureSequence = [figId, figId, figId, figId, figId];
    d.ikat = false;
    app.globalData.pendingStudioMode = 'face';
    app.persistState({ recordRecent: true });
    wx.showToast({
      title: this.data.zh ? `已织入传统纹样「${nameZh}」` : `Applied heritage motif: ${nameEn}`,
      icon: 'none',
      duration: 1500
    });
    setTimeout(() => wx.switchTab({ url: '/pages/studio/index' }), 260);
  },

  onRecognizeDoodleSymbol() {
    if (!this.doodleRows) return;
    app.haptic();
    const N = this.data.doodleSize;
    const trimmed = trimMotifGrid({ w: N, h: N, rows: this.doodleRows, nativePinzi: this.data.doodlePinzi }, 0);
    const matches = recognizeTraditionalSymbol(trimmed, 3);
    this.setData({ doodleRecognizedSymbols: matches });
    if (!matches.length) {
      wx.showToast({ title: this.data.zh ? '请先在画布绘制纹样再识别' : 'Draw a motif first to identify', icon: 'none' });
    }
  },

  applyConfirmedToStudio() {
    if (!this.currentImportedMotif) return;
    app.haptic('medium');
    const palId = this.getEffectivePaletteId();
    if (palId === 'photo' && this.data.extractedScheme) {
      setPhotoPalette(this.data.extractedScheme);
    }

    const trimmed = trimMotifGrid(this.currentImportedMotif, 0);
    const creator = String(this.data.motifCreator || '').trim();
    const primaryCat = this.data.motifPrimaryCat === 'traditional' ? 'traditional' : 'innovative';
    app.globalData.customMotif = {
      ...trimmed,
      nameZh: this.data.sourceNameZh,
      nameEn: this.data.sourceNameEn,
      creator,
      primaryCat,
      subCat: primaryCat === 'traditional' ? 'traditional_symbol' : 'innovative_original',
      stats: evaluateMotifWeavability(trimmed)
    };
    storage.saveMotifUnit(app.globalData.customMotif);
    const d = app.globalData.design;
    d.palette = palId;
    d.band = this.data.selectedBand || d.band;
    d.centreMode = 'figures';
    d.customLayout = this.data.weaveLayout || 'hero';
    if (d.customLayout === 'hero') {
      d.paneSeeds = false;
      // Match loom fineness to high-resolution extracted friezes so feathers & stitches weave 1:1
      if (trimmed.w >= 65 && (d.threadSize || 0.09) > 0.07) d.threadSize = 0.07;
      else if (trimmed.w >= 45 && (d.threadSize || 0.09) > 0.08) d.threadSize = 0.08;
    }
    d.figure = 'custom';
    d.figureSequence = ['custom', 'custom', 'custom', 'custom', 'custom'];
    d.ikat = false;
    d.lattice = 'pinzi';
    app.globalData.pendingStudioMode = 'face';
    app.persistState({ recordRecent: true });
    wx.switchTab({ url: '/pages/studio/index' });
  },

  onSendToDoodle() {
    if (!this.currentImportedMotif) return;
    app.haptic('medium');
    this.pushDoodleUndo();
    const src = trimMotifGrid(this.currentImportedMotif, 1);
    const imported = importMotifToGrid(src, Math.max(21, Math.max(src.w, src.h)), this.data.doodlePinzi);
    this.doodleRows = imported.rows;
    this.doodlePanX = 0;
    this.doodlePanY = 0;
    this.canvasCache = {};
    const autoZ = imported.size >= 80 ? 2 : 1;
    this.setData({
      activeTab: 'doodle',
      doodleSize: imported.size,
      photoColors: true,
      doodleZoom: autoZ,
      zoomSliderVal: Math.round(autoZ * 10),
      doodleZoomText: `${autoZ.toFixed(1)}×`,
      doodlePanMode: false,
      editorTool: 'pen',
      eyeMode: 'grid'
    }, () => {
      this.scheduleDoodleSave();
      setTimeout(() => this.drawDoodleAll(), 50);
      wx.showToast({
        title: this.data.zh ? `已载入 ${imported.size}×${imported.size} 像素画布，可逐格精修` : `Loaded ${imported.size}×${imported.size} into Pixel Pad`,
        icon: 'none'
      });
    });
  },

  // -------------------- 8BIT-PAINTER GRADE IMMERSIVE PIXEL CHART ENGINE --------------------

  pushDoodleUndo() {
    if (!this.doodleRows) return;
    if (!this.doodleHistory) this.doodleHistory = createHistoryStack(MAX_DOODLE_UNDO);
    this.doodleHistory.push(this.data.doodleSize, this.doodleRows, !!this.data.doodlePinzi);
    this.setData({
      canUndoDoodle: this.doodleHistory.canUndo(),
      canRedoDoodle: this.doodleHistory.canRedo()
    });
  },

  onUndoDoodle() {
    if (!this.doodleHistory || !this.doodleHistory.canUndo()) return;
    app.haptic();
    const snap = this.doodleHistory.undo(this.data.doodleSize, this.doodleRows, !!this.data.doodlePinzi);
    if (!snap) return;
    this.doodleRows = snap.rows;
    // the drawing comes back with the grid it was made on
    const snapPinzi = snap.pinzi === undefined ? !!this.data.doodlePinzi : snap.pinzi;
    const det = this.detectStarterId(snap.rows, snap.size, snapPinzi);
    this._activeStarter = det ? { id: det.id, sig: det.sig } : null;
    const patch = {
      doodleSize: snap.size,
      canUndoDoodle: this.doodleHistory.canUndo(),
      canRedoDoodle: this.doodleHistory.canRedo()
    };
    if (snapPinzi !== !!this.data.doodlePinzi) {
      this._latticeMemo = null;
      patch.doodlePinzi = snapPinzi;
      patch.doodleInk = !snapPinzi && !!this.data.doodleWarpPick;
    }
    if (snap.size !== this.data.doodleSize) {
      const z = det ? computeStarterFitZoom(snap.size, Math.round(snap.size * 0.58)) : (snap.size <= 31 ? 1 : this.data.doodleZoom);
      this.doodlePanX = 0;
      this.doodlePanY = 0;
      patch.doodleZoom = z;
      patch.zoomSliderVal = Math.round(z * 10);
      patch.doodleZoomText = `${z.toFixed(1)}×`;
    }
    this.setData(patch, () => {
      this.drawDoodleAll();
      this.scheduleDoodleSave();
    });
  },

  onRedoDoodle() {
    if (!this.doodleHistory || !this.doodleHistory.canRedo()) return;
    app.haptic();
    const snap = this.doodleHistory.redo(this.data.doodleSize, this.doodleRows, !!this.data.doodlePinzi);
    if (!snap) return;
    this.doodleRows = snap.rows;
    // the drawing comes back with the grid it was made on
    const snapPinzi = snap.pinzi === undefined ? !!this.data.doodlePinzi : snap.pinzi;
    const det = this.detectStarterId(snap.rows, snap.size, snapPinzi);
    this._activeStarter = det ? { id: det.id, sig: det.sig } : null;
    const patch = {
      doodleSize: snap.size,
      canUndoDoodle: this.doodleHistory.canUndo(),
      canRedoDoodle: this.doodleHistory.canRedo()
    };
    if (snapPinzi !== !!this.data.doodlePinzi) {
      this._latticeMemo = null;
      patch.doodlePinzi = snapPinzi;
      patch.doodleInk = !snapPinzi && !!this.data.doodleWarpPick;
    }
    if (snap.size !== this.data.doodleSize) {
      const z = det ? computeStarterFitZoom(snap.size, Math.round(snap.size * 0.58)) : (snap.size <= 31 ? 1 : this.data.doodleZoom);
      this.doodlePanX = 0;
      this.doodlePanY = 0;
      patch.doodleZoom = z;
      patch.zoomSliderVal = Math.round(z * 10);
      patch.doodleZoomText = `${z.toFixed(1)}×`;
    }
    this.setData(patch, () => {
      this.drawDoodleAll();
      this.scheduleDoodleSave();
    });
  },

  onToggleMoreDrawer() {
    app.haptic();
    this.setData({ showMoreDrawer: !this.data.showMoreDrawer, showSizePopover: false, activeTray: '', showColorTray: false });
  },

  onCloseMoreDrawer() {
    this.setData({ showMoreDrawer: false }, () => {
      setTimeout(() => this.drawDoodlePadOnly(), 30);
    });
  },

  onToggleSizePopover() {
    app.haptic();
    this.setData({ showSizePopover: !this.data.showSizePopover, showMoreDrawer: false, activeTray: '', showColorTray: false });
  },

  onToggleColorTray() {
    app.haptic();
    const next = this.data.activeTray === 'color' ? '' : 'color';
    this.setData({
      activeTray: next,
      showColorTray: next === 'color',
      showSizePopover: false,
      showMoreDrawer: false
    });
  },

  onTapPenTool() {
    app.haptic();
    const alreadyPen = this.data.editorTool === 'pen';
    const restore = this.data.lastPaintBrush > 0 ? this.data.lastPaintBrush : 1;
    const nextTray = alreadyPen ? (this.data.activeTray === 'pen' ? '' : 'pen') : '';
    const patch = {
      editorTool: 'pen',
      doodlePanMode: false,
      doodleStampMode: false,
      activeTray: nextTray,
      showColorTray: false,
      showSizePopover: false
    };
    if (this.data.doodleBrush === 0) patch.doodleBrush = restore;
    if (this.data.eyeMode === 'cloth') patch.eyeMode = 'grid';
    this.setData(patch, () => {
      if (patch.eyeMode) this.drawDoodlePadOnly();
    });
  },

  onSetBrushSize(e) {
    app.haptic();
    const s = Number(e.currentTarget.dataset.size) || 1;
    this.setData({ brushSize: s, editorTool: 'pen', doodlePanMode: false, doodleStampMode: false });
  },

  onSetEraserSize(e) {
    app.haptic();
    const s = Number(e.currentTarget.dataset.size) || 1;
    this.setData({ eraserSize: s, editorTool: 'eraser', doodleBrush: 0, doodlePanMode: false, doodleStampMode: false });
  },

  onPickClassicColor(e) {
    app.haptic();
    const hex = String(e.currentTarget.dataset.hex || '').toUpperCase();
    if (!hex) return;
    if (this.data.doodleInk) {
      // Warp patterning (经线提花) paper ink colour selector
      this.setData({
        warpInkHex: hex,
        editorTool: 'pen',
        doodleBrush: 1,
        lastPaintBrush: 1,
        doodlePanMode: false,
        doodleStampMode: false
      }, () => this.drawDoodlePadOnly());
      return;
    }
    const cols = (this.data.paperColors || PAPER_INK_COLORS).slice();
    let slotIdx = -1;
    for (let i = 1; i <= 5; i++) {
      if (String(cols[i] || '').toUpperCase() === hex) { slotIdx = i; break; }
    }
    if (slotIdx < 0) {
      slotIdx = this.data.doodleBrush > 0 ? this.data.doodleBrush : (this.data.lastPaintBrush || 1);
      cols[slotIdx] = hex;
    }
    const nextTool = this.data.editorTool === 'fill' ? 'fill' : 'pen';
    this.setData({
      paperColors: cols,
      doodleBrush: slotIdx,
      lastPaintBrush: slotIdx,
      editorTool: nextTool,
      doodlePanMode: false,
      doodleStampMode: false,
      photoColors: false
    }, () => {
      this.drawDoodleAll();
      this.scheduleDoodleSave();
    });
  },

  onConfirmClearCanvas() {
    app.haptic();
    const zh = this.data.zh;
    wx.showModal({
      title: zh ? '清空整张画布？' : 'Clear Entire Grid?',
      content: zh ? '清空后如果后悔，仍可点上方撤销箭头找回。' : 'You can still undo after clearing.',
      confirmText: zh ? '清空' : 'Clear',
      cancelText: zh ? '取消' : 'Cancel',
      success: (res) => {
        if (res && res.confirm) {
          this.setData({ activeTray: '', showColorTray: false });
          this.onClearDoodle();
        }
      }
    });
  },

  onToggleWarpColorize() {
    app.haptic();
    this.setData({ warpColorizePaper: !this.data.warpColorizePaper }, () => {
      this.drawDoodlePadOnly();
    });
  },

  onSetLatticeMode(e) {
    const mode = e.currentTarget.dataset.mode;
    const targetPinzi = mode === 'pinzi';
    if (targetPinzi === this.data.doodlePinzi) return;
    this.onToggleDoodlePinzi();
  },

  onNewBlankCanvas() {
    app.haptic('medium');
    this.pushDoodleUndo();
    const N = this.data.doodleSize;
    this.doodleRows = Array.from({ length: N }, () => new Uint8Array(N));
    this._activeStarter = null;
    this.setData({ showMoreDrawer: false, eyeMode: 'grid', photoColors: false }, () => {
      this.drawDoodleAll();
      this.scheduleDoodleSave();
    });
  },

  onSelectEditorTool(e) {
    app.haptic();
    const tool = e.currentTarget.dataset.tool || 'pen';
    if (tool === 'pen') {
      this.onTapPenTool();
    } else if (tool === 'eraser') {
      this.onToggleEraser();
    } else if (tool === 'eyedropper') {
      this.setData({ editorTool: 'eyedropper', doodlePanMode: false, doodleStampMode: false, activeTray: '', showColorTray: false });
    } else if (tool === 'fill') {
      const patch = { editorTool: 'fill', doodlePanMode: false, doodleStampMode: false, activeTray: '', showColorTray: false };
      if (this.data.doodleBrush === 0) patch.doodleBrush = this.data.lastPaintBrush || 1;
      if (this.data.eyeMode === 'cloth') patch.eyeMode = 'grid';
      this.setData(patch, () => {
        if (patch.eyeMode) this.drawDoodlePadOnly();
      });
    } else if (tool === 'pan') {
      this.setData({ editorTool: 'pan', doodlePanMode: true, doodleStampMode: false, activeTray: '', showColorTray: false });
    } else if (tool === 'stamp') {
      const patch = { editorTool: 'stamp', doodleStampMode: true, doodlePanMode: false, showMoreDrawer: false, activeTray: '', showColorTray: false };
      if (this.data.doodleBrush === 0) patch.doodleBrush = this.data.lastPaintBrush || 1;
      this.setData(patch);
    }
  },

  onCycleEyeMode() {
    app.haptic();
    // 1-tap from Graph Paper -> Real Woven Cloth preview!
    const order = ['grid', 'cloth', 'clean'];
    const cur = this.data.eyeMode || 'grid';
    const next = order[(order.indexOf(cur) + 1) % order.length];
    this.setData({ eyeMode: next, activeTray: '', showColorTray: false }, () => {
      this.drawDoodlePadOnly();
    });
  },

  applyZoomValue(rawZ) {
    const z = Math.max(1, Math.min(12, Math.round(Number(rawZ) * 10) / 10));
    if (z <= 1.01) {
      this.doodlePanX = 0;
      this.doodlePanY = 0;
    } else if (this.doodlePadRect) {
      const maxPanX = (this.doodlePadRect.width * (z - 1)) / 2;
      const maxPanY = (this.doodlePadRect.height * (z - 1)) / 2;
      this.doodlePanX = Math.max(-maxPanX, Math.min(maxPanX, this.doodlePanX || 0));
      this.doodlePanY = Math.max(-maxPanY, Math.min(maxPanY, this.doodlePanY || 0));
    }
    this.setData({
      doodleZoom: z,
      zoomSliderVal: Math.round(z * 10),
      doodleZoomText: `${z.toFixed(1)}×`
    }, () => this.drawDoodlePadOnly());
  },

  onZoomSliderChanging(e) {
    const v = Number((e && e.detail && e.detail.value) || 10);
    this.applyZoomValue(v / 10);
  },

  onZoomSliderChange(e) {
    const v = Number((e && e.detail && e.detail.value) || 10);
    this.applyZoomValue(v / 10);
  },

  onStepDoodleZoom(e) {
    app.haptic();
    const delta = Number(e.currentTarget.dataset.delta) || 0;
    this.applyZoomValue((this.data.doodleZoom || 1) + delta);
  },

  onResetDoodleView() {
    app.haptic();
    this.doodlePanX = 0;
    this.doodlePanY = 0;
    this.applyZoomValue(1);
  },

  onImportPhotoFromDrawer() {
    app.haptic();
    const zh = this.data.zh;
    app.guideRegistrationIfNeeded(zh, zh ? '拍照识纹' : 'photo scanning', () => {
      this.setData({ showMoreDrawer: false, activeTab: 'upload' }, () => {
        this.canvasCache = {};
        setTimeout(() => this.recomputeUpload(), 50);
      });
    });
  },

  buildStarterForSize(starterId, N, pinzi) {
    if (starterId === 'diamond') {
      const rows = createCleanDiamondStarter(N, pinzi);
      const rad = Math.max(4, Math.min(Math.floor((N - 5) / 2), Math.floor(N * 0.28)));
      return { rows, span: rad * 2 + 1 };
    }
    const tpl = DOODLE_TEMPLATES[starterId] || DOODLE_TEMPLATES.coconut;
    const res = scaleTemplateToGrid(tpl, N, pinzi);
    return { rows: res.rows, span: Math.max(res.spanW, res.spanH) };
  },

  detectStarterId(rows, N, pinzi) {
    if (!rows || rows.length !== N) return null;
    const sig = gridSignature(rows);
    // 1. Current proportionally-scaled diamond & templates
    const dia = createCleanDiamondStarter(N, pinzi);
    if (gridSignature(dia) === sig) return { id: 'diamond', sig, isLegacy: false };
    const tplIds = Object.keys(DOODLE_TEMPLATES);
    for (let i = 0; i < tplIds.length; i++) {
      const id = tplIds[i];
      const scaled = scaleTemplateToGrid(DOODLE_TEMPLATES[id], N, pinzi);
      if (gridSignature(scaled.rows) === sig) return { id, sig, isLegacy: false };
    }
    // 2. Legacy pre-v36g unscaled 1:1 templates & capped diamond (so saved drafts at N > 21 scale cleanly)
    if (N > 21) {
      const legDia = createLegacyDiamondStarter(N, pinzi);
      if (gridSignature(legDia) === sig) return { id: 'diamond', sig, isLegacy: true };
      for (let i = 0; i < tplIds.length; i++) {
        const id = tplIds[i];
        const legTpl = placeTemplateUnscaled(DOODLE_TEMPLATES[id], N, pinzi);
        if (gridSignature(legTpl) === sig) return { id, sig, isLegacy: true };
      }
    }
    // 3. Fallback: exact match of trimmed non-empty region against any built-in 1:1 template
    //    (catches a pre-v36g starter that was resized across intermediate grid sizes)
    const trimmed = trimMotifGrid({ w: N, h: N, rows, nativePinzi: pinzi }, 0);
    if (trimmed && trimmed.w <= 15 && trimmed.h <= 15) {
      for (let i = 0; i < tplIds.length; i++) {
        const id = tplIds[i];
        const legN = Math.max(15, N);
        const legRef = trimMotifGrid({ w: legN, h: legN, rows: placeTemplateUnscaled(DOODLE_TEMPLATES[id], legN, pinzi), nativePinzi: pinzi }, 0);
        if (legRef.w === trimmed.w && legRef.h === trimmed.h && gridSignature(legRef.rows) === gridSignature(trimmed.rows)) {
          return { id, sig, isLegacy: N > 21 };
        }
      }
    }
    return null;
  },

  resizeDoodleGrid(nextSize) {
    const raw = Math.max(MIN_DOODLE_SIZE, Math.min(MAX_DOODLE_SIZE, Math.round(nextSize)));
    // Keep odd grid size so vertical AND horizontal mirror axes align 100% dead-center on both Pinzi & Square grids!
    const N = Math.min(MAX_DOODLE_SIZE, raw | 1);
    if (N === this.data.doodleSize) return;
    this.pushDoodleUndo();
    const oldN = this.data.doodleSize;
    const pinzi = !!this.data.doodlePinzi;
    const oldRows = this.doodleRows || Array.from({ length: oldN }, () => new Uint8Array(oldN));
    const curSig = gridSignature(oldRows);
    const activeStarter = (this._activeStarter && this._activeStarter.sig === curSig)
      ? this._activeStarter
      : this.detectStarterId(oldRows, oldN, pinzi);

    let nextZoom;
    if (activeStarter) {
      // Unedited starter shape: scale the starter proportionally to the new grid size N
      const built = this.buildStarterForSize(activeStarter.id, N, pinzi);
      this.doodleRows = built.rows;
      nextZoom = computeStarterFitZoom(N, built.span);
      this._activeStarter = { id: activeStarter.id, sig: gridSignature(this.doodleRows) };
    } else {
      // User has custom edits: center verbatim when it fits, or symmetrically scale down instead of slicing
      this.doodleRows = resampleGridToSize(oldRows, oldN, N, pinzi);
      this._activeStarter = null;
      const autoZoom = N >= 120 ? 4 : (N >= 51 ? 2 : 1);
      nextZoom = this.data.doodleZoom < autoZoom ? autoZoom : (N <= 31 ? 1 : this.data.doodleZoom);
    }

    this.doodlePanX = 0;
    this.doodlePanY = 0;
    this.setData({
      doodleSize: N,
      doodleZoom: nextZoom,
      zoomSliderVal: Math.round(nextZoom * 10),
      doodleZoomText: `${nextZoom.toFixed(1)}×`,
      doodlePanMode: false,
      showSizePopover: false
    }, () => {
      this.drawDoodleAll();
      this.scheduleDoodleSave();
    });
  },

  onSetDoodleSize(e) {
    app.haptic();
    this.resizeDoodleGrid(Number(e.currentTarget.dataset.size));
  },

  onStepDoodleSize(e) {
    app.haptic();
    const delta = Number(e.currentTarget.dataset.delta) || 0;
    this.resizeDoodleGrid(this.data.doodleSize + delta);
  },

  onCycleDoodleZoom() {
    app.haptic();
    const order = [1, 2, 4, 8];
    const cur = this.data.doodleZoom;
    let next = order[0];
    for (let i = 0; i < order.length; i++) {
      if (order[i] > cur + 0.1) { next = order[i]; break; }
    }
    if (next === 1) { this.doodlePanX = 0; this.doodlePanY = 0; }
    this.setData({ doodleZoom: next, doodlePanMode: next === 1 ? false : this.data.doodlePanMode }, () => {
      this.drawDoodlePadOnly();
    });
  },

  onToggleDoodlePan() {
    app.haptic();
    this.setData({ doodlePanMode: !this.data.doodlePanMode });
  },

  initDoodleFromTemplate(tplId, sizeOverride) {
    const id = DOODLE_TEMPLATES[tplId] ? tplId : 'coconut';
    const tpl = DOODLE_TEMPLATES[id];
    const N = sizeOverride || this.data.doodleSize;
    const res = scaleTemplateToGrid(tpl, N, !!this.data.doodlePinzi);
    this.doodleRows = res.rows;
    this._activeStarter = { id, sig: gridSignature(this.doodleRows) };
    return res;
  },

  onLoadDoodleTemplate(e) {
    app.haptic();
    this.pushDoodleUndo();
    const res = this.initDoodleFromTemplate(e.currentTarget.dataset.tpl);
    const N = this.data.doodleSize;
    const fitZoom = computeStarterFitZoom(N, Math.max(res.spanW, res.spanH));
    this.doodlePanX = 0;
    this.doodlePanY = 0;
    this.setData({
      showMoreDrawer: false,
      photoColors: false,
      doodleZoom: fitZoom,
      zoomSliderVal: Math.round(fitZoom * 10),
      doodleZoomText: `${fitZoom.toFixed(1)}×`,
      doodlePanMode: false
    }, () => {
      this.drawDoodleAll();
      this.scheduleDoodleSave();
    });
  },

  onToggleDoodlePinzi() {
    app.haptic();
    const curPinzi = !!this.data.doodlePinzi;
    const nextPinzi = !curPinzi;
    if (this.doodleRows) {
      this.pushDoodleUndo();
      const N = this.data.doodleSize;
      const memo = this._latticeMemo;
      // Switching back without drawing in between gives back the drawing exactly as it
      // was; otherwise the drawing is carried across, keeping every colour.
      if (memo && memo.fromPinzi === nextPinzi && memo.size === N && memo.sig === gridSignature(this.doodleRows)) {
        this.doodleRows = memo.rows.map((r) => new Uint8Array(r));
        this._latticeMemo = null;
        const det = this.detectStarterId(this.doodleRows, N, nextPinzi);
        this._activeStarter = det ? { id: det.id, sig: det.sig } : null;
      } else {
        const prevSig = gridSignature(this.doodleRows);
        const wasStarter = (this._activeStarter && this._activeStarter.sig === prevSig)
          ? this._activeStarter
          : this.detectStarterId(this.doodleRows, N, curPinzi);
        const before = this.doodleRows.map((r) => new Uint8Array(r));
        if (wasStarter) {
          this.doodleRows = this.buildStarterForSize(wasStarter.id, N, nextPinzi).rows;
          this._activeStarter = { id: wasStarter.id, sig: gridSignature(this.doodleRows) };
        } else {
          this.doodleRows = convertGridLattice(this.doodleRows, N, curPinzi, nextPinzi);
          this._activeStarter = null;
        }
        this._latticeMemo = { fromPinzi: curPinzi, size: N, rows: before, sig: gridSignature(this.doodleRows) };
      }
    }
    const warpPick = nextPinzi ? false : !!this.data.doodleWarpPick;
    const patch = { doodlePinzi: nextPinzi, doodleWarpPick: warpPick, doodleInk: !nextPinzi && warpPick, activeTray: '', showColorTray: false };
    this.setData(patch, () => {
      this.drawDoodleAll();
      this.scheduleDoodleSave();
      wx.showToast({
        title: nextPinzi
          ? (this.data.zh ? '品字格：颜色已保留' : 'Pinzi grid: colours kept')
          : (this.data.zh ? '田字格：颜色已保留' : 'Square grid: colours kept'),
        icon: 'none',
        duration: 1600
      });
    });
  },

  onSetWarpPick(e) {
    const want = String(e.currentTarget.dataset.pick) === '1';
    if (want !== !!this.data.doodleWarpPick) this.onToggleWarpPick();
  },

  onToggleWarpPick() {
    if (this.data.doodlePinzi) return;
    app.haptic();
    const warpPick = !this.data.doodleWarpPick;
    this.setData({ doodleWarpPick: warpPick, doodleInk: warpPick }, () => {
      this.drawDoodleAll();
      this.scheduleDoodleSave();
      wx.showToast({
        title: warpPick
          ? (this.data.zh ? '经线提花：纸面显墨，织物取经线色' : 'Warp patterning: ink on paper, warp colours in the cloth')
          : (this.data.zh ? '纬锦：按所画颜色织' : 'Weft brocade: woven in the drawn colours'),
        icon: 'none',
        duration: 1800
      });
    });
  },

  onPickDoodleWarpPreset(e) {
    app.haptic();
    const preset = e.currentTarget.dataset.preset || 'festival_dual';
    this.setData({ doodleWarpPreset: preset, activeTray: '', showColorTray: false }, () => {
      this.drawDoodleAll();
      this.scheduleDoodleSave();
    });
  },

  onPickWarpPickup() {
    app.haptic();
    this.setData({ doodleBrush: 1, lastPaintBrush: 1, editorTool: 'pen', doodlePanMode: false, doodleStampMode: false }, () => {
      this.scheduleDoodleSave();
    });
  },

  onToggleDoodleMirror() {
    app.haptic();
    this.setData({ doodleMirror: !this.data.doodleMirror }, () => {
      this.drawDoodlePadOnly();
      this.scheduleDoodleSave();
    });
  },

  onToggleDoodleMirrorTB() {
    app.haptic();
    this.setData({ doodleMirrorTB: !this.data.doodleMirrorTB }, () => {
      this.drawDoodlePadOnly();
      this.scheduleDoodleSave();
    });
  },

  onPickBrush(e) {
    app.haptic();
    const b = Number(e.currentTarget.dataset.brush);
    const nextTool = this.data.editorTool === 'fill' ? 'fill' : 'pen';
    const patch = {
      doodleBrush: b,
      editorTool: nextTool,
      doodlePanMode: false,
      doodleStampMode: false,
      showColorTray: false
    };
    if (b > 0) patch.lastPaintBrush = b;
    this.setData(patch, () => this.scheduleDoodleSave());
  },

  onToggleEraser() {
    app.haptic();
    if (this.data.doodleBrush === 0 && !this.data.doodleStampMode && this.data.editorTool === 'eraser') {
      const nextTray = this.data.activeTray === 'eraser' ? '' : 'eraser';
      this.setData({ activeTray: nextTray, showColorTray: false, showSizePopover: false });
    } else {
      this.setData({
        lastPaintBrush: this.data.doodleBrush > 0 ? this.data.doodleBrush : 1,
        doodleBrush: 0,
        editorTool: 'eraser',
        doodlePanMode: false,
        doodleStampMode: false,
        activeTray: '',
        showColorTray: false,
        showSizePopover: false,
        eyeMode: this.data.eyeMode === 'cloth' ? 'grid' : this.data.eyeMode
      }, () => {
        this.drawDoodlePadOnly();
        this.scheduleDoodleSave();
      });
    }
  },

  onCycleEraserSize() {
    app.haptic();
    const next = this.data.eraserSize === 3 ? 1 : 3;
    this.setData({ eraserSize: next });
  },

  onToggleStampMode() {
    app.haptic();
    const next = !this.data.doodleStampMode;
    const patch = { doodleStampMode: next, doodlePanMode: false };
    if (next && this.data.doodleBrush === 0) {
      patch.doodleBrush = this.data.lastPaintBrush > 0 ? this.data.lastPaintBrush : 1;
    }
    this.setData(patch);
  },

  onSelectStamp(e) {
    app.haptic();
    this.setData({ doodleStampId: e.currentTarget.dataset.stamp || 'diamond', doodleStampMode: true, doodlePanMode: false });
  },

  onToggleStampScale() {
    app.haptic();
    this.setData({ doodleStampScale: this.data.doodleStampScale === 2 ? 1 : 2 });
  },

  onTileStampRow() {
    app.haptic('medium');
    if (!this.doodleRows) return;
    const N = this.data.doodleSize;
    const motif = getStampMotif(this.data.doodleStampId || 'diamond');
    const scale = this.data.doodleStampScale === 2 ? 2 : 1;
    const step = Math.max(4, motif.w * scale + 2);
    const centerR = this.lastStampRow !== undefined ? Math.max(0, Math.min(N - 1, this.lastStampRow)) : Math.floor(N / 2);
    const brush = this.data.doodleBrush > 0 ? this.data.doodleBrush : (this.data.lastPaintBrush || 1);
    this.pushDoodleUndo();
    for (let c = Math.floor(step / 2); c < N; c += step) {
      stampMotifOntoDoodleGrid(this.doodleRows, N, motif, centerR, c, {
        pinzi: this.data.doodlePinzi,
        mirrorLR: false,
        mirrorTB: this.data.doodleMirrorTB,
        scale,
        brush
      });
    }
    this.drawDoodleAll();
    this.scheduleDoodleSave();
  },

  onClearDoodle() {
    app.haptic();
    this.pushDoodleUndo();
    const N = this.data.doodleSize;
    this.doodleRows = Array.from({ length: N }, () => new Uint8Array(N));
    this._activeStarter = null;
    this.setData({ showMoreDrawer: false, photoColors: false }, () => {
      this.drawDoodleAll();
      this.scheduleDoodleSave();
    });
  },

  onDoodleTouchStart(e) {
    if (!e.touches || !e.touches[0]) return;
    if (this.data.activeTray || this.data.showColorTray || this.data.showSizePopover) {
      this._popoverJustClosed = true;
      this.setData({ activeTray: '', showColorTray: false, showSizePopover: false });
      return;
    }
    this._popoverJustClosed = false;
    // 2-finger pinch-to-zoom & pan right on the 180-cell chart canvas!
    if (e.touches.length === 2) {
      const dx = e.touches[0].x - e.touches[1].x;
      const dy = e.touches[0].y - e.touches[1].y;
      this.doodlePinchDist = Math.hypot(dx, dy) || 1;
      this.doodlePinchStartZoom = this.data.doodleZoom || 1;
      this.doodleLastPanTouch = {
        x: 0.5 * (e.touches[0].x + e.touches[1].x),
        y: 0.5 * (e.touches[0].y + e.touches[1].y)
      };
      return;
    }
    this.doodlePinchDist = 0;
    if ((this.data.doodlePanMode || this.data.editorTool === 'pan') && this.data.doodleZoom > 1) {
      this.doodleLastPanTouch = { x: e.touches[0].x, y: e.touches[0].y };
      return;
    }
    if (this.data.eyeMode === 'cloth') {
      // Tapping in woven preview gently switches back to grid editing
      this.setData({ eyeMode: 'grid' }, () => this.drawDoodlePadOnly());
      return;
    }
    if (this.data.editorTool === 'eyedropper') {
      this.pickColorAt(e.touches[0]);
      return;
    }
    if (this.data.editorTool === 'fill') {
      this.floodFillAt(e.touches[0]);
      return;
    }
    this.pushDoodleUndo();
    if (this.data.doodleStampMode || this.data.editorTool === 'stamp') {
      this.stampDoodleAt(e.touches[0]);
      return;
    }
    this.paintDoodleAt(e.touches[0]);
  },

  screenToGridCell(t) {
    if (!this.doodlePadRect) return null;
    const rect = this.doodlePadRect;
    const N = this.data.doodleSize;
    const pinzi = this.data.doodlePinzi;
    const z = this.data.doodleZoom || 1;
    const gx = (t.x - rect.width / 2 - this.doodlePanX) / z + rect.width / 2;
    const gy = (t.y - rect.height / 2 - this.doodlePanY) / z + rect.height / 2;
    const r = N - 1 - Math.floor((gy / rect.height) * N);
    if (r < 0 || r >= N) return null;
    const off = (pinzi && (r & 1) === 1) ? 0.5 : 0;
    const maxC = (pinzi && (r & 1) === 1) ? (N - 1) : N;
    const c = Math.floor((gx / rect.width) * N - off);
    if (c < 0 || c >= maxC) return null;
    return { r, c };
  },

  pickColorAt(t) {
    const cell = this.screenToGridCell(t);
    if (!cell || !this.doodleRows) return;
    const val = samplePixelColor(this.doodleRows, this.data.doodleSize, cell.r, cell.c, this.data.doodlePinzi);
    if (val < 0) return;
    app.haptic('medium');
    if (val === 0) {
      this.setData({
        doodleBrush: 0,
        editorTool: 'eraser'
      });
      wx.showToast({ title: this.data.zh ? '已吸取底色（切至橡皮）' : 'Picked ground (Eraser)', icon: 'none', duration: 1100 });
    } else {
      this.setData({
        doodleBrush: val,
        lastPaintBrush: val,
        editorTool: 'pen'
      });
      wx.showToast({ title: this.data.zh ? `已吸取 #${val} 号花纬色` : `Picked Yarn #${val}`, icon: 'none', duration: 1100 });
    }
  },

  floodFillAt(t) {
    const cell = this.screenToGridCell(t);
    if (!cell || !this.doodleRows) return;
    const fillVal = this.data.doodleBrush > 0 ? this.data.doodleBrush : 0;
    this.pushDoodleUndo();
    const changed = floodFillGrid(this.doodleRows, this.data.doodleSize, cell.r, cell.c, fillVal, {
      pinzi: this.data.doodlePinzi,
      mirrorLR: this.data.doodleMirror,
      mirrorTB: this.data.doodleMirrorTB
    });
    if (changed > 0) {
      app.haptic('medium');
      this.drawDoodlePadOnly();
      this.scheduleDoodlePreview();
      this.scheduleDoodleSave();
    }
  },

  stampDoodleAt(t) {
    if (!this.doodlePadRect || !this.doodleRows) return;
    const rect = this.doodlePadRect;
    const N = this.data.doodleSize;
    const pinzi = this.data.doodlePinzi;
    const z = this.data.doodleZoom || 1;
    const gx = (t.x - rect.width / 2 - this.doodlePanX) / z + rect.width / 2;
    const gy = (t.y - rect.height / 2 - this.doodlePanY) / z + rect.height / 2;
    const r = N - 1 - Math.floor((gy / rect.height) * N);
    if (r < 0 || r >= N) return;
    const off = (pinzi && (r & 1) === 1) ? 0.5 : 0;
    const maxC = (pinzi && (r & 1) === 1) ? (N - 1) : N;
    const c = Math.floor((gx / rect.width) * N - off);
    if (c < 0 || c >= maxC) return;

    this.lastStampRow = r;
    const motif = getStampMotif(this.data.doodleStampId || 'diamond');
    const brush = this.data.doodleBrush > 0 ? this.data.doodleBrush : (this.data.lastPaintBrush || 1);
    const changed = stampMotifOntoDoodleGrid(this.doodleRows, N, motif, r, c, {
      pinzi,
      mirrorLR: this.data.doodleMirror,
      mirrorTB: this.data.doodleMirrorTB,
      scale: this.data.doodleStampScale || 1,
      brush
    });
    if (changed > 0) {
      app.haptic();
      this.drawDoodlePadOnly();
      this.scheduleDoodlePreview();
    }
  },

  onDoodleTouch(e) {
    if (this._popoverJustClosed) return;
    if (!e.touches || !e.touches[0] || !this.doodlePadRect) return;
    if (e.touches.length === 2 && this.doodlePinchDist > 0) {
      const dx = e.touches[0].x - e.touches[1].x;
      const dy = e.touches[0].y - e.touches[1].y;
      const dist = Math.hypot(dx, dy);
      const z = Math.max(1, Math.min(12, Math.round(this.doodlePinchStartZoom * (dist / this.doodlePinchDist) * 10) / 10));
      const mid = { x: 0.5 * (e.touches[0].x + e.touches[1].x), y: 0.5 * (e.touches[0].y + e.touches[1].y) };
      const maxPanX = (this.doodlePadRect.width * (z - 1)) / 2;
      const maxPanY = (this.doodlePadRect.height * (z - 1)) / 2;
      if (this.doodleLastPanTouch) {
        this.doodlePanX = Math.max(-maxPanX, Math.min(maxPanX, this.doodlePanX + (mid.x - this.doodleLastPanTouch.x)));
        this.doodlePanY = Math.max(-maxPanY, Math.min(maxPanY, this.doodlePanY + (mid.y - this.doodleLastPanTouch.y)));
      }
      this.doodleLastPanTouch = mid;
      if (Math.abs(z - this.data.doodleZoom) >= 0.05) {
        this.setData({ doodleZoom: z, zoomSliderVal: Math.round(z * 10), doodleZoomText: `${z.toFixed(1)}×` });
      }
      this.drawDoodlePadOnly();
      return;
    }
    if ((this.data.doodlePanMode || this.data.editorTool === 'pan') && this.data.doodleZoom > 1) {
      const t = e.touches[0];
      if (this.doodleLastPanTouch) {
        const z = this.data.doodleZoom;
        const maxPanX = (this.doodlePadRect.width * (z - 1)) / 2;
        const maxPanY = (this.doodlePadRect.height * (z - 1)) / 2;
        this.doodlePanX = Math.max(-maxPanX, Math.min(maxPanX, this.doodlePanX + (t.x - this.doodleLastPanTouch.x)));
        this.doodlePanY = Math.max(-maxPanY, Math.min(maxPanY, this.doodlePanY + (t.y - this.doodleLastPanTouch.y)));
        this.doodleLastPanTouch = { x: t.x, y: t.y };
        this.drawDoodlePadOnly();
      }
      return;
    }
    if (this.data.doodleStampMode || this.data.editorTool === 'stamp' || this.data.editorTool === 'eyedropper' || this.data.editorTool === 'fill' || this.data.eyeMode === 'cloth') return;
    this.paintDoodleAt(e.touches[0]);
  },

  paintDoodleAt(t) {
    if (!this.doodlePadRect) return;
    const rect = this.doodlePadRect;
    const N = this.data.doodleSize;
    const pinzi = this.data.doodlePinzi;
    const z = this.data.doodleZoom || 1;

    // Map zoomed screen touch back into [0..rect.width] x [0..rect.height] grid space
    const gx = (t.x - rect.width / 2 - this.doodlePanX) / z + rect.width / 2;
    const gy = (t.y - rect.height / 2 - this.doodlePanY) / z + rect.height / 2;

    const rFromTop = Math.floor((gy / rect.height) * N);
    const r = N - 1 - rFromTop;
    if (r < 0 || r >= N) return;

    const off = (pinzi && (r & 1) === 1) ? 0.5 : 0;
    const maxC = (pinzi && (r & 1) === 1) ? (N - 1) : N;
    const c = Math.floor((gx / rect.width) * N - off);
    if (c < 0 || c >= maxC) return;

    const brush = this.data.doodleBrush;
    const toolSize = brush === 0 ? (this.data.eraserSize || 1) : (this.data.brushSize || 1);
    const offsets = getStampOffsets(toolSize);
    const stampCell = (cr, cc) => {
      if (cr < 0 || cr >= N) return;
      const cMax = (pinzi && (cr & 1) === 1) ? (N - 1) : N;
      if (cc < 0 || cc >= cMax) return;
      targets.push([cr, cc]);
      if (this.data.doodleMirror) {
        targets.push([cr, cMax - 1 - cc]);
      }
      if (this.data.doodleMirrorTB) {
        // Keep matching Pinzi row parity when mirroring top-to-bottom on even-sized grids
        const mirrorMaxR = (pinzi && (N & 1) === 0) ? (N - 2) : (N - 1);
        const mr = mirrorMaxR - cr;
        if (mr >= 0 && mr < N) {
          const mMaxC = (pinzi && (mr & 1) === 1) ? (N - 1) : N;
          if (cc >= 0 && cc < mMaxC) targets.push([mr, cc]);
          if (this.data.doodleMirror && (mMaxC - 1 - cc) >= 0 && (mMaxC - 1 - cc) < mMaxC) {
            targets.push([mr, mMaxC - 1 - cc]);
          }
        }
      }
    };

    const targets = [];
    for (let oi = 0; oi < offsets.length; oi++) {
      stampCell(r + offsets[oi][0], c + offsets[oi][1]);
    }

    let changed = false;
    for (let i = 0; i < targets.length; i++) {
      const [tr, tc] = targets[i];
      if (this.doodleRows[tr][tc] !== brush) {
        this.doodleRows[tr][tc] = brush;
        changed = true;
      }
    }
    if (!changed) return;

    // Instant sub-millisecond pad repaint; throttle heavy woven previews so 180x180 drawing stays 60fps!
    this.drawDoodlePadOnly();
    this.scheduleDoodlePreview();
  },

  onDoodleTouchEnd() {
    if (this._popoverJustClosed) {
      this._popoverJustClosed = false;
      return;
    }
    const wasPinch = this.doodlePinchDist > 0;
    this.doodleLastPanTouch = null;
    this.doodlePinchDist = 0;
    if (wasPinch) return;
    if (this.doodlePreviewTimer) {
      clearTimeout(this.doodlePreviewTimer);
      this.doodlePreviewTimer = null;
    }
    this.drawDoodlePreviewsOnly();
    this.scheduleDoodleSave();
  },

  scheduleDoodlePreview() {
    if (this.doodlePreviewTimer) return;
    this.doodlePreviewTimer = setTimeout(() => {
      this.doodlePreviewTimer = null;
      this.drawDoodlePreviewsOnly();
    }, this.data.doodleSize > 80 ? 320 : 180);
  },

  /** The palette the drawing is woven in: its own colours, as on the paper. */
  doodlePalette() {
    if (this.data.doodleInk || this.data.photoColors) return app.globalData.design.palette;
    const used = [1, 2, 3, 4, 5].filter((s) => (this.doodleRows || []).some((row) => row.indexOf(s) >= 0));
    return makeDrawnPalette(this.data.paperColors.slice(1, 6), used);
  },

  drawDoodlePadOnly() {
    const N = this.data.doodleSize;
    const pinzi = this.data.doodlePinzi;
    const colors = this.data.paperColors || PAPER_INK_COLORS;
    const z = this.data.doodleZoom || 1;
    const px = this.doodlePanX || 0;
    const py = this.doodlePanY || 0;
    const eyeMode = this.data.eyeMode || 'grid';
    const warpColorize = !!this.data.warpColorizePaper;

    this.withCachedCanvas('#doodlePadCanvas', (ctx, w, h) => {
      this.doodlePadRect = { width: w, height: h };

      // Eye Mode: 1-tap Real Woven Li Brocade Cloth Preview right inside the main canvas!
      if (eyeMode === 'cloth') {
        ctx.fillStyle = '#F2ECE2';
        ctx.fillRect(0, 0, w, h);
        const lat = pinzi ? 'pinzi' : 'square';
        const palId = this.doodlePalette();
        const trimmed = trimMotifGrid({ w: N, h: N, rows: this.doodleRows, nativePinzi: pinzi }, 0);
        const tile = composeSingleMotif(trimmed, palId, {
          lattice: lat,
          technique: this.data.doodleInk ? 'warp_jacquard' : 'brocade',
          warpJacquardPreset: this.data.doodleWarpPreset || 'festival_dual',
          pad: 2
        });
        const woven = weavePanel(tile, { maxFloat: 5, tiePattern: 'twill' });
        renderCloth(ctx, woven, w, h, {
          mode: 'face',
          zoomLevel: 'full',
          fringe: false,
          autoRotateLandscape: false,
          pad: 14,
          lighting: true
        });
        return;
      }

      // Clean Warm Cream Weaving Graph Paper (#FAF6EE) — matches physical graph paper!
      ctx.fillStyle = '#FAF6EE';
      ctx.fillRect(0, 0, w, h);

      ctx.save();
      ctx.translate(w / 2 + px, h / 2 + py);
      ctx.scale(z, z);
      ctx.translate(-w / 2, -h / 2);

      const cw = w / N;
      const ch = h / N;
      const effCell = cw * z;
      const showGrid = eyeMode === 'grid';
      // Fill cells flush edge-to-edge (exact 8bit-Painter behaviour: zero shrinking dots at 121x121 / 4x zoom!)
      // Grid lines are stroked on top at a constant screen-space thickness (0.8 / z).
      const padInset = 0;
      const seamPad = showGrid ? 0 : (0.35 / z);

      // Exact viewport culling so 180x180 (32,400 cells) paints at 60 FPS!
      const vx0 = Math.max(0, (0 - w / 2 - px) / z + w / 2);
      const vx1 = Math.min(w, (w - w / 2 - px) / z + w / 2);
      const vy0 = Math.max(0, (0 - h / 2 - py) / z + h / 2);
      const vy1 = Math.min(h, (h - h / 2 - py) / z + h / 2);

      const cLo = Math.max(0, Math.floor(vx0 / cw) - 1);
      const cHi = Math.min(N - 1, Math.ceil(vx1 / cw) + 1);
      const rFromTopLo = Math.max(0, Math.floor(vy0 / ch) - 1);
      const rFromTopHi = Math.min(N - 1, Math.ceil(vy1 / ch) + 1);
      const rLo = Math.max(0, N - 1 - rFromTopHi);
      const rHi = Math.min(N - 1, N - 1 - rFromTopLo);

      // Optional Tracing Underlay Photo (垫底图照着描 — drawn softly below cells & grid lines!)
      if (this.traceImgObj && this.data.hasTraceUnderlay && this.data.traceOpacity > 0) {
        ctx.save();
        ctx.globalAlpha = this.data.traceOpacity;
        const iw = this.traceImgObj.width || w;
        const ih = this.traceImgObj.height || h;
        const scale = Math.min(w / Math.max(1, iw), h / Math.max(1, ih));
        const dw = iw * scale;
        const dh = ih * scale;
        ctx.drawImage(this.traceImgObj, (w - dw) * 0.5, (h - dh) * 0.5, dw, dh);
        ctx.restore();
      }

      // Paint cells cleanly on warm cream graph paper:
      // - Square (经线提花): crisp dark indigo ink by default (zero neon stripes cluttering paper!),
      //   or optional column-locked upper-warp colours if user toggles "纸面显彩经".
      // - Pinzi (单面织): 5 distinct high-contrast artisanal ink colours.
      if (this.data.doodleInk) {
        const wmap = warpColorize ? buildWarpJacquardColumnHexes(N, this.data.doodleWarpPreset || 'festival_dual') : null;
        if (warpColorize && wmap) {
          for (let c = cLo; c <= cHi; c++) {
            ctx.fillStyle = wmap.upperHex[c] || '#223C60';
            ctx.beginPath();
            for (let r = rLo; r <= rHi; r++) {
              if (this.doodleRows[r][c] > 0) {
                const y = (N - 1 - r) * ch;
                ctx.rect(c * cw + padInset, y + padInset, cw + seamPad, ch + seamPad);
              }
            }
            ctx.fill();
          }
        } else {
          ctx.fillStyle = this.data.warpInkHex || '#1E3F66';
          ctx.beginPath();
          for (let r = rLo; r <= rHi; r++) {
            const y = (N - 1 - r) * ch;
            const row = this.doodleRows[r];
            for (let c = cLo; c <= cHi; c++) {
              if (row[c] > 0) {
                ctx.rect(c * cw + padInset, y + padInset, cw + seamPad, ch + seamPad);
              }
            }
          }
          ctx.fill();
        }
      } else {
        for (let s = 1; s <= 5; s++) {
          ctx.fillStyle = colors[s] || colors[1];
          ctx.beginPath();
          for (let r = rLo; r <= rHi; r++) {
            const y = (N - 1 - r) * ch;
            const off = (pinzi && (r & 1) === 1) ? 0.5 : 0;
            const maxC = (pinzi && (r & 1) === 1) ? (N - 1) : N;
            const row = this.doodleRows[r];
            const cEnd = Math.min(maxC - 1, cHi);
            for (let c = cLo; c <= cEnd; c++) {
              if (row[c] === s) {
                ctx.rect((c + off) * cw + padInset, y + padInset, cw + seamPad, ch + seamPad);
              }
            }
          }
          ctx.fill();
        }
      }

      if (showGrid) {
        // 1-cell fine grid lines (mid-tone graphite visible on BOTH cream paper & dark ink cells, constant screen width!)
        if (effCell >= 3.2) {
          ctx.strokeStyle = effCell >= 8 ? 'rgba(130, 118, 106, 0.44)' : 'rgba(130, 118, 106, 0.28)';
          ctx.lineWidth = (effCell >= 8 ? 0.75 : 0.45) / z;
          ctx.beginPath();
          for (let r = rLo; r <= rHi + 1; r++) {
            const y = (N - r) * ch;
            ctx.moveTo(vx0, y);
            ctx.lineTo(vx1, y);
          }
          if (pinzi) {
            for (let r = rLo; r <= rHi; r++) {
              const y0 = (N - 1 - r) * ch;
              const y1 = y0 + ch;
              const start = (r & 1) === 1 ? 0.5 : 1;
              const firstX = Math.max(start, Math.floor(cLo) + ((r & 1) === 1 ? 0.5 : 0));
              for (let x = firstX; x <= Math.min(N, cHi + 1); x += 1) {
                ctx.moveTo(x * cw, y0);
                ctx.lineTo(x * cw, y1);
              }
            }
          } else {
            for (let c = cLo; c <= cHi + 1; c++) {
              ctx.moveTo(c * cw, vy0);
              ctx.lineTo(c * cw, vy1);
            }
          }
          ctx.stroke();
        }

        // Bold 5-cell / 10-cell loom counting guide lines
        const majorStep = N >= 60 ? 10 : 5;
        ctx.strokeStyle = 'rgba(72, 46, 26, 0.46)';
        ctx.lineWidth = 1.1 / z;
        ctx.beginPath();
        for (let r = majorStep; r < N; r += majorStep) {
          const y = (N - r) * ch;
          if (y >= vy0 && y <= vy1) { ctx.moveTo(vx0, y); ctx.lineTo(vx1, y); }
        }
        for (let c = majorStep; c < N; c += majorStep) {
          const x = c * cw;
          if (x >= vx0 && x <= vx1) { ctx.moveTo(x, vy0); ctx.lineTo(x, vy1); }
        }
        ctx.stroke();

        // Crisp center crosshair axis (terracotta when mirror active, soft slate otherwise)
        const mirrorAxisX = (N * 0.5) * cw;
        const mirrorMaxR = (pinzi && (N & 1) === 0) ? (N - 2) : (N - 1);
        const mirrorAxisY = (N - 0.5 - mirrorMaxR * 0.5) * ch;
        ctx.strokeStyle = this.data.doodleMirror ? 'rgba(196, 82, 46, 0.85)' : 'rgba(90, 68, 50, 0.42)';
        ctx.lineWidth = (this.data.doodleMirror ? 1.5 : 0.9) / z;
        if (this.data.doodleMirror) ctx.setLineDash([4 / z, 3 / z]);
        ctx.beginPath();
        ctx.moveTo(mirrorAxisX, vy0);
        ctx.lineTo(mirrorAxisX, vy1);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.strokeStyle = this.data.doodleMirrorTB ? 'rgba(196, 82, 46, 0.85)' : 'rgba(90, 68, 50, 0.34)';
        ctx.lineWidth = (this.data.doodleMirrorTB ? 1.5 : 0.85) / z;
        if (this.data.doodleMirrorTB) ctx.setLineDash([4 / z, 3 / z]);
        ctx.beginPath();
        ctx.moveTo(vx0, mirrorAxisY);
        ctx.lineTo(vx1, mirrorAxisY);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Symmetry diagnostic red cell outlines (only when user ran "检查对不对称")
      if (Array.isArray(this.symErrorCells) && this.symErrorCells.length > 0) {
        ctx.strokeStyle = '#E02D2D';
        ctx.lineWidth = Math.max(1.4, 2.0 / z);
        ctx.beginPath();
        for (let i = 0; i < this.symErrorCells.length; i++) {
          const cell = this.symErrorCells[i];
          const off = (pinzi && (cell.r & 1) === 1) ? 0.5 : 0;
          const x = (cell.c + off) * cw;
          const y = (N - 1 - cell.r) * ch;
          ctx.rect(x, y, cw, ch);
        }
        ctx.stroke();
      }
      ctx.restore();

      // In Square Warp-Jacquard mode: sleek 10px Dual-Layer Warp Yarn Strip pinned cleanly along top edge!
      if (this.data.doodleInk && showGrid) {
        const wmap = buildWarpJacquardColumnHexes(N, this.data.doodleWarpPreset || 'festival_dual');
        const stripH = 10;
        for (let c = 0; c < N; c++) {
          const sx0 = (c * cw - w / 2) * z + w / 2 + px;
          const sw = cw * z;
          if (sx0 + sw < 0 || sx0 > w) continue;
          ctx.fillStyle = wmap.upperHex[c] || '#223C60';
          ctx.fillRect(sx0, 0, sw + 0.5, 7);
          ctx.fillStyle = wmap.lowerHex[c] || '#8C2D22';
          ctx.fillRect(sx0, 7, sw + 0.5, 3);
        }
        ctx.fillStyle = 'rgba(59, 35, 20, 0.25)';
        ctx.fillRect(0, stripH, w, 1);
      }

      // Screen-space crisp dark-brown coordinate counting ruler ticks along top & left edges
      if (showGrid) {
        const majorStep = N >= 60 ? 10 : 5;
        const topTickY = this.data.doodleInk ? 13 : 3;
        ctx.fillStyle = 'rgba(59, 35, 20, 0.82)';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        for (let c = majorStep; c < N; c += majorStep) {
          const sx = (c * cw - w / 2) * z + w / 2 + px;
          if (sx > 14 && sx < w - 12) {
            ctx.fillText(String(c), sx, topTickY);
          }
        }
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        for (let r = majorStep; r < N; r += majorStep) {
          const sy = ((N - r) * ch - h / 2) * z + h / 2 + py;
          if (sy > (topTickY + 10) && sy < h - 10) {
            ctx.fillText(String(r), 3, sy);
          }
        }
      }
    });
  },

  drawDoodlePreviewsOnly() {
    const N = this.data.doodleSize;
    const pinzi = this.data.doodlePinzi;
    const lat = pinzi ? 'pinzi' : 'square';
    const palId = this.doodlePalette();
    const trimmed = trimMotifGrid({ w: N, h: N, rows: this.doodleRows, nativePinzi: pinzi }, 0);
    const tile = composeSingleMotif(trimmed, palId, {
      lattice: lat,
      technique: this.data.doodleInk ? 'warp_jacquard' : 'brocade',
      warpJacquardPreset: this.data.doodleWarpPreset || 'festival_dual',
      pad: 1
    });
    const woven = weavePanel(tile, { maxFloat: 5, tiePattern: 'twill' });

    this.withCachedCanvas('#doodleWovenCanvas', (ctx, w, h) => {
      renderCloth(ctx, woven, w, h, {
        mode: 'face',
        zoomLevel: 'full',
        fringe: false,
        autoRotateLandscape: false,
        pad: 4,
        lighting: false
      });
    });
    this.withCachedCanvas('#doodleDraftCanvas', (ctx, w, h) => {
      renderDraft(ctx, woven, w, h, { draftMode: lat, guides: 10, showRods: false, highlightPinzi: false });
    });
  },

  drawDoodleAll() {
    this.drawDoodlePadOnly();
    this.drawDoodlePreviewsOnly();
  },

  /**
   * 1-tap Print-HD Numbered Weaving Chart PNG Download directly from the Chart Designer!
   * Supports up to 180x180 grids (2880x3080 px), Square or Pinzi, zero watermark.
   */
  onCheckSymmetry() {
    app.haptic();
    const zh = this.data.zh;
    const N = this.data.doodleSize;
    const pinzi = this.data.doodlePinzi;
    const report = analyzeGridSymmetry(this.doodleRows, N, pinzi);
    if (report.filledCount === 0) {
      wx.showToast({ title: zh ? '画布还是空的，先画几笔吧' : 'Canvas is blank — draw first', icon: 'none' });
      return;
    }
    this.symErrorCells = report.lrDiffCells;
    let banner = '';
    if (report.isLR) {
      const extra = [];
      if (report.isTB) extra.push(zh ? '上下也对称' : 'T-B too');
      if (report.isHalfTurn) extra.push(zh ? '倒过来也一样' : 'half-turn too');
      banner = zh
        ? `太棒了！你的图案左右完全对称 ✓${extra.length ? '（' + extra.join(' · ') + '）' : ''}`
        : `Great! Your pattern is 100% left-right symmetric ✓`;
    } else {
      const sample = report.lrDiffCells[0];
      const posTxt = sample ? (zh ? `，如第 ${sample.r + 1} 行第 ${sample.c + 1} 格` : `, e.g. row ${sample.r + 1} col ${sample.c + 1}`) : '';
      banner = zh
        ? `发现 ${report.lrDiffPairs} 处左右不太对称（红框已标出${posTxt}）`
        : `${report.lrDiffPairs} left-right mismatch(es) highlighted in red${posTxt}`;
    }
    this.setData({
      showMoreDrawer: false,
      eyeMode: 'grid',
      symCheckBanner: banner,
      symDiffCount: report.lrDiffPairs
    }, () => {
      setTimeout(() => this.drawDoodlePadOnly(), 40);
    });
  },

  onFixLeftRightSymmetry() {
    app.haptic('medium');
    const zh = this.data.zh;
    this.pushDoodleUndo();
    const fixed = fixGridLeftRightSymmetry(this.doodleRows, this.data.doodleSize, this.data.doodlePinzi);
    this.symErrorCells = null;
    this.setData({
      symCheckBanner: '',
      symDiffCount: 0,
      canUndoDoodle: this.doodleUndoStack.length > 0
    }, () => {
      this.drawDoodleAll();
      this.scheduleDoodleSave();
    });
    wx.showToast({
      title: zh ? `已按左边修齐 ${fixed} 格 ✓` : `Mirrored ${fixed} cells ✓`,
      icon: 'success'
    });
  },

  onClearSymmetryCheck() {
    app.haptic();
    this.symErrorCells = null;
    this.setData({ symCheckBanner: '', symDiffCount: 0 }, () => this.drawDoodlePadOnly());
  },

  onPickTraceUnderlay() {
    app.haptic();
    const zh = this.data.zh;
    app.guideRegistrationIfNeeded(zh, zh ? '导入底图照着描' : 'loading a tracing photo', () => {
      this.setData({ showMoreDrawer: false });
      app.pickImageSmart('album', (filePath) => {
        if (!filePath) return;
        const entry = this.canvasCache && this.canvasCache['#doodlePadCanvas'];
        const attachWithCanvas = (canvas) => {
          if (!canvas || typeof canvas.createImage !== 'function') {
            wx.showToast({ title: zh ? '画布未就绪，请重试' : 'Canvas not ready', icon: 'none' });
            return;
          }
          const img = canvas.createImage();
          img.onload = () => {
            this.traceImgPath = filePath;
            this.traceImgObj = img;
            this.setData({ hasTraceUnderlay: true, traceOpacity: 0.35, eyeMode: 'grid' }, () => {
              this.drawDoodlePadOnly();
            });
            wx.showToast({ title: zh ? '底图已垫好，照着格子点画吧' : 'Tracing photo ready', icon: 'none' });
          };
          img.onerror = () => {
            wx.showToast({ title: zh ? '图片加载失败，请换一张' : 'Could not load photo', icon: 'none' });
          };
          img.src = filePath;
        };
        if (entry && entry.canvas) {
          attachWithCanvas(entry.canvas);
        } else {
          const q = wx.createSelectorQuery().in(this);
          q.select('#doodlePadCanvas').fields({ node: true }).exec((res) => {
            attachWithCanvas(res && res[0] && res[0].node);
          });
        }
      }, () => {});
    });
  },

  onCycleTraceOpacity() {
    app.haptic();
    const next = this.data.traceOpacity < 0.45 ? 0.6 : 0.3;
    this.setData({ traceOpacity: next }, () => this.drawDoodlePadOnly());
  },

  onClearTraceUnderlay() {
    app.haptic();
    this.traceImgPath = '';
    this.traceImgObj = null;
    this.setData({ hasTraceUnderlay: false }, () => this.drawDoodlePadOnly());
  },

  onExportBlankPaperPdf() {
    app.haptic();
    const zh = this.data.zh;
    app.guideRegistrationIfNeeded(zh, zh ? '导出空白格子打印纸' : 'exporting blank grid paper', () => {
      try {
        const pinzi = !!this.data.doodlePinzi;
        const pdfBuf = generateBlankPaperPdf({ lattice: pinzi ? 'pinzi' : 'square', cols: 60, rows: 40 });
        const fileName = pinzi ? 'librocade-blank-pinzi-paper.pdf' : 'librocade-blank-square-paper.pdf';
        const fs = wx.getFileSystemManager();
        const filePath = `${wx.env.USER_DATA_PATH}/${fileName}`;
        fs.writeFileSync(filePath, pdfBuf);
        this.setData({ showMoreDrawer: false });
        app.saveFileSmart(filePath, fileName, { zh, isBinary: true, fmt: 'pdf' });
      } catch (err) {
        console.error('[librocade] blank paper export error:', err);
        wx.showToast({ title: zh ? '空白格子纸生成失败' : 'Blank paper export failed', icon: 'none' });
      }
    });
  },

  /** Chart colours, ground first: the ones on the paper, whatever palette the cloth has. */
  doodleChartColors() {
    if (this.data.doodleInk) return [PAPER_INK_COLORS[0], this.data.warpInkHex];
    const inks = this.data.paperColors.slice(1, 6);
    const pal = this.doodlePalette();
    return [pal.drawn ? pal.paneGround : PAPER_INK_COLORS[0], ...inks];
  },

  onDownloadDoodleChart() {
    if (this.data.savingChart || !this.doodleRows) return;
    const doDownload = () => {
      app.haptic('medium');
      const zh = this.data.zh;
      const N = this.data.doodleSize;
      const pinzi = this.data.doodlePinzi;
      const outW = N > 100 ? 2880 : 2200;
      const outH = N > 100 ? 3100 : 2400;
      this.setData({ savingChart: true, showMoreDrawer: false });

      const q = wx.createSelectorQuery().in(this);
      q.select('#chartExportCanvas').fields({ node: true }).exec((res) => {
        if (!res || !res[0] || !res[0].node) {
          this.setData({ savingChart: false });
          wx.showToast({ title: zh ? '导出画布未就绪' : 'Export canvas not ready', icon: 'none' });
          return;
        }
        try {
          const canvas = res[0].node;
          const ctx = canvas.getContext('2d');
          canvas.width = outW;
          canvas.height = outH;
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, outW, outH);

          renderArtisanChart(ctx, { w: N, h: N, rows: this.doodleRows, nativePinzi: pinzi }, outW, outH, {
            zh,
            colors: this.doodleChartColors()
          });

          wx.canvasToTempFilePath({
            canvas,
            x: 0, y: 0, width: outW, height: outH,
            destWidth: outW, destHeight: outH,
            fileType: 'png',
            quality: 1,
            success: (tmp) => {
              if (!tmp || !tmp.tempFilePath) {
                this.setData({ savingChart: false });
                wx.showToast({ title: zh ? '图纸生成失败' : 'Chart export failed', icon: 'none' });
                return;
              }
              app.saveImageSmart(tmp.tempFilePath, zh, (ok) => {
                this.setData({ savingChart: false });
                if (ok && !app.globalData.isDesktop) {
                  wx.showToast({ title: zh ? `${N}×${N} 高清图纸已存相册` : `${N}×${N} chart saved`, icon: 'success' });
                }
              });
            },
            fail: () => {
              this.setData({ savingChart: false });
              wx.showToast({ title: zh ? '图纸导出失败' : 'Chart export failed', icon: 'none' });
            }
          });
        } catch (err) {
          console.error('[librocade] chart download error:', err);
          this.setData({ savingChart: false });
          wx.showToast({ title: zh ? '图纸导出失败' : 'Chart export failed', icon: 'none' });
        }
      });
    };
    app.guideRegistrationIfNeeded(this.data.zh, this.data.zh ? '下载高清图纸' : 'saving chart', doDownload);
  },

  onWeaveDoodleIntoCloth() {
    app.haptic('medium');
    this.saveDoodleNow();
    const N = this.data.doodleSize;
    const rows = this.doodleRows.map((r) => new Uint8Array(r));
    const nativePinzi = this.data.doodlePinzi;
    // Automatically strip empty blank margins so woven fabric has ZERO wasted space!
    const trimmed = trimMotifGrid({ w: N, h: N, rows, nativePinzi }, 0);
    const creator = String(this.data.motifCreator || '').trim();
    const primaryCat = this.data.motifPrimaryCat === 'traditional' ? 'traditional' : 'innovative';
    app.globalData.customMotif = {
      ...trimmed,
      nameZh: creator ? `手绘 · ${creator}` : '手绘纹样',
      nameEn: creator ? `Chart · ${creator}` : 'My Chart',
      creator,
      primaryCat,
      subCat: primaryCat === 'traditional' ? 'traditional_symbol' : 'innovative_original',
      stats: evaluateMotifWeavability(trimmed)
    };
    storage.saveMotifUnit(app.globalData.customMotif);
    const d = app.globalData.design;
    d.centreMode = 'figures';
    d.customLayout = this.data.weaveLayout || 'hero';
    d.customFitMode = 'exact';
    if (d.customLayout === 'hero') {
      d.paneSeeds = false;
      if (trimmed.w >= 80) d.threadSize = 0.06;
      else if (trimmed.w >= 55 && (d.threadSize || 0.09) > 0.07) d.threadSize = 0.07;
    }
    d.figure = 'custom';
    d.figureSequence = ['custom', 'custom', 'custom', 'custom', 'custom'];
    d.ikat = false;
    // Preserve exact grid type & weaving technique chosen by the artisan (Pinzi Weft Brocade or Square Warp Jacquard)!
    const warpPick = !nativePinzi && !!this.data.doodleInk;
    d.lattice = nativePinzi ? 'pinzi' : 'square';
    d.technique = warpPick ? 'warp_jacquard' : 'brocade';
    if (!warpPick && !this.data.photoColors) {
      setPhotoPalette(this.doodlePalette());
      d.palette = 'photo';
      d.yarnSlotOrder = [0, 1, 2, 3, 4];
    }
    if (warpPick) {
      d.warpJacquardPreset = this.data.doodleWarpPreset || 'festival_dual';
    }
    app.globalData.pendingStudioMode = 'face';
    app.persistState({ recordRecent: true });
    wx.switchTab({ url: '/pages/studio/index' });
  },

  onShareAppMessage() {
    this.saveDoodleNow();
    const meta = app.getShareMeta();
    return {
      title: meta.shareTitle,
      path: meta.path
    };
  },

  withCachedCanvas(selector, drawFn) {
    if (!this.canvasCache) this.canvasCache = {};
    const cached = this.canvasCache[selector];
    const run = (entry) => {
      const paint = () => {
        try {
          entry.ctx.setTransform(entry.dpr, 0, 0, entry.dpr, 0, 0);
          entry.ctx.clearRect(0, 0, entry.w, entry.h);
          drawFn(entry.ctx, entry.w, entry.h);
        } catch (err) {
          console.error('[librocade] preview draw error:', selector, err);
        }
      };
      if (entry.canvas.requestAnimationFrame) entry.canvas.requestAnimationFrame(paint);
      else paint();
    };

    if (cached && cached.canvas && cached.ctx && cached.w >= 32 && cached.h >= 32) {
      run(cached);
      return;
    }

    const q = wx.createSelectorQuery().in(this);
    q.select(selector).fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node || res[0].width < 32 || res[0].height < 32) return;
      const canvas = res[0].node;
      const ctx = canvas.getContext('2d');
      const dpr = (wx.getWindowInfo ? wx.getWindowInfo().pixelRatio : wx.getSystemInfoSync().pixelRatio) || 2;
      canvas.width = Math.round(res[0].width * dpr);
      canvas.height = Math.round(res[0].height * dpr);
      const entry = { canvas, ctx, dpr, w: res[0].width, h: res[0].height };
      this.canvasCache[selector] = entry;
      run(entry);
    });
  }
});
