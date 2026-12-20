// Copyright (C) 2026 Hasan T Abbas and Guiying (Sarah) Fu
// SPDX-License-Identifier: AGPL-3.0-or-later OR LicenseRef-Commercial
// engine/motifs.js — All 91 figures from librocade v2.9 (lazy-decoded from motifs-data.js),
// organized into 5 categories, plus bands, stories, and starter templates.

const DATA = require('./motifs-data');

// Provenance: "heritage" holds only the figures that librocade's provenance appendix
// traces to documented Li brocade references (21). "newstyle" holds new compositions
// in Li style: the coconut palm (drawn for this project after the artisans' guidance
// on 椰树纹样) and the six the appendix lists as new (pine, spiral frog, twin diamond,
// sun, moon, roads).
const FIGURE_CATEGORIES = [
  {
    "id": "heritage",
    "nameZh": "传统黎锦",
    "nameEn": "Li Heritage",
    "figures": [
      {
        "id": "deer",
        "nameZh": "回首坡鹿",
        "nameEn": "Deer"
      },
      {
        "id": "frog",
        "nameZh": "吉祥青蛙",
        "nameEn": "Frog"
      },
      {
        "id": "peacock",
        "nameZh": "开屏孔雀",
        "nameEn": "Peacock"
      },
      {
        "id": "human",
        "nameZh": "大力神纹",
        "nameEn": "Hero"
      },
      {
        "id": "turtle",
        "nameZh": "长寿灵龟",
        "nameEn": "Turtle"
      },
      {
        "id": "goat",
        "nameZh": "长角山羊",
        "nameEn": "Goat"
      },
      {
        "id": "elk",
        "nameZh": "昂角梅花鹿",
        "nameEn": "Elk"
      },
      {
        "id": "duck",
        "nameZh": "翡翠水鸭",
        "nameEn": "Duck"
      },
      {
        "id": "kingfisher",
        "nameZh": "翠鸟花纹",
        "nameEn": "Kingfisher"
      },
      {
        "id": "hill",
        "nameZh": "叠山纹",
        "nameEn": "Stepped Hill"
      },
      {
        "id": "star",
        "nameZh": "八角星纹",
        "nameEn": "Eight-Star"
      },
      {
        "id": "saltire",
        "nameZh": "斜十字纹",
        "nameEn": "Saltire"
      },
      {
        "id": "sapling",
        "nameZh": "枝芽小树",
        "nameEn": "Sapling"
      },
      {
        "id": "crab",
        "nameZh": "河蟹纹",
        "nameEn": "Crab"
      },
      {
        "id": "fish",
        "nameZh": "双鱼戏水",
        "nameEn": "Twin Fish"
      },
      {
        "id": "bird",
        "nameZh": "甘工鸟",
        "nameEn": "Gangong Bird"
      },
      {
        "id": "ox",
        "nameZh": "水牛头",
        "nameEn": "Ox Head"
      },
      {
        "id": "banyan",
        "nameZh": "古榕树",
        "nameEn": "Banyan"
      },
      {
        "id": "ancestors",
        "nameZh": "牵手先祖",
        "nameEn": "Ancestors"
      },
      {
        "id": "lizard",
        "nameZh": "壁虎纹",
        "nameEn": "Lizard"
      },
      {
        "id": "butterfly",
        "nameZh": "蝴蝶纹",
        "nameEn": "Butterfly"
      }
    ]
  },
  {
    "id": "newstyle",
    "nameZh": "新创纹样",
    "nameEn": "New Designs",
    "figures": [
      {
        "id": "coconut",
        "nameZh": "海南椰树",
        "nameEn": "Coconut"
      },
      {
        "id": "pine",
        "nameZh": "山松纹",
        "nameEn": "Mountain Pine"
      },
      {
        "id": "spiralfrog",
        "nameZh": "螺腹青蛙",
        "nameEn": "Spiral Frog"
      },
      {
        "id": "twindiamond",
        "nameZh": "双连菱纹",
        "nameEn": "Twin Diamond"
      },
      {
        "id": "sun",
        "nameZh": "太阳纹",
        "nameEn": "Sun"
      },
      {
        "id": "moon",
        "nameZh": "星月纹",
        "nameEn": "Crescent Moon"
      },
      {
        "id": "roads",
        "nameZh": "村寨交路",
        "nameEn": "Village Roads"
      }
    ]
  },
  {
    "id": "kids",
    "nameZh": "恐龙萌宠",
    "nameEn": "Dinos & Pets",
    "figures": [
      {
        "id": "trex",
        "nameZh": "霸王龙",
        "nameEn": "T. Rex"
      },
      {
        "id": "triceratops",
        "nameZh": "三角龙",
        "nameEn": "Triceratops"
      },
      {
        "id": "stegosaurus",
        "nameZh": "剑龙",
        "nameEn": "Stegosaurus"
      },
      {
        "id": "brachiosaurus",
        "nameZh": "腕龙",
        "nameEn": "Brachiosaurus"
      },
      {
        "id": "pteranodon",
        "nameZh": "翼龙",
        "nameEn": "Pteranodon"
      },
      {
        "id": "ankylosaurus",
        "nameZh": "甲龙",
        "nameEn": "Ankylosaurus"
      },
      {
        "id": "raptor",
        "nameZh": "迅猛龙",
        "nameEn": "Raptor"
      },
      {
        "id": "dinoegg",
        "nameZh": "破壳恐龙",
        "nameEn": "Dino Egg"
      },
      {
        "id": "cat",
        "nameZh": "坐姿小猫",
        "nameEn": "Cat"
      },
      {
        "id": "kitten",
        "nameZh": "毛线小猫",
        "nameEn": "Kitten"
      },
      {
        "id": "dog",
        "nameZh": "忠诚小狗",
        "nameEn": "Dog"
      },
      {
        "id": "puppy",
        "nameZh": "吐舌幼犬",
        "nameEn": "Puppy"
      },
      {
        "id": "rabbit",
        "nameZh": "长耳小兔",
        "nameEn": "Rabbit"
      },
      {
        "id": "goldfish",
        "nameZh": "扇尾金鱼",
        "nameEn": "Goldfish"
      },
      {
        "id": "hamster",
        "nameZh": "瓜子仓鼠",
        "nameEn": "Hamster"
      },
      {
        "id": "budgie",
        "nameZh": "虎皮鹦鹉",
        "nameEn": "Budgie"
      },
      {
        "id": "child",
        "nameZh": "挥手男孩",
        "nameEn": "Boy"
      },
      {
        "id": "girl",
        "nameZh": "双髻女孩",
        "nameEn": "Girl"
      },
      {
        "id": "friends",
        "nameZh": "牵手伙伴",
        "nameEn": "Friends"
      },
      {
        "id": "kite",
        "nameZh": "放风筝",
        "nameEn": "Kite"
      },
      {
        "id": "balloon",
        "nameZh": "气球女孩",
        "nameEn": "Balloons"
      }
    ]
  },
  {
    "id": "comms",
    "nameZh": "通信无线",
    "nameEn": "Comms & RF",
    "figures": [
      {
        "id": "mast",
        "nameZh": "发射塔",
        "nameEn": "Radio Mast"
      },
      {
        "id": "aircraft",
        "nameZh": "航电飞机",
        "nameEn": "Aircraft"
      },
      {
        "id": "dish",
        "nameZh": "抛物面天线",
        "nameEn": "Dish"
      },
      {
        "id": "satellite",
        "nameZh": "通信卫星",
        "nameEn": "Satellite"
      },
      {
        "id": "yagi",
        "nameZh": "八木天线",
        "nameEn": "Yagi"
      },
      {
        "id": "qpsk",
        "nameZh": "QPSK星座",
        "nameEn": "QPSK"
      },
      {
        "id": "qam16",
        "nameZh": "16-QAM",
        "nameEn": "16-QAM"
      },
      {
        "id": "eye",
        "nameZh": "信号眼图",
        "nameEn": "Eye Diagram"
      },
      {
        "id": "spectrum",
        "nameZh": "方波频谱",
        "nameEn": "Spectrum"
      },
      {
        "id": "bessel",
        "nameZh": "贝塞尔谱",
        "nameEn": "FM Bessel"
      },
      {
        "id": "smith",
        "nameZh": "史密斯圆图",
        "nameEn": "Smith Chart"
      },
      {
        "id": "phasor",
        "nameZh": "欧拉相量",
        "nameEn": "Phasor"
      }
    ]
  },
  {
    "id": "computing",
    "nameZh": "编程计算",
    "nameEn": "Computing",
    "figures": [
      {
        "id": "pointer",
        "nameZh": "指针箭矢",
        "nameEn": "Pointer"
      },
      {
        "id": "string",
        "nameZh": "字符串珠",
        "nameEn": "C String"
      },
      {
        "id": "linkedlist",
        "nameZh": "游鱼链表",
        "nameEn": "Linked List"
      },
      {
        "id": "recursion",
        "nameZh": "叠龟递归",
        "nameEn": "Recursion"
      },
      {
        "id": "sync",
        "nameZh": "竹竿同步",
        "nameEn": "Sync Dance"
      },
      {
        "id": "chip",
        "nameZh": "青蛙芯片",
        "nameEn": "Microchip"
      },
      {
        "id": "led",
        "nameZh": "萤火LED",
        "nameEn": "Firefly LED"
      },
      {
        "id": "loom",
        "nameZh": "织机线程",
        "nameEn": "Loom"
      },
      {
        "id": "house",
        "nameZh": "船型结构体",
        "nameEn": "Struct House"
      },
      {
        "id": "ring",
        "nameZh": "环形缓冲",
        "nameEn": "Ring Buffer"
      },
      {
        "id": "spiral",
        "nameZh": "回纹循环",
        "nameEn": "Loop Spiral"
      }
    ]
  },
  {
    "id": "nano",
    "nameZh": "纳米光学",
    "nameEn": "Nano & Math",
    "figures": [
      {
        "id": "sunflower",
        "nameZh": "向日葵叶序",
        "nameEn": "Sunflower"
      },
      {
        "id": "zoneplate",
        "nameZh": "菲涅耳波带",
        "nameEn": "Zone Plate"
      },
      {
        "id": "beam",
        "nameZh": "相控阵波束",
        "nameEn": "Array Beam"
      },
      {
        "id": "patch",
        "nameZh": "微带贴片",
        "nameEn": "Patch Antenna"
      },
      {
        "id": "patcharray",
        "nameZh": "功分阵列",
        "nameEn": "Patch Array"
      },
      {
        "id": "patchgrid",
        "nameZh": "2×2阵列",
        "nameEn": "Patch Grid"
      },
      {
        "id": "srr",
        "nameZh": "开口谐振环",
        "nameEn": "SRR"
      },
      {
        "id": "srrgrid",
        "nameZh": "超表面阵",
        "nameEn": "SRR Grid"
      },
      {
        "id": "bowtie",
        "nameZh": "领结天线",
        "nameEn": "Bowtie"
      },
      {
        "id": "lens",
        "nameZh": "凸透镜",
        "nameEn": "Convex Lens"
      },
      {
        "id": "prism",
        "nameZh": "三棱镜",
        "nameEn": "Prism"
      },
      {
        "id": "metalens",
        "nameZh": "超构透镜",
        "nameEn": "Metalens"
      },
      {
        "id": "microscope",
        "nameZh": "显微镜",
        "nameEn": "Microscope"
      },
      {
        "id": "ringres",
        "nameZh": "微环谐振器",
        "nameEn": "Ring Res"
      },
      {
        "id": "phc",
        "nameZh": "光子晶体",
        "nameEn": "Photonic Crystal"
      },
      {
        "id": "grating",
        "nameZh": "光栅耦合",
        "nameEn": "Grating"
      },
      {
        "id": "wafer",
        "nameZh": "硅晶圆",
        "nameEn": "Wafer"
      },
      {
        "id": "litho",
        "nameZh": "光刻曝光",
        "nameEn": "Lithography"
      },
      {
        "id": "ebeam",
        "nameZh": "电子束刻蚀",
        "nameEn": "E-Beam"
      }
    ]
  }
];

const FIGURE_META = {};
const FIGURE_LIST = [];
for (const cat of FIGURE_CATEGORIES) {
  for (const item of cat.figures) {
    const entry = { ...item, category: cat.id };
    FIGURE_META[item.id] = entry;
    FIGURE_LIST.push(entry);
  }
}

// Cache decoded Uint8Array grids on demand so startup stays instantaneous
const _decodedCache = {};

function decodeRle(raw) {
  const w = raw.w;
  const h = raw.h;
  const rows = [];
  for (let r = 0; r < h; r++) {
    const arr = new Uint8Array(w);
    const line = raw.rows[r];
    if (line) {
      let col = 0;
      const parts = line.split(',');
      for (let i = 0; i < parts.length; i++) {
        const sep = parts[i].indexOf(':');
        if (sep < 0) continue;
        const sl = Number(parts[i].slice(0, sep));
        const cnt = Number(parts[i].slice(sep + 1));
        const end = Math.min(w, col + cnt);
        if (sl > 0) arr.fill(sl, col, end);
        col = end;
      }
    }
    rows.push(arr);
  }
  return { w, h, rows };
}

function getFigure(id) {
  if (_decodedCache[id]) return _decodedCache[id];
  const raw = DATA.figures[id] || DATA.figures.coconut;
  const meta = FIGURE_META[id] || FIGURE_META.coconut;
  const decoded = { ...meta, ...decodeRle(raw) };
  _decodedCache[id] = decoded;
  return decoded;
}

function parseAscii(lines) {
  const cleaned = lines.map((l) => l.replace(/\s+/g, '')).filter((l) => l.length > 0);
  const h = cleaned.length;
  const w = Math.max(...cleaned.map((l) => l.length));
  const rows = [];
  for (let r = 0; r < h; r++) {
    const src = cleaned[h - 1 - r];
    const row = new Uint8Array(w);
    for (let c = 0; c < src.length; c++) {
      const ch = src[c];
      if (ch === '1' || ch === '#') row[c] = 1;
      else if (ch === '2' || ch === '*') row[c] = 2;
      else if (ch === '3' || ch === '+') row[c] = 3;
      else row[c] = 0;
    }
    rows.push(row);
  }
  return { w, h, rows };
}


const CENTRE_MODES = [
  {
    id: 'figures',
    nameZh: '纹样列',
    nameEn: 'Motifs',
    descZh: '可单一纹样重复，或为每个格位混搭不同纹样',
    descEn: 'Repeat one motif or mix different motifs across middle-pane slots'
  },
  {
    id: 'medallions',
    nameZh: '八角团纹',
    nameEn: 'Medallions',
    descZh: '传统黎锦套叠八角星与菱花团纹，饱满对称',
    descEn: 'Nested Li octagonal stars & stepped diamond medallions'
  },
  {
    id: 'diamonds',
    nameZh: '满地菱格',
    nameEn: 'Diamonds',
    descZh: '经典 cmm 对称品字交错菱格网，适合围巾与裙片',
    descEn: 'Continuous interlocking Pinzi cmm diamond lattice field'
  },
  {
    id: 'crosses',
    nameZh: '菱格十字',
    nameEn: 'Crosses',
    descZh: '传世黑地红黄/蓝绿锦面：纵列套叠菱花与粗壮斜十字交错',
    descEn: 'Heritage field: warp columns of nested lozenges with bold X-crosses'
  },
  {
    id: 'stripes',
    nameZh: '经条暗纹',
    nameEn: 'Warp Stripes',
    descZh: '传世彩经条纹锦面：36 根经纱一循环，夹织锯齿折线与小菱花',
    descEn: 'Heritage 36-end warp-dyed stripes with picked-up zigzags & lozenges'
  },
  {
    id: 'key',
    nameZh: '吉祥回纹',
    nameEn: 'Running Key',
    descZh: '阿基米德方形回字螺旋连续织面，寓意绵延不断',
    descEn: 'Square Archimedean spiral fretwork field'
  },
  {
    id: 'waves',
    nameZh: '水波折纹',
    nameEn: 'Waves',
    descZh: '多色阶梯人字水波锦地，呈现流动的韵律感',
    descEn: 'Stepped multi-colour chevron & water-wave brocade field'
  },
  {
    id: 'stones',
    nameZh: '碎石锦纹',
    nameEn: 'Stones',
    descZh: '沃罗诺伊（Voronoi）几何镶嵌织面，当代数学织锦',
    descEn: 'Voronoi tessellation field woven with contrasting outlines'
  },
  {
    id: 'ikat',
    nameZh: '经纱扎染',
    nameEn: 'Warp Ikat',
    descZh: '美孚黎扎染工艺，经纱成束微错位形成羽状渐变',
    descEn: 'Bundle-correlated Meifu warp ikat with feathered dye edges'
  }
];

// Side bands. The first five are librocade's own (wave, lattice, road, mountain, frogs),
// woven as librocade weaves them (engine/composer.js); the others are the app's own.
const BANDS = [
  { id: 'wave',         nameZh: '水波折线', nameEn: 'Wave', librocade: true },
  { id: 'lattice',      nameZh: '菱格花带', nameEn: 'Lattice', librocade: true },
  { id: 'road',         nameZh: '回纹之路', nameEn: 'Road (key fret)', librocade: true },
  { id: 'mountain',     nameZh: '叠山倒影', nameEn: 'Mountains', librocade: true },
  { id: 'frogs',        nameZh: '蛙纹',     nameEn: 'Frogs', librocade: true },
  { id: 'crosses',      nameZh: '六边十字', nameEn: 'Hex Crosses' },
  { id: 'diamondchain', nameZh: '连珠菱链', nameEn: 'Bead Chain' },
  { id: 'chevrons',     nameZh: '三色折纹', nameEn: 'Chevrons' },
  { id: 'flowers',      nameZh: '珠间小花', nameEn: 'Flowers' }
];
// band names of earlier versions
const BAND_ALIASES = { zigzag: 'wave' };

const STORIES = [
  {
    id: 'heritage-indigo',
    titleZh: '蓝底鸟鹿山峰锦',
    titleEn: 'Indigo Bird & Deer Cloth',
    subZh: '多层花带、对鸟衔鹿、五指叠山与回纹织面',
    subEn: 'Stacked registers: confronting birds, framed deer, stepped mountains & key fret',
    badgeZh: '多层锦',
    badgeEn: 'Registers',
    sourceZh: '依据实物照片重新构图，非原件复制',
    sourceEn: 'Recomposed from photographs of a woven cloth, not a copy of an original',
    config: { palette: 'hainan_indigo', format: 'heritage_indigo', centreMode: 'figures', figure: 'deer', figureSequence: ['bird', 'deer', 'bird'], band: 'wave', seed: 15, symmetryLR: true, symmetryTB: false, lattice: 'pinzi', ikat: false, threadSize: 0.08 }
  },
  {
    id: 'heritage-diamond',
    titleZh: '靛蓝姜黄回纹大菱锦',
    titleEn: 'Indigo & Ochre Diamond',
    subZh: '满地套叠回纹大菱格、锯齿钩边与双侧星花带',
    subEn: 'Edge-to-edge stepped meander diamonds with red-gold star side borders',
    badgeZh: '满地锦',
    badgeEn: 'All-Over',
    sourceZh: '依据实物照片重新构图，非原件复制',
    sourceEn: 'Recomposed from photographs of a woven cloth, not a copy of an original',
    config: { palette: 'hainan_ochre', format: 'heritage_diamond', centreMode: 'diamonds', figure: 'star', figureSequence: ['star', 'star', 'star'], band: 'diamondchain', seed: 16, symmetryLR: true, symmetryTB: true, lattice: 'pinzi', ikat: false, threadSize: 0.07 }
  },
  {
    id: 'heritage-loom',
    titleZh: '墨绿对称鸟鹿花树锦',
    titleEn: 'Forest Loom Symmetric',
    subZh: '踞腰织机墨绿底，红白辫子边配花树、对鸟与坡鹿',
    subEn: 'Backstrap loom forest green with twined cord, coral trees, amber birds & deer',
    badgeZh: '织机经典',
    badgeEn: 'Backstrap',
    sourceZh: '依据实物照片重新构图，非原件复制',
    sourceEn: 'Recomposed from photographs of a woven cloth, not a copy of an original',
    config: { palette: 'hainan_forest', format: 'heritage_loom', centreMode: 'figures', figure: 'deer', figureSequence: ['deer', 'deer', 'deer'], band: 'lattice', seed: 17, symmetryLR: true, symmetryTB: true, lattice: 'pinzi', ikat: false, threadSize: 0.08 }
  },
  {
    id: 'heritage-skirt',
    titleZh: '黑底五彩彩条筒裙锦',
    titleEn: 'Festival Multi-Stripe Skirt',
    subZh: '绚丽彩经条纹分隔孔雀、船屋、舞人与连环人蛙带',
    subEn: 'Vivid warp pin-stripes framing peacocks, houses, dancers & frog-figure bands',
    badgeZh: '彩条筒裙',
    badgeEn: 'Festival',
    sourceZh: '依据实物照片重新构图，非原件复制',
    sourceEn: 'Recomposed from photographs of a woven cloth, not a copy of an original',
    config: { palette: 'hainan_festival', format: 'heritage_skirt', centreMode: 'figures', figure: 'peacock', figureSequence: ['peacock', 'ancestors', 'peacock', 'banyan'], band: 'crosses', seed: 18, symmetryLR: false, symmetryTB: false, lattice: 'pinzi', ikat: false, threadSize: 0.07 }
  },
  {
    id: 'coconut-classic',
    titleZh: '海岛椰风品字片',
    titleEn: 'Hainan Coconut Panel',
    subZh: '标准对称锦片，椰树与叠山居中品字直立',
    subEn: 'Classic symmetric panel with upright Pinzi coconut palms & stepped hills',
    badgeZh: '标准片',
    badgeEn: 'Panel',
    config: { palette: 'hainan_indigo', format: 'panel', centreMode: 'figures', figure: 'coconut', figureSequence: ['coconut', 'hill', 'coconut'], paneSeeds: true, separator: 'diamonds', band: 'crosses', seed: 21, symmetryLR: true, symmetryTB: true, lattice: 'pinzi', ikat: false, threadSize: 0.09 }
  },
  {
    id: 'indigo-ikat',
    titleZh: '黎乡美孚扎染锦',
    titleEn: 'Meifu Warp Ikat',
    subZh: '经纱捆扎防染工艺，天然羽状晕染肌理',
    subEn: 'Bundle-tied warp ikat with feathered dye transitions',
    badgeZh: '美孚扎染',
    badgeEn: 'Meifu Ikat',
    config: { palette: 'indigo', format: 'panel', centreMode: 'ikat', figure: 'frog', figureSequence: ['frog', 'frog', 'frog'], band: 'wave', seed: 5, symmetryLR: true, symmetryTB: true, lattice: 'pinzi', ikat: true, threadSize: 0.09 }
  }
];

const DOODLE_TEMPLATES = {
  coconut: parseAscii([
    '...22...22...',
    '.22.2...2.22.',
    '2....2.2....2',
    '.222..2..222.',
    '2...22222...2',
    '....3.1.3....',
    '.....313.....',
    '......1......',
    '......1......',
    '......1......',
    '......1......',
    '......1......',
    '....11111....'
  ]),
  kapok: parseAscii([
    '.....222.....',
    '....22222....',
    '.22..232..22.',
    '2222.232.2222',
    '2232231322322',
    '.22231113222.',
    '....31113....',
    '..22.232.22..',
    '.2222...2222.',
    '..22..1..22..',
    '......1......',
    '.....111.....',
    '......1......'
  ]),
  fish: parseAscii([
    '.............',
    '....111......',
    '...12121...1.',
    '..1231211.11.',
    '.12121211111.',
    '..1231211.11.',
    '...12121...1.',
    '....111......',
    '.............',
    '..1...111....',
    '.11.112121...',
    '.1111121321..',
    '..1...111....'
  ]),
  heart: parseAscii([
    '.............',
    '..111...111..',
    '.12221.12221.',
    '1223221223221',
    '1233322233321',
    '1223222223221',
    '.12222222221.',
    '..122232221..',
    '...1222221...',
    '....12221....',
    '.....121.....',
    '......1......',
    '.............'
  ])
};

const SAMPLE_TXT_CHART = [
  '# 椰树方格织稿示例 (Coconut Palm Chart)',
  '# . = 地组织, 1 = 树干, 2 = 椰叶, 3 = 椰果',
  '....22...22....',
  '..22.2...2.22..',
  '.2....2.2....2.',
  '..222..2..222..',
  '.2...22222...2.',
  '2...2..1..2...2',
  '.....3.1.3.....',
  '......313......',
  '.......1.......',
  '.......1.......',
  '.......1.......',
  '.......1.......',
  '.......1.......',
  '.......1.......',
  '.....11111.....'
].join('\n');

const BLESSINGS = [
  { id: 'coconut',  zh: '椰风海韵', en: 'Island Breeze' },
  { id: 'peace',    zh: '平安喜乐', en: 'Peace & Joy' },
  { id: 'health',   zh: '岁岁安康', en: 'Everlasting Health' },
  { id: 'bright',   zh: '前程似锦', en: 'Brocade Future' },
  { id: 'harvest',  zh: '五谷丰登', en: 'Abundant Harvest' },
  { id: 'family',   zh: '阖家幸福', en: 'Joyful Home' },
  { id: 'heritage', zh: '非遗传承', en: 'Living Heritage' },
  { id: 'none',     zh: '无字纯图', en: 'Art Only', empty: true }
];

const SUBTITLE_PRESETS = [
  { id: 'pinzi',     zh: '海南黎锦 · 踞腰织机品字斜格', en: 'Hainan Li Brocade · Pinzi' },
  { id: 'gift',      zh: '手织吉纹 · 赠予挚友',         en: 'Handwoven Motif · Gift Edition' },
  { id: 'wuzhishan', zh: '五指山非遗 · 织锦小工坊',     en: 'Wuzhishan Heritage · Li Studio' },
  { id: 'date',      zh: '今日织造纪念',                en: "Today's Date", dynamicDate: true },
  { id: 'none',      zh: '不显示',                      en: 'None', empty: true }
];

const MOTIF_CULTURE = {
  human:      { zh: '黎族最核心的祖先守护与生命繁衍图腾，多居裙片正中', en: 'Core Li ancestor & guardian motif, traditionally placed at panel centre' },
  frog:       { zh: '青蛙纹象征多子多福、风调雨顺，为黎锦高频吉祥纹', en: 'Symbol of fertility, rain, and abundance across Li dialect groups' },
  deer:       { zh: '海南坡鹿为岛屿珍稀灵兽，回首造型寓意吉祥安宁', en: 'Hainan Eld’s deer looking back — island emblem of grace and peace' },
  bird:       { zh: '甘工鸟源自黎族民间传说，寄托自由与美好生活向往', en: 'Legendary Gangong bird of Li folklore, symbolizing freedom and hope' },
  peacock:    { zh: '开屏孔雀常见于节日盛装筒裙与披肩，华丽喜庆', en: 'Fan-tailed peacock woven on festive skirts and ceremonial scarves' },
  turtle:     { zh: '灵龟纹寓意长寿稳固，几何甲壳天然契合挑花织格', en: 'Longevity emblem whose geometric shell naturally suits counted weave' },
  fish:       { zh: '双鱼戏水象征年年有余与和谐美满', en: 'Twin fish motif symbolizing abundance and harmony' },
  crab:       { zh: '河蟹纹取材溪涧水生生灵，形态对称生动', en: 'River crab inspired by Hainan mountain streams' },
  ox:         { zh: '水牛是黎乡农耕重要伙伴，牛头纹象征勤劳与富足', en: 'Water buffalo head symbolizing farming strength and prosperity' },
  banyan:     { zh: '古榕枝繁叶茂，象征村寨根脉相守与家族庇荫', en: 'Banyan tree representing village roots, shelter, and continuity' },
  ancestors:  { zh: '牵手人形列阵表现婚庆节庆共舞，寓意团结兴旺', en: 'Linked figures celebrating community dance, weddings, and unity' },
  lizard:     { zh: '壁虎纹取材热带山林生灵，寓意护宅安康', en: 'Forest gecko motif associated with household protection' },
  butterfly:  { zh: '蝴蝶纹寓意美好蜕变与双宿双飞', en: 'Butterfly motif celebrating beauty and joyful companionship' },
  goat:       { zh: '长角山羊见于靛蓝筒裙，身饰菱格花点', en: 'Long-horned goat from indigo skirt panels with lozenge accents' },
  elk:        { zh: '昂角鹿见于深蓝夜色锦片，枝角呈对称十字展开', en: 'Antlered deer from night-blue panels with crossed symmetrical antlers' },
  duck:       { zh: '对鸭纹常见于翡翠织锦腰带，成双成对', en: 'Facing ducks traditionally paired along woven jade-green belts' },
  kingfisher: { zh: '翠鸟花纹色彩明快，常点缀于小花之间', en: 'Small bright kingfisher woven among scattered flower lozenges' },
  hill:       { zh: '叠山纹以层叠三角呼应五指山峦与船型屋顶', en: 'Stepped mountain recalling Wuzhishan peaks and boat-shaped roofs' },
  star:       { zh: '八角星花常见于满地菱格锦心，寓意光明圆满', en: 'Eight-pointed star set inside lattice cloths for radiance' },
  saltire:    { zh: '斜十字纹常见于黑地红黄锦面，与菱格相嵌', en: 'Stepped X-cross paired with lozenges on dark festival cloths' },
  sapling:    { zh: '枝芽小树多陪衬于对鸟身侧，寓意生机盎然', en: 'Branching sapling flanking facing birds as a sign of vitality' },
  coconut:    { zh: '依海南工艺师指点新创的品字直立椰树，树干按 1-2-1 居中不歪', en: 'New Hainan palm designed with artisan guidance — upright 1-2-1 Pinzi trunk' },
  pine:       { zh: '当代新创黎锦风格山松纹，寓意常青挺拔', en: 'New composition in Li counted style depicting evergreen mountain pine' },
  spiralfrog: { zh: '融合传统青蛙与螺壳回纹的新创纹样', en: 'New Li-style composition combining frog silhouette and spiral shell' },
  twindiamond:{ zh: '双连套叠菱花新创构图，延续经典几何节奏', en: 'New double-linked diamond composition extending classic Li geometry' },
  sun:        { zh: '放射太阳新创纹样，致敬热带海岛光辉', en: 'New radiant sun composition celebrating Hainan island light' },
  moon:       { zh: '星月相伴新创纹样，对称舒朗', en: 'New crescent moon and stars composition on the counted grid' },
  roads:      { zh: '村寨交路新创几何纹，呼应山间阡陌', en: 'New geometric lattice inspired by mountain village footpaths' }
};

function getMotifCulture(id) {
  if (id === 'custom') {
    return {
      tier: 'custom',
      badgeZh: '自创纹样',
      badgeEn: 'Your Design',
      noteZh: '由您在本机手绘或实拍提取的原创品字纹样',
      noteEn: 'Custom Pinzi motif drawn or captured locally on your phone'
    };
  }
  const meta = FIGURE_META[id];
  const cat = meta ? meta.category : '';
  const specific = MOTIF_CULTURE[id];
  if (cat === 'heritage') {
    return {
      tier: 'heritage',
      badgeZh: '传世参考',
      badgeEn: 'Heritage Ref',
      noteZh: (specific && specific.zh) || '源自有文献记载的海南黎族传统织锦纹样',
      noteEn: (specific && specific.en) || 'Documented traditional Hainan Li brocade figure'
    };
  }
  if (cat === 'newstyle') {
    return {
      tier: 'newstyle',
      badgeZh: '当代新创',
      badgeEn: 'New in Li Style',
      noteZh: (specific && specific.zh) || '循黎锦品字斜格法度新创的当代纹样',
      noteEn: (specific && specific.en) || 'Contemporary composition crafted in Li counted-stitch idiom'
    };
  }
  return {
    tier: 'experimental',
    badgeZh: '趣味实验',
    badgeEn: 'Experimental',
    noteZh: '作者趣味扩展纹样，不代表黎族传统图腾含义',
    noteEn: 'Author experimental motif — carries no traditional Li ceremonial meaning'
  };
}

// =========================================================================
// STAGE 3: REUSABLE MOTIF STAMP LIBRARY FOR 181x181 CHART DESIGNER
// =========================================================================

const GEOMETRIC_STAMPS = {
  diamond: parseAscii([
    '....1....',
    '...121...',
    '..1.2.1..',
    '.1..3..1.',
    '12.313.21',
    '.1..3..1.',
    '..1.2.1..',
    '...121...',
    '....1....'
  ]),
  zigzag: parseAscii([
    '..1.....1..',
    '.121...121.',
    '1..21.12..1',
    '....121....',
    '.....1.....'
  ])
};

const STAMP_LIBRARY = [
  { id: 'diamond', nameZh: '回纹菱', nameEn: 'Diamond', icon: '❖' },
  { id: 'zigzag',  nameZh: '水波纹', nameEn: 'Wave',    icon: '〰️' },
  { id: 'star',    nameZh: '八角星', nameEn: '8-Star',  icon: '✴️' },
  { id: 'saltire', nameZh: '斜十字', nameEn: 'Cross',   icon: '✖️' },
  { id: 'hill',    nameZh: '叠山纹', nameEn: 'Hill',    icon: '⛰️' },
  { id: 'deer',    nameZh: '坡鹿',   nameEn: 'Deer',    icon: '🦌' },
  { id: 'peacock', nameZh: '孔雀',   nameEn: 'Peacock', icon: '🦚' },
  { id: 'frog',    nameZh: '青蛙',   nameEn: 'Frog',    icon: '🐸' },
  { id: 'human',   nameZh: '大力神', nameEn: 'Hero',    icon: '🧍' },
  { id: 'coconut', nameZh: '椰树',   nameEn: 'Palm',    icon: '🌴' }
];

function getStampMotif(stampId) {
  if (GEOMETRIC_STAMPS[stampId]) return GEOMETRIC_STAMPS[stampId];
  return getFigure(stampId || 'star');
}

/**
 * Stamp a reusable motif onto a Chart Designer grid (`rows: Uint8Array[]` of size N x N),
 * respecting Pinzi odd-row stagger, active brush channel (1..5), scale (1 | 2), and L/R + T/B mirrors.
 * Returns count of modified bricks.
 */
function stampMotifOntoDoodleGrid(rows, N, stampMotif, centerR, centerC, opts = {}) {
  if (!rows || !stampMotif || !stampMotif.rows) return 0;
  const pinzi = !!opts.pinzi;
  const mirrorLR = !!opts.mirrorLR;
  const mirrorTB = !!opts.mirrorTB;
  const scale = opts.scale === 2 ? 2 : 1;
  const baseBrush = Math.max(1, Math.min(5, Number(opts.brush) || 1));

  const sw = stampMotif.w * scale;
  const sh = stampMotif.h * scale;
  let r0 = Math.round(centerR) - Math.floor(sh / 2);
  if (pinzi && (r0 & 1) === 1) r0 -= 1; // keep even-row anchor so Pinzi shapes never lean
  const c0 = Math.round(centerC) - Math.floor(sw / 2);

  let changed = 0;
  const put = (r, c, val) => {
    if (r < 0 || r >= N) return;
    const maxC = (pinzi && (r & 1) === 1) ? (N - 1) : N;
    if (c < 0 || c >= maxC) return;
    if (rows[r][c] !== val) {
      rows[r][c] = val;
      changed++;
    }
  };

  const stampAt = (dr, dc, val) => {
    const r = r0 + dr;
    const c = c0 + dc;
    if (r < 0 || r >= N) return;
    const maxC = (pinzi && (r & 1) === 1) ? (N - 1) : N;
    put(r, c, val);
    if (mirrorLR) put(r, maxC - 1 - c, val);
    if (mirrorTB) {
      const mirrorMaxR = (pinzi && (N & 1) === 0) ? (N - 2) : (N - 1);
      const mr = mirrorMaxR - r;
      if (mr >= 0 && mr < N) {
        const mMaxC = (pinzi && (mr & 1) === 1) ? (N - 1) : N;
        put(mr, c, val);
        if (mirrorLR) put(mr, mMaxC - 1 - c, val);
      }
    }
  };

  for (let mr = 0; mr < stampMotif.h; mr++) {
    const srcRow = stampMotif.rows[mr];
    for (let mc = 0; mc < stampMotif.w; mc++) {
      const s = srcRow[mc];
      if (!s) continue;
      const paintVal = ((baseBrush - 1 + (s - 1)) % 5) + 1;
      for (let sy = 0; sy < scale; sy++) {
        for (let sx = 0; sx < scale; sx++) {
          stampAt(mr * scale + sy, mc * scale + sx, paintVal);
        }
      }
    }
  }
  return changed;
}

// =========================================================================
// PHASE 2.1: 2-LEVEL MOTIF TAXONOMY (一级+二级分类) & CREATOR ATTRIBUTION
// =========================================================================
const TRADITIONAL_SUB_IDS = {
  traditional_animal: ['deer', 'frog', 'peacock', 'turtle', 'goat', 'elk', 'duck', 'kingfisher', 'crab', 'fish', 'bird', 'ox', 'lizard', 'butterfly'],
  traditional_plant: ['sapling', 'banyan', 'coconut', 'pine'],
  traditional_human: ['human', 'ancestors', 'house', 'roads'],
  traditional_tool: ['loom', 'sync', 'pointer'],
  traditional_auspicious: ['star', 'twindiamond', 'spiralfrog', 'spiral'],
  traditional_symbol: ['saltire', 'hill', 'sun', 'moon']
};

const _traditionalIdSet = new Set();
for (const ids of Object.values(TRADITIONAL_SUB_IDS)) {
  for (const id of ids) _traditionalIdSet.add(id);
}

const INNOVATIVE_ORIGINAL_IDS = FIGURE_LIST
  .map((f) => f.id)
  .filter((id) => !_traditionalIdSet.has(id) || (FIGURE_META[id] && FIGURE_META[id].category === 'newstyle'));

const MOTIF_TAXONOMY = [
  {
    id: 'traditional',
    nameZh: '传统纹样',
    nameEn: 'Traditional',
    subcategories: [
      { id: 'traditional_animal', nameZh: '动物纹样', nameEn: 'Animals', figureIds: TRADITIONAL_SUB_IDS.traditional_animal },
      { id: 'traditional_plant', nameZh: '植物纹样', nameEn: 'Plants', figureIds: TRADITIONAL_SUB_IDS.traditional_plant },
      { id: 'traditional_human', nameZh: '人文组合纹样', nameEn: 'Human & Culture', figureIds: TRADITIONAL_SUB_IDS.traditional_human },
      { id: 'traditional_tool', nameZh: '农具纹样', nameEn: 'Tools & Craft', figureIds: TRADITIONAL_SUB_IDS.traditional_tool },
      { id: 'traditional_auspicious', nameZh: '吉祥纹样', nameEn: 'Auspicious', figureIds: TRADITIONAL_SUB_IDS.traditional_auspicious },
      { id: 'traditional_symbol', nameZh: '雷电等特殊符号纹样', nameEn: 'Symbols & Lightning', figureIds: TRADITIONAL_SUB_IDS.traditional_symbol }
    ]
  },
  {
    id: 'innovative',
    nameZh: '创新纹样',
    nameEn: 'Innovative',
    subcategories: [
      { id: 'innovative_original', nameZh: '自主创新纹样', nameEn: 'Original Creations', figureIds: INNOVATIVE_ORIGINAL_IDS }
    ]
  }
];

function getTaxonomyFigures(primaryId, subId) {
  const pri = MOTIF_TAXONOMY.find((p) => p.id === primaryId) || MOTIF_TAXONOMY[0];
  const sub = pri.subcategories.find((s) => s.id === subId) || pri.subcategories[0];
  return sub.figureIds
    .map((id) => FIGURE_META[id])
    .filter(Boolean)
    .map((m) => ({ id: m.id, nameZh: m.nameZh, nameEn: m.nameEn }));
}

function getMotifTaxonomy(figId, customMotif) {
  if (figId === 'custom') {
    const priId = (customMotif && customMotif.primaryCat) || 'innovative';
    const pri = MOTIF_TAXONOMY.find((p) => p.id === priId) || MOTIF_TAXONOMY[1];
    const subId = (customMotif && customMotif.subCat) || pri.subcategories[0].id;
    const sub = pri.subcategories.find((s) => s.id === subId) || pri.subcategories[0];
    const creator = (customMotif && customMotif.creator && String(customMotif.creator).trim()) || '';
    return {
      primaryId: pri.id,
      primaryZh: pri.nameZh,
      primaryEn: pri.nameEn,
      subId: sub.id,
      subZh: sub.nameZh,
      subEn: sub.nameEn,
      creator,
      labelZh: `${pri.nameZh} · ${sub.nameZh}${creator ? ' · 署名：' + creator : ''}`,
      labelEn: `${pri.nameEn} · ${sub.nameEn}${creator ? ' · By ' + creator : ''}`
    };
  }
  for (let i = 0; i < MOTIF_TAXONOMY.length; i++) {
    const pri = MOTIF_TAXONOMY[i];
    for (let j = 0; j < pri.subcategories.length; j++) {
      const sub = pri.subcategories[j];
      if (sub.figureIds.indexOf(figId) >= 0) {
        const meta = FIGURE_META[figId];
        const isHeritage = meta && meta.category === 'heritage';
        const creator = isHeritage ? '海南黎族传统文献' : 'Li Brocade Studio';
        return {
          primaryId: pri.id,
          primaryZh: pri.nameZh,
          primaryEn: pri.nameEn,
          subId: sub.id,
          subZh: sub.nameZh,
          subEn: sub.nameEn,
          creator,
          labelZh: `${pri.nameZh} · ${sub.nameZh}`,
          labelEn: `${pri.nameEn} · ${sub.nameEn}`
        };
      }
    }
  }
  return {
    primaryId: 'innovative',
    primaryZh: '创新纹样',
    primaryEn: 'Innovative',
    subId: 'innovative_original',
    subZh: '自主创新纹样',
    subEn: 'Original Creations',
    creator: 'Li Brocade Studio',
    labelZh: '创新纹样 · 自主创新纹样',
    labelEn: 'Innovative · Original Creations'
  };
}

module.exports = {
  FIGURE_CATEGORIES,
  FIGURE_META,
  FIGURE_LIST,
  MOTIF_TAXONOMY,
  getTaxonomyFigures,
  getMotifTaxonomy,
  STAMP_LIBRARY,
  getFigure,
  getStampMotif,
  stampMotifOntoDoodleGrid,
  getMotifCulture,
  CENTRE_MODES,
  BANDS,
  BAND_ALIASES,
  STORIES,
  DOODLE_TEMPLATES,
  SAMPLE_TXT_CHART,
  BLESSINGS,
  SUBTITLE_PRESETS,
  parseAscii
};
