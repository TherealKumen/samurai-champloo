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

` 这类占位符，运行时从环境变量读取。

## 素材与版权

站点为个人同人创想，非官方作品。页面与歌词不引用原作内容；角色立绘、设定集、壁纸素材版权归原作者与版权方所有，仅作个人展示，不作商业用途。如需复用请自行确认授权。
