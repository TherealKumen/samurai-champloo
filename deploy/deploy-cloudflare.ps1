<#
.SYNOPSIS
    一条命令发布到 Cloudflare Pages（站点本体）。

.DESCRIPTION
    做三件事：
      1. 调 build-dist.ps1 打出 dist（并注入 mediaBase）
      2. 确认 Pages 项目存在（不存在就建）
      3. 用 wrangler 把 dist 直传上线，打印线上地址

    需要先准备一个 Cloudflare API Token（不是 R2 的那对 Access Key）：
      Dash → 右上头像 → My Profile → API Tokens → Create Token
      → 用模板 "Edit Cloudflare Workers" 或自定义：
        Account · Cloudflare Pages · Edit
        Account · Cloudflare Pages · Read（同一条权限里给 Edit 即可）
        Zone · DNS · Edit（只有绑定自定义域名时才需要）
    把 token 设成环境变量 CLOUDFLARE_API_TOKEN，并设 CLOUDFLARE_ACCOUNT_ID。

.EXAMPLE
    $env:CLOUDFLARE_API_TOKEN = 'xxx'
    $env:CLOUDFLARE_ACCOUNT_ID = 'yyy'
    .\deploy-cloudflare.ps1 -MediaBase 'https://media.samurai-champloo.cc.cd/'

.EXAMPLE
    # 只重新打包，不发布（本地检查 dist 用）
    .\deploy-cloudflare.ps1 -MediaBase 'https://media.samurai-champloo.cc.cd/' -SkipDeploy
#>
[CmdletBinding()]
param(
  # OST 媒体根地址，必须以 https:// 开头、以 / 结尾（脚本会自动补）
  [Parameter(Mandatory)][string]$MediaBase,

  # Pages 项目名，决定默认域名 <项目名>.pages.dev
  [string]$PagesProject = 'samurai-champloo',

  # 生产分支名
  [string]$Branch = 'main',

  # 跳过 build，直接用现有 dist
  [switch]$SkipBuild,

  # 跳过上传，只打包
  [switch]$SkipDeploy
)

$ErrorActionPreference = 'Stop'

if (-not $MediaBase.StartsWith('https://')) {
  throw "mediaBase 必须是 https:// 开头（http 的音频在 https 页面里会被浏览器按混合内容拦掉）"
}
if ($MediaBase -notmatch '/$') { $MediaBase += '/' }
if ($MediaBase -match 'r2\.dev') {
  Write-Warning 'r2.dev 有速率限制，只适合临时测试；正式用请绑定自定义域名。'
}

# ---------- 1. 打包 ----------
$dist = Join-Path (Split-Path -Parent $PSScriptRoot) 'dist'
if (-not $SkipBuild) {
  Write-Host "`n[1/3] 打包 dist（mediaBase = $MediaBase）" -ForegroundColor Cyan
  & (Join-Path $PSScriptRoot 'build-dist.ps1') -MediaBase $MediaBase
} else {
  Write-Host "`n[1/3] 跳过打包，使用现有 $dist" -ForegroundColor DarkGray
}

if (-not (Test-Path -LiteralPath (Join-Path $dist 'index.html'))) {
  throw "dist 里没有 index.html，打包没成功：$dist"
}

# 确认 config.js 真的注入了，避免传上去还是本地相对路径
$cfg = Get-Content -LiteralPath (Join-Path $dist 'config.js') -Raw
if ($cfg -match "mediaBase:\s*''") {
  throw "dist/config.js 的 mediaBase 仍是空字符串，音频会请求本站路径并 404"
}
Write-Host "       dist/config.js 已注入 mediaBase ✓" -ForegroundColor Green

if ($SkipDeploy) { Write-Host "`n已跳过发布（-SkipDeploy）。" -ForegroundColor Yellow; return }

# ---------- 2. 凭证 ----------
if (-not $env:CLOUDFLARE_API_TOKEN) {
  throw @'
缺少环境变量 CLOUDFLARE_API_TOKEN。
在 Cloudflare Dash → My Profile → API Tokens 建一个带 Pages:Edit 的 token，然后：
  $env:CLOUDFLARE_API_TOKEN = '<token>'
  $env:CLOUDFLARE_ACCOUNT_ID = '<account id>'
'@
}
if (-not $env:CLOUDFLARE_ACCOUNT_ID) {
  Write-Warning '没设 CLOUDFLARE_ACCOUNT_ID，wrangler 可能要求交互选择账号。可从 Dash 右侧边栏的 Account ID 复制。'
}

$npx = Get-Command npx -ErrorAction SilentlyContinue
if (-not $npx) { throw '找不到 npx。需要先装 Node.js 18+（https://nodejs.org）。' }

# ---------- 3. 发布 ----------
Write-Host "`n[2/3] 确认 Pages 项目 $PagesProject" -ForegroundColor Cyan
# 已存在会报错，属正常，忽略即可
& npx --yes wrangler@latest pages project create $PagesProject --production-branch $Branch 2>&1 |
  Where-Object { $_ -notmatch 'already exists|already been taken' }
Write-Host '      项目就绪 ✓' -ForegroundColor Green

Write-Host "`n[3/3] 上传 dist 并发布" -ForegroundColor Cyan
& npx --yes wrangler@latest pages deploy $dist `
    --project-name $PagesProject `
    --branch $Branch `
    --commit-dirty=true
if ($LASTEXITCODE -ne 0) { throw "wrangler 发布失败（exit $LASTEXITCODE）" }

Write-Host "`n发布完成。" -ForegroundColor Green
Write-Host "  预览地址 : https://$Branch.$PagesProject.pages.dev"
Write-Host "  生产地址 : https://$PagesProject.pages.dev"
Write-Host ''
Write-Host '接着去 Pages 项目 → Custom domains 绑定自己的域名（手册第 6 步）。' -ForegroundColor Yellow
