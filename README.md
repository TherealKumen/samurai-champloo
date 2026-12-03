# SAMURAI CHAMPLOO · 混沌武士同人站

纯 HTML / CSS / JavaScript 的静态个人站，以《混沌武士》（Samurai Champloo）为灵感，黑白为主调，每个分类页面排版各不相同。无框架、无构建步骤、无后端依赖。

> 线上地址：<https://samurai-champloo.cc.cd>
> 音频 CDN：<https://media.samurai-champloo.cc.cd>

---

## 功能

| 模块 | 说明 |
| --- | --- |
| 首页 | 武士斩击式入场、竖排字带、印章按钮 |
| SOUNDTRACK | 竖向曲目列表 + 搜索、黑胶碟播放器、进度条、音量拉条、拖拽搓碟（变速 / 倒放 / 白噪声） |
| 设定集 | `ART BOOK/opt/` 大图翻页 |
| 壁纸 | 随机切换背景、壁纸图库（按原图比例决定卡片尺寸） |
| 角色 | 角色立绘与资料页，左右键翻页 |
| 剧情 | 剧情图文页 |
| 全局 | 10 个分类页面、hash 路由、快捷键、换页淡入淡出 + LOADING 骨架、右下角黑胶迷你播放器、Web Audio 实时合成音效（破风 / 出鞘 / 搓碟 / 踩镲，不加载音频文件） |

## 目录结构

```
.
├── index.html            页面骨架
├── style.css             全部样式
├── script.js             渲染、路由、播放器、搓碟、粒子、音效
├── ost-data.js           曲目与封面数据（window.OST，由脚本扫描 OST 目录生成）
├── config.js             站点配置（mediaBase：音频/封面根地址）
├── favicon.svg
├── HANDOFF.md            开发交接文档（功能细节、参数、待确认事项）
├── ART BOOK/opt/         设定集压缩版（1280px / q85）
├── character/opt/        角色立绘压缩版
├── story/opt/            剧情图压缩版
├── wallpaper/opt/        背景壁纸压缩版（1920px / q82）
├── wallpaper/gallery/    壁纸图库（长边 1600px / q85）
└── deploy/               部署脚本与上线教程（Cloudflare Pages + R2）
```

## 本地运行

任意静态服务器，根目录指向本文件夹即可（直接双击 `index.html` 也能跑，但 `file://` 下部分音频解码行为不同）：

```bash
python -m http.server 8765
# 打开 http://127.0.0.1:8765/index.html
```

音频按 `ost-data.js` 里的相对路径 `samurai_champloo_ost/output/...` 请求；本地把 OST 放到该目录即可。线上则通过 `config.js` 的 `mediaBase` 指向对象存储 / CDN：

```js
window.SITE_CONFIG = {
  mediaBase: 'https://media.example.com/'   // 必须以 / 结尾
};
```

`script.js` 会去掉 `samurai_champloo_ost/output/` 前缀再用 `mediaBase` 重新拼接，所以同一份 `ost-data.js` 本地与线上都能用。对象存储里请把 `output/` 目录的内容直接传到桶根目录，不要带 `output` 这一层。

## 推送到 GitHub

仓库内不含任何凭据，推送时用 PAT 临时认证（不会写进 `.git/config`）：

```powershell
$env:GITHUB_TOKEN = '<你的 GitHub PAT>'   # classic PAT 勾选 repo；fine-grained 需 Administration + Contents 读写
pwsh -File deploy/push-to-github.ps1 -EnablePages
```

脚本会：校验身份 → 不存在则创建 `TherealKumen/samurai-champloo` → 推送 `main` → 可选开启 GitHub Pages（`https://therealkumen.github.io/samurai-champloo/`）。

> 音频不在仓库里，Pages 上 SOUNDTRACK 页面需要把 `config.js` 的 `mediaBase` 指向已上传 OST 的 CDN，否则 85 条音轨请求会 404。

## 部署

完整步骤见 [`deploy/上线完整教程.md`](deploy/上线完整教程.md)，方案对比见 [`deploy/README-部署.md`](deploy/README-部署.md)。

架构：站点本体走 Cloudflare Pages（静态），OST 音频（约 550 MB / 85 个文件）走 Cloudflare R2 + CDN。

常用脚本：

```powershell
# 生成 dist/（注入 mediaBase）
pwsh -File deploy/build-dist.ps1 -MediaBase 'https://media.samurai-champloo.cc.cd/'

# 发布到 Cloudflare Pages
$env:CLOUDFLARE_API_TOKEN  = '<token>'
$env:CLOUDFLARE_ACCOUNT_ID = '<account id>'
pwsh -File deploy/deploy-cloudflare.ps1 -MediaBase 'https://media.samurai-champloo.cc.cd/'

# 上传 / 校验音频
$env:R2_ENDPOINT = 'https://<账号ID>.r2.cloudflarestorage.com'
$env:R2_AK       = '<Access Key ID>'
$env:R2_SK       = '<Secret Access Key>'
pwsh -File deploy/upload-media.ps1 -Endpoint $env:R2_ENDPOINT -Bucket 'samurai' -AccessKey $env:R2_AK -SecretKey $env:R2_SK
pwsh -File deploy/verify-r2.ps1    -Endpoint $env:R2_ENDPOINT -Bucket 'samurai' -AccessKey $env:R2_AK -SecretKey $env:R2_SK
```

> 凭据一律走环境变量，仓库内只有占位符。

## 未纳入版本控制的内容

| 路径 | 原因 |
| --- | --- |
| `samurai_champloo_ost/` | 约 550 MB 版权音频与封面，超出 Git / GitHub 合理体积，改由对象存储分发 |
| `wallpaper/`、`ART BOOK/`、`character/`、`story/` 下的**原始高清图** | 站点只引用各自 `opt/`（及 `wallpaper/gallery/`）压缩版；原图合计约 70 MB |
| `dist/` | 构建产物，由 `deploy/build-dist.ps1` 生成 |
| `deploy/tools/`、`deploy/_media-lite*` | 上传工具与瘦身中间产物 |
| `.claude/`、`.vscode/` | 本地编辑器配置 |

仓库内**不含任何真实凭据**：部署脚本中的 token / Access Key 全部是 `<token>` 这类占位符，运行时从环境变量读取。

## 素材与版权

站点为个人同人创想，非官方作品。页面与歌词不引用原作内容；角色立绘、设定集、壁纸素材版权归原作者与版权方所有，仅作个人展示，不作商业用途。如需复用请自行确认授权。
