# Samurai Champloo 个人页面：开发交接文档

## 项目概述

- 纯 HTML / CSS / JS 的个人创想页面，风格参考《混沌武士》，以黑白为基调，布局大胆，每个分类页面排版各不相同。
- 不引入任何外部库、字体或资源。字体使用系统字体 "Trebuchet MS"、"Microsoft YaHei"。
- 角色不画原作角色，用占位（IMG 01、CHARACTER 01 等）。
- 页面和歌词等版权内容不引用原作内容。

## 运行方式

- 双击 `samurai-champloo/index.html` 可以播放音乐。
- 若用 Live Server 或其他 HTTP 服务，服务器根目录设为 `D:\code project\samurai-champloo`，访问 `/index.html`。音频路径 `samurai_champloo_ost/output/` 位于站点根目录之内，不会超出根目录。
- 播放失败时，错误原因会显示在 SOUNDTRACK 播放区的 `#np-album`。

## 文件结构

| 文件 | 作用 |
| --- | --- |
| `samurai-champloo/index.html` | 页面结构。先加载 `ost-data.js`，再加载 `script.js`。 |
| `samurai-champloo/script.js` | 页面渲染（`pages`）、切换流程（`show`、`render`、`loader`、`skeleton`）、壁纸（`WALLS`、`playCut`）、音效（`playWhoosh`、`playShing`）、播放器（`TRACKS`、`playAt`、`togglePlay`、`reportError`）、音量（`savedVol`、`volHTML`、`syncVol`、`closeVol`）、打碟（`startNoise`、`scratchTick`、`endScratch`）、粒子（`startStars`、`stopStars`）、迷你播放器（`mini`、`wakeMini`、`updateMini`）。 |
| `samurai-champloo/style.css` | 所有样式。SOUNDTRACK 相关在 `.v-sound`、`.sd-*`（含 `.sd-foot`）、`.cd-stage`、`.cd`、`body.sound-mode`、`#stars`；迷你播放器在 `.mini*`；音量控件在 `.vol*`。 |
| `samurai-champloo/ost-data.js` | 由 PowerShell 扫描 OST 目录生成的曲目和封面数据（`window.OST`）。新增歌曲后需要重新生成。 |
| `samurai-champloo/wallpaper/` | 壁纸图片。列表手写在 `script.js` 的 `WALLS` 数组中，因为浏览器无法列出本地文件夹。 |
| `samurai_champloo_ost/output/` | 音频与封面源文件夹，位于项目内。网站通过 `ost-data.js` 中的相对路径 `samurai_champloo_ost/output/...` 引用。该文件夹未纳入 Git，不要提交。 |

### OST 数据生成规则

- 只扫描 `.mp3`、`.m4a`、`.mp4`。
- 封面优先使用文件夹内的 `专辑封面.jpg`，否则取文件夹内第一张图片。
- 专辑顺序：departure、impression、masta、playlist 在前，`#501`、`Kei Nishikori meets Nujabes` 在后。
- 曲目全局统一编号 1–79（`TRACKS` 中 `.map((t, i) => ({ ...t, no: i + 1 }))`），不按专辑编号。

## 已完成功能

### 整站
- 10 个分类页面，各自排版，黑白风格。
- 导航、印章按钮。
- 壁纸随机切换（`#wall` 层），滤镜为 `grayscale(0.35) saturate(1.3) contrast(1.1) brightness(0.62)`。换壁纸有 0.3 秒刀出鞘音效（`playShing`）。
- 页面切换为淡入淡出：旧页面缓慢淡出（透明度归零，轻微下移），淡出后显示 LOADING 加载层（斜切分段进度条），未缓存的页面先显示骨架（`skeleton`），加载完成后新页面缓慢淡入（`#view.page-out` 控制）。
- 导航切换有 0.2 秒破风音效（`playWhoosh`）。
- 首页开场为武士斩击式入场。
- 音效均用 Web Audio 实时合成，不使用音频文件。

### SOUNDTRACK 页面
- 左侧为竖向曲目列表，可滚轮浏览，顶部有按名称搜索的搜索栏。左侧背景参考浮世绘风格。
- 右侧为大碟，位置由 `.cd-stage` 的 `right: -22vh` 控制，尺寸 `78vmin`。唱片向左拉后占据更多空间，方便打碟。
- 碟片显示当前专辑封面。同专辑切歌时封面不变，碟片旋转重置；切换专辑时有碟片切换动效。
- 碟片自转由 CSS 动画 `spin` 控制，`restartSpin` 会重置 `animationDelay`。
- 播放控制和进度条已完成。
- 进度条下方（`.sd-foot`）有 `VOL` 按钮，点击后拉条从右侧平滑展开（`.vol.open` 控制 `.vol-pop` 的 `max-width` 过渡），旁边显示百分比。点按钮或点别处收回。
- 进入 SOUNDTRACK 时，背景使用同一张常规壁纸，降到 35% 透明度（`body.sound-mode #wall`），并有白色闪烁粒子（`startStars()` 创建全屏 canvas `#stars`，离开页面时 `stopStars()` 移除）。切入时壁纸从放大收缩到视口（`#wall.zoom-in`），切出时快速放大回弹（`#wall.zoom-out`），两者由 `render()` 根据是否进入/离开 SOUNDTRACK 触发。

### 打碟（参考 https://www.ud5.com/tool/virtual-dj-scratch-pad，只复刻功能）
当前实现状态：
- 按住唱片时，原曲继续播放，不静音。
- 向右拖：`audio.playbackRate` 加快，`preservesPitch = false`，音高跟着变。
- 向左拖：通过每帧回退 `audio.currentTime` 模拟倒放。浏览器不支持原曲的负播放速率，所以倒放会有断续感。
- 速率映射：`offset = dx * 0.025`，目标速率限制在 -4 到 4 之间，每帧逼近目标速率，松手后速率恢复为 1。
- 噪声：单独一条路径，白噪声经带通滤波器（`startNoise`），拖动越快噪声越响，最响约 0.9。
- 碟片角度直接跟随鼠标水平位移，每像素 1 度（`pointermove` 中 `scratch.angle += dx * 1`）。松手后从当前角度继续 CSS 自转。
- 点一下唱片（未明显拖动）仍然是播放/暂停。
- 合成鼓点循环方案已经删除。

### 迷你播放器（非 SOUNDTRACK 页面）
- 挂在 `body` 下，切页时不会被清掉。
- 首次播放后出现，在 SOUNDTRACK 页面隐藏（`.mini.off`）。
- 内容：歌名和专辑、播放/暂停、下一首、进度条（按住拖动，松开跳转）。
- 闲置收回：鼠标离开或 2.5 秒无操作后滑到右边缘（`.mini.out`），只露出左侧红色唱片标签。鼠标移到标签或点击即展开。开始播放会自动展开。
- 黑胶样式：深色径向纹路、斜向光泽、红色唱片标签。播放时标签转动（`.mini-playing` 触发 `spin`）。
- 底部有与 SOUNDTRACK 相同的 `VOL` 按钮和拉条，播放器展开时向上增高。

### 音量（SOUNDTRACK 与迷你播放器共用）
- 通过 `audio.volume` 控制，只影响歌曲本身，不影响换页音效和打碟噪声。
- 两处拉条同步，值为 0–1，记在 `localStorage` 的 `champloo-vol`，刷新后保持，默认 1。
- 拉条样式为红色进度 + 米色斜切方块滑块，与站内斜切按钮风格一致。
- 实现：`volHTML()` 生成控件，`syncVol()` 同步所有 `.vol`，`document` 上的事件委托处理展开、收回和拖动。
- 已删除原来在菜单下方弹出的「正在播放」气泡（`.np-bubble` 及相关 JS、CSS），其他页面只保留右下角迷你播放器。

## 提交历史（近期，按时间从早到晚）

| 提交 | 内容 |
| --- | --- |
| `a85cdd6` | 唱片可拖动搓碟、唱片左移、SOUNDTRACK 黑底白色闪烁粒子 |
| `e14a207` | 打碟改为合成鼓点循环（之后已删除） |
| `ae1d1a5` | 删除合成鼓点，搓碟直接作用于原曲，噪声加强 |
| `e6917d1` | 搓碟时碟片角度直接跟随鼠标水平位移（每像素 1 度） |
| `3084314` | 新增右下角迷你播放器 |
| `1eb8e05` | 迷你播放器改为黑胶样式（当前最新） |

回滚示例：`git -C "D:\code project" revert <commit>`。

## 注意事项

- 只提交 `samurai-champloo` 文件夹的改动，不要 push。
- 仓库中以下内容属于用户自己的未提交工作，不要提交或删除：
  - 未跟踪的 `wallpaper/50.jpg`（之前误提交过一次，已撤回，它仍未提交）。
  - 已删除的 `deepseek`、`example` 页面，以及其他未跟踪文件夹。
- 用户改过 `style.css` 中的 `#view`、`.v-home .vert`、glitch 关键帧和 `.cd-stage` 的尺寸与边距，修改时保留已有结构。
- 在无界面环境里无法验证真实播放和拖动手感（带 `play()` 的音频在无头模式下会卡住）。所有播放和打碟效果都需要在真实浏览器中确认。
- `script.js` 的换行符会被 Git 提示 LF 转 CRLF，这是正常警告。

## 待用户确认的事项

1. 打碟手感、噪声音量、倒放断续程度是否满意。唱片每像素 1 度的灵敏度是否合适。
2. 唱片左移后，左下角播放信息是否与唱片重叠。若重叠，调整 `.sd-np` 位置。
3. SOUNDTRACK 背景改为常规壁纸（35% 透明度）后，透明度和切入/切出的缩放幅度是否满意。若要调整，改 `body.sound-mode #wall` 和 `@keyframes wall-zoom-in` / `wall-zoom-out`。
4. 迷你播放器的黑胶样式和收回动效是否满意。
5. 用户是否希望拖动迷你播放器本身来换位置（当前只支持拖动进度条）。
6. 音量拉条的展开动效、滑块样式和默认音量 1 是否满意，尤其是迷你播放器展开后的高度。

## 后续可选改进

- 若要真正的倒放和更顺的打碟声音，需要用 HTTP 服务打开站点，让浏览器解码整首歌，再用 `AudioBufferSourceNode` 处理。
- 若要参考页面的 BPM 滑块、音量滑块等，需用户明确要求，因为用户要求只复刻打碟功能，不加额外文字说明。
