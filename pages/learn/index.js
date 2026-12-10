// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
const app = getApp();
const auth = require('../../engine/auth');
const ugc = require('../../engine/ugc');

const VIDEO_CHAPTERS = [
  {
    id: 'spin', step: '01', duration: '待上传', durationEn: 'Coming Soon',
    titleZh: '木棉采摘与手工纺线', titleEn: 'Kapok Harvesting & Hand Spinning',
    descZh: '脱籽、弹棉、搓条与手摇纺车捻线，决定成布的粗细与手感。',
    descEn: 'Deseeding, bowing, roving and hand-spinning kapok & cotton to define yarn gauge and feel.'
  },
  {
    id: 'dye', step: '02', duration: '待上传', durationEn: 'Coming Soon',
    titleZh: '天然植物染色与扎染', titleEn: 'Botanical Dyeing & Warp Ikat',
    descZh: '山蓝（靛蓝）、黄姜、苏木等天然草木染制，及美孚经纱扎染技法。',
    descEn: 'Natural indigo, turmeric and sappanwood dyeing, plus Meifu resist-dyed warp ikat.'
  },
  {
    id: 'loom', step: '03', duration: '待上传', durationEn: 'Coming Soon',
    titleZh: '踞腰织机整经与上机', titleEn: 'Backstrap Loom Warping & Setup',
    descZh: '理经排线、系腰带、置分经棍与提综杆，建立稳定的张力平面。',
    descEn: 'Warping, fastening the waist strap, and inserting lease & heddle rods for balanced tension.'
  },
  {
    id: 'brocade', step: '04', duration: '待上传', durationEn: 'Coming Soon',
    titleZh: '单面织 · 纬线显花（品字格）', titleEn: 'Weft Brocade (Pinzi Grid)',
    descZh: '素色地经配多色彩纬通经断纬，按品字斜格半格错位挑花，花纬可随时自由换色。',
    descEn: 'Discontinuous pattern wefts on a staggered Pinzi grid — freely change yarn colours on any pick.'
  },
  {
    id: 'warp_jacquard', step: '05', duration: '待上传', durationEn: 'Coming Soon',
    titleZh: '经线提花 · 双层经线（田字格）', titleEn: 'Warp Pick-Up (Square Grid)',
    descZh: '预先分条绕好上层经线与下层经线（绕好即锁色不可改），按田字格提拉上层经线显花，正反成阴阳双面。',
    descEn: 'Pre-wound upper & lower warp bands lock column colours; square-grid pick-up creates yin-yang faces.'
  }
];

Page({
  data: {
    zh: true,
    navTop: 48,
    navHeight: 32,
    chapters: VIDEO_CHAPTERS,
    activeChapterId: 'spin',
    ugcItems: [],
    showUgcModal: false,
    ugcTitle: '',
    ugcCategory: '织造技法',
    ugcSummary: '',
    ugcImagePath: '',
    ugcVideoNote: ''
  },

  onShow() {
    app.syncTabBarLang();
    const nav = app.computeNavMetrics();
    this.setData({
      zh: app.globalData.lang === 'zh',
      navTop: nav.navTop,
      navHeight: nav.navHeight,
      ugcItems: ugc.loadUgcSubmissions('learn')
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
    app.globalData.design.technique = 'brocade';
    app.globalData.design.lattice = 'pinzi';
    app.globalData.design.ikat = false;
    app.schedulePersist();
    wx.switchTab({ url: '/pages/studio/index' });
  },

  onTrySquareLattice() {
    app.haptic();
    app.globalData.design.technique = 'warp_jacquard';
    app.globalData.design.lattice = 'square';
    app.globalData.design.warpJacquardPreset = app.globalData.design.warpJacquardPreset || 'festival_dual';
    app.globalData.design.ikat = false;
    app.schedulePersist();
    wx.switchTab({ url: '/pages/studio/index' });
  },

  onOpenDoodle() {
    app.haptic();
    wx.navigateTo({ url: '/pages/create/index?tab=doodle' });
  },

  onOpenUgcModal() {
    app.haptic();
    this.setData({
      showUgcModal: true,
      ugcTitle: '',
      ugcCategory: this.data.zh ? '织造技法' : 'Weaving Tutorial',
      ugcSummary: '',
      ugcImagePath: '',
      ugcVideoNote: ''
    });
  },

  onCloseUgcModal() {
    this.setData({ showUgcModal: false });
  },

  onUgcTitleInput(e) { this.setData({ ugcTitle: String((e && e.detail && e.detail.value) || '').slice(0, 48) }); },
  onUgcCategoryInput(e) { this.setData({ ugcCategory: String((e && e.detail && e.detail.value) || '').slice(0, 24) }); },
  onUgcSummaryInput(e) { this.setData({ ugcSummary: String((e && e.detail && e.detail.value) || '').slice(0, 320) }); },
  onUgcVideoNoteInput(e) { this.setData({ ugcVideoNote: String((e && e.detail && e.detail.value) || '').slice(0, 120) }); },

  onPickUgcImage() {
    app.haptic();
    const handle = (p) => { if (p) this.setData({ ugcImagePath: p }); };
    if (wx.chooseMedia) {
      wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        sizeType: ['compressed'],
        success: (res) => handle(res.tempFiles && res.tempFiles[0] && res.tempFiles[0].tempFilePath)
      });
    } else if (wx.chooseImage) {
      wx.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        success: (res) => handle(res.tempFilePaths && res.tempFilePaths[0])
      });
    }
  },

  onSubmitUgc() {
    app.haptic('medium');
    const zh = this.data.zh;
    const title = String(this.data.ugcTitle || '').trim();
    const summary = String(this.data.ugcSummary || '').trim();
    if (!title || !summary) {
      wx.showToast({ title: zh ? '请填写教学标题与步骤要点' : 'Please enter tutorial title & steps', icon: 'none' });
      return;
    }
    const p = auth.loadProfile();
    ugc.submitUgcItem({
      channel: 'learn',
      title,
      category: this.data.ugcCategory || (zh ? '织造技法' : 'Weaving Tutorial'),
      summary,
      imagePath: this.data.ugcImagePath,
      videoNote: this.data.ugcVideoNote,
      author: p ? p.nickname : (zh ? '黎锦会员' : 'Member')
    });
    this.setData({
      showUgcModal: false,
      ugcItems: ugc.loadUgcSubmissions('learn')
    });
    wx.showToast({ title: zh ? '教学投稿已提交平台审核' : 'Tutorial submitted for review', icon: 'none', duration: 2000 });
  },

  onNoop() {}
});
