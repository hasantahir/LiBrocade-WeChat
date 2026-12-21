// Copyright (C) 2026 Hasan T Abbas, Tang Shaoyan and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/guide.js — Friendly tour-guide onboarding copy (plain everyday language,
// zero technical jargon) and per-station first-visit tracking for the 3-step flow:
//   Step 1: Draw (绘稿) -> Step 2: Loom (织布机) -> Step 3: Mine (我的)

const KEY_GUIDES = 'haidaotianshu_guides_seen_v1';
const _mem = {};

function loadSeenMap() {
  try {
    if (typeof wx !== 'undefined' && typeof wx.getStorageSync === 'function') {
      const raw = wx.getStorageSync(KEY_GUIDES);
      if (raw && typeof raw === 'object') return raw;
      if (typeof raw === 'string' && raw) return JSON.parse(raw);
    }
  } catch (e) {}
  return _mem[KEY_GUIDES] || {};
}

function saveSeenMap(map) {
  _mem[KEY_GUIDES] = map;
  try {
    if (typeof wx !== 'undefined' && typeof wx.setStorageSync === 'function') {
      wx.setStorageSync(KEY_GUIDES, map);
    }
  } catch (e) {}
}

function hasSeenGuide(key) {
  const m = loadSeenMap();
  return !!m[key];
}

function markGuideSeen(key) {
  const m = { ...loadSeenMap(), [key]: true };
  saveSeenMap(m);
  return m;
}

function resetAllGuides() {
  saveSeenMap({});
}

function getWelcomeGuide(zh) {
  if (zh) {
    return {
      badge: '新手导览 · 1/2',
      title: '👋 欢迎来到「海岛天书」',
      subtitle: '跟着这 3 步走，几分钟做出你的专属黎锦图案',
      steps: [
        {
          icon: '✏️',
          head: '第 1 步 · 绘稿（先画个小图案）',
          body: '就像拿笔在方格纸上点点画画，画一朵小花、一只小鸟都行；不想手画的话，拍张照片也能直接帮你变成格子图。'
        },
        {
          icon: '🧵',
          head: '第 2 步 · 织布机（看看织成布长啥样）',
          body: '画好点右下角「下一步」，图案就会自动织到布上！想做成桌布、围巾还是窄腰带，想换红的、蓝的还是黄的，点几下就搞定。'
        },
        {
          icon: '📦',
          head: '第 3 步 · 我的（把作品收进小仓库）',
          body: '满意的作品一键存起来，以后想接着改、想发给朋友看，全都在「我的」里面躺着等你。'
        }
      ],
      primaryBtn: '看看第 1 步怎么画 ›',
      skipBtn: '跳过，直接开始'
    };
  }
  return {
    badge: 'Quick Tour · 1/2',
    title: '👋 Welcome to HAIDAOTIANSHU',
    subtitle: 'Make your own Hainan Li brocade in 3 simple steps',
    steps: [
      {
        icon: '✏️',
        head: 'Step 1 · Draw (Sketch your motif)',
        body: 'Tap squares just like drawing on graph paper — or snap a photo and turn it into a grid automatically.'
      },
      {
        icon: '🧵',
        head: 'Step 2 · Loom (See it woven into cloth)',
        body: 'Tap "Next" at the bottom-right to watch your motif come alive as a real cloth, scarf, or belt, and swap colours with a tap.'
      },
      {
        icon: '📦',
        head: 'Step 3 · Mine (Keep your collection)',
        body: 'Save your finished cloth to your personal gallery so you can reopen, tweak, or share it anytime.'
      }
    ],
    primaryBtn: 'See how Step 1 works ›',
    skipBtn: 'Skip'
  };
}

function getDrawGuide(zh) {
  if (zh) {
    return {
      badge: '第 1 站 · 绘稿小导游',
      title: '✏️ 这里是你的电子方格纸',
      subtitle: '动动手指，先画一个你喜欢的小图案吧',
      steps: [
        {
          icon: '👆',
          head: '怎么画最顺手？',
          body: '手指在格子上点一点、划一划就能上色。画歪了点下面「橡皮」擦掉，手滑了点上面弯箭头随时退回。'
        },
        {
          icon: '🔍',
          head: '格子太小看不清？',
          body: '拖动下面那根长滑条，或者两根手指一捏一拉就能放大缩小；点「平移」就能单指拖着纸到处挪。'
        },
        {
          icon: '🎨',
          head: '品字格和田字格有啥区别？',
          body: '想自己随便挑颜色画花纹，就用「品字格」；想试试双层彩线，或者画云锦、壮锦、刺绣这类方格打点稿，就切「田字格」（点右下角「实织」立马看真布效果）。'
        },
        {
          icon: '👉',
          head: '想偷个懒 & 画完去哪？',
          body: '点右上角「⋮」能拍照转格子图、套模板或盖印章；画满意了，就点画布右下角「下一步 ›」去织布机看成品！'
        }
      ],
      primaryBtn: '明白啦，开始画画',
      backBtn: '‹ 回看 3 步总览'
    };
  }
  return {
    badge: 'Stop 1 · Drawing Guide',
    title: '✏️ Your Digital Graph Paper',
    subtitle: 'Tap squares to sketch any pattern you like',
    steps: [
      {
        icon: '👆',
        head: 'Draw & Fix Easily',
        body: 'Tap or drag to colour squares. Use "Erase" below for mistakes, or tap the curved Undo arrow at the top anytime.'
      },
      {
        icon: '🔍',
        head: 'Zoom & Move Around',
        body: 'Slide the zoom bar below (or pinch with two fingers) to zoom in close, and tap "Pan" to move the paper with one finger.'
      },
      {
        icon: '🎨',
        head: 'Pinzi vs. Warp Grid',
        body: 'Pick "Pinzi" to paint freely in 5 colours. Pick "Warp" for classic dual-layer warp weaving — sketch in clean ink, then tap "Cloth" to see the colourful weave!'
      },
      {
        icon: '👉',
        head: 'Shortcuts & Next Step',
        body: 'Tap "⋮" at the top-right to turn a photo into squares or try starter stamps. When happy, tap "Next ›" at the bottom-right!'
      }
    ],
    primaryBtn: 'Got it, let’s draw!',
    backBtn: '‹ Back to 3-Step Overview'
  };
}

function getLoomGuide(zh) {
  if (zh) {
    return {
      badge: '第 2 站 · 织布机小导游',
      title: '🧵 欢迎来到虚拟织布机！',
      subtitle: '你画好的小图案已经变成真布料铺在这儿啦',
      steps: [
        {
          icon: '✨',
          head: '底部 4 个按钮怎么玩？',
          body: '点「版式」一键套用精选风格；点「织面」换排布或挑传统老纹样；点「配色」随时换色不用重画；点「工艺」调锦片/腰带、线粗细和流苏。'
        },
        {
          icon: '🔎',
          head: '看清每一根线和编织图纸',
          body: '两根手指捏一捏能放大看棉线细节，也能用下方工具条切换旋转、放大和视图；点左上角「实织 | 织稿」，就能切到一格一格的编织图纸。'
        },
        {
          icon: '✏️',
          head: '想回去修改刚才的草稿？',
          body: '点最底下「绘稿」标签，或者点右上角「⋯」里的「品字格手绘草稿」，随时回到方格纸接着画，画完点「下一步」就能再带回来。'
        },
        {
          icon: '📥',
          head: '做好了怎么保存和分享？',
          body: '点右上角红色「导出」即可一键存进「我的」、转发好友，或导出高清图与打印图纸（点右上角「⋯」也能直接存到「我的」）。'
        }
      ],
      primaryBtn: '学会了，动手试试'
    };
  }
  return {
    badge: 'Stop 2 · Loom Guide',
    title: '🧵 Welcome to the Virtual Loom!',
    subtitle: 'Your drawing is now woven into a real cloth preview',
    steps: [
      {
        icon: '✨',
        head: 'Play with the 4 Bottom Tabs',
        body: 'Try "Style" for starter looks, "Centre" to arrange motifs or fields, "Yarn" to swap palettes instantly, and "Craft" for Patch/Belt size, thread gauge, and fringe.'
      },
      {
        icon: '🔎',
        head: 'Inspect Threads & Weaving Charts',
        body: 'Pinch with two fingers to zoom in close, use the bar below to rotate or switch views, and tap "Cloth | Draft" at the top-left to inspect the counted weaving grid.'
      },
      {
        icon: '✏️',
        head: 'Want to Tweak Your Drawing?',
        body: 'Tap the "Draw" tab at the bottom — or open "⋯" at the top-right and pick "Edit Sketch" — anytime to hop back to the graph paper.'
      },
      {
        icon: '📥',
        head: 'Save & Export',
        body: 'Tap "Export" at the top-right to save to "Mine", share with friends, or download HD images and printable weaving charts!'
      }
    ],
    primaryBtn: 'Got it, let’s try!'
  };
}

function getMineGuide(zh) {
  if (zh) {
    return {
      title: '📦 第 3 站：这里是你的作品小仓库',
      body: '在织布机存好的成品、画过的小图案都会自动收在这儿，点一下就能打开接着改。登记一下手机号，还能把作品稳稳归到自己名下哦。',
      closeTxt: '知道了'
    };
  }
  return {
    title: '📦 Stop 3: Your Personal Gallery',
    body: 'All the cloths you saved from the Loom and sketches you drew live right here. Tap any work to keep editing, or register your name for attribution.',
    closeTxt: 'Got it'
  };
}

module.exports = {
  hasSeenGuide,
  markGuideSeen,
  resetAllGuides,
  getWelcomeGuide,
  getDrawGuide,
  getLoomGuide,
  getMineGuide
};
