// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// packages/artisan/spec/index.js — Lazy-Loaded Artisan Technical Spec & Yarn Calculator Page.

const { generateWif } = require('../../../engine/pinzi');
const { calculateLoomSpec } = require('../calc');
const { renderSpecSheet } = require('../spec-renderer');

Page({
  data: {
    lang: 'zh',
    statusBarHeight: 24,
    isDesktop: false,
    cardTitle: '',
    cardSubtitle: '',
    saving: false,
    crimpOpts: [10, 12, 15],
    wasteOpts: [30, 40, 50],
    fringeOpts: [0, 6, 8, 12],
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
    this.setData({ statusBarHeight: sb, isDesktop: !!nav.isDesktop });
    this.refreshSpec();
  },

  onResize(res) {
    const app = getApp();
    if (!app || !app.computeNavMetrics) return;
    const nav = app.computeNavMetrics(res);
    this.setData({ isDesktop: !!nav.isDesktop });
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
    });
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
    const fs = wx.getFileSystemManager && wx.getFileSystemManager();
    const userPath = wx.env && wx.env.USER_DATA_PATH;

    if (fs && userPath && typeof wx.shareFileMessage === 'function') {
      const filePath = `${userPath}/librocade-spec-${Date.now()}.wif`;
      try {
        fs.writeFileSync(filePath, wif, 'utf8');
        wx.shareFileMessage({
          filePath,
          fileName: 'librocade-loom.wif',
          fail: () => {
            wx.setClipboardData({
              data: wif,
              success: () => wx.showToast({ title: zh ? '已复制 .wif 织机代码' : 'Copied .wif', icon: 'success' })
            });
          }
        });
        return;
      } catch (err) {
        // Fallback below
      }
    }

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
