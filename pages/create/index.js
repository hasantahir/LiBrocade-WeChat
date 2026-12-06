// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
const app = getApp();
const { PALETTES, setPhotoPalette } = require('../../engine/palettes');
const { DOODLE_TEMPLATES, SAMPLE_TXT_CHART, BANDS } = require('../../engine/motifs');
const { composeSingleMotif, composeBandPreview, weavePanel } = require('../../engine/pinzi');
const { renderCloth, renderDraft } = require('../../engine/renderer');
const {
  analyzePhotoQuality,
  extractColorScheme,
  detectBorderBand,
  cropRgbaRegion,
  rgbaToMotif,
  parseMotifFile,
  generateSampleBitmap,
  evaluateMotifWeavability,
  despeckleGrid,
  mirrorGridX
} = require('../../engine/importer');
const storage = require('../../engine/storage');

const MAX_DOODLE_UNDO = 20;

Page({
  data: {
    zh: true,
    careMode: false,
    navTop: 48,
    navHeight: 32,
    navRightPad: 100,
    isLandscape: false,
    activeTab: 'upload',
    sourceKind: 'image',
    sampleId: 'swatch',
    sourceNameZh: '黎锦实物样',
    sourceNameEn: 'Brocade Swatch',

    // Pre-capture tip modal (shown once, or via ? Tips)
    showGuideModal: false,
    guideHelpOnly: false,
    pendingSource: 'camera', // 'camera' | 'album'

    // Localized inline analyzing banner (no blocking full-screen spinner)
    analyzingPhoto: false,

    // Photo quality warning text (empty = good)
    qualityWarn: '',

    // 3-Part Extraction State
    cropMode: 'brocade', // 'brocade' (auto-crop centre) | 'motif' (full square)
    showFineTune: false,
    gridSize: 17,
    numColors: 2,
    cutoffPct: 32,
    autoBg: true,
    invert: false,
    despeckle: true,
    mirrorX: true,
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

    // Doodle pad state (auto-persisted across WeChat interruptions)
    doodleSize: 13,
    doodlePinzi: true,
    doodleMirror: true,
    doodleBrush: 1,
    canUndoDoodle: false,
    brushColors: ['#F7F3EC', '#E8DFB8', '#C6834B', '#B7473A']
  },

  currentRgba: null,
  currentCroppedRgba: null,
  currentFileGrid: null,
  currentImportedMotif: null,
  doodleRows: null,
  doodleUndoStack: [],
  doodlePadRect: null,
  canvasCache: null,
  doodleSaveTimer: null,

  onLoad(query) {
    if (wx.showShareMenu) {
      wx.showShareMenu({
        withShareTicket: true,
        menus: ['shareAppMessage']
      });
    }
    this.canvasCache = {};
    this.doodleUndoStack = [];

    const savedDoodle = storage.loadDoodleDraft();
    const reqTab = query && (query.tab === 'doodle' || query.tab === 'upload') ? query.tab : '';
    const initialTab = reqTab || (savedDoodle && savedDoodle.activeTab) || 'upload';

    this.setData({
      careMode: !!app.globalData.careMode,
      navTop: app.globalData.navTop,
      navHeight: app.globalData.navHeight,
      navRightPad: app.globalData.navRightPad,
      isLandscape: app.globalData.isLandscape,
      activeTab: initialTab,
      doodleSize: (savedDoodle && savedDoodle.size) || 13,
      doodlePinzi: savedDoodle ? savedDoodle.pinzi : true,
      doodleMirror: savedDoodle ? savedDoodle.mirror : true,
      doodleBrush: savedDoodle ? savedDoodle.brush : 1
    });

    if (savedDoodle && savedDoodle.rows) {
      this.doodleRows = savedDoodle.rows;
    } else {
      this.initDoodleFromTemplate('coconut');
    }
    this.loadSample('swatch');
  },

  onShow() {
    const pal = PALETTES[app.globalData.design.palette] || PALETTES.cobalt;
    this.setData({
      zh: app.globalData.lang === 'zh',
      careMode: !!app.globalData.careMode,
      brushColors: [pal.paneGround, pal.threads[0], pal.threads[1], pal.threads[2] || pal.threads[0]]
    }, () => {
      if (this.data.activeTab === 'upload') this.recomputeUpload();
      else this.drawDoodleAll();
    });
  },

  onHide() {
    this.saveDoodleNow();
  },

  onUnload() {
    if (this.doodleSaveTimer) {
      clearTimeout(this.doodleSaveTimer);
      this.doodleSaveTimer = null;
    }
    this.saveDoodleNow();
  },

  saveDoodleNow() {
    if (!this.doodleRows) return;
    storage.saveDoodleDraft({
      size: this.data.doodleSize,
      pinzi: this.data.doodlePinzi,
      mirror: this.data.doodleMirror,
      brush: this.data.doodleBrush,
      activeTab: this.data.activeTab,
      rows: this.doodleRows
    });
  },

  scheduleDoodleSave() {
    if (this.doodleSaveTimer) clearTimeout(this.doodleSaveTimer);
    this.doodleSaveTimer = setTimeout(() => {
      this.doodleSaveTimer = null;
      this.saveDoodleNow();
    }, 300);
  },

  onResize(res) {
    const nav = app.computeNavMetrics(res);
    this.canvasCache = {};
    this.setData({
      navTop: nav.navTop,
      navHeight: nav.navHeight,
      navRightPad: nav.navRightPad,
      isLandscape: nav.isLandscape
    }, () => {
      setTimeout(() => {
        if (this.data.activeTab === 'upload') this.recomputeUpload();
        else this.drawDoodleAll();
      }, 80);
    });
  },

  onGoBack() {
    this.saveDoodleNow();
    wx.navigateBack({ delta: 1 });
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
    if (storage.getFlag('captureGuideSeen', false)) {
      this.launchMediaPicker(source);
      return;
    }
    this.setData({ showGuideModal: true, guideHelpOnly: false, pendingSource: source });
  },

  /**
   * Native WeChat ActionSheet for quick retake/re-import from the sticky bottom bar.
   */
  onQuickRetake() {
    app.haptic();
    const zh = this.data.zh;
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
    const srcArr = source === 'camera' ? ['camera'] : ['album'];
    const handleTempPath = (filePath) => {
      if (!filePath) return;
      this.decodeImageReliably(filePath);
    };

    if (wx.chooseMedia) {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: srcArr,
        sizeType: ['compressed'],
        camera: 'back',
        success: (res) => {
          const f = res.tempFiles && res.tempFiles[0];
          handleTempPath(f && f.tempFilePath);
        },
        fail: (err) => {
          if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) return;
          if (app.explainPermissionFailure(err, this.data.zh)) return;
          this.fallbackChooseImage(srcArr, handleTempPath);
        }
      });
    } else {
      this.fallbackChooseImage(srcArr, handleTempPath);
    }
  },

  fallbackChooseImage(srcArr, cb) {
    wx.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      sourceType: srcArr,
      success: (res) => cb(res.tempFilePaths && res.tempFilePaths[0]),
      fail: (err) => {
        if (err && err.errMsg && err.errMsg.indexOf('cancel') < 0) {
          if (app.explainPermissionFailure(err, this.data.zh)) return;
          wx.showToast({ title: this.data.zh ? '未获得相机或相册权限' : 'Camera/Album permission denied', icon: 'none' });
        }
      }
    });
  },

  /**
   * Reliable iOS + Android + DevTools image decoder with localized inline loading state
   * (no full-screen blocking spinner).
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
          const sampleSize = 120;
          canvas.width = sampleSize;
          canvas.height = sampleSize;
          const ctx = canvas.getContext('2d');
          const img = canvas.createImage();

          img.onload = () => {
            try {
              ctx.setTransform(1, 0, 0, 1, 0, 0);
              ctx.clearRect(0, 0, sampleSize, sampleSize);
              const iw = img.width || natW || sampleSize;
              const ih = img.height || natH || sampleSize;
              const side = Math.min(iw, ih);
              const sx = Math.floor((iw - side) / 2);
              const sy = Math.floor((ih - side) / 2);
              ctx.drawImage(img, sx, sy, side, side, 0, 0, sampleSize, sampleSize);

              const imgData = ctx.getImageData(0, 0, sampleSize, sampleSize);
              const quality = analyzePhotoQuality(imgData.data, sampleSize, sampleSize, natW, natH);
              this.setData({ analyzingPhoto: false });

              if (!quality.ok) {
                wx.showModal({
                  title: zh ? '照片不太清晰，建议重拍' : 'Photo Needs Retake',
                  content: (zh ? quality.issuesZh : quality.issuesEn).join('\n'),
                  confirmText: zh ? '重新拍摄' : 'Retake',
                  cancelText: zh ? '仍要查看' : 'Inspect Anyway',
                  success: (m) => {
                    if (m.confirm) {
                      this.launchMediaPicker('camera');
                    } else {
                      this.ingestDecodedPhoto(imgData.data, sampleSize, quality);
                    }
                  }
                });
                return;
              }

              this.ingestDecodedPhoto(imgData.data, sampleSize, quality);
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

  ingestDecodedPhoto(rgbaData, size, quality) {
    const zh = this.data.zh;
    this.currentRgba = { width: size, height: size, data: rgbaData };
    this.currentFileGrid = null;

    const scheme = extractColorScheme(rgbaData, size, size);
    setPhotoPalette(scheme);
    const bandInfo = detectBorderBand(rgbaData, size, size, scheme.groundRgb);
    const warnText = quality && quality.issuesZh && quality.issuesZh.length > 0
      ? (zh ? quality.issuesZh[0] : quality.issuesEn[0])
      : '';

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
      cropMode: bandInfo.detected ? 'brocade' : 'motif'
    }, () => {
      this.recomputeUpload();
      wx.showToast({
        title: zh ? '已提取三项 · 点底部即可织入' : 'Extracted — tap Weave below',
        icon: 'none',
        duration: 1800
      });
    });
  },

  // -------------------- SAMPLES & CHART FILES --------------------

  loadSample(id) {
    const zh = this.data.zh;
    if (id === 'txt') {
      const parsed = parseMotifFile(SAMPLE_TXT_CHART, 'coconut-sample.txt', 21);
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
      mirrorX: true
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
            const parsed = parseMotifFile(r.data, file.name, 21);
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
        autoBg: this.data.autoBg,
        invert: this.data.invert,
        despeckle: this.data.despeckle,
        mirrorX: this.data.mirrorX,
        palette: palId,
        knownGroundRgb: this.data.extractedScheme ? this.data.extractedScheme.groundRgb : null
      });
    } else if (this.currentFileGrid) {
      let g = {
        w: this.currentFileGrid.w,
        h: this.currentFileGrid.h,
        rows: this.currentFileGrid.rows.map((r) => new Uint8Array(r))
      };
      if (this.data.mirrorX) g = mirrorGridX(g);
      if (this.data.despeckle) g = despeckleGrid(g);
      motif = { ...g, stats: evaluateMotifWeavability(g) };
    } else {
      return;
    }

    this.currentImportedMotif = motif;
    this.setData({
      stats: motif.stats,
      detectedBandLabel: zh ? bandMeta.nameZh : bandMeta.nameEn,
      activeColorModeLabel: zh ? pal.nameZh : pal.nameEn,
      activeGroundHex: pal.paneGround || pal.ground,
      activeThreadHexes: pal.threads.slice(0, 3)
    });

    this.drawUploadPreviews(motif, palId);
    this.drawBandPreview(this.data.selectedBand, palId);
  },

  drawUploadPreviews(motif, palId) {
    this.withCachedCanvas('#srcPreviewCanvas', (ctx, w, h) => {
      ctx.fillStyle = '#F7F3EC';
      ctx.fillRect(0, 0, w, h);
      const bmp = this.currentCroppedRgba || this.currentRgba;
      if (this.data.sourceKind === 'image' && bmp) {
        const cw = w / bmp.width;
        const ch = h / bmp.height;
        const step = Math.max(1, Math.floor(bmp.width / 48));
        for (let y = 0; y < bmp.height; y += step) {
          for (let x = 0; x < bmp.width; x += step) {
            const i = (y * bmp.width + x) * 4;
            ctx.fillStyle = `rgb(${bmp.data[i]},${bmp.data[i + 1]},${bmp.data[i + 2]})`;
            ctx.fillRect(x * cw, y * ch, cw * step + 0.6, ch * step + 0.6);
          }
        }
      } else {
        const tile = composeSingleMotif(motif, palId, { lattice: 'pinzi', pad: 1 });
        const woven = weavePanel(tile, { maxFloat: 0 });
        renderDraft(ctx, woven, w, h, { draftMode: 'pinzi', guides: 8, showRods: false, highlightPinzi: false });
      }
    });

    const pinziTile = composeSingleMotif(motif, palId, { lattice: 'pinzi', pad: 2 });
    const pinziWoven = weavePanel(pinziTile, { maxFloat: 5, tiePattern: 'twill' });

    this.withCachedCanvas('#wovenPreviewCanvas', (ctx, w, h) => {
      renderCloth(ctx, pinziWoven, w, h, { mode: 'face', zoomLevel: 'full', fringe: false, pad: 4, lighting: false });
    });

    this.withCachedCanvas('#draftPreviewCanvas', (ctx, w, h) => {
      renderDraft(ctx, pinziWoven, w, h, { draftMode: 'pinzi', guides: 8, showRods: false, highlightPinzi: false });
    });
  },

  drawBandPreview(bandId, palId) {
    const bandPanel = composeBandPreview(bandId, palId, app.globalData.design.seed || 21);
    const wovenBand = weavePanel(bandPanel, { maxFloat: 5, tiePattern: 'twill' });
    this.withCachedCanvas('#bandPreviewCanvas', (ctx, w, h) => {
      renderCloth(ctx, wovenBand, w, h, { mode: 'face', zoomLevel: 'full', fringe: false, pad: 4, lighting: false });
    });
  },

  // -------------------- ADJUSTMENT & 1-TAP APPLY --------------------

  onSetCropMode(e) {
    app.haptic();
    this.setData({ cropMode: e.currentTarget.dataset.crop }, () => this.recomputeUpload());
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
    this.setData({ cutoffPct: e.detail.value }, () => this.recomputeUpload());
  },

  onCutoffChange(e) {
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

  onConfirmAndWeave() {
    this.applyConfirmedToStudio();
  },

  applyConfirmedToStudio() {
    if (!this.currentImportedMotif) return;
    app.haptic('medium');
    const palId = this.getEffectivePaletteId();
    if (palId === 'photo' && this.data.extractedScheme) {
      setPhotoPalette(this.data.extractedScheme);
    }

    app.globalData.customMotif = {
      ...this.currentImportedMotif,
      nameZh: this.data.sourceNameZh,
      nameEn: this.data.sourceNameEn
    };
    const d = app.globalData.design;
    d.palette = palId;
    d.band = this.data.selectedBand || d.band;
    if (String(d.format || '').startsWith('heritage_')) d.format = 'panel';
    d.centreMode = 'figures';
    d.figure = 'custom';
    d.figureSequence = ['custom', 'custom', 'custom', 'custom', 'custom'];
    d.ikat = false;
    d.lattice = 'pinzi';
    app.globalData.pendingStudioMode = 'face';
    app.persistState({ recordRecent: true });
    wx.navigateBack({ delta: 1 });
  },

  onSendToDoodle() {
    if (!this.currentImportedMotif) return;
    this.pushDoodleUndo();
    const src = this.currentImportedMotif;
    const N = this.data.doodleSize;
    const rows = [];
    for (let r = 0; r < N; r++) {
      const sr = Math.min(src.h - 1, Math.floor((r / N) * src.h));
      const row = new Uint8Array(N);
      for (let c = 0; c < N; c++) {
        const sc = Math.min(src.w - 1, Math.floor((c / N) * src.w));
        row[c] = src.rows[sr][sc];
      }
      rows.push(row);
    }
    this.doodleRows = rows;
    this.canvasCache = {};
    this.setData({ activeTab: 'doodle' }, () => {
      this.scheduleDoodleSave();
      setTimeout(() => this.drawDoodleAll(), 40);
    });
  },

  // -------------------- INTERRUPTION-SAFE PINZI MIRROR DOODLE PAD --------------------

  pushDoodleUndo() {
    if (!this.doodleRows) return;
    const snap = this.doodleRows.map((r) => new Uint8Array(r));
    this.doodleUndoStack.push(snap);
    if (this.doodleUndoStack.length > MAX_DOODLE_UNDO) this.doodleUndoStack.shift();
    if (!this.data.canUndoDoodle) this.setData({ canUndoDoodle: true });
  },

  onUndoDoodle() {
    if (!this.doodleUndoStack.length) return;
    app.haptic();
    this.doodleRows = this.doodleUndoStack.pop();
    this.setData({ canUndoDoodle: this.doodleUndoStack.length > 0 });
    this.drawDoodleAll();
    this.scheduleDoodleSave();
  },

  initDoodleFromTemplate(tplId) {
    const tpl = DOODLE_TEMPLATES[tplId] || DOODLE_TEMPLATES.coconut;
    const N = this.data.doodleSize;
    const out = Array.from({ length: N }, () => new Uint8Array(N));
    const mid = Math.floor(N / 2);
    for (let r = 0; r < Math.min(N, tpl.h); r++) {
      const src = tpl.rows[r];
      if (!this.data.doodlePinzi || (r & 1) === 0) {
        for (let c = 0; c < Math.min(N, tpl.w); c++) out[r][c] = src[c];
      } else {
        for (let c = 0; c < Math.min(N, tpl.w); c++) {
          const s = src[c];
          if (!s) continue;
          const isStem = (c === 0 || src[c - 1] === 0) && (c === tpl.w - 1 || src[c + 1] === 0);
          if (isStem && c === mid) {
            out[r][mid - 1] = s;
            out[r][mid] = s;
          } else {
            const tc = Math.max(0, Math.min(N - 2, c < mid ? c : c - 1));
            out[r][tc] = s;
          }
        }
      }
    }
    this.doodleRows = out;
  },

  onLoadDoodleTemplate(e) {
    app.haptic();
    this.pushDoodleUndo();
    this.initDoodleFromTemplate(e.currentTarget.dataset.tpl);
    this.drawDoodleAll();
    this.scheduleDoodleSave();
  },

  onToggleDoodlePinzi() {
    app.haptic();
    this.setData({ doodlePinzi: !this.data.doodlePinzi }, () => {
      this.drawDoodleAll();
      this.scheduleDoodleSave();
    });
  },

  onToggleDoodleMirror() {
    app.haptic();
    this.setData({ doodleMirror: !this.data.doodleMirror }, () => this.scheduleDoodleSave());
  },

  onPickBrush(e) {
    app.haptic();
    this.setData({ doodleBrush: Number(e.currentTarget.dataset.brush) }, () => this.scheduleDoodleSave());
  },

  onClearDoodle() {
    app.haptic();
    this.pushDoodleUndo();
    const N = this.data.doodleSize;
    this.doodleRows = Array.from({ length: N }, () => new Uint8Array(N));
    this.drawDoodleAll();
    this.scheduleDoodleSave();
  },

  onDoodleTouchStart(e) {
    this.pushDoodleUndo();
    this.onDoodleTouch(e);
  },

  onDoodleTouch(e) {
    if (!e.touches || !e.touches[0] || !this.doodlePadRect) return;
    const t = e.touches[0];
    const rect = this.doodlePadRect;
    const N = this.data.doodleSize;
    const pinzi = this.data.doodlePinzi;

    const rFromTop = Math.floor((t.y / rect.height) * N);
    const r = N - 1 - rFromTop;
    if (r < 0 || r >= N) return;

    const off = (pinzi && (r & 1) === 1) ? 0.5 : 0;
    const maxC = (pinzi && (r & 1) === 1) ? (N - 1) : N;
    const c = Math.floor((t.x / rect.width) * N - off);
    if (c < 0 || c >= maxC) return;

    const brush = this.data.doodleBrush;
    this.doodleRows[r][c] = brush;
    if (this.data.doodleMirror) {
      this.doodleRows[r][maxC - 1 - c] = brush;
    }
    this.drawDoodleAll();
  },

  onDoodleTouchEnd() {
    this.scheduleDoodleSave();
  },

  drawDoodleAll() {
    const N = this.data.doodleSize;
    const pinzi = this.data.doodlePinzi;
    const palId = app.globalData.design.palette;
    const colors = this.data.brushColors;

    this.withCachedCanvas('#doodlePadCanvas', (ctx, w, h) => {
      this.doodlePadRect = { width: w, height: h };
      const cw = w / N;
      const ch = h / N;
      ctx.fillStyle = colors[0];
      ctx.fillRect(0, 0, w, h);

      for (let r = 0; r < N; r++) {
        const y = (N - 1 - r) * ch;
        const off = (pinzi && (r & 1) === 1) ? 0.5 : 0;
        const maxC = (pinzi && (r & 1) === 1) ? (N - 1) : N;
        for (let c = 0; c < maxC; c++) {
          const v = this.doodleRows[r][c];
          if (v > 0) {
            ctx.fillStyle = colors[v] || colors[1];
            ctx.fillRect((c + off) * cw + 1, y + 1, cw - 2, ch - 2);
          }
        }
      }

      ctx.strokeStyle = 'rgba(255,255,255,0.24)';
      ctx.lineWidth = 0.85;
      ctx.beginPath();
      for (let r = 0; r <= N; r++) { ctx.moveTo(0, r * ch); ctx.lineTo(w, r * ch); }
      if (pinzi) {
        for (let r = 0; r < N; r++) {
          const y0 = (N - 1 - r) * ch;
          const y1 = y0 + ch;
          const start = (r & 1) === 1 ? 0.5 : 1;
          for (let x = start; x < N; x += 1) { ctx.moveTo(x * cw, y0); ctx.lineTo(x * cw, y1); }
        }
      } else {
        for (let c = 0; c <= N; c++) { ctx.moveTo(c * cw, 0); ctx.lineTo(c * cw, h); }
      }
      ctx.stroke();

      ctx.strokeStyle = 'rgba(217, 154, 28, 0.9)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.stroke();
      ctx.setLineDash([]);
    });

    const motif = { w: N, h: N, rows: this.doodleRows, nativePinzi: pinzi };
    const tile = composeSingleMotif(motif, palId, { lattice: 'pinzi', pad: 2 });
    const woven = weavePanel(tile, { maxFloat: 5, tiePattern: 'twill' });

    this.withCachedCanvas('#doodleWovenCanvas', (ctx, w, h) => {
      renderCloth(ctx, woven, w, h, { mode: 'face', zoomLevel: 'full', fringe: false, pad: 4, lighting: false });
    });
    this.withCachedCanvas('#doodleDraftCanvas', (ctx, w, h) => {
      renderDraft(ctx, woven, w, h, { draftMode: 'pinzi', guides: 8, showRods: false, highlightPinzi: false });
    });
  },

  onWeaveDoodleIntoCloth() {
    app.haptic('medium');
    this.saveDoodleNow();
    const N = this.data.doodleSize;
    const rows = this.doodleRows.map((r) => new Uint8Array(r));
    const nativePinzi = this.data.doodlePinzi;
    app.globalData.customMotif = {
      w: N,
      h: N,
      rows,
      nativePinzi,
      nameZh: '手绘纹样',
      nameEn: 'My Doodle',
      stats: evaluateMotifWeavability({ w: N, h: N, rows, nativePinzi })
    };
    if (String(app.globalData.design.format || '').startsWith('heritage_')) app.globalData.design.format = 'panel';
    app.globalData.design.centreMode = 'figures';
    app.globalData.design.figure = 'custom';
    app.globalData.design.figureSequence = ['custom', 'custom', 'custom', 'custom', 'custom'];
    app.globalData.design.ikat = false;
    app.globalData.design.lattice = 'pinzi';
    app.globalData.pendingStudioMode = 'face';
    app.persistState({ recordRecent: true });
    wx.navigateBack({ delta: 1 });
  },

  onShareAppMessage() {
    this.saveDoodleNow();
    const meta = app.getShareMeta();
    return {
      title: meta.shareTitle,
      path: meta.path
    };
  },

  /**
   * Flicker-free Canvas 2D helper: caches node + ctx + dimensions and resets transform
   * cleanly without reallocating canvas backing memory on every slider tick.
   */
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

    if (cached && cached.canvas && cached.ctx) {
      run(cached);
      return;
    }

    const q = wx.createSelectorQuery().in(this);
    q.select(selector).fields({ node: true, size: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node || res[0].width <= 0) return;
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
