# 上线部署指南

> **本文件是方案对比与背景说明（含 R2 / COS 取舍、签名实现细节）。**
> **实际按步骤操作请看 [上线完整教程.md](./上线完整教程.md) —— 已锁定 Cloudflare Pages + R2 + `samurai-champloo.cc.cd`，包含每一步的验证方法和故障排查。**

> 站点：SAMURAI CHAMPLOO 混沌武士同人站
> 结构：纯静态（HTML/CSS/JS，无框架、无构建步骤、无后端）

---

## 一、整体架构

```
                    访客浏览器
                        │
        ┌───────────────┴───────────────┐
        │                               │
   站点本体                           OST 音频
   28 MB 静态文件                     550 MB / 85 个文件
        │                               │
   Cloudflare Pages              对象存储 + CDN
   （或 GitHub Pages）           （Cloudflare R2 / 腾讯云 COS）
```

**为什么必须拆成两处？**
550MB 音频超过所有免费静态托管的合理范围（Pages 单文件上限 25MB），
而且对象存储自带 CDN 和 206 分段响应，拖动进度条更流畅。

---

## 二、已经做完的部分（不需要你操作）

| 改动 | 说明 |
|---|---|
| **新增 `config.js`** | 媒体根地址配置层，用 `mediaBase` 一个开关切换本地 / CDN |
| **改造 `script.js`** | 新增 `mediaUrl()`，把 `samurai_champloo_ost/output/` 前缀换成 `mediaBase` |
| **`index.html`** | 引入 `config.js`；补上 description / og 等社交分享标签 |
| **`deploy/build-dist.ps1`** | 打包脚本，自动剔除未被引用的 38MB 原始 PNG |
| **`deploy/upload-media.ps1`** | 零依赖上传器，自实现 AWS SigV4 签名，不需要装 rclone / aws-cli |
| **`deploy/verify-media.js`** | 回归测试，校验 URL 与上传 key 严格对应 |

### 已验证的事项

- ✅ 签名算法对 AWS 官方 **S3 GET Object** 测试向量逐字符一致（含规范请求哈希与最终签名）
- ✅ URL 编码器对中文 / 空格 / `#` / `【】` / `'` 全部正确
- ✅ 本地模式下 85/85 条媒体路径与改造前**完全一致**（零回归）
- ✅ CDN 模式下 85/85 条 URL 解码后精确等于上传 key
- ✅ 85 个待传文件全部存在，550MB 无一冗余
- ✅ 音频为纯 `<audio>` 播放，未使用 `createMediaElementSource`，**跨域无需配置 CORS**
- ✅ dist 打包 99 文件 / 27.96MB / 最大单文件 3.05MB，符合 Pages 限制

### 你可以随时自行验证

```powershell
# 签名实现自检（不联网）
pwsh -File deploy\upload-media.ps1 -SelfTest

# URL 与 key 对应关系
node deploy\verify-media.js
```

---

## 三、你需要做的步骤

### 第 1 步 · 选对象存储（二选一）

| | **Cloudflare R2** ⭐推荐 | **腾讯云 COS** |
|---|---|---|
| 流量费 | **免费（无出口费）** | 约 ¥0.5/GB |
| 550MB 存储 | 免费额度 10GB 内，¥0 | 约 ¥0.06/月 |
| 国内访问速度 | 一般 | **快** |
| 绑定自有域名 | 需要域名，不必备案 | 需 **ICP 备案** |
| 本上传器支持 | ✅ 已按 R2 设计 | ✅ S3 兼容端点，需先小样本实测 |

> 如果主要给国内用户看、且愿意走备案流程 → 选 COS。
> 如果想今天就能上线、零成本 → 选 R2。

---

### 第 2 步 · 建桶并拿到三样东西（以 R2 为例）

> 这一步需要登录你自己的账号，我无法代劳。

1. 注册 / 登录 <https://dash.cloudflare.com>
2. 左侧 **R2** → **Create bucket**
   - 名称填 `samurai`
   - Location 选 **Automatic**（或 Asia-Pacific）
3. 回到 **R2 → API → Manage API Tokens** → **Create API Token**
   - Permissions：**Object Read & Write**
   - 只勾选 `samurai` 这个桶
   - 创建后页面会给出三样东西，**务必当场记下**（Secret 只显示一次）：
     - `Access Key ID`
     - `Secret Access Key`
     - `Endpoint`，形如 `https://<账号ID>.r2.cloudflarestorage.com`

---

### 第 3 步 · 上传 550MB 音频

先干跑确认清单：

```powershell
pwsh -File deploy\upload-media.ps1 `
  -Endpoint 'https://<账号ID>.r2.cloudflarestorage.com' `
  -Bucket 'samurai' `
  -AccessKey '<Access Key ID>' `
  -SecretKey '<Secret Access Key>' `
  -DryRun
```

再传**单个文件**验证鉴权是否打通：

```powershell
pwsh -File deploy\upload-media.ps1 `
  -Endpoint '...' -Bucket 'samurai' -AccessKey '...' -SecretKey '...' `
  -Filter '01 battlecry.mp3'
```

最后全量上传（约 550MB，视上行带宽而定）：

```powershell
pwsh -File deploy\upload-media.ps1 `
  -Endpoint '...' -Bucket 'samurai' -AccessKey '...' -SecretKey '...'
```

> 中断了直接重跑即可；加 `-SkipExisting` 可跳过已传好的文件。

---

### 第 4 步 · 给桶绑定公开访问域名 ⚠️ 关键

**R2 默认给的 `xxx.r2.dev` 域名有速率限制，只适合测试，不能当生产环境用。**
必须绑定自定义域名：

1. R2 → 你的桶 → **Settings** → **Public access** → **Custom Domains** → **Connect Domain**
2. 填一个子域名，例如 `media.你的域名.com`
3. 该域名必须已托管在 Cloudflare（即 NS 已指向 Cloudflare）

> 还没有域名？去注册一个（约 ¥50–100/年）。
> R2 绑域名**不需要 ICP 备案**；腾讯云 COS 绑域名**需要备案**。

记下最终地址，形如 `https://media.你的域名.com/` —— 第 5 步要用。

验证一下能不能访问（把某个 key 拼在后面）：

```
https://media.你的域名.com/samurai%20champloo%20music%20record%20-%20departure/01%20battlecry.mp3
```

能直接播放就说明第 3、4 步都成功了。

---

### 第 5 步 · 打包站点（填入 CDN 地址）

```powershell
pwsh -File deploy\build-dist.ps1 -MediaBase 'https://media.你的域名.com/'
```

脚本会自动把 `dist/config.js` 里的 `mediaBase` 注入成这个地址。
**结尾的 `/` 可以省略，脚本会补。**

---

### 第 6 步 · 部署站点到 Cloudflare Pages

1. Dash 左侧 **Workers & Pages** → **Create** → **Pages** → **Upload assets**
2. 项目名填 `samurai-champloo`（这决定免费域名的前缀）
3. 把 **`dist` 文件夹整个拖进去**（不是拖里面的文件）
4. Deploy，等十几秒

上线地址形如 `https://samurai-champloo.pages.dev`。

> 想用自己的域名：Pages 项目 → **Custom domains** → 添加即可，同样不需要备案。
>
> 想改成 Git 自动部署：等这版跑通后再说，源目录目前位于一个更大的本地仓库里，
> 直接 `git init` 会形成嵌套仓库，建议先建独立仓库再接入。

---

### 第 7 步 · 验收清单

打开线上地址，逐项确认：

- [ ] 首页正常渲染，背景壁纸自动加载
- [ ] 点右上角「壁」按钮能切换壁纸
- [ ] 「ART BOOK」32 张设定集能打开大图
- [ ] 「壁纸」画廊能翻图，**DOWNLOAD ↓ 按钮能下载原图**
- [ ] 「立绘」「剧情」栏目图片正常
- [ ] **OST 播放器能播放，进度条能拖动，切歌正常**（最容易出问题的一项）
- [ ] 手机浏览器打开也正常
- [ ] F12 Console 无红色报错，Network 无 404

---

## 四、命令速查

```powershell
# 本地预览（OST 已合并进站点根目录，直接以项目根为服务器根即可）
python -m http.server 8765 --directory "D:\code project\samurai-champloo"
# 然后访问 http://localhost:8765/

# 改完代码重新打包
pwsh -File deploy\build-dist.ps1 -MediaBase 'https://media.你的域名.com/'

# 媒体有增删后重新上传
pwsh -File deploy\upload-media.ps1 -Endpoint '...' -Bucket '...' -AccessKey '...' -SecretKey '...' -SkipExisting
```

---

## 五、⚠️ 版权提醒

这个站点包含**官方设定集扫描图、官方 OST 全碟（kza / Fat Jon，Victor Entertainment 发行）、
官方立绘与壁纸**。公开可访问即构成侵权，属于典型的 DMCA 下架对象。

建议至少做到：

1. 页脚/关于页明确标注「非商业性质个人同人作品，版权归原作者所有」
2. **不要**提供 OST 打包下载，只做在线试听
3. 留下联系方式，便于权利人联系删除
4. 不要用于任何商业目的、不要投广告

更稳妥的做法是把设定集扫描页和 OST 换成外链或自制同人图。

---

## 六、常见问题

**Q：音频 404 / 播放不了**
A：99% 是 `mediaBase` 没配对，或对象存储里的 key 结构不对。
   浏览器 F12 → Network → 找到失败的请求 → 看它请求的完整 URL，
   和桶里实际的 key 对比。注意桶根目录应该是 `samurai champloo music record - departure/…`
   这样的结构，**不要**多一层 `output/`。

**Q：上传报 403 SignatureDoesNotMatch**
A：先确认 `-Region` 参数。R2 必须填 `auto`（默认值就是）；
   AWS S3 要填真实区域如 `us-east-1`；腾讯云 COS 填如 `ap-shanghai`。
   再确认 Access Key / Secret 没抄错、没有多余空格。

**Q：拖进度条卡顿**
A：确认用的是对象存储的**自定义域名**而不是 `r2.dev`，
   并确认绑定的是 CDN 加速域名。分段响应由对象存储自动提供。

**Q：想换成自己的域名访问站点**
A：Pages 项目 → Custom domains → 添加。若用国内主机则需先备案。

**Q：以后改了代码怎么更新？**
A：重新跑第 5 步打包，再在 Pages 项目里重新拖一次 dist（或接入 Git 自动部署）。
   只改了图片/音频不用重新打包站点。
