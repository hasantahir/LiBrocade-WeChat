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

const BANDS = [
  { id: 'crosses',      nameZh: '六边十字', nameEn: 'Hex Crosses' },
  { id: 'lattice',      nameZh: '菱格花带', nameEn: 'Lozenges' },
  { id: 'road',         nameZh: '吉祥回纹', nameEn: 'Key Fret' },
  { id: 'zigzag',       nameZh: '水波折线', nameEn: 'Water Wave' },
  { id: 'diamondchain', nameZh: '连珠菱链', nameEn: 'Bead Chain' },
  { id: 'mountain',     nameZh: '叠山倒影', nameEn: 'Mountains' },
  { id: 'chevrons',     nameZh: '三色折纹', nameEn: 'Chevrons' },
  { id: 'flowers',      nameZh: '珠间小花', nameEn: 'Flowers' }
];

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
    config: { palette: 'hainan_indigo', format: 'heritage_indigo', centreMode: 'figures', figure: 'deer', figureSequence: ['bird', 'deer', 'bird'], band: 'zigzag', seed: 15, symmetryLR: true, symmetryTB: false, lattice: 'pinzi', ikat: false, threadSize: 0.08 }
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
    badgeZh: '传统扎染',
    badgeEn: 'Warp Ikat',
    config: { palette: 'indigo', format: 'panel', centreMode: 'ikat', figure: 'frog', figureSequence: ['frog', 'frog', 'frog'], band: 'zigzag', seed: 5, symmetryLR: true, symmetryTB: true, lattice: 'pinzi', ikat: true, threadSize: 0.09 }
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

module.exports = {
  FIGURE_CATEGORIES,
  FIGURE_META,
  FIGURE_LIST,
  getFigure,
  CENTRE_MODES,
  BANDS,
  STORIES,
  DOODLE_TEMPLATES,
  SAMPLE_TXT_CHART,
  BLESSINGS,
  SUBTITLE_PRESETS,
  parseAscii
};
