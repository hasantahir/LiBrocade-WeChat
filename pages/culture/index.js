// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
const app = getApp();
const auth = require('../../engine/auth');
const ugc = require('../../engine/ugc');

const DIALECT_CARDS = [
  { id: 'ha', palette: 'hainan_indigo', nameZh: '哈方言 · 靛蓝叙事', nameEn: 'Ha · Indigo Narrative', swatch: '#164A6C', accent: '#E8DFB8', descZh: '构图严谨、层次分明，擅织人纹、蛙纹与坡鹿多层叙事锦。', descEn: 'Structured multi-register indigo brocades with deer, frog & ancestor figures.' },
  { id: 'qi', palette: 'hainan_ochre', nameZh: '杞方言 · 赭黄经锦', nameEn: 'Qi · Ochre & Ember', swatch: '#5A2C1D', accent: '#E3A93C', descZh: '色彩浓烈对比鲜明，以赭红、明黄几何菱格与大力神纹著称。', descEn: 'Bold ochre, crimson and gold diamond fields with classic Hero figures.' },
  { id: 'run', palette: 'hainan_forest', nameZh: '润方言 · 双面绣锦', nameEn: 'Run · Double-Face', swatch: '#1D4438', accent: '#F0DFB8', descZh: '白沙润方言独创双面绣，正反同纹、精工细作，堪称黎锦绝艺。', descEn: 'Baisha Run double-face embroidery with identical front and back motifs.' },
  { id: 'sai', palette: 'hainan_festival', nameZh: '赛方言 · 彩条筒裙', nameEn: 'Sai · Festival Skirt', swatch: '#1E2430', accent: '#D44B3E', descZh: '玄黑底色配绚丽五彩经条，节庆盛装极具视觉张力。', descEn: 'Deep charcoal ground banded with vibrant festival warp stripes.' },
  { id: 'meifu', palette: 'porcelain', nameZh: '美孚方言 · 经纱扎染', nameEn: 'Meifu · Warp Ikat', swatch: '#203E60', accent: '#EFE2C4', descZh: '先扎染经纱再平纹织造，形成朦胧典雅的云水晕染边界。', descEn: 'Pre-dyed warp ikat woven in plain tabby for soft feathered edges.' }
];

const TIMELINE = [
  {
    era: '汉 · 晋', eraEn: 'Han–Jin',
    titleZh: '「吉贝布」见于史籍', titleEn: 'Early "Jibei" Kapok Cloth Records',
    descZh: '海南黎族先民已掌握木棉纺纱与植物染色技艺，织就轻柔细密的广幅布。',
    descEn: 'Hainan Li ancestors mastered kapok spinning and botanical dyeing to weave fine wide cloths.'
  },
  {
    era: '宋 · 元', eraEn: 'Song–Yuan',
    titleZh: '黄道婆习艺传中原', titleEn: 'Huang Daopo Shares Li Weaving Skills',
    descZh: '元代黄道婆在崖州向黎族织娘学习错纱、配色、综线、挈花，推动全国棉纺革新。',
    descEn: 'Huang Daopo learned yarn pairing, colourways, heddling and pattern pick-up in Yazhou, revolutionizing Chinese cotton weaving.'
  },
  {
    era: '2009', eraEn: '2009',
    titleZh: '入选联合国急需保护非遗', titleEn: 'UNESCO Urgent Safeguarding List',
    descZh: '「黎族传统纺染织绣技艺」列入联合国教科文组织急需保护的非物质文化遗产名录。',
    descEn: 'Traditional Li textile techniques were inscribed on the UNESCO List of Intangible Cultural Heritage in Need of Urgent Safeguarding.'
  },
  {
    era: '2024', eraEn: '2024',
    titleZh: '转入人类非遗代表作名录', titleEn: 'UNESCO Representative List of Humanity',
    descZh: '成功转入联合国教科文组织人类非物质文化遗产代表作名录，开启数字化传承新阶段。',
    descEn: 'Transferred to the UNESCO Representative List of the Intangible Cultural Heritage of Humanity, launching a new digital preservation era.'
  }
];

Page({
  data: {
    zh: true,
    navTop: 48,
    navHeight: 32,
    dialects: DIALECT_CARDS,
    timeline: TIMELINE,
    ugcItems: [],
    showUgcModal: false,
    ugcTitle: '',
    ugcCategory: '非遗故事',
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
      ugcItems: ugc.loadUgcSubmissions('culture')
    });
  },

  onToggleLang() {
    app.haptic();
    const lang = app.toggleLang();
    this.setData({ zh: lang === 'zh' });
  },

  onTryDialectInStudio(e) {
    app.haptic();
    const palette = e.currentTarget.dataset.palette;
    if (palette) {
      app.globalData.design.palette = palette;
      app.schedulePersist();
    }
    wx.switchTab({ url: '/pages/studio/index' });
  },

  onOpenStudio() {
    app.haptic();
    wx.switchTab({ url: '/pages/studio/index' });
  },

  onOpenUgcModal() {
    app.haptic();
    this.setData({
      showUgcModal: true,
      ugcTitle: '',
      ugcCategory: this.data.zh ? '非遗故事' : 'Heritage Story',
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
      wx.showToast({ title: zh ? '请填写投稿标题与内容简介' : 'Please enter title and summary', icon: 'none' });
      return;
    }
    const p = auth.loadProfile();
    ugc.submitUgcItem({
      channel: 'culture',
      title,
      category: this.data.ugcCategory || (zh ? '非遗故事' : 'Heritage Story'),
      summary,
      imagePath: this.data.ugcImagePath,
      videoNote: this.data.ugcVideoNote,
      author: p ? p.nickname : (zh ? '黎锦会员' : 'Member')
    });
    this.setData({
      showUgcModal: false,
      ugcItems: ugc.loadUgcSubmissions('culture')
    });
    wx.showToast({ title: zh ? '已提交平台审核，可在「我的」查看进度' : 'Submitted for platform review', icon: 'none', duration: 2000 });
  },

  onNoop() {}
});
