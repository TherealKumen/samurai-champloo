const view = document.getElementById('view');
const menu = document.getElementById('menu');
const wall = document.getElementById('wall');
const fx = document.getElementById('fx');
const shuffleBtn = document.getElementById('shuffle');

// 线上媒体（OST）在独立域名上：提前建连 + 预解析 DNS。
// 国内到 CDN 的一个 TLS 握手约 2-3 个 RTT，提前做完，点第一首歌就不用再等。
// 注意不要加 crossorigin —— 媒体是 no-CORS 请求，加了反而会另建一条连接。
(() => {
  const base = (window.SITE_CONFIG && window.SITE_CONFIG.mediaBase) || '';
  if (!/^https?:\/\//i.test(base)) return;
  let origin;
  try { origin = new URL(base).origin; } catch { return; }
  for (const rel of ['preconnect', 'dns-prefetch']) {
    const link = document.createElement('link');
    link.rel = rel;
    link.href = origin;
    document.head.appendChild(link);
  }
})();

// 统一使用 wallpaper/opt/ 下压缩过的版本（1920px / q82，总计约 2.5MB，原图 11.5MB）。
// 同一壁纸被背景层和切片层共用，提前 new Image() 预热，避免切壁纸时首次解码卡顿。
const WALLS = [
  '【哲风壁纸】仁-小风-挨饿三人组.jpg',
  '76811040_p0_master1200.jpg',
  '41926679_p0_master1200.jpg',
  '121241516_p6_master1200.jpg',
  '121241516_p4_master1200.jpg',
  '121241516_p0_master1200.jpg',
  '118870644_p0_master1200.jpg',
  '武士插画清晰度增强版.jpg',
];

const WALL_DIR = 'wallpaper/opt/';
const wallUrl = name => `url("${encodeURI(WALL_DIR + name)}")`;

// 预解码：提前把图片塞进浏览器缓存，切换时直接命中已解码纹理
WALLS.forEach(name => {
  const img = new Image();
  img.decoding = 'async';
  img.src = encodeURI(WALL_DIR + name);
});

let wallIndex = Math.floor(Math.random() * WALLS.length);
wall.style.backgroundImage = wallUrl(WALLS[wallIndex]);

// 设定集压缩版在 "ART BOOK/opt/"（1280px / q85），原图保留在 "ART BOOK/"。
const ART_DIR = 'ART BOOK/opt/';
const ART_BOOK = Array.from({ length: 32 }, (_, i) => `${String(i + 1).padStart(2, '0')}.jpg`);

// 壁纸图库：wallpaper/gallery/（长边 1600px / q85），w/h 为原图分辨率，用于决定卡片尺寸。
const WALL_GALLERY_DIR = 'wallpaper/gallery/';
const WALL_GALLERY = [
  { src: '01.jpg', orig: '【哲风壁纸】仁-小风-挨饿三人组.jpg', w: 5472, h: 3072 },
  { src: '02.jpg', orig: '03843100c5ed1707fd4cc4bdd23d6f0f4571d3e8.jpg', w: 1024, h: 1366 },
  { src: '03.jpg', orig: '0cf0c7e12ebfe3349820570248d4617488378580.jpg', w: 690, h: 1227 },
  { src: '04.jpg', orig: '118870644_p0_master1200.jpg', w: 907, h: 1200 },
  { src: '05.jpg', orig: '121241516_p0_master1200.jpg', w: 1200, h: 886 },
  { src: '06.jpg', orig: '121241516_p4_master1200.jpg', w: 1200, h: 800 },
  { src: '07.jpg', orig: '121241516_p6_master1200.jpg', w: 1200, h: 851 },
  { src: '08.jpg', orig: '1fe83026aede41fe92015db7efea15c3c05d410e.jpg', w: 1680, h: 1050 },
  { src: '09.jpg', orig: '34c46c0361c06eedc9c6dc0d15694dc2bbad8d82.jpg', w: 540, h: 1140 },
  { src: '10.jpg', orig: '41926679_p0_master1200.jpg', w: 1200, h: 861 },
  { src: '11.jpg', orig: '52e3d859ba5b5f05d7cb1b99951895c42669a470.jpg', w: 700, h: 700 },
  { src: '12.jpg', orig: '53b303ba55ffe35539188bbb34a3115fd2f93652.jpg', w: 1920, h: 1200 },
  { src: '13.jpg', orig: '67e2995e39ace63a6afaf8e856a46f2f33c73416.jpg', w: 1280, h: 1024 },
  { src: '14.jpg', orig: '75117976_p0_master1200.jpg', w: 849, h: 1200 },
  { src: '15.jpg', orig: '76811040_p0_master1200.jpg', w: 1200, h: 775 },
  { src: '16.jpg', orig: '8343598c955549ca20dd15d51494afd901609119.jpg', w: 700, h: 653 },
  { src: '17.jpg', orig: '8702cf61207b6435b8dc771ddfafc45158e50b92.jpg', w: 1280, h: 1024 },
  { src: '18.jpg', orig: 'd1fd04494cc181f03e3f4ed46c9d90e718be5545.jpg', w: 1920, h: 1440 },
  { src: '19.jpg', orig: 'dcb4b34fe11012b0353b24d8f2d6d1372cdb3550.jpg', w: 500, h: 491 },
  { src: '20.jpg', orig: 'ea52e54214e306baf28ca22d0b1a732266f99cd9.jpg', w: 1152, h: 1000 },
  { src: '21.jpg', orig: 'eacfed02867d1fd5e275bbf037d6656ec6d4b248.jpg', w: 1920, h: 1200 },
  { src: '22.jpg', orig: '武士插画清晰度增强版.png', w: 2731, h: 1535 }
];
const WALL_TILT = [-9, 6, -5, 8, -7, 4, -10, 7, -4, 9, -6, 5];
const WALL_DROP = [0, 34, -10, 22, 46, 6, 28, -6, 40, 12, 52, 2];

// 按原图像素的几何平均边长映射卡片宽度：小图 190px，大图 490px
function wallTileWidth(w, h) {
  const t = (Math.log(Math.sqrt(w * h)) - Math.log(600)) / (Math.log(3200) - Math.log(600));
  return Math.round(190 + Math.min(1, Math.max(0, t)) * 300);
}

// ---------- 大图查看（壁纸 / 设定集共用） ----------
// 每个图集提供 { src, meta, dl? }，灯箱支持 ←/→ 翻页、Esc 关闭。
const wpLightbox = document.createElement('div');
wpLightbox.className = 'wp-lb';
wpLightbox.innerHTML = `
  <button class="wp-lb-nav prev" type="button" aria-label="上一张">‹</button>
  <figure class="wp-lb-frame">
    <img alt="">
    <figcaption class="wp-lb-bar">
      <span><b></b><em></em></span>
      <a class="wp-dl" href="#" download>DOWNLOAD ↓</a>
    </figcaption>
  </figure>
  <button class="wp-lb-nav next" type="button" aria-label="下一张">›</button>`;
document.body.appendChild(wpLightbox);

const LB_SETS = {
  wall: WALL_GALLERY.map(g => ({
    src: encodeURI(WALL_GALLERY_DIR + g.src),
    meta: `${g.w} × ${g.h}`,
    dl: g.orig
  })),
  art: ART_BOOK.map(f => ({ src: encodeURI(ART_DIR) + f, meta: 'ART BOOK' }))
};

let wpOpen = false;
let lbSet = 'wall';
let lbIndex = 0;

function openBox(set, i) {
  const list = LB_SETS[set];
  lbSet = set;
  lbIndex = (i + list.length) % list.length;
  const g = list[lbIndex];
  const frame = wpLightbox.querySelector('.wp-lb-frame');
  frame.classList.remove('flip');
  void frame.offsetWidth;
  if (wpOpen) frame.classList.add('flip');
  wpLightbox.querySelector('img').src = g.src;
  wpLightbox.querySelector('b').textContent = `${String(lbIndex + 1).padStart(2, '0')} / ${String(list.length).padStart(2, '0')}`;
  wpLightbox.querySelector('em').textContent = g.meta;
  const dl = wpLightbox.querySelector('.wp-dl');
  dl.hidden = !g.dl;
  if (g.dl) {
    dl.href = encodeURI('wallpaper/' + g.dl);
    dl.download = g.dl;
  }
  wpLightbox.classList.add('open');
  wpOpen = true;
}

function closeWall() {
  wpLightbox.classList.remove('open');
  wpOpen = false;
}

wpLightbox.addEventListener('click', e => {
  if (e.target.closest('.wp-dl')) return;
  const nav = e.target.closest('.wp-lb-nav');
  if (nav) {
    openBox(lbSet, lbIndex + (nav.classList.contains('next') ? 1 : -1));
    playTick();
    return;
  }
  closeWall();
});

view.addEventListener('click', e => {
  const tile = e.target.closest('[data-box]');
  if (tile) {
    openBox(tile.dataset.box, Number(tile.dataset.i));
    playWhoosh();
  }
});

// 剧情图压缩版在 "story/opt/"（1280px / q85），原图保留在 "story/"。剧情内容参考公开资料整理。
const STORY_DIR = 'story/opt/';
const STORY_INTRO = [
  '茶馆女招待风（Fuu）被一群武士纠缠，浪人幻与仁先后出手相助。为了找到传说中“闻起来有向日葵味道的武士”，风以此为条件，强行把两人拉上了旅途。',
  '无幻是来自琉球的街头浪人，仁是道场出身却被追杀的剑士。三个身无分文的流浪者一路为生计奔波，在江户风的虚构世界里穿行，把彼此的分歧磨成了默契。',
  '故事的主线在第 24 话后才逐渐浮现：他们要找的“向日葵武士”，正是风的父亲霞三造。'
];
const STORY_CHAPTERS = [
  {
    no: '01',
    title: '初遇',
    sub: '茶馆 · 刀 · 向日葵',
    img: '01.jpg',
    lines: [
      '一次纠纷把三人凑到了一起，没有人愿意同行，却也没有人真正离开。',
      '风的执念、无幻的散漫与仁的克制，在这一段开始碰撞。'
    ]
  },
  {
    no: '02',
    title: '离别',
    sub: '伊吹岛 · 决斗 · 各自的路',
    img: '02.jpg',
    lines: [
      '风终于找到了父亲，却只能在他临终前见上一面，寻仇的念头也随之落空。',
      '刺客出手，仁将其击退；无幻与仁的决斗中双刀碎裂，两人最终都没有取走对方的性命。',
      '旅途结束，三人没有回头，各自走向新的路，却都带着笑。'
    ]
  }
];

// ---------- ANIMATION : B 站合集嵌入 ----------
const ANIME_BVID = 'BV16S3KzYEAi';
const ANIME_EPISODES = [
  '疾风怒涛', '百鬼夜行', '以心传心 其之壹', '以心传心 其之贰', '马耳东风',
  '赤毛异人', '四面楚歌', '唯我独尊', '魑魅魍魉', '以毒制毒',
  '堕落天使', '温故知新', '暗夜行路 其之壹', '暗夜行路 其之贰', '彻头彻尾',
  '醉生梦死 一场梦', '醉生梦死 二场梦', '文武两道', '因果报应', '悲歌慷慨 其之壹',
  '悲歌慷慨 其之贰', '怒发冲天', '一球入魂', '生死流转 其之壹', '生死流转 其之贰',
  '生死流转 其之叁'
];
const animeSrc = page => `https://player.bilibili.com/player.html?bvid=${ANIME_BVID}&page=${page}&high_quality=1&danmaku=0`;
const animeUrl = page => `https://www.bilibili.com/video/${ANIME_BVID}/?p=${page}`;

// ---------- CHARACTER ----------
// 立绘压缩版在 character/opt/，原图在 character/。资料参考海报与公开资料整理。
const CHAR_DIR = 'character/opt/';
const CHARACTERS = [
  {
    no: '01',
    name: '风',
    kanji: '風',
    romaji: 'FUU',
    role: '茶馆女招待 · 寻找向日葵之武士',
    img: 'fuu.webp',
    meta: [['年龄', '15 岁'], ['出身', '武士家'], ['宠物', '飞鼠 Momo'], ['日配', '川澄绫子'], ['英配', 'Kari Wahlgren']],
    lines: [
      '多愁善感、心思细腻，武士家出身的 15 岁少女。',
      '带有一把粉色烤漆的武士刀，刀柄上有骰子及骷髅头的挂饰，对风来说意义重大。',
      '栖身的小茶馆在一次打架斗殴中被毁，于是决定出发去寻找有向日葵味道的武士。'
    ],
    extra: '她把无幻与仁拉进了自己的旅程，是三人组的起点。'
  },
  {
    no: '02',
    name: '仁',
    kanji: '仁',
    romaji: 'JIN',
    role: '浪人 · 道场剑士',
    img: 'jin.jpg',
    meta: [['年龄', '推定 20 岁'], ['出身', '剑术道场'], ['武器', '双刀 · 只用一把'], ['日配', '佐藤银平'], ['英配', 'Kirk Thornton']],
    lines: [
      '个性冷静、不多话，道场出身的武士，重视武士精神。',
      '脸上戴有一副眼镜，身上配有视如己出的两把武士刀，但在战斗中只使用一把武士刀。',
      '因道场场主之死而被追杀，但其中却藏有隐情，毫无烧菜做饭的才能，却是个少妇杀手。'
    ],
    extra: '与无幻互为宿敌式的对手：两人都只想与值得一战的强者交手，旅途中各自成长。'
  },
  {
    no: '03',
    name: '无幻',
    kanji: '無幻',
    romaji: 'MUGEN',
    role: '琉球浪人 · 街头剑客',
    img: 'mugen.jpg',
    meta: [['年龄', '推定 20 岁'], ['出身', '琉球'], ['武器', '造型特殊的武士刀'], ['日配', '中井和哉'], ['英配', 'Steve Blum']],
    lines: [
      '琉球出身的武士，性格阳刚、好女色（多次被骗）。有一个喜欢他的非常漂亮的女捕快。',
      '很重视伙伴，和仁是死对头。',
      '有一把造型特殊的武士刀作为武器，脚穿木屐，偶尔在战斗中也会派上用场。'
    ],
    extra: '战斗动作融入了街舞 B-boy 的元素，配合打碟般的节奏感，是本作「嘻哈」气质的来源之一。'
  }
];
let charIndex = 0;

// 首页底部滚动字带：嘻哈唱片贴纸式的斜带，文字复制两份做无缝循环
const MARQUEE = ['SAMURAI CHAMPLOO', '混沌武士', 'FUU', 'JIN', 'MUGEN', 'NUJABES', 'FAT JON', 'FORCE OF NATURE', 'TSUTCHIE', '向日葵の侍', 'HIP HOP × EDO']
  .map(w => `<span>${w}</span><b>✕</b>`).join('');

CHARACTERS.forEach(c => {
  const img = new Image();
  img.src = CHAR_DIR + encodeURI(c.img);
});

function charStage(i) {
  const c = CHARACTERS[i];
  return `
    <figure class="ch-portrait">
      <img src="${CHAR_DIR}${encodeURI(c.img)}" alt="${esc(c.name)} ${c.romaji}" decoding="async">
    </figure>
    <div class="ch-info">
      <div class="ch-kanji no-split" aria-hidden="true">${c.kanji}</div>
      <div class="ch-kicker">${c.no} / ${String(CHARACTERS.length).padStart(2, '0')} · ${esc(c.role)}</div>
      <h2 class="ch-name">${esc(c.name)}</h2>
      <div class="ch-romaji outline">${c.romaji}</div>
      <dl class="ch-meta">
        ${c.meta.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}
      </dl>
      <ul class="ch-notes">
        ${c.lines.map((l, j) => `<li><b>${String(j + 1).padStart(2, '0')}</b><span>${esc(l)}</span></li>`).join('')}
      </ul>
      <p class="ch-extra"><b>补充</b>${esc(c.extra)}</p>
    </div>`;
}

function playCut(bg) {
  fx.innerHTML = '';

  const cut = document.createElement('div');
  cut.className = 'cut';
  const thin = document.createElement('div');
  thin.className = 'cut thin';
  fx.append(cut, thin);

  const N = 8;
  for (let i = 0; i < N; i++) {
    const slice = document.createElement('div');
    slice.className = i % 2 ? 'slice down' : 'slice';
    slice.style.left = `${(i * 100) / N}%`;
    slice.style.width = `${100 / N}%`;
    slice.style.animationDelay = `${0.15 + i * 0.06}s`;

    const img = document.createElement('div');
    img.className = 'img';
    img.style.left = `${-i * 100}%`;
    img.style.backgroundImage = bg;
    slice.appendChild(img);
    fx.appendChild(slice);
  }

  const pop = document.createElement('div');
  pop.className = 'pop';
  pop.textContent = ['BREAK', 'CHAMP', 'FLOW', 'SLASH'][Math.floor(Math.random() * 4)];
  fx.appendChild(pop);
}

shuffleBtn.addEventListener('click', () => {
  let next;
  do {
    next = Math.floor(Math.random() * WALLS.length);
  } while (WALLS.length > 1 && next === wallIndex);
  wallIndex = next;

  const bg = wallUrl(WALLS[wallIndex]);
  shuffleBtn.classList.remove('kick');
  void shuffleBtn.offsetWidth;
  shuffleBtn.classList.add('kick');

  playShing();
  brakeMusic();
  playCut(bg);

  setTimeout(() => {
    wall.style.backgroundImage = bg;
    fx.innerHTML = '';
    wall.classList.remove('hit');
    void wall.offsetWidth;
    wall.classList.add('hit');
  }, 1000);
});

const pages = {
  home: {
    label: 'HOME',
    render: () => `
      <section class="v-home" id="home">
        <div class="panel top"></div>
        <div class="panel bot"></div>
        <i class="hb" style="--y:30%;--i:0"></i>
        <i class="hb" style="--y:52%;--i:1"></i>
        <i class="hb" style="--y:70%;--i:2"></i>
        <div class="vert">SAMURAI CHAMPLOO</div>
        <div class="hm-kanji" aria-hidden="true">混沌武士</div>
        <div class="ticks"><span></span><span></span><span></span></div>
        <div class="title">
          <div class="hm-tag">EST. 2004 · MANGLOBE × NUJABES</div>
          <div class="big">SAMU<br><span class="outline">RAI</span><i class="hm-seal" aria-hidden="true">侍</i></div>
          <p class="hm-line">你也在寻找一个散发着向日葵气息的武士吗</p>
        </div>
        <div class="marquee no-split" aria-hidden="true">
          <div class="marquee-band"><div class="marquee-track">${MARQUEE}${MARQUEE}</div></div>
        </div>
      </section>`,
    init: () => {
      requestAnimationFrame(() => document.getElementById('home').classList.add('open'));
    }
  },

  character: {
    label: 'CHARACTER',
    render: () => {
      charIndex = 0;
      return `
      <section class="v-character">
        <header class="ch-head">
          <h1 class="big">CHAR<span class="outline">ACTER</span></h1>
          <span class="ch-label">主要人物 · ${String(CHARACTERS.length).padStart(2, '0')} 人</span>
        </header>
        <div class="ch-body">
          <nav class="ch-rail">
            ${CHARACTERS.map((c, i) => `<button class="ch-tab${i === charIndex ? ' on' : ''}" type="button" data-char="${i}"><b>${c.no}</b><span>${esc(c.name)}</span><em>${c.romaji}</em></button>`).join('')}
          </nav>
          <div class="ch-stage" id="ch-stage">${charStage(charIndex)}</div>
        </div>
      </section>`;
    }
  },

  story: {
    label: 'STORY',
    render: () => `
      <section class="v-story">
        <header class="st-head">
          <h1 class="big">STO<span class="outline">RY</span></h1>
          <span class="st-label">剧情总介绍</span>
        </header>
        <div class="st-intro">
          ${STORY_INTRO.map(p => `<p>${esc(p)}</p>`).join('')}
        </div>
        ${STORY_CHAPTERS.map((c, i) => `
          <div class="st-row reveal${i % 2 ? ' rev' : ''}">
            <figure class="st-shot"><img src="${encodeURI(STORY_DIR)}${c.img}" alt="${esc(c.title)}" decoding="async"></figure>
            <div class="st-body">
              <div class="n">${c.no}</div>
              <h3>${esc(c.title)}</h3>
              <p class="st-sub">${esc(c.sub)}</p>
              <p class="txt">${c.lines.map(esc).join('<br>')}</p>
            </div>
          </div>`).join('')}
      </section>`,
    init: watchReveal
  },

  artbook: {
    label: 'ART BOOK',
    render: () => `
      <section class="v-artbook-page">
        <header class="ab-head">
          <h1 class="big">ART<span class="outline">BOOK</span></h1>
          <span class="ab-tag">设定集 · ${ART_BOOK.length} 张 · 点击放大</span>
        </header>
        <div class="v-artbook">
          ${ART_BOOK.map((f, i) => `<div class="ph reveal" data-box="art" data-i="${i}"><img src="${encodeURI(ART_DIR)}${f}" alt="ART BOOK ${String(i + 1).padStart(2, '0')}" loading="lazy" decoding="async"><b class="ph-no">${String(i + 1).padStart(2, '0')}</b></div>`).join('')}
          <div class="note">设定集原画，共 ${ART_BOOK.length} 张。<br>← → 键可在大图中翻页。</div>
        </div>
      </section>`,
    init: watchReveal
  },

  animation: {
    label: 'ANIMATION',
    render: () => `
      <section class="v-animation">
        <header class="an-head">
          <h1>ANI<span class="outline">MATION</span></h1>
          <span class="an-tag">全 ${ANIME_EPISODES.length} 集 · 4K · 中文字幕</span>
        </header>
        <div class="an-stage">
          <div class="an-screen">
            <iframe id="an-player" src="${animeSrc(1)}" sandbox="allow-scripts allow-same-origin allow-forms" allowfullscreen="allowfullscreen" scrolling="no" frameborder="0" framespacing="0"></iframe>
          </div>
          <aside class="an-now">
            <div class="an-kicker">NOW PLAYING</div>
            <div class="an-title" id="an-title">${String(1).padStart(2, '0')} · ${esc(ANIME_EPISODES[0])}</div>
            <a class="an-out" id="an-out" href="${animeUrl(1)}" target="_blank" rel="noopener noreferrer">前往 B 站观看 ↗</a>
          </aside>
        </div>
        <ol class="an-grid">
          ${ANIME_EPISODES.map((t, i) => `
            <li><button class="an-ep${i === 0 ? ' on' : ''}" type="button" data-ep="${i + 1}"><b>${String(i + 1).padStart(2, '0')}</b><span>${esc(t)}</span></button></li>`).join('')}
        </ol>
      </section>`
  },
  soundtrack: {
    label: 'SOUNDTRACK',
    render: soundHTML,
    init: initSound
  },

  wallpaper: {
    label: 'WALLPAPER',
    render: () => `
      <section class="v-wallpaper">
        <header class="wp-head">
          <h1>WALL<span class="outline">PAPER</span></h1>
          <span class="wp-tag">壁纸 · ${WALL_GALLERY.length} 张</span>
        </header>
        <div class="wp-pile">
          ${WALL_GALLERY.map((g, i) => `
            <figure class="wp-tile" data-box="wall" data-i="${i}" style="--w:${wallTileWidth(g.w, g.h)}px;--r:${WALL_TILT[i % WALL_TILT.length]}deg;--y:${WALL_DROP[i % WALL_DROP.length]}px;aspect-ratio:${g.w} / ${g.h}">
              <img src="${encodeURI(WALL_GALLERY_DIR + g.src)}" alt="壁纸 ${String(i + 1).padStart(2, '0')}" loading="lazy" decoding="async">
              <figcaption><b>${String(i + 1).padStart(2, '0')}</b><span>${g.w} × ${g.h}</span></figcaption>
            </figure>`).join('')}
        </div>
      </section>`
  },

};

let busy = false;

// 滚动入场：元素进入视口时加 .seen，配合 CSS 的 clip-path 斜切揭开
let revealObs = null;

function watchReveal() {
  if (revealObs) revealObs.disconnect();
  revealObs = new IntersectionObserver(entries => {
    entries.forEach(en => {
      if (!en.isIntersecting) return;
      en.target.classList.add('seen');
      revealObs.unobserve(en.target);
    });
  }, { rootMargin: '0px 0px -8% 0px' });
  view.querySelectorAll('.reveal').forEach(el => revealObs.observe(el));
}

// ost-data.js 里的路径是本地开发用的相对路径，前缀统一是这个。
const MEDIA_SRC_PREFIX = 'samurai_champloo_ost/output/';

// 解析媒体地址：本地直接把相对路径编码后返回；线上换成 CDN 地址。
// 只对「相对路径」部分做 encodeURI，不对 mediaBase 本身编码，避免域名里
// 已有的 %XX 被二次编码成 %25XX。
function mediaUrl(p) {
  const base = (window.SITE_CONFIG && window.SITE_CONFIG.mediaBase) || '';
  const rel = (base && p.indexOf(MEDIA_SRC_PREFIX) === 0) ? p.slice(MEDIA_SRC_PREFIX.length) : p;
  return base + encodeURI(rel).replace(/#/g, '%23');
}

const TRACKS = OST.flatMap(a => a.tracks.map(t => ({
  no: t.no,
  title: t.title,
  album: a.album,
  cover: mediaUrl(a.cover),
  src: mediaUrl(t.file)
}))).map((t, i) => ({ ...t, no: i + 1 }));

const audio = new Audio();
audio.preservesPitch = false;
let cur = 0;
let shownAlbum = TRACKS[0].album;
let swapId = 0;

const q = sel => document.querySelector(sel);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
// 进度条元素引用缓存：timeupdate 每秒触发 4~10 次，避免每次重复查询 DOM
let elFill = null;
let elTime = null;

function cacheProgressEls() {
  elFill = q('#np-fill');
  elTime = q('#np-time');
}
const albumLabel = a => a.charAt(0).toUpperCase() + a.slice(1);
const coverOf = album => TRACKS.find(t => t.album === album).cover;
const fmt = s => {
  if (!isFinite(s)) return '00:00';
  const m = Math.floor(s / 60);
  const r = Math.floor(s % 60);
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
};

function soundHTML() {
  const items = TRACKS.map((t, i) => `
    <li class="sd-item" data-i="${i}" data-title="${esc(t.title.toLowerCase())}">
      <b>${String(t.no).padStart(2, '0')}</b>
      <span class="sd-name">${esc(t.title)}</span>
      <em>${albumLabel(t.album)}</em>
    </li>`).join('');

  return `
    <section class="v-sound">
      <aside class="sd-side">
        <div class="sd-head">
          <input class="sd-search" type="search" placeholder="搜索曲目名称" autocomplete="off">
          <div class="sd-count">共 ${TRACKS.length} 首 · ${new Set(TRACKS.map(t => t.album)).size} 张专辑</div>
        </div>
        <ul class="sd-list">${items}</ul>
      </aside>
      <div class="sd-stage">
        <div class="cd-stage" id="cd-stage">
          <div class="cd" id="cd"><div class="cd-label" id="cd-label"></div></div>
        </div>
        <div class="sd-np">
          <div class="sd-kicker" id="np-album"></div>
          <div class="sd-title" id="np-title"></div>
          <div class="sd-ctrl">
            <button class="sd-btn" data-act="prev">«</button>
            <button class="sd-btn big" data-act="toggle" id="np-toggle">▶</button>
            <button class="sd-btn" data-act="next">»</button>
          </div>
          <div class="sd-bar" id="np-bar"><i id="np-fill"></i></div>
          <div class="sd-foot">
            <div class="sd-time" id="np-time">00:00 / 00:00</div>
            ${volHTML()}
          </div>
        </div>
      </div>
    </section>`;
}

function setLabel(album) {
  const el = q('#cd-label');
  if (el) el.style.backgroundImage = `url("${coverOf(album)}")`;
}

function restartSpin() {
  const cd = q('#cd');
  if (!cd) return;
  cd.style.animation = 'none';
  void cd.offsetWidth;
  cd.style.animation = '';
  cd.style.animationDelay = '';
  cd.classList.toggle('playing', !audio.paused);
}

function syncUI() {
  const t = TRACKS[cur];
  const set = (id, v) => {
    const el = q(`#${id}`);
    if (el) el.textContent = v;
  };
  set('np-title', t.title);
  set('np-album', `${albumLabel(t.album)} · ${String(t.no).padStart(2, '0')}`);
  set('np-toggle', audio.paused ? '▶' : '❚❚');

  const cd = q('#cd');
  if (cd) cd.classList.toggle('playing', !audio.paused);

  document.querySelectorAll('.sd-item').forEach(li => {
    const on = Number(li.dataset.i) === cur;
    li.classList.toggle('on', on);
    li.classList.toggle('live', on && !audio.paused);
  });
  updateMini();
}

function playAt(i) {
  if (i < 0 || i >= TRACKS.length) return;
  const t = TRACKS[i];
  const id = ++swapId;
  cur = i;
  audio.src = t.src;
  audio.play().catch(reportError);

  if (t.album === shownAlbum) {
    restartSpin();
    syncUI();
    return;
  }

  shownAlbum = t.album;
  const stage = q('#cd-stage');
  if (!stage) {
    setLabel(t.album);
    syncUI();
    return;
  }

  stage.classList.remove('in');
  void stage.offsetWidth;
  stage.classList.add('out');
  setTimeout(() => {
    if (id !== swapId) return;
    setLabel(t.album);
    stage.classList.remove('out');
    void stage.offsetWidth;
    stage.classList.add('in');
    restartSpin();
  }, 380);
  syncUI();
}

function reportError(err) {
  const el = q('#np-album');
  if (el) el.textContent = `无法播放 · ${err && err.name ? err.name : err && err.code ? 'code ' + err.code : String(err)}`;
}

function togglePlay() {
  if (!audio.src) return playAt(cur);
  if (audio.paused) audio.play().catch(reportError);
  else audio.pause();
}

function initSound() {
  setLabel(shownAlbum);
  const stage = q('#cd-stage');
  if (stage) stage.classList.add('in');
  syncUI();
  syncVol();
  cacheProgressEls();
  const on = q('.sd-item.on');
  if (on) on.scrollIntoView({ block: 'center' });
}

audio.addEventListener('play', syncUI);
audio.addEventListener('play', wakeMini);
audio.addEventListener('pause', syncUI);
audio.addEventListener('ended', () => playAt(cur + 1));
audio.addEventListener('error', () => reportError(audio.error));
audio.addEventListener('timeupdate', () => {
  updateMini();
  if (elFill && audio.duration) elFill.style.width = `${(audio.currentTime / audio.duration) * 100}%`;
  if (elTime) elTime.textContent = `${fmt(audio.currentTime)} / ${fmt(audio.duration)}`;
});

// ---------- 音量（SOUNDTRACK 与迷你播放器共用，状态记在 localStorage） ----------
let savedVol = 1;
try {
  const v = parseFloat(localStorage.getItem('champloo-vol'));
  if (isFinite(v)) savedVol = Math.min(1, Math.max(0, v));
} catch (e) {}
audio.volume = savedVol;

function volHTML() {
  return `
    <div class="vol">
      <button class="vol-btn" type="button" aria-expanded="false" title="音量">VOL</button>
      <div class="vol-pop">
        <input class="vol-range" type="range" min="0" max="100" step="1" aria-label="音量">
        <output class="vol-val"></output>
      </div>
    </div>`;
}

function syncVol() {
  const pct = Math.round(audio.volume * 100);
  document.querySelectorAll('.vol').forEach(v => {
    const r = v.querySelector('.vol-range');
    r.value = pct;
    r.style.setProperty('--p', `${pct}%`);
    v.querySelector('.vol-val').textContent = pct;
  });
}

function closeVol() {
  document.querySelectorAll('.vol.open').forEach(v => {
    v.classList.remove('open');
    v.querySelector('.vol-btn').setAttribute('aria-expanded', 'false');
  });
}

document.addEventListener('click', e => {
  const btn = e.target.closest('.vol-btn');
  if (!btn) return;
  const vol = btn.closest('.vol');
  const open = !vol.classList.contains('open');
  closeVol();
  vol.classList.toggle('open', open);
  btn.setAttribute('aria-expanded', String(open));
});

document.addEventListener('pointerdown', e => {
  if (!e.target.closest('.vol')) closeVol();
});

document.addEventListener('input', e => {
  if (!e.target.matches('.vol-range')) return;
  audio.volume = e.target.value / 100;
  try {
    localStorage.setItem('champloo-vol', String(audio.volume));
  } catch (err) {}
  syncVol();
});

const mini = document.createElement('div');
mini.id = 'mini';
mini.className = 'mini off out';
mini.innerHTML = `
  <button class="mini-tab" type="button" aria-label="展开播放器"></button>
  <div class="mini-body">
    <div class="mini-title"></div>
    <div class="mini-row">
      <button class="mini-btn mini-toggle" type="button">▶</button>
      <button class="mini-btn mini-next" type="button">»</button>
      <div class="mini-bar"><i></i></div>
    </div>
    ${volHTML()}
  </div>`;
document.body.appendChild(mini);
syncVol();

const mTitle = mini.querySelector('.mini-title');
const mToggle = mini.querySelector('.mini-toggle');
const mNext = mini.querySelector('.mini-next');
const mBar = mini.querySelector('.mini-bar');
const mFill = mini.querySelector('.mini-bar i');
let miniTimer = 0;
let miniSeeking = false;
let seekRatio = null;

function wakeMini() {
  mini.classList.remove('out');
  clearTimeout(miniTimer);
  miniTimer = setTimeout(() => {
    if (!mini.matches(':hover') && !miniSeeking) mini.classList.add('out');
  }, 2500);
}

function updateMini() {
  mini.classList.toggle('off', !audio.src || document.body.classList.contains('sound-mode'));
  const t = TRACKS[cur];
  mTitle.textContent = `${t.title} · ${albumLabel(t.album)}`;
  mToggle.textContent = audio.paused ? '▶' : '❚❚';
  mini.classList.toggle('mini-playing', !audio.paused);
  if (!miniSeeking) mFill.style.width = audio.duration ? `${(audio.currentTime / audio.duration) * 100}%` : '0%';
}

const seekTo = e => {
  const r = mBar.getBoundingClientRect();
  seekRatio = Math.min(1, Math.max(0, (e.clientX - r.left) / r.width));
  mFill.style.width = `${seekRatio * 100}%`;
};

mBar.addEventListener('pointerdown', e => {
  miniSeeking = true;
  mBar.setPointerCapture(e.pointerId);
  seekTo(e);
});

mBar.addEventListener('pointermove', e => {
  if (miniSeeking) seekTo(e);
});

const endSeek = () => {
  if (!miniSeeking) return;
  miniSeeking = false;
  if (seekRatio !== null && isFinite(audio.duration)) audio.currentTime = seekRatio * audio.duration;
  seekRatio = null;
  wakeMini();
};

mBar.addEventListener('pointerup', endSeek);
mBar.addEventListener('pointercancel', endSeek);
mini.querySelector('.mini-tab').addEventListener('click', wakeMini);
mini.addEventListener('mouseenter', wakeMini);
mini.addEventListener('mouseleave', wakeMini);
mToggle.addEventListener('click', () => {
  togglePlay();
  wakeMini();
});
mNext.addEventListener('click', () => {
  playAt(cur + 1);
  wakeMini();
});

view.addEventListener('click', e => {
  const item = e.target.closest('.sd-item');
  if (item) {
    playAt(Number(item.dataset.i));
    return;
  }

  const btn = e.target.closest('.sd-btn');
  if (btn) {
    const act = btn.dataset.act;
    if (act === 'prev') playAt(cur - 1);
    if (act === 'next') playAt(cur + 1);
    if (act === 'toggle') togglePlay();
    return;
  }

  const bar = e.target.closest('#np-bar');
  if (bar && isFinite(audio.duration)) {
    const r = bar.getBoundingClientRect();
    audio.currentTime = ((e.clientX - r.left) / r.width) * audio.duration;
  }
});

view.addEventListener('input', e => {
  if (!e.target.matches('.sd-search')) return;
  const key = e.target.value.trim().toLowerCase();
  const items = document.querySelectorAll('.sd-item');
  // 批量读写：先算好结果，再统一应用，避免逐项触发样式失效
  requestAnimationFrame(() => {
    items.forEach(li => {
      li.hidden = !!key && !li.dataset.title.includes(key);
    });
  });
});

let starsRaf = 0;
let starsFit = null;

function startStars() {
  if (q('#stars')) return;
  const c = document.createElement('canvas');
  c.id = 'stars';
  document.body.prepend(c);
  const g = c.getContext('2d');
  let stars = [];
  starsFit = () => {
    c.width = innerWidth;
    c.height = innerHeight;
    stars = Array.from({ length: 160 }, () => ({
      x: Math.random() * c.width,
      y: Math.random() * c.height,
      r: Math.random() * 1.5 + 0.4,
      p: Math.random() * Math.PI * 2,
      s: 0.02 + Math.random() * 0.06
    }));
  };
  starsFit();
  window.addEventListener('resize', starsFit);
  const frame = () => {
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = '#fff';
    for (const s of stars) {
      s.p += s.s;
      g.globalAlpha = 0.2 + 0.8 * Math.abs(Math.sin(s.p));
      g.beginPath();
      g.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      g.fill();
    }
    starsRaf = requestAnimationFrame(frame);
  };
  frame();
}

function stopStars() {
  cancelAnimationFrame(starsRaf);
  if (starsFit) window.removeEventListener('resize', starsFit);
  starsFit = null;
  const c = q('#stars');
  if (c) c.remove();
}

let scratch = null;
let noiseBuf = null;

function noiseBuffer() {
  if (noiseBuf) return noiseBuf;
  noiseBuf = actx.createBuffer(1, actx.sampleRate * 2, actx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}

function startNoise() {
  ensureCtx();
  const noise = actx.createBufferSource();
  noise.buffer = noiseBuffer();
  noise.loop = true;
  const ng = actx.createGain();
  ng.gain.value = 0;
  const bp = actx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 0.9;
  bp.frequency.value = 1200;
  noise.connect(ng).connect(bp).connect(sfxBus);
  noise.start();
  return { noise, ng, bp };
}

function angleOf(el) {
  const m = getComputedStyle(el).transform;
  if (!m || m === 'none') return 0;
  const v = m.match(/matrix\(([^)]+)\)/)[1].split(',').map(Number);
  return Math.atan2(v[1], v[0]) * 180 / Math.PI;
}

function scratchTick(now) {
  if (!scratch) return;
  const s = scratch;
  const dt = Math.min(0.05, Math.max(0, (now - s.last) / 1000));
  s.last = now;
  s.offset *= 0.85;
  const target = Math.max(-4, Math.min(4, 1 + s.offset));
  s.rate += (target - s.rate) * 0.35;
  if (audio.readyState > 0) {
    if (s.rate >= 0) {
      audio.playbackRate = Math.max(0.02, s.rate);
    } else {
      audio.playbackRate = 0.02;
      audio.currentTime = Math.max(0, audio.currentTime + s.rate * dt);
    }
  }
  const t = actx.currentTime;
  const amt = Math.min(1, Math.abs(s.rate - 1) + Math.abs(s.offset) * 0.3);
  s.ng.gain.setTargetAtTime(Math.min(0.4, amt * 0.4), t, 0.02);
  s.bp.frequency.setTargetAtTime(1200 + amt * 2000, t, 0.02);
  requestAnimationFrame(scratchTick);
}

function switchChar(i) {
  const stage = document.getElementById('ch-stage');
  if (!stage) return;
  i = (i + CHARACTERS.length) % CHARACTERS.length;
  if (i === charIndex) return;
  charIndex = i;
  view.querySelectorAll('.ch-tab').forEach((t, j) => t.classList.toggle('on', j === i));
  stage.innerHTML = charStage(i);
  playShing();
  wall.classList.remove('hit');
  void wall.offsetWidth;
  wall.classList.add('hit');
}

view.addEventListener('click', e => {
  const tab = e.target.closest('.ch-tab');
  if (tab) switchChar(Number(tab.dataset.char));
});

view.addEventListener('click', e => {
  const ep = e.target.closest('.an-ep');
  if (!ep) return;
  const page = Number(ep.dataset.ep);
  const player = document.getElementById('an-player');
  if (!player) return;
  player.src = animeSrc(page);
  document.getElementById('an-out').href = animeUrl(page);
  view.querySelectorAll('.an-ep').forEach(b => b.classList.toggle('on', b === ep));
  document.getElementById('an-title').textContent = `${String(page).padStart(2, '0')} · ${ANIME_EPISODES[page - 1]}`;
  playWhoosh();
});

view.addEventListener('pointerdown', e => {
  const cd = e.target.closest('#cd');
  if (!cd || e.button > 0) return;
  e.preventDefault();
  const angle = angleOf(cd);
  cd.style.animation = 'none';
  cd.style.transform = `rotate(${angle}deg)`;
  cd.classList.add('scratching');
  cd.setPointerCapture(e.pointerId);
  const now = performance.now();
  scratch = { id: e.pointerId, x: e.clientX, offset: 0, rate: 1, angle, last: now, startT: now, moved: 0, ...startNoise() };
  requestAnimationFrame(scratchTick);
});

view.addEventListener('pointermove', e => {
  if (!scratch || e.pointerId !== scratch.id) return;
  const dx = e.clientX - scratch.x;
  scratch.x = e.clientX;
  scratch.offset = dx * 0.025;
  scratch.moved += Math.abs(dx);
  scratch.angle += dx * 1;
  const cd = q('#cd');
  if (cd) cd.style.transform = `rotate(${scratch.angle}deg)`;
});

function endScratch(e) {
  if (!scratch || e.pointerId !== scratch.id) return;
  const s = scratch;
  scratch = null;
  const t = actx.currentTime;
  s.ng.gain.setTargetAtTime(0, t, 0.03);
  s.noise.stop(t + 0.2);
  audio.playbackRate = 1;
  const cd = q('#cd');
  if (cd) {
    cd.classList.remove('scratching');
    const frac = (((s.angle % 360) + 360) % 360) / 360;
    cd.style.animation = '';
    cd.style.transform = '';
    cd.style.animationDelay = `${-(frac * 7)}s`;
  }
  if (performance.now() - s.startT < 300 && s.moved < 6) togglePlay();
}

view.addEventListener('pointerup', endScratch);
view.addEventListener('pointercancel', endScratch);

const KEYS = Object.keys(pages);
let current = null;
let pending = null;

function render(key) {
  const page = pages[key];
  current = key;
  view.innerHTML = page.render();
  view.classList.toggle('sound-view', key === 'soundtrack');
  const wasSound = document.body.classList.contains('sound-mode');
  const isSound = key === 'soundtrack';
  document.body.classList.toggle('sound-mode', isSound);
  if (wasSound !== isSound) {
    wall.classList.remove('zoom-in', 'zoom-out');
    void wall.offsetWidth;
    wall.classList.add(isSound ? 'zoom-in' : 'zoom-out');
  }
  document.body.dataset.page = key;
  if (key === 'soundtrack') startStars();
  else stopStars();
  updateMini();
  menu.querySelectorAll('a').forEach(a => a.classList.toggle('active', a.dataset.key === key));
  if (page.init) page.init();
  window.scrollTo({ top: 0 });
}

function show(key, animate = true) {
  if (!pages[key] || key === current) return;
  if (busy) {
    pending = key;
    return;
  }
  if (!animate || !view.hasChildNodes()) {
    render(key);
    return;
  }

  busy = true;
  closeWall();
  playScratch();
  brakeMusic();
  wall.classList.remove('hit');
  void wall.offsetWidth;
  wall.classList.add('hit');
  view.classList.add('page-out');

  setTimeout(() => {
    fx.innerHTML = '';
    render(key);
    requestAnimationFrame(() => {
      const waits = [...view.querySelectorAll('img')].filter(im => !im.complete && onScreen(im));
      waits.forEach(im => { im.loading = 'eager'; });
      const cold = waits.length > 0;
      const skel = cold ? skeleton() : null;
      loader(cold, imagesReady(waits), () => {
        if (skel) {
          skel.classList.add('out');
          setTimeout(() => skel.remove(), 300);
        }
        view.classList.remove('page-out');
        busy = false;
        if (pending && pending !== current) {
          const next = pending;
          pending = null;
          show(next);
        }
        pending = null;
      });
    });
  }, 600);
}

function onScreen(im) {
  const r = im.getBoundingClientRect();
  return r.bottom > 0 && r.top < innerHeight;
}

// 首屏图片加载完成即就绪；最多等 1.6 秒，避免网络慢时卡死
function imagesReady(imgs) {
  const each = imgs.map(im => new Promise(r => {
    im.addEventListener('load', r, { once: true });
    im.addEventListener('error', r, { once: true });
  }));
  return Promise.race([
    Promise.all(each),
    new Promise(r => setTimeout(r, 1600))
  ]);
}

// 未缓存的页面先显示骨架，图片就绪后淡出
function skeleton() {
  const el = document.createElement('div');
  el.className = 'skel';
  el.innerHTML = `
    <i class="sk sk-title"></i>
    <div class="sk-grid">${'<i class="sk"></i>'.repeat(6)}</div>`;
  fx.appendChild(el);
  return el;
}

// 换页加载层：斜切分段进度条，已缓存的页面约 0.38 秒，未缓存的等图片就绪后再走满
function loader(cold, ready, done) {
  const el = document.createElement('div');
  el.className = 'loader';
  el.innerHTML = `
    <div class="ld-head"><span>LOADING</span><b>00</b></div>
    <div class="ld-bar">${'<i></i>'.repeat(12)}</div>`;
  fx.appendChild(el);
  const segs = [...el.querySelectorAll('.ld-bar i')];
  const num = el.querySelector('.ld-head b');
  let isReady = false;
  ready.then(() => { isReady = true; });
  let p = 0;
  let last = performance.now();
  const step = now => {
    const dt = now - last;
    last = now;
    if (isReady) p = Math.min(1, p + dt / (cold ? 160 : 380));
    else p = Math.min(0.85, p + dt / 1000);
    const on = Math.floor(p * segs.length);
    segs.forEach((s, i) => {
      s.classList.toggle('on', i < on);
      s.classList.toggle('cur', i === on && p < 1);
    });
    num.textContent = String(Math.round(p * 100)).padStart(2, '0');
    if (p < 1) {
      requestAnimationFrame(step);
      return;
    }
    el.classList.add('out');
    done();
    setTimeout(() => el.remove(), 280);
  };
  requestAnimationFrame(step);
}

// ---------- 音效 ----------
// 所有合成音效经过同一个总线，静音只需把总线增益归零；状态记在 localStorage。
let actx = null;
let sfxBus = null;
let muted = false;
try {
  muted = localStorage.getItem('champloo-sfx') === 'off';
} catch (e) {}

function ensureCtx() {
  actx = actx || new (window.AudioContext || window.webkitAudioContext)();
  if (actx.state === 'suspended') actx.resume();
  if (!sfxBus) {
    sfxBus = actx.createGain();
    sfxBus.gain.value = muted ? 0 : 1;
    sfxBus.connect(actx.destination);
  }
  return actx;
}

function noiseSource(d, shape) {
  const len = Math.floor(actx.sampleRate * d);
  const buf = actx.createBuffer(1, len, actx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * shape(i / len);
  const src = actx.createBufferSource();
  src.buffer = buf;
  return src;
}

function playWhoosh() {
  if (muted) return;
  ensureCtx();
  const t = actx.currentTime;
  const d = 0.2;
  const src = noiseSource(d, p => Math.sin(Math.PI * p));

  const bp = actx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(600, t);
  bp.frequency.exponentialRampToValueAtTime(3000, t + d);

  const gain = actx.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.14, t + 0.05);
  gain.gain.exponentialRampToValueAtTime(0.001, t + d);

  src.connect(bp).connect(gain).connect(sfxBus);
  src.start(t);
  src.stop(t + d);
}

function playShing() {
  if (muted) return;
  ensureCtx();
  const t = actx.currentTime;
  const d = 0.3;
  const src = noiseSource(d, p => Math.pow(1 - p, 3));

  const hp = actx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.setValueAtTime(3000, t);
  hp.frequency.exponentialRampToValueAtTime(7000, t + d);

  const nGain = actx.createGain();
  nGain.gain.setValueAtTime(0.1, t);

  src.connect(hp).connect(nGain).connect(sfxBus);
  src.start(t);
  src.stop(t + d);

  const ping = actx.createOscillator();
  ping.type = 'sine';
  ping.frequency.setValueAtTime(2600, t + 0.04);
  ping.frequency.exponentialRampToValueAtTime(1900, t + 0.2);

  const pGain = actx.createGain();
  pGain.gain.setValueAtTime(0.0001, t + 0.04);
  pGain.gain.exponentialRampToValueAtTime(0.05, t + 0.05);
  pGain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);

  ping.connect(pGain).connect(sfxBus);
  ping.start(t + 0.04);
  ping.stop(t + 0.22);
}

// 换页：唱片「搓碟」两下（带通滤波器频率前推 - 回拉 - 再前推）+ 一记低频底鼓，
// 对应动画里场景切换时的 scratch 转场。
function playScratch() {
  if (muted) return;
  ensureCtx();
  const t = actx.currentTime;
  const d = 0.34;
  const src = noiseSource(d, p => Math.pow(Math.sin(Math.PI * Math.min(1, p * 1.15)), 0.6));

  const bp = actx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.Q.value = 2.4;
  bp.frequency.setValueAtTime(500, t);
  bp.frequency.exponentialRampToValueAtTime(2600, t + 0.09);
  bp.frequency.exponentialRampToValueAtTime(380, t + 0.17);
  bp.frequency.exponentialRampToValueAtTime(3200, t + 0.27);
  bp.frequency.exponentialRampToValueAtTime(900, t + d);

  const g = actx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.2, t + 0.02);
  g.gain.setValueAtTime(0.2, t + 0.08);
  g.gain.exponentialRampToValueAtTime(0.05, t + 0.13);
  g.gain.exponentialRampToValueAtTime(0.2, t + 0.19);
  g.gain.exponentialRampToValueAtTime(0.001, t + d);

  src.connect(bp).connect(g).connect(sfxBus);
  src.start(t);
  src.stop(t + d);

  const kick = actx.createOscillator();
  kick.type = 'sine';
  kick.frequency.setValueAtTime(150, t + 0.3);
  kick.frequency.exponentialRampToValueAtTime(42, t + 0.48);
  const kg = actx.createGain();
  kg.gain.setValueAtTime(0.0001, t + 0.3);
  kg.gain.exponentialRampToValueAtTime(0.22, t + 0.31);
  kg.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
  kick.connect(kg).connect(sfxBus);
  kick.start(t + 0.3);
  kick.stop(t + 0.64);
}

// 悬停：极短的踩镲，音量很小
let lastTick = 0;
function playTick() {
  if (muted) return;
  const now = performance.now();
  if (now - lastTick < 60) return;
  lastTick = now;
  ensureCtx();
  const t = actx.currentTime;
  const src = noiseSource(0.04, p => Math.pow(1 - p, 4));
  const hp = actx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 7000;
  const g = actx.createGain();
  g.gain.value = 0.03;
  src.connect(hp).connect(g).connect(sfxBus);
  src.start(t);
}

// 换页时正在放的原声做一次「刹盘」：转速先掉到 0.55 再回到 1，像 DJ 用手按住唱片又放开
function brakeMusic() {
  if (muted || audio.paused || scratch) return;
  const start = performance.now();
  const step = now => {
    if (scratch) return;
    const p = Math.min(1, (now - start) / 560);
    audio.playbackRate = 1 - 0.45 * Math.sin(Math.PI * p);
    if (p < 1) requestAnimationFrame(step);
    else audio.playbackRate = 1;
  };
  requestAnimationFrame(step);
}

const muteBtn = document.getElementById('mute');

function syncMute() {
  muteBtn.classList.toggle('off', muted);
  muteBtn.setAttribute('aria-pressed', String(muted));
  muteBtn.title = muted ? '音效已关闭' : '音效已开启';
  if (sfxBus) sfxBus.gain.value = muted ? 0 : 1;
}

muteBtn.addEventListener('click', () => {
  muted = !muted;
  try {
    localStorage.setItem('champloo-sfx', muted ? 'off' : 'on');
  } catch (e) {}
  syncMute();
  if (!muted) playTick();
});
syncMute();

// ---------- 菜单 + 路由 ----------
// 地址栏 #hash 记录当前页面：刷新不丢位置，浏览器前进 / 后退也能切页。
KEYS.forEach((key, i) => {
  const a = document.createElement('a');
  a.href = `#${key}`;
  a.dataset.key = key;
  a.innerHTML = `<i>${String(i + 1).padStart(2, '0')}</i><span>${pages[key].label}</span>`;
  a.addEventListener('mouseenter', playTick);
  menu.appendChild(a);
});

const keyFromHash = () => {
  const k = location.hash.slice(1);
  return pages[k] ? k : 'home';
};

window.addEventListener('hashchange', () => show(keyFromHash()));

// 快捷键：1~7 切页；人物页 ←/→ 换人；大图里 ←/→ 翻页、Esc 关闭
document.addEventListener('keydown', e => {
  if ((e.target instanceof Element && e.target.closest('input, textarea')) || e.ctrlKey || e.metaKey || e.altKey) return;

  if (wpOpen) {
    if (e.key === 'Escape') closeWall();
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      openBox(lbSet, lbIndex + (e.key === 'ArrowRight' ? 1 : -1));
      playTick();
    }
    return;
  }

  const n = Number(e.key);
  if (n >= 1 && n <= KEYS.length) {
    location.hash = KEYS[n - 1];
    return;
  }

  if (current === 'character' && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
    switchChar(charIndex + (e.key === 'ArrowRight' ? 1 : -1));
  }
});

const INTRO_TRACK = TRACKS.findIndex(t => t.title.toLowerCase() === 'san francisco');
if (INTRO_TRACK >= 0) {
  cur = INTRO_TRACK;
  shownAlbum = TRACKS[INTRO_TRACK].album;
  audio.src = TRACKS[INTRO_TRACK].src;
  audio.play().catch(() => {
    const unlock = () => {
      audio.play().catch(() => {});
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
  });
}

// ---------- 鼠标花瓣拖尾（全站，不随切页销毁） ----------
// 鼠标经过时在光标处落下浅色向日葵花瓣：贴近光标的花瓣大而清晰，飘远后逐渐变小变淡直至消失。
(() => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(pointer: coarse)').matches) return;

  const c = document.createElement('canvas');
  c.id = 'petals';
  document.body.appendChild(c);
  const g = c.getContext('2d');
  const petals = [];
  const STEP = 14;
  let lastX = null;
  let lastY = null;
  let acc = 0;
  let raf = 0;

  const fit = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = innerWidth * dpr;
    c.height = innerHeight * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  fit();
  window.addEventListener('resize', fit);

  const spawn = (x, y) => {
    petals.push({
      x: x + (Math.random() - 0.5) * 8,
      y: y + (Math.random() - 0.5) * 8,
      vx: (Math.random() - 0.5) * 30,
      vy: 25 + Math.random() * 25,
      r: 5 + Math.random() * 3,
      rot: Math.random() * Math.PI * 2,
      vr: (Math.random() - 0.5) * 3,
      sway: Math.random() * Math.PI * 2,
      life: 0,
      max: 2.4 + Math.random() * 1.2
    });
  };

  const drawPetal = r => {
    g.beginPath();
    g.ellipse(0, -r * 0.5, r * 0.5, r * 0.85, 0, 0, Math.PI * 2);
    g.fillStyle = '#ffe27a';
    g.fill();
    g.beginPath();
    g.arc(0, 0, r * 0.22, 0, Math.PI * 2);
    g.fillStyle = '#c99a2e';
    g.fill();
  };

  let last = 0;
  const frame = now => {
    const dt = last ? Math.min(0.05, (now - last) / 1000) : 0;
    last = now;
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (let i = petals.length - 1; i >= 0; i--) {
      const p = petals[i];
      p.life += dt;
      p.sway += dt * 2.5;
      p.x += (p.vx + Math.sin(p.sway) * 20) * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      const k = p.life / p.max;
      if (k >= 1) {
        petals.splice(i, 1);
        continue;
      }
      g.save();
      g.globalAlpha = 0.7 * (1 - k * k);
      g.translate(p.x, p.y);
      g.rotate(p.rot);
      g.scale(1 - k * 0.4, 1 - k * 0.4);
      drawPetal(p.r);
      g.restore();
    }
    raf = petals.length ? requestAnimationFrame(frame) : 0;
    if (!raf) last = 0;
  };

  window.addEventListener('pointermove', e => {
    const x = e.clientX;
    const y = e.clientY;
    if (lastX === null) {
      lastX = x;
      lastY = y;
      return;
    }
    const d = Math.hypot(x - lastX, y - lastY);
    const n = Math.min(3, Math.floor((acc + d) / STEP));
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      spawn(lastX + (x - lastX) * t, lastY + (y - lastY) * t);
    }
    acc = Math.min(acc + d - n * STEP, STEP);
    lastX = x;
    lastY = y;
    if (n > 0 && !raf) raf = requestAnimationFrame(frame);
  });
})();

show(keyFromHash());
