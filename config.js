// ============================================================
// 站点配置
// ============================================================
// mediaBase —— OST 音频 / 专辑封面的根地址。
//
//   本地开发：保持 ''（空字符串）
//     ost-data.js 里存的是相对路径 'samurai_champloo_ost/output/...'，
//     直接按原样请求，和以前完全一致。
//
//   线上部署：填对象存储 / CDN 的地址，必须以 '/' 结尾
//     例如 'https://media.example.com/'
//     script.js 会把 'samurai_champloo_ost/output/' 前缀去掉，
//     再用这个地址重新拼接 —— 所以同一份 ost-data.js 两边都能用。
//
//   注意：对象存储里请把 'samurai_champloo_ost/output/' 这个目录的
//   内容直接传到桶的根目录，不要带 output 这一层。
//
//   GitHub Pages 兜底：音频不入库，所以 *.github.io 上自动指向线上 CDN，
//   否则 85 条音轨全部 404。Cloudflare Pages 由 build-dist.ps1 注入
//   mediaBase（它会替换下面这一行字面量），注入后本兜底不会生效。
// ============================================================
window.SITE_CONFIG = {
  mediaBase: ''
};

if (!window.SITE_CONFIG.mediaBase && location.hostname.endsWith('github.io')) {
  window.SITE_CONFIG.mediaBase = 'https://media.samurai-champloo.cc.cd/';
}
