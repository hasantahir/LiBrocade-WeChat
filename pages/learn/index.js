// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
const app = getApp();

const VIDEO_CHAPTERS = [
  { id: 'spin', step: '01', duration: '待上传', titleZh: '木棉采摘与手工纺线', titleEn: 'Kapok Harvesting & Hand Spinning', descZh: '脱籽、弹棉、搓条与手摇纺车捻线，决定成布的粗细与手感。' },
  { id: 'dye', step: '02', duration: '待上传', titleZh: '天然植物染色与扎染', titleEn: 'Botanical Dyeing & Warp Ikat', descZh: '山蓝（靛蓝）、黄姜、苏木等天然草木染制，及美孚经纱扎染技法。' },
  { id: 'loom', step: '03', duration: '待上传', titleZh: '踞腰织机整经与上机', titleEn: 'Backstrap Loom Warping & Setup', descZh: '理经排线、系腰带、置分经棍与提综杆，建立稳定的张力平面。' },
  { id: 'brocade', step: '04', duration: '待上传', titleZh: '通经断纬与品字挑花', titleEn: 'Supplementary Weft & Pinzi Pick-Up', descZh: '按品字斜格半格错位挑花、打纬紧实，织出对称鲜明的传统图腾。' }
];

Page({
  data: {
    zh: true,
    navTop: 48,
    navHeight: 32,
    chapters: VIDEO_CHAPTERS,
    activeChapterId: 'spin'
  },

  onShow() {
    const nav = app.computeNavMetrics();
    this.setData({
      zh: app.globalData.lang === 'zh',
      navTop: nav.navTop,
      navHeight: nav.navHeight
    });
  },

  onToggleLang() {
    app.haptic();
    const lang = app.toggleLang();
    this.setData({ zh: lang === 'zh' });
  },

  onSelectChapter(e) {
    app.haptic();
    const id = e.currentTarget.dataset.id;
    this.setData({ activeChapterId: id });
    wx.showToast({
      title: this.data.zh ? '视频框架已就绪，待上传正式教程视频' : 'Video slot ready for official footage',
      icon: 'none'
    });
  },

  onTryPinziLattice() {
    app.haptic();
    app.globalData.design.lattice = 'pinzi';
    app.schedulePersist();
    wx.switchTab({ url: '/pages/studio/index' });
  },

  onTrySquareLattice() {
    app.haptic();
    app.globalData.design.lattice = 'square';
    app.schedulePersist();
    wx.switchTab({ url: '/pages/studio/index' });
  },

  onOpenDoodle() {
    app.haptic();
    wx.navigateTo({ url: '/pages/create/index?tab=doodle' });
  }
});
