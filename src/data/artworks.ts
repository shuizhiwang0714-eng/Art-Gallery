export interface ArtworkItem {
  id: string;
  accessionNo: string;
  title: string;
  titleEn: string;
  artist: string;
  artistDates: string;
  year: string;
  medium: string;
  dimensions: string;
  collection: string;
  aspectRatio: number; // initial width / height before image metadata loads
  imageUrl: string;
  cropInset?: number;
  background: string;
  description: string;
  fallbackStyle: 'parasol' | 'cafe' | 'pearl' | 'dance' | 'wave' | 'court';
}

export const ARTWORKS: ArtworkItem[] = [
  {
    id: 'woman-with-parasol',
    accessionNo: 'ACC. 1875.01',
    title: '撑阳伞的女人',
    titleEn: 'Woman with a Parasol — Madame Monet and Her Son',
    artist: '克劳德·莫奈',
    artistDates: 'Claude Monet, 1840–1926',
    year: '1875 年',
    medium: '布面油画 · Oil on canvas',
    dimensions: '100 × 81 cm',
    collection: '华盛顿国家美术馆藏',
    aspectRatio: 0.81,
    imageUrl: '/assets/aistudio/1-_______70128e29.jpg',
    cropInset: 0,
    background:
      '1875年夏，莫奈携妻子卡米耶与长子让在巴黎近郊阿让特伊的野花山坡散步时写生创作此画。它标志着莫奈从静态构图转向捕捉户外瞬息流动的风与日光，于1876年第二次印象派画展亮相。',
    description:
      '低角度仰视将卡米耶亭亭玉立的身影推向舒朗的蔚蓝晴空与碎云之间，草坡阴影与白色长裙被阳光映染出微绿反光，轻灵飞舞的笔触凝固了盛夏微风吹拂面纱的瞬间诗意。',
    fallbackStyle: 'parasol',
  },
  {
    id: 'cafe-terrace-at-night',
    accessionNo: 'ACC. 1888.09',
    title: '星空下的咖啡馆',
    titleEn: 'Café Terrace at Night',
    artist: '文森特·梵高',
    artistDates: 'Vincent van Gogh, 1853–1890',
    year: '1888 年',
    medium: '布面油画 · Oil on canvas',
    dimensions: '80.7 × 65.3 cm',
    collection: '荷兰克勒勒-米勒博物馆藏',
    aspectRatio: 0.72,
    imageUrl: '/assets/aistudio/2-________17f009b4.jpg',
    cropInset: 0,
    background:
      '1888年9月中旬，梵高在法国南部阿尔勒的广场支起画架，首次在夜晚实景描绘星空。他在给妹妹的信中兴奋地写道：自己没有使用一滴黑色颜料，只凭深蓝、紫罗兰与炽热柠檬黄交织出灿烂夜景。',
    description:
      '露天咖啡座暖黄的煤气灯光沿鹅卵石街道倾泻而下，与深邃湛蓝天幕上闪烁的星辰形成强烈冷暖对比；建筑透视线向幽深暗巷延伸，洋溢着南法夏夜静谧而又跃动的生命气息。',
    fallbackStyle: 'cafe',
  },
  {
    id: 'girl-with-pearl-earring',
    accessionNo: 'ACC. 1665.11',
    title: '戴珍珠耳环的少女',
    titleEn: 'Girl with a Pearl Earring',
    artist: '约翰内斯·维米尔',
    artistDates: 'Johannes Vermeer, 1632–1675',
    year: '约 1665 年',
    medium: '布面油画 · Oil on canvas',
    dimensions: '44.5 × 39 cm',
    collection: '海牙莫瑞泰斯皇家美术馆藏',
    aspectRatio: 0.56,
    imageUrl: '/assets/aistudio/3-_________8091848e.jpg',
    cropInset: 0,
    background:
      '创作于荷兰黄金时代代尔夫特，本作并非传统委托肖像，而是一幅旨在捕捉神态与异域服饰光影的“头像研究（Tronie）”。维米尔不惜重金以天然青金石研磨群青颜料绘制头巾。',
    description:
      '少女在深邃暗褐背景前悄然回眸，微启的唇瓣与清澈眼波凝固在瞬息之间。群青与赭黄头巾衬托出柔和细腻的侧逆光肤色，左耳垂悬的硕大珍珠仅以两笔高光便焕发出温润光泽。',
    fallbackStyle: 'pearl',
  },
  {
    id: 'dance-at-bougival',
    accessionNo: 'ACC. 1883.04',
    title: '布吉瓦尔之舞',
    titleEn: 'Dance at Bougival',
    artist: '皮埃尔-奥古斯特·雷诺阿',
    artistDates: 'Pierre-Auguste Renoir, 1841–1919',
    year: '1883 年',
    medium: '布面油画 · Oil on canvas',
    dimensions: '181.9 × 98.1 cm',
    collection: '波士顿美术馆藏',
    aspectRatio: 0.54,
    imageUrl: '/assets/aistudio/4-_______2afd4d55.jpg',
    cropInset: 0,
    background:
      '1883年雷诺阿创作了著名的“舞蹈三部曲”（《城市之舞》《乡村之舞》《布吉瓦尔之舞》）。本作取材于塞纳河畔布吉瓦尔的露天舞会，以近乎真人等身的尺幅描绘周末林荫下翩翩起舞的恋人。',
    description:
      '画面前景中，戴明黄草帽的男子倾身拥着身着淡粉褶裙、头戴红帽的女子旋转起舞，裙摆随舞步扬起轻柔弧度；背景茶座谈笑的宾客与树影斑驳交织，洋溢着印象派温润欢愉的春日气息。',
    fallbackStyle: 'dance',
  },
  {
    id: 'great-wave-kanagawa',
    accessionNo: 'ACC. 1831.01',
    title: '神奈川冲浪里',
    titleEn: 'The Great Wave off Kanagawa',
    artist: '葛饰北斋',
    artistDates: 'Katsushika Hokusai, 1760–1849',
    year: '约 1831 年',
    medium: '木版浮世绘 · Polychrome woodblock print',
    dimensions: '25.7 × 37.9 cm',
    collection: '《富岳三十六景》首幅代表作',
    aspectRatio: 1.46,
    imageUrl: '/assets/aistudio/5-_______bc20681d.jpg',
    cropInset: 0,
    background:
      '葛饰北斋七十余岁时推出大型风景版画系列《富岳三十六景》，适逢舶来化学颜料“普鲁士蓝”传入日本江户，令他在深浅蓝调的明暗层次上实现了前所未有的视觉表现力。',
    description:
      '翻卷如利爪的巨浪以动态弧线压向画面左侧，三条木舟与桨手奋力穿行于浪谷之中；而远景雪顶富士山静默矗立于淡赭色天际之下，以自然之宏伟与人类之坚毅构成永恒对比。',
    fallbackStyle: 'wave',
  },
  {
    id: 'court-ladies-flowers',
    accessionNo: 'ACC. 0780.03',
    title: '簪花仕女图',
    titleEn: 'Court Ladies Adorning Their Hair with Flowers',
    artist: '周昉（传）',
    artistDates: 'Zhou Fang, Tang Dynasty, c. 730–800',
    year: '盛唐 · 公元 8 世纪',
    medium: '绢本设色 · Ink and color on silk',
    dimensions: '46 × 180 cm（全卷）',
    collection: '辽宁省博物馆藏',
    aspectRatio: 0.79,
    imageUrl: '/assets/aistudio/6-______ae921b3d.jpg',
    cropInset: 0,
    background:
      '周昉活跃于盛唐至中唐时期，以描绘宫廷贵族仕女闻名，世称“周家样”。画卷以游丝描与工笔重彩刻画春夏之交唐代贵妇庭院漫步、赏花戏犬的闲适生活场景，极具时代风韵。',
    description:
      '画面选取戏犬仕女一段：仕女高挽云髻，斜插硕大芍药花枝，身披朱红印花罗裙与轻薄透纱披帛，手持拂尘逗弄足边憨态可掬的拂菻小犬，设色富丽雅致，尽显大唐雍容气度。',
    fallbackStyle: 'court',
  },
];
