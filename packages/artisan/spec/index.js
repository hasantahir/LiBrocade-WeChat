// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// packages/artisan/spec/index.js — Lazy-Loaded Artisan Technical Spec & Yarn Calculator Page.

const { generateWif } = require('../../../engine/pinzi');
const { calculateLoomSpec, weavingChecks, weavingInstructions } = require('../calc');
const { renderSpecSheet } = require('../spec-renderer');

const PREVIEW_LINES = 12;

Page({
  data: {
    lang: 'zh',
    statusBarHeight: 24,
    isDesktop: false,
    isWideDesktop: false,
    cardTitle: '',
    cardSubtitle: '',
    saving: false,
    crimpOpts: [10, 12, 15],
    wasteOpts: [30, 40, 50],
    fringeOpts: [0, 6, 8, 12],
    checks: [],
    checksBusy: false,
    bookText: '',
    bookLines: 0,
    bookOpen: false,
    bookCounts: 'cells',
    bookFrom: 'left',
    spec: {
      widthCm: 0, heightCm: 0, warpEnds: 0, groundPicks: 0,
      epiPer10Cm: 0, ppiPer10Cm: 0, uniqueRods: 0, maxFloat: 0,
      flaggedFloats: 0, tex: 85, crimpPct: 12, loomWasteCm: 40, fringeCm: 8,
      fiber: { id: 'handspun', nameZh: '手纺土棉', nameEn: 'Handspun Cotton' },
      items: [], totalMeters: 0, totalGrams: 0
    }
  },

  onLoad() {
    const app = getApp();
    const nav = app && app.computeNavMetrics ? app.computeNavMetrics() : { isDesktop: false };
    let sb = 24;
    try {
      const win = (wx.getWindowInfo && wx.getWindowInfo()) || wx.getSystemInfoSync();
      sb = nav.isDesktop ? 8 : (win.statusBarHeight || 24);
    } catch (e) {}
    this.setData({ statusBarHeight: sb, isDesktop: !!nav.isDesktop, isWideDesktop: !!nav.isWideDesktop });
    this.refreshSpec();
  },

  onResize(res) {
    const app = getApp();
    if (!app || !app.computeNavMetrics) return;
    const nav = app.computeNavMetrics(res);
    this.setData({ isDesktop: !!nav.isDesktop, isWideDesktop: !!nav.isWideDesktop });
  },

  onShow() {
    this.refreshSpec();
  },

  refreshSpec() {
    const app = getApp();
    const lang = (app && app.globalData && app.globalData.lang) || 'zh';
    const design = (app && app.globalData && app.globalData.design) || {};
    const woven = app.buildCurrentWoven();
    const summary = app.getDesignSummary ? app.getDesignSummary() : {};
    const spec = calculateLoomSpec(woven, design);

    this._woven = woven;
    this._spec = spec;

    this.setData({
      lang,
      cardTitle: summary.cardTitle || (lang === 'zh' ? '海南黎锦' : 'Li Brocade'),
      cardSubtitle: summary.cardSubtitle || '',
      spec
    }, () => {
      // the checks follow every thread of the cloth: after the page has been drawn
      if (this._checkTimer) clearTimeout(this._checkTimer);
      this._checkTimer = setTimeout(() => this.refreshWeaving(), 60);
    });
  },

  onUnload() {
    if (this._checkTimer) clearTimeout(this._checkTimer);
    this._checkTimer = null;
  },

  refreshWeaving() {
    this._checkTimer = null;
    const woven = this._woven;
    if (!woven || !woven.panel) return;
    if (this._checkedWoven !== woven) {
      this._checkedWoven = woven;
      const { checks, busy } = weavingChecks(woven);
      this.setData({ checks, checksBusy: busy });
    }
    this.refreshInstructions();
  },

  refreshInstructions() {
    if (!this._woven || !this._spec) return;
    this._book = weavingInstructions(this._woven, this._spec, {
      zh: this.data.lang === 'zh', counts: this.data.bookCounts, countFrom: this.data.bookFrom
    });
    const lines = this._book.trim().split('\n');
    this.setData({
      bookLines: lines.length,
      bookText: this.data.bookOpen ? lines.join('\n') : lines.slice(0, PREVIEW_LINES).join('\n')
    });
  },

  onToggleInstructions() {
    this.setData({ bookOpen: !this.data.bookOpen }, () => this.refreshInstructions());
  },

  onSetCountUnit(e) {
    const v = e.currentTarget.dataset.val;
    if (v !== 'cells' && v !== 'ends') return;
    this.setData({ bookCounts: v }, () => this.refreshInstructions());
  },

  onSetCountFrom(e) {
    const v = e.currentTarget.dataset.val;
    if (v !== 'left' && v !== 'right') return;
    this.setData({ bookFrom: v }, () => this.refreshInstructions());
  },

  onCopyInstructions() {
    if (!this._book) this.refreshInstructions();
    const zh = this.data.lang === 'zh';
    wx.setClipboardData({
      data: this._book || '',
      success: () => wx.showToast({ title: zh ? '已复制织造说明' : 'Instructions copied', icon: 'success' })
    });
  },

  onSaveInstructions() {
    if (!this._book) this.refreshInstructions();
    if (!this._book) return;
    if (this.saveText(this._book, 'txt', this.data.lang === 'zh' ? '逐行织造说明.txt' : 'weaving-instructions.txt')) return;
    this.onCopyInstructions();
  },

  // Write a text file and hand it to the phone's or the computer's own way of keeping it.
  saveText(text, fmt, name) {
    const app = getApp();
    const fs = wx.getFileSystemManager && wx.getFileSystemManager();
    const userPath = wx.env && wx.env.USER_DATA_PATH;
    if (!fs || !userPath || !app || !app.saveFileSmart) return false;
    const filePath = `${userPath}/librocade-spec-${Date.now()}.${fmt}`;
    try {
      fs.writeFileSync(filePath, text, 'utf8');
    } catch (err) {
      return false;
    }
    app.saveFileSmart(filePath, name, { zh: this.data.lang === 'zh', isBinary: false, textContent: text, fmt });
    return true;
  },

  onBack() {
    wx.navigateBack({
      fail: () => wx.reLaunch({ url: '/pages/studio/index' })
    });
  },

  updateGauge(patch) {
    const app = getApp();
    if (!app || !app.globalData || !app.globalData.design) return;
    const prev = app.globalData.design.gauge || { crimpPct: 12, loomWasteCm: 40, fringeCm: 8, maxFloatWarn: 5 };
    app.globalData.design.gauge = { ...prev, ...patch };
    if (app.savePersistedState) app.savePersistedState();
    this.refreshSpec();
  },

  onSetCrimp(e) {
    const val = Number(e.currentTarget.dataset.val);
    if (val >= 5 && val <= 25) this.updateGauge({ crimpPct: val });
  },

  onSetWaste(e) {
    const val = Number(e.currentTarget.dataset.val);
    if (val >= 0 && val <= 120) this.updateGauge({ loomWasteCm: val });
  },

  onSetFringe(e) {
    const val = Number(e.currentTarget.dataset.val);
    if (val >= 0 && val <= 30) this.updateGauge({ fringeCm: val });
  },

  onShareWif() {
    const app = getApp();
    const zh = this.data.lang === 'zh';
    const woven = this._woven || app.buildCurrentWoven();
    const wif = generateWif(woven, this.data.cardTitle || 'librocade');
    if (this.saveText(wif, 'wif', 'librocade-loom.wif')) return;

    wx.setClipboardData({
      data: wif,
      success: () => wx.showToast({ title: zh ? '已复制 .wif 织机代码' : 'Copied .wif', icon: 'success' })
    });
  },

  onSaveSpecPng() {
    if (this.data.saving) return;
    const app = getApp();
    const zh = this.data.lang === 'zh';
    const woven = this._woven || app.buildCurrentWoven();
    const design = (app && app.globalData && app.globalData.design) || {};
    const spec = this._spec || calculateLoomSpec(woven, design);

    this.setData({ saving: true });
    wx.showLoading({ title: zh ? '生成 A4 工艺单…' : 'Rendering A4 Spec…' });

    const q = wx.createSelectorQuery().in(this);
    q.select('#specExportCanvas').fields({ node: true }).exec((res) => {
      if (!res || !res[0] || !res[0].node) {
        wx.hideLoading();
        this.setData({ saving: false });
        wx.showToast({ title: zh ? '画布未就绪' : 'Canvas not ready', icon: 'none' });
        return;
      }
      const canvas = res[0].node;
      const outW = 1654;
      const outH = 2339;
      canvas.width = outW;
      canvas.height = outH;
      const ctx = canvas.getContext('2d');
      renderSpecSheet(ctx, woven, design, spec, outW, outH, {
        zh,
        title: `${this.data.cardTitle} · ${zh ? '织造工艺单' : 'Loom Spec'}`,
        subtitle: this.data.cardSubtitle
      });

      wx.canvasToTempFilePath({
        canvas,
        destWidth: outW,
        destHeight: outH,
        fileType: 'png',
        success: (fileRes) => {
          wx.hideLoading();
          this.setData({ saving: false });
          if (app && app.saveImageSmart) {
            app.saveImageSmart(fileRes.tempFilePath, zh, (ok) => {
              if (ok && !app.globalData.isDesktop) {
                wx.showToast({ title: zh ? '已保存工艺单到相册' : 'Saved Spec PNG', icon: 'success' });
              }
            });
          } else {
            wx.saveImageToPhotosAlbum({
              filePath: fileRes.tempFilePath,
              success: () => wx.showToast({ title: zh ? '已保存工艺单到相册' : 'Saved Spec PNG', icon: 'success' }),
              fail: () => wx.previewImage({ urls: [fileRes.tempFilePath] })
            });
          }
        },
        fail: () => {
          wx.hideLoading();
          this.setData({ saving: false });
          wx.showToast({ title: zh ? '导出失败' : 'Export failed', icon: 'none' });
        }
      });
    });
  }
});
