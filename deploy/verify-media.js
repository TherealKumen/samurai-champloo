// 临时验证脚本：检查 script.js 里的 mediaUrl() 在本地/CDN 两种模式下
// 产生的 URL，是否与「上传到对象存储的 key」严格对应。
const fs = require('fs');
const path = require('path');

const dir = path.resolve(__dirname, '..');
const scriptSrc = fs.readFileSync(path.join(dir, 'script.js'), 'utf8');

// 从真实源码里切出 mediaUrl 的定义（而不是复制一份），保证测的就是会上线的代码
const start = scriptSrc.indexOf('const MEDIA_SRC_PREFIX');
const end = scriptSrc.indexOf('const TRACKS');
if (start < 0 || end < 0) { console.error('无法在 script.js 中定位 mediaUrl'); process.exit(1); }
const snippet = scriptSrc.slice(start, end) + '\nglobalThis.__mediaUrl = mediaUrl;';

global.window = {};
eval(snippet);
const mediaUrlFn = globalThis.__mediaUrl;

// 载入真实的配置和数据文件
eval(fs.readFileSync(path.join(dir, 'config.js'), 'utf8'));
const dataSrc = fs.readFileSync(path.join(dir, 'ost-data.js'), 'utf8');
eval(dataSrc);
const OST = global.window.OST;

const PREFIX = 'samurai_champloo_ost/output/';
const all = [];
for (const a of OST) {
  all.push({ kind: 'cover', p: a.cover });
  for (const t of a.tracks) all.push({ kind: 'track', p: t.file });
}

function originalBehavior(p) { return encodeURI(p).replace(/#/g, '%23'); }

let fail = 0;
const check = (label, cond, detail) => {
  if (!cond) { console.log('  [FAIL] ' + label + (detail ? '\n         ' + detail : '')); fail++; }
};

console.log(`引用条目总数: ${all.length}`);

// ---- 模式 1：本地开发（mediaBase = ''），行为必须和改造前完全一致 ----
global.window.SITE_CONFIG = { mediaBase: '' };
let diffLocal = 0;
for (const it of all) {
  if (mediaUrlFn(it.p) !== originalBehavior(it.p)) {
    diffLocal++;
    if (diffLocal <= 3) console.log('  [DIFF] ' + it.p + '\n         新 ' + mediaUrlFn(it.p) + '\n         旧 ' + originalBehavior(it.p));
  }
}
check('本地模式与改造前行为不一致', diffLocal === 0, `${diffLocal} 处差异`);
if (diffLocal === 0) console.log('  [OK]   本地模式：全部 ' + all.length + ' 条与改造前完全一致');

// ---- 模式 2：CDN 模式 ----
const BASE = 'https://media.example.com/';
global.window.SITE_CONFIG = { mediaBase: BASE };
let bad = 0, badSample = null;
for (const it of all) {
  const rel = it.p.slice(PREFIX.length);          // 上传时使用的 key
  const url = mediaUrlFn(it.p);                     // 浏览器实际请求的 URL
  const expect = BASE + encodeURI(rel).replace(/#/g, '%23');
  if (url !== expect) { bad++; badSample = badSample || { rel, url, expect }; continue; }
  // 关键：把 URL 的 path 部分解码回来，必须等于上传的 key
  const decoded = decodeURIComponent(new URL(url).pathname.slice(1));
  if (decoded !== rel) { bad++; badSample = badSample || { rel, url, decoded }; }
}
check('CDN 模式 URL 与上传 key 不对应', bad === 0, badSample ? JSON.stringify(badSample, null, 2) : '');
if (bad === 0) console.log('  [OK]   CDN 模式：全部 ' + all.length + ' 条 URL 解码后 == 上传 key');

// ---- 抽查几条含特殊字符的 ----
console.log('\n  特殊字符抽样（CDN 模式）：');
const samples = all.filter(x => /[#']|【|专辑|\(|\)/.test(x.p)).slice(0, 5);
for (const s of samples) {
  const rel = s.p.slice(PREFIX.length);
  console.log('    key     : ' + rel);
  console.log('    请求 URL: ' + mediaUrlFn(s.p));
  console.log('');
}

// ---- 反向检查：所有上传 key 都必须有引用（避免传无用文件）----
const referenced = new Set(all.map(x => x.p.slice(PREFIX.length)));
console.log(`  被引用的 key 数量: ${referenced.size}`);

console.log('');
if (fail) { console.log('验证未通过 ✗'); process.exit(1); }
console.log('验证通过 ✓');
