// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// app.js — Global state, heritage cloth formats, thread/fringe specs, interruption
// recovery, dynamic share metadata, and portrait/landscape layout metrics.
const { composePanel, weavePanel } = require('./engine/pinzi');
const { clothStitches, exactStitchCm } = require('./engine/composer');
const { PALETTES, setPhotoPalette } = require('./engine/palettes');
const { CENTRE_MODES, FIGURE_META, BANDS, BAND_ALIASES } = require('./engine/motifs');
const { decodeRemixCode } = require('./engine/remix-qr');
const storage = require('./engine/storage');
const terms = require('./engine/terms');
const auth = require('./engine/auth');

// Cloths of known size, as librocade weaves them: the panel (12 x 8 cm, librocade's
// default) and the belt woven lengthwise on the backstrap loom (4 x 24 cm, layout=belt).
// The thread size changes how many stitches they have, never their size.
const FORMAT_BASE = {
  panel: { widthCm: 12, heightCm: 8, cells: 3, defaultFringe: 'vertical', nameZh: '标准锦片', nameEn: 'Patch', sizeText: '12 × 8 cm' },
  belt: { widthCm: 4, heightCm: 24, cells: 3, defaultFringe: 'vertical', defaultWeaveDir: 'vertical', nameZh: '织锦腰带', nameEn: 'Belt', sizeText: '4 × 24 cm' }
};
// formats of earlier versions, and what they now are
const LEGACY_FORMATS = {
  heritage_indigo: 'panel', heritage_diamond: 'panel', heritage_loom: 'panel', heritage_skirt: 'panel',
  scarf: 'panel', allover: 'panel'
};
function knownFormat(fmt) {
  if (FORMAT_BASE[fmt]) return fmt;
  return LEGACY_FORMATS[fmt] || 'panel';
}
// librocade's grid presets (stitches per cm): the stitch size, in cm, is the thread size
// of the app. Standard is the grain measured on the artisans' cloths (1.14 by 0.57 mm).
const THREAD_PRESETS = {
  fine: 1 / 24,
  standard: 1 / 17.5,
  coarse: 1 / 12
};
const THREAD_MIN = 0.04;
const THREAD_MAX = 0.10;
function clampThread(ts) {
  const v = Number(ts);
  if (!Number.isFinite(v) || v <= 0) return THREAD_PRESETS.standard;
  return Math.round(Math.max(THREAD_MIN, Math.min(THREAD_MAX, v)) * 1000) / 1000;
}

const VALID_CENTRE_MODES = ['figures', 'medallions', 'diamonds', 'crosses', 'stripes', 'key', 'waves', 'stones', 'ikat'];
const VALID_FRINGE_DIRS = ['auto', 'vertical', 'horizontal', 'none'];
const VALID_WEAVE_DIRS = ['auto', 'horizontal', 'vertical'];
const VALID_TECHNIQUES = ['brocade', 'warp_jacquard', 'ikat', 'embroidery'];
const VALID_FIBERS = ['handspun', 'kapok', 'combed', 'silk'];
const DESIGN_QUERY_KEYS = ['remix', 'palette', 'figure', 'seq', 'cm', 'fmt', 'band', 'seed', 'cmotif', 'lattice', 'ts', 'tech', 'wdir'];

function makeDefaultGauge() {
  return {
    crimpPct: 12,      // 10..15% weave take-up / crimp (织缩率)
    loomWasteCm: 40,   // 30..50 cm waist-loom head & tail waste (机头机尾损耗)
    fringeCm: 8,       // fringe allowance per end (cm)
    maxFloatWarn: 5    // diagnostic float threshold in Loom Mode (3 | 5 | 7)
  };
}

function makeDefaultDesign() {
  return {
    palette: 'hainan_indigo',
    technique: 'brocade', // 'brocade' (单面织·纬显花/品字格) | 'warp_jacquard' (经线提花·双层经/田字格) | 'ikat' (美孚) | 'embroidery' (白沙润)
    warpJacquardPreset: 'festival_dual',
    fiberProfile: 'handspun', // 'handspun' | 'kapok' | 'combed' | 'silk'
    yarnSlotOrder: [0, 1, 2, 3, 4], // O(1) yarn colour slot permutation (换纱序)
    warpStripeSeq: [], // Stage 2 Warp-Stripe Sequence Builder: [{ colorIdx: 0..5, ends: 1..12 }]
    warpStripeMode: 'selvedge', // 'selvedge' | 'full'
    gauge: makeDefaultGauge(),
    centreMode: 'figures',
    figure: 'deer',
    figureSequence: ['bird', 'deer', 'bird'],
    customLayout: 'repeat', // 'hero' (single big centerpiece) | 'repeat' (multi-slot row)
    fieldDensity: 'medium',
    paneSeeds: false,
    separator: 'diamonds',
    band: 'wave',
    format: 'panel',
    weaveDir: 'auto', // 'auto' (belt->vertical, others->horizontal) | 'horizontal' | 'vertical'
    customLayout: 'hero',
    customFitMode: 'exact', // 'exact' (1:1 逐格保真) | 'stretch' (铺满织面)
    fringeDir: 'auto', // 'auto' | 'vertical' | 'horizontal' | 'none'
    seed: 15,
    symmetryLR: true,
    symmetryTB: false,
    lattice: 'pinzi',
    threadSize: Math.round(THREAD_PRESETS.standard * 1000) / 1000, // cm a stitch (librocade's stitch size), 0.04 .. 0.10
    ikat: false,
    skewTest: false
  };
}

App({
  globalData: {
    lang: 'zh',
    careMode: false,
    careModeSaved: null,
    navTop: 48,
    navHeight: 32,
    navRightPad: 100,
    isLandscape: false,
    isDesktop: false,
    isWideDesktop: false,
    isMac: false,
    windowWidth: 375,
    windowHeight: 667,
    platform: '',
    design: makeDefaultDesign(),
    customMotif: null,
    uiPrefs: {
      viewMode: 'face',
      zoomLevel: 'full',
      postcard: null
    },
    pendingStudioMode: '',
    pendingCreateTab: '',
    pendingOpenAuth: false,
    exportRegPrompted: false,
    featureFlags: terms.FEATURE_FLAGS,
    brand: terms.BRAND,
    launchedFromShare: false,
    sharedBlessingId: '',
    previousDraft: null
  },

  _persistTimer: null,

  detectSystemLang() {
    try {
      const info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : (wx.getSystemInfoSync ? wx.getSystemInfoSync() : null);
      const raw = info && info.language ? String(info.language).toLowerCase() : '';
      if (raw && raw.indexOf('zh') !== 0 && raw.indexOf('en') === 0) return 'en';
    } catch (e) {}
    return 'zh';
  },

  detectCareMode() {
    try {
      const info = wx.getAppBaseInfo ? wx.getAppBaseInfo() : (wx.getSystemInfoSync ? wx.getSystemInfoSync() : null);
      const scale = info && (info.fontSizeScaleFactor || (info.fontSizeSetting ? info.fontSizeSetting / 16 : 1));
      if (Number(scale) >= 1.15) return true;
    } catch (e) {}
    return false;
  },

  hasDesignQuery(q) {
    if (!q || typeof q !== 'object') return false;
    for (let i = 0; i < DESIGN_QUERY_KEYS.length; i++) {
      if (q[DESIGN_QUERY_KEYS[i]] !== undefined && q[DESIGN_QUERY_KEYS[i]] !== '') return true;
    }
    return false;
  },

  onLaunch(options) {
    this.computeNavMetrics();
    if (terms.FEATURE_FLAGS.enableWxPhoneQuickVerify && typeof wx !== 'undefined' && wx.cloud && typeof wx.cloud.init === 'function') {
      try {
        wx.cloud.init({
          env: terms.FEATURE_FLAGS.cloudEnvId || undefined,
          traceUser: true
        });
      } catch (e) {}
    }
    this.globalData.lang = this.detectSystemLang();
    this.globalData.careMode = this.detectCareMode();
    const hadSaved = this.restorePersistedState();

    if (options && options.query && this.hasDesignQuery(options.query)) {
      if (hadSaved) {
        this.globalData.previousDraft = {
          design: { ...this.globalData.design, figureSequence: (this.globalData.design.figureSequence || []).slice() },
          customMotif: this.globalData.customMotif
        };
      }
      this.applyQuery(options.query);
      this.globalData.launchedFromShare = true;
    }
  },

  onHide() {
    this.persistState();
  },

  restorePersistedState() {
    const saved = storage.loadStudioState();
    if (!saved || !saved.design) return false;
    if (saved.lang === 'zh' || saved.lang === 'en') {
      this.globalData.lang = saved.lang;
    }
    if (typeof saved.careMode === 'boolean') {
      this.globalData.careMode = saved.careMode;
      this.globalData.careModeSaved = saved.careMode;
    }
    if (saved.photoPalette) {
      setPhotoPalette(saved.photoPalette);
    }
    if (saved.customMotif) {
      this.globalData.customMotif = saved.customMotif;
    }
    const merged = { ...makeDefaultDesign(), ...saved.design };
    merged.format = knownFormat(merged.format);
    if (BAND_ALIASES[merged.band]) merged.band = BAND_ALIASES[merged.band];
    if (!BANDS.some((b) => b.id === merged.band) && merged.band !== 'none') merged.band = 'wave';
    merged.threadSize = clampThread(merged.threadSize);
    if (!PALETTES[merged.palette]) merged.palette = 'hainan_indigo';
    if (VALID_CENTRE_MODES.indexOf(merged.centreMode) < 0) merged.centreMode = 'figures';
    if (VALID_FRINGE_DIRS.indexOf(merged.fringeDir) < 0) merged.fringeDir = 'auto';
    if (VALID_WEAVE_DIRS.indexOf(merged.weaveDir) < 0) merged.weaveDir = 'auto';
    if (VALID_TECHNIQUES.indexOf(merged.technique) < 0) merged.technique = merged.centreMode === 'ikat' ? 'ikat' : 'brocade';
    if (VALID_FIBERS.indexOf(merged.fiberProfile) < 0) merged.fiberProfile = 'handspun';
    if (!Array.isArray(merged.yarnSlotOrder) || merged.yarnSlotOrder.length < 3) {
      merged.yarnSlotOrder = [0, 1, 2, 3, 4];
    }
    if (!Array.isArray(merged.warpStripeSeq)) {
      merged.warpStripeSeq = [];
    } else {
      merged.warpStripeSeq = merged.warpStripeSeq
        .filter((s) => s && Number.isFinite(Number(s.colorIdx)) && Number(s.ends) > 0)
        .slice(0, 16)
        .map((s) => ({
          colorIdx: Math.max(0, Math.min(5, Math.round(Number(s.colorIdx)))),
          ends: Math.max(1, Math.min(12, Math.round(Number(s.ends))))
        }));
    }
    if (merged.warpStripeMode !== 'full' && merged.warpStripeMode !== 'selvedge') {
      merged.warpStripeMode = 'selvedge';
    }
    merged.gauge = { ...makeDefaultGauge(), ...(merged.gauge || {}) };
    merged.skewTest = false;
    this.ensureFigureSequence(merged);
    this.globalData.design = merged;
    this.globalData.uiPrefs = {
      viewMode: saved.viewMode === 'back' || saved.viewMode === 'draft' ? saved.viewMode : 'face',
      zoomLevel: saved.zoomLevel === 'hero' || saved.zoomLevel === 'macro' ? saved.zoomLevel : 'full',
      postcard: saved.postcard || null
    };
    return true;
  },

  persistState(extra = {}) {
    if (this._persistTimer) {
      clearTimeout(this._persistTimer);
      this._persistTimer = null;
    }
    const ui = this.globalData.uiPrefs || {};
    if (extra.viewMode) ui.viewMode = extra.viewMode;
    if (extra.zoomLevel) ui.zoomLevel = extra.zoomLevel;
    if (extra.postcard) ui.postcard = extra.postcard;
    this.globalData.uiPrefs = ui;

    const photoPal = PALETTES.photo ? {
      ground: PALETTES.photo.ground,
      paneGround: PALETTES.photo.paneGround,
      threads: PALETTES.photo.threads,
      drawn: !!PALETTES.photo.drawn,
      nameZh: PALETTES.photo.nameZh,
      nameEn: PALETTES.photo.nameEn
    } : null;

    storage.saveStudioState({
      lang: this.globalData.lang,
      careMode: this.globalData.careModeSaved,
      design: this.globalData.design,
      customMotif: this.globalData.customMotif,
      photoPalette: photoPal,
      postcard: ui.postcard,
      viewMode: ui.viewMode,
      zoomLevel: ui.zoomLevel
    });

    if (extra.recordRecent) {
      const meta = this.getShareMeta();
      const pal = PALETTES[this.globalData.design.palette] || PALETTES.hainan_indigo || PALETTES.cobalt;
      storage.saveRecentDesign({
        titleZh: meta.formatZh,
        titleEn: meta.formatEn,
        swatchBg: pal.ground,
        swatchFg: pal.threads[0],
        design: { ...this.globalData.design, figureSequence: (this.globalData.design.figureSequence || []).slice() }
      });
    }
  },

  schedulePersist(extra = {}) {
    if (this._persistTimer) clearTimeout(this._persistTimer);
    this._persistTimer = setTimeout(() => {
      this._persistTimer = null;
      this.persistState(extra);
    }, 320);
  },

  restorePreviousDraft() {
    const prev = this.globalData.previousDraft;
    if (!prev || !prev.design) return false;
    this.globalData.design = { ...makeDefaultDesign(), ...prev.design };
    this.ensureFigureSequence(this.globalData.design);
    this.globalData.customMotif = prev.customMotif || null;
    this.globalData.previousDraft = null;
    this.globalData.launchedFromShare = false;
    this.persistState();
    return true;
  },

  computeNavMetrics(resizeInfo) {
    try {
      const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
      const dev = wx.getDeviceInfo ? wx.getDeviceInfo() : win;
      const platform = String((dev && dev.platform) || '').toLowerCase();
      const winW = (resizeInfo && resizeInfo.size && resizeInfo.size.windowWidth) || win.windowWidth || 375;
      const winH = (resizeInfo && resizeInfo.size && resizeInfo.size.windowHeight) || win.windowHeight || 667;
      const isMac = platform === 'mac';
      // WeChat on a computer (Mac or Windows). The app does not declare "resizable", so WeChat
      // shows it in a phone-sized window and scales the whole page itself when the window is
      // enlarged (rpx would otherwise grow with the window and magnify every page). An iPad is
      // not a desktop: it saves to the album and has a camera.
      const isDesktop = isMac || platform === 'windows';
      const isWideDesktop = isDesktop && winW >= 760;
      // Only treat short rotated phones (<520px tall) as mobile landscape — laptops/MacBooks use desktop layout instead!
      const isLandscape = (winW > winH) && !isDesktop && winH < 520;
      this.globalData.platform = platform;
      this.globalData.isMac = isMac;
      this.globalData.isDesktop = isDesktop;
      this.globalData.isWideDesktop = isWideDesktop;
      this.globalData.isLandscape = isLandscape;
      this.globalData.windowWidth = winW;
      this.globalData.windowHeight = winH;

      const menu = wx.getMenuButtonBoundingClientRect ? wx.getMenuButtonBoundingClientRect() : null;
      if (!isDesktop && menu && menu.height > 0 && menu.left > 0 && menu.left < winW) {
        this.globalData.navTop = Math.max(8, menu.top);
        this.globalData.navHeight = menu.height;
        this.globalData.navRightPad = Math.max(96, (winW - menu.left) + 12);
      } else if (isDesktop) {
        // WeChat Desktop (macOS / Windows laptops): adapt to native titlebar (capsule outside webview) or in-window capsule
        const hasInWindowCapsule = !!(menu && menu.width > 0 && menu.left > 0 && menu.left < winW);
        const safeRight = hasInWindowCapsule ? Math.max(104, (winW - menu.left) + 14) : 14;
        const safeTop = (hasInWindowCapsule && menu.top >= 6 && menu.top <= 44) ? menu.top : 12;
        this.globalData.navTop = safeTop;
        this.globalData.navHeight = 34;
        this.globalData.navRightPad = safeRight;
      } else {
        this.globalData.navTop = isLandscape ? 10 : ((win.statusBarHeight || 24) + 6);
        this.globalData.navHeight = 32;
        this.globalData.navRightPad = 104;
      }
    } catch (e) {
      this.globalData.isLandscape = false;
      this.globalData.isDesktop = false;
      this.globalData.isWideDesktop = false;
      this.globalData.isMac = false;
      this.globalData.navTop = 44;
      this.globalData.navHeight = 32;
      this.globalData.navRightPad = 104;
    }
    return {
      navTop: this.globalData.navTop,
      navHeight: this.globalData.navHeight,
      navRightPad: this.globalData.navRightPad,
      isLandscape: this.globalData.isLandscape,
      isDesktop: this.globalData.isDesktop,
      isWideDesktop: this.globalData.isWideDesktop,
      isMac: this.globalData.isMac,
      windowWidth: this.globalData.windowWidth,
      windowHeight: this.globalData.windowHeight
    };
  },

  haptic(style = 'light') {
    try {
      if (this._noHaptic === undefined) {
        const dev = wx.getDeviceInfo ? wx.getDeviceInfo() : (wx.getSystemInfoSync ? wx.getSystemInfoSync() : null);
        const p = String((dev && dev.platform) || '').toLowerCase();
        this._noHaptic = (p === 'devtools' || p === 'mac' || p === 'windows');
      }
      if (this._noHaptic) return;
      wx.vibrateShort({ type: style });
    } catch (e) {}
  },

  /**
   * Desktop-safe (macOS / Windows laptop WeChat) image save:
   * - macOS / Windows laptop: uses native wx.saveFileToDisk (Finder / Explorer Save dialog) first, falling back to wx.previewImage.
   * - Mobile: saves directly to Photos Album with previewImage fallback.
   */
  saveImageSmart(filePath, zh, onDone) {
    const finish = (ok) => { if (typeof onDone === 'function') onDone(ok); };
    if (!filePath) { finish(false); return; }
    const openPreviewFallback = () => {
      wx.previewImage({
        current: filePath,
        urls: [filePath],
        success: () => {
          if (wx.showToast) {
            wx.showToast({
              title: zh ? '已打开大图预览，可点右上角「另存为」保存' : 'Preview opened — use Save As in viewer',
              icon: 'none',
              duration: 2400
            });
          }
          finish(true);
        },
        fail: () => finish(false)
      });
    };
    if (this.globalData.isDesktop || !wx.saveImageToPhotosAlbum) {
      if (this.globalData.isDesktop && typeof wx.saveFileToDisk === 'function') {
        wx.saveFileToDisk({
          filePath,
          success: () => {
            if (wx.showToast) {
              wx.showToast({ title: zh ? '已保存到本地电脑' : 'Saved to computer', icon: 'success' });
            }
            finish(true);
          },
          fail: (err) => {
            if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) { finish(false); return; }
            openPreviewFallback();
          }
        });
        return;
      }
      openPreviewFallback();
      return;
    }
    wx.saveImageToPhotosAlbum({
      filePath,
      success: () => finish(true),
      fail: (err) => {
        if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) { finish(false); return; }
        wx.previewImage({ current: filePath, urls: [filePath] });
        finish(true);
      }
    });
  },

  /**
   * Desktop-safe (macOS / Windows laptop WeChat) document/CAD file exporter:
   * - macOS / Windows laptop: opens native Finder / Explorer Save dialog via wx.saveFileToDisk (or wx.openDocument for PDF).
   * - Mobile: forwards via wx.shareFileMessage with text-clipboard fallback.
   */
  saveFileSmart(filePath, fileName, opts = {}) {
    const zh = opts.zh !== false;
    const isBinary = !!opts.isBinary;
    const textContent = opts.textContent;
    const fmt = String(opts.fmt || '').toLowerCase();
    const copyOrToastFallback = () => {
      // the whole text or nothing: half a weaving file is of no use to anyone
      if (!isBinary && typeof textContent === 'string' && textContent.length <= 400000 && wx.setClipboardData) {
        wx.setClipboardData({
          data: textContent,
          success: () => {
            if (wx.showToast) wx.showToast({ title: zh ? `${(fmt || '文件').toUpperCase()} 已复制` : `${(fmt || 'File').toUpperCase()} copied`, icon: 'none' });
          }
        });
      } else if (wx.showToast) {
        wx.showToast({
          title: zh ? `已生成 ${fileName}（请在真机转发或升级桌面微信）` : `Generated ${fileName}`,
          icon: 'none'
        });
      }
    };

    if (this.globalData.isDesktop) {
      if (typeof wx.saveFileToDisk === 'function') {
        wx.saveFileToDisk({
          filePath,
          success: () => {
            if (wx.showToast) wx.showToast({ title: zh ? `已保存 ${fileName} 到电脑` : `Saved ${fileName}`, icon: 'success' });
          },
          fail: (err) => {
            if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) return;
            if (fmt === 'pdf' && typeof wx.openDocument === 'function') {
              wx.openDocument({ filePath, showMenu: true, fail: copyOrToastFallback });
            } else {
              copyOrToastFallback();
            }
          }
        });
        return;
      }
      if (fmt === 'pdf' && typeof wx.openDocument === 'function') {
        wx.openDocument({ filePath, showMenu: true, fail: copyOrToastFallback });
        return;
      }
    }

    if (typeof wx.shareFileMessage === 'function') {
      wx.shareFileMessage({
        filePath,
        fileName,
        fail: (err) => {
          if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) return;
          copyOrToastFallback();
        }
      });
    } else {
      copyOrToastFallback();
    }
  },

  /**
   * Desktop-safe (macOS / Windows WeChat) image picker:
   * On macOS/Windows, maps mobile 'camera' sourceType to ['album'] so Finder/Explorer opens cleanly.
   */
  pickImageSmart(source, onPath, onFail) {
    const isDesktop = !!this.globalData.isDesktop;
    const srcArr = isDesktop
      ? ['album']
      : (source === 'camera' ? ['camera'] : (source === 'album' ? ['album'] : ['album', 'camera']));
    const fallback = () => {
      if (!wx.chooseImage) { if (onFail) onFail({ errMsg: 'unsupported' }); return; }
      wx.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        sourceType: srcArr,
        success: (r2) => { if (onPath) onPath(r2.tempFilePaths && r2.tempFilePaths[0]); },
        fail: (e2) => { if (onFail) onFail(e2); }
      });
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
          if (onPath) onPath(f && f.tempFilePath);
        },
        fail: (err) => {
          if (err && err.errMsg && err.errMsg.indexOf('cancel') >= 0) { if (onFail) onFail(err); return; }
          fallback();
        }
      });
    } else {
      fallback();
    }
  },

  resolveWeaveDir(weaveDir, format) {
    // the belt is woven lengthwise and the panel across, as librocade lays them out
    return knownFormat(format) === 'belt' ? 'vertical' : 'horizontal';
  },

  resolveFringeDir(fringeDir, format, weaveDir) {
    if (fringeDir && fringeDir !== 'auto' && VALID_FRINGE_DIRS.indexOf(fringeDir) >= 0) {
      return fringeDir;
    }
    const base = FORMAT_BASE[knownFormat(format)];
    const wdir = this.resolveWeaveDir(weaveDir, format);
    if (knownFormat(format) === 'belt') return 'vertical';
    if (wdir === 'vertical') return 'vertical';
    return base.defaultFringe || 'vertical';
  },

  ensureFigureSequence(d) {
    d.format = knownFormat(d.format);
    const base = FORMAT_BASE[d.format];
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
    if (q.remix) {
      const remixed = decodeRemixCode(String(q.remix));
      if (remixed) Object.assign(d, remixed);
    }
    if (q.cmotif) {
      const decoded = storage.decodeCustomMotif(q.cmotif);
      if (decoded) this.globalData.customMotif = decoded;
    }
    if (q.palette && PALETTES[q.palette]) d.palette = q.palette;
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
    if (q.band) d.band = BAND_ALIASES[q.band] || q.band;
    if (q.fmt) d.format = knownFormat(q.fmt);
    if (q.wdir && VALID_WEAVE_DIRS.indexOf(q.wdir) >= 0) d.weaveDir = q.wdir;
    if (q.fdir && VALID_FRINGE_DIRS.indexOf(q.fdir) >= 0) d.fringeDir = q.fdir;
    if (q.seed) d.seed = parseInt(q.seed, 10) || 15;
    if (q.lattice === 'square' || q.lattice === 'pinzi') d.lattice = q.lattice;
    if (q.tech && VALID_TECHNIQUES.indexOf(q.tech) >= 0) {
      d.technique = q.tech;
      if (q.tech === 'embroidery' || q.tech === 'warp_jacquard') d.lattice = 'square';
      else if (q.tech === 'ikat') { d.centreMode = 'ikat'; d.ikat = true; }
    }
    if (q.ikat !== undefined && !q.cm) {
      d.ikat = q.ikat === '1' || q.ikat === 'true';
      if (d.ikat) d.centreMode = 'ikat';
    }
    if (q.symLR !== undefined) d.symmetryLR = q.symLR !== '0';
    if (q.symTB !== undefined) d.symmetryTB = q.symTB !== '0';
    if (q.ts) {
      const ts = parseFloat(q.ts);
      if (!isNaN(ts) && ts > 0) d.threadSize = clampThread(ts);
    }
    if (q.blessing) {
      this.globalData.sharedBlessingId = String(q.blessing);
    }
    this.ensureFigureSequence(d);
  },

  /** librocade's grid presets (cm a stitch) and the range of the thread size slider. */
  threadPresets() {
    return { ...THREAD_PRESETS, min: THREAD_MIN, max: THREAD_MAX };
  },

  knownFormat(fmt) {
    return knownFormat(fmt);
  },

  getThreadSpec(threadSize, format, lattice, weaveDir) {
    const fmt = knownFormat(format);
    const base = FORMAT_BASE[fmt];
    const ts = clampThread(threadSize);
    const lat = lattice || (this.globalData && this.globalData.design && this.globalData.design.lattice) || 'pinzi';
    const pinzi = lat !== 'square';
    // a belt is woven lengthwise, from the bottom up (layout=belt)
    const wdir = fmt === 'belt' ? 'vertical' : 'horizontal';
    // librocade: columns = width / (stitch size x brick aspect), an odd number so that a
    // stitch lies on the axis; rows = height / stitch size
    const { nc, nr, aspect } = clothStitches(base.widthCm, base.heightCm, ts, pinzi ? 'pinzi' : 'square');
    return {
      format: fmt,
      weaveDir: wdir,
      cells: base.cells,
      defaultFringe: this.resolveFringeDir('auto', fmt, wdir),
      formatZh: base.nameZh,
      formatEn: base.nameEn,
      widthCm: base.widthCm,
      heightCm: base.heightCm,
      sizeText: base.sizeText,
      threadSize: ts,
      // the stitch size the cloth is woven at (librocade's grids exactly: 1/24, 1/17.5, 1/12 cm)
      stitchCm: exactStitchCm(ts),
      stitchesPerCm: Math.round(10 / exactStitchCm(ts)) / 10,
      ratio: THREAD_PRESETS.standard / ts,
      nc,
      nr,
      // every stitch (a brick on 品字格) is two warp ends; a brick is twice as long as tall
      stitch: 2,
      warpAspect: aspect,
      maxFloat: 3
    };
  },

  getShareQuery(opts = {}) {
    const d = this.globalData.design;
    const seqArr = this.ensureFigureSequence(d);
    const usesCustom = seqArr.indexOf('custom') >= 0;
    const encodedCustom = (usesCustom && this.globalData.customMotif)
      ? storage.encodeCustomMotif(this.globalData.customMotif)
      : '';
    const keepCustom = encodedCustom.length > 0 && encodedCustom.length <= 180;
    const seq = seqArr.map((f) => (f === 'custom' ? (keepCustom ? 'custom' : 'deer') : f)).join(',');
    const cm = d.centreMode || (d.ikat ? 'ikat' : 'figures');
    const palId = d.palette === 'photo' ? 'hainan_indigo' : d.palette;
    const tech = d.technique || (cm === 'ikat' ? 'ikat' : 'brocade');
    let query = `palette=${palId}&tech=${tech}&cm=${cm}&seq=${seq}&fd=${d.fieldDensity || 'medium'}&seeds=${d.paneSeeds ? 1 : 0}&sep=${d.separator || 'diamonds'}&band=${d.band}&fmt=${knownFormat(d.format)}&wdir=${d.weaveDir || 'auto'}&fdir=${d.fringeDir || 'auto'}&seed=${d.seed}&lattice=${d.lattice}&symLR=${d.symmetryLR ? 1 : 0}&symTB=${d.symmetryTB ? 1 : 0}&ts=${clampThread(d.threadSize)}`;
    if (keepCustom) query += `&cmotif=${encodedCustom}`;
    if (opts && opts.blessingId) query += `&blessing=${opts.blessingId}`;
    return query;
  },

  /**
   * Rich localized share card copy & query derived from the user's current cloth state.
   */
  getShareMeta(opts = {}) {
    const zh = this.globalData.lang === 'zh';
    const d = this.globalData.design;
    const fmt = FORMAT_BASE[knownFormat(d.format)];
    const pal = PALETTES[d.palette] || PALETTES.hainan_indigo || PALETTES.cobalt;
    const cmObj = CENTRE_MODES.find((m) => m.id === d.centreMode) || CENTRE_MODES[0];

    let motifSummaryZh = cmObj.nameZh;
    let motifSummaryEn = cmObj.nameEn;
    if (d.centreMode === 'figures') {
      const seq = this.ensureFigureSequence(d);
      const uniq = [];
      for (let i = 0; i < seq.length; i++) {
        if (uniq.indexOf(seq[i]) < 0) uniq.push(seq[i]);
      }
      const namesZh = uniq.slice(0, 2).map((fid) => {
        if (fid === 'custom') return (this.globalData.customMotif && this.globalData.customMotif.nameZh) || '手绘纹样';
        return (FIGURE_META[fid] && FIGURE_META[fid].nameZh) || fid;
      });
      const namesEn = uniq.slice(0, 2).map((fid) => {
        if (fid === 'custom') return (this.globalData.customMotif && this.globalData.customMotif.nameEn) || 'Custom Motif';
        return (FIGURE_META[fid] && FIGURE_META[fid].nameEn) || fid;
      });
      motifSummaryZh = namesZh.join(' · ');
      motifSummaryEn = namesEn.join(' · ');
    }

    const customTitle = opts && opts.customTitle ? String(opts.customTitle).trim() : '';
    const cardTitle = customTitle || (zh ? fmt.nameZh : fmt.nameEn);
    const cardSubtitle = zh
      ? `${pal.nameZh} · ${motifSummaryZh} · 品字斜格`
      : `${pal.nameEn} · ${motifSummaryEn} · Pinzi`;

    const shareTitle = zh
      ? (customTitle
        ? `「${customTitle}」海岛天书 · ${fmt.nameZh}（${pal.nameZh}）`
        : `海岛天书 · 我设计了一幅「${fmt.nameZh} · ${motifSummaryZh}」`)
      : (customTitle
        ? `"${customTitle}" — LIBROCODE ${fmt.nameEn} (${pal.nameEn})`
        : `LIBROCODE · Li Brocade Pattern: ${fmt.nameEn} · ${motifSummaryEn}`);

    const query = this.getShareQuery(opts);
    return {
      formatZh: fmt.nameZh,
      formatEn: fmt.nameEn,
      paletteZh: pal.nameZh,
      paletteEn: pal.nameEn,
      motifSummaryZh,
      motifSummaryEn,
      cardTitle,
      cardSubtitle,
      shareTitle,
      query,
      path: `/pages/studio/index?${query}`
    };
  },

  /** The chart of the current design (with changes, if given), not yet woven. */
  composeCurrentPanel(extraOpts = {}) {
    const d = { ...this.globalData.design, ...extraOpts };
    this.ensureFigureSequence(d);
    const weaveDir = this.resolveWeaveDir(d.weaveDir, d.format);
    // warp patterning and embroidery are charted on the square lattice
    const lattice = (d.technique === 'warp_jacquard' || d.technique === 'embroidery') ? 'square' : (d.lattice || 'pinzi');
    const spec = this.getThreadSpec(d.threadSize, d.format, lattice, weaveDir);
    // The cloth keeps its size: a chart drawn in the app is woven stitch for stitch when it
    // fits the pane, and made smaller only when it does not (a finer thread gives it room).
    return composePanel({
      ...d,
      lattice,
      format: spec.format,
      threadSize: spec.threadSize,
      nc: spec.nc,
      nr: spec.nr,
      weaveDir,
      fringeDir: this.resolveFringeDir(d.fringeDir, d.format, weaveDir)
    }, this.globalData.customMotif);
  },

  buildCurrentWoven(extraOpts = {}) {
    const d = { ...this.globalData.design, ...extraOpts };
    this.ensureFigureSequence(d);
    const effectiveWeaveDir = this.resolveWeaveDir(d.weaveDir, d.format);
    const lat = (d.technique === 'warp_jacquard' || d.technique === 'embroidery') ? 'square' : (d.lattice || 'pinzi');
    const spec = this.getThreadSpec(d.threadSize, d.format, lat, effectiveWeaveDir);
    const effectiveFringeDir = this.resolveFringeDir(d.fringeDir, d.format, effectiveWeaveDir);
    // Composing and weaving a cloth takes tens of milliseconds; pan, pinch and the
    // shuttle animation redraw many times per second without changing the design,
    // so the woven cloth is kept until the design, the custom motif or the palette
    // (the photo palette can be replaced under the same id) changes.
    const key = JSON.stringify({ ...d, _wdir: effectiveWeaveDir });
    const motif = this.globalData.customMotif;
    const pal = PALETTES[d.palette];
    const c = this._wovenCache;
    if (c && c.key === key && c.motif === motif && c.pal === pal) return c.woven;
    const isHeroCustom = d.centreMode === 'figures'
      && d.customLayout === 'hero'
      && (d.figure === 'custom' || (Array.isArray(d.figureSequence) && d.figureSequence[0] === 'custom'))
      && motif
      && motif.w > 0
      && motif.h > 0;

    const panel = this.composeCurrentPanel(extraOpts);
    const woven = weavePanel(panel, {
      technique: d.technique || 'brocade',
      fiberProfile: d.fiberProfile || 'handspun',
      stitch: spec.stitch,
      warpAspect: spec.warpAspect,
      maxFloat: isHeroCustom ? Math.max(spec.maxFloat, 6) : spec.maxFloat,
      tiePattern: 'twill',
      backCarry: Math.round(10 * spec.ratio),
      threadSize: spec.threadSize,
      fringeDir: effectiveFringeDir
    });
    woven.spec = spec;
    this._wovenCache = { key, motif, pal, woven };
    return woven;
  },

  /**
   * Explain a failed privacy-protected call (photo, file, album, clipboard) instead of
   * failing silently. "privacy" errors mean the user has not agreed to the privacy guide
   * (用户隐私保护指引); "auth deny" means a permission was refused. Returns true if the
   * failure was one of these and has been explained.
   */
  explainPermissionFailure(err, zh) {
    const msg = String((err && err.errMsg) || '');
    if (msg.indexOf('privacy') >= 0) {
      wx.showModal({
        title: zh ? '需要同意隐私保护指引' : 'Privacy consent needed',
        content: zh
          ? '使用此功能前，请先同意《用户隐私保护指引》。照片、文件和导出的图片只在本机处理，不会上传。'
          : 'Please agree to the privacy guide first. Photos, files and exported images are processed on this phone only and are never uploaded.',
        showCancel: false
      });
      return true;
    }
    if (msg.indexOf('auth deny') >= 0 || msg.indexOf('auth denied') >= 0 || msg.indexOf('authorize') >= 0) {
      wx.showModal({
        title: zh ? '需要授权' : 'Permission needed',
        content: zh ? '请在设置中允许此项权限后再试。' : 'Please allow this permission in Settings and try again.',
        confirmText: zh ? '去设置' : 'Settings',
        success: (m) => { if (m.confirm) wx.openSetting(); }
      });
      return true;
    }
    return false;
  },

  _pendingAuthAction: null,

  completePendingAuthAction() {
    const fn = this._pendingAuthAction;
    this._pendingAuthAction = null;
    if (typeof fn === 'function') {
      try { fn(); } catch (e) { console.error('[librocade] pending auth resume error:', e); }
    }
  },

  clearPendingAuthAction() {
    this._pendingAuthAction = null;
  },

  /**
   * Compliance & creator-attribution gate (RequestDialogs_05):
   * - Drawing & live weaving preview work freely without login.
   * - Risk actions (exporting files/charts, photo scanning, saving works) automatically
   *   guide unregistered users to the official Login/Register page to sign creator rights
   *   & Terms of Use, then seamlessly resume the requested action once signed in.
   */
  guideRegistrationIfNeeded(zh, actionLabel, onContinue, opts = {}) {
    const profile = auth.loadProfile();
    if (profile) {
      if (typeof onContinue === 'function') onContinue();
      return true;
    }
    if (typeof wx === 'undefined' || typeof wx.showModal !== 'function') {
      if (typeof onContinue === 'function') onContinue();
      return false;
    }
    const label = actionLabel || (zh ? '导图或拍图' : 'this action');
    const goAuth = () => {
      this._pendingAuthAction = typeof onContinue === 'function' ? onContinue : null;
      wx.navigateTo({
        url: `/pages/welcome/index?mode=auth&return=1&reason=${encodeURIComponent(label)}`,
        fail: () => {
          this.globalData.pendingOpenAuth = true;
          wx.switchTab({ url: '/pages/mine/index' });
        }
      });
    };
    wx.showModal({
      title: zh ? '请先登录并确认权责' : 'Sign In Required',
      content: zh
        ? `画图和看成品都不用登录；但使用「${label}」前，需要先简单登录或注册并确认作者权责（保护你的原创署名，20 秒搞定）。`
        : `Drawing is free without login, but ${label} requires signing in and confirming creator attribution (takes 20s).`,
      confirmText: zh ? '去登录' : 'Sign In',
      cancelText: zh ? '先画图' : 'Cancel',
      success: (res) => {
        if (res && res.confirm) {
          goAuth();
        }
      },
      fail: () => {
        // Fallback: never silently swallow the user's tap if showModal fails
        goAuth();
      }
    });
    return false;
  },

  syncTabBarLang() {
    if (typeof wx === 'undefined' || typeof wx.setTabBarItem !== 'function') return;
    const isZh = this.globalData.lang !== 'en';
    const labels = isZh
      ? ['绘稿', '织布机', '我的']
      : ['Draw', 'Loom', 'Mine'];
    for (let i = 0; i < labels.length; i++) {
      try { wx.setTabBarItem({ index: i, text: labels[i] }); } catch (e) {}
    }
  },

  toggleLang() {
    this.globalData.lang = this.globalData.lang === 'zh' ? 'en' : 'zh';
    this.syncTabBarLang();
    this.schedulePersist();
    return this.globalData.lang;
  },

  toggleCareMode() {
    const next = !this.globalData.careMode;
    this.globalData.careMode = next;
    this.globalData.careModeSaved = next;
    this.schedulePersist();
    return next;
  }
});
