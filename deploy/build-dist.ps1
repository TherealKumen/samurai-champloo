<#
  打包上线用的 dist 目录。

  只复制脚本真正引用的资源：
    - 排除 ART BOOK/ 下 32 张原始 PNG（38MB，script.js 用的是 ART BOOK/opt/，原图未被引用）
    - 排除 character/ story/ 的原始大图（脚本用的是各自的 opt/ 目录）
  wallpaper/ 整目录保留，因为灯箱的「DOWNLOAD ↓」按钮指向 wallpaper/ 下的原图。

  用法：
    .\build-dist.ps1                                              # 本地预览（mediaBase 留空）
    .\build-dist.ps1 -MediaBase 'https://media.example.com/'      # 生产打包
    .\build-dist.ps1 -MediaBase 'https://media.example.com/' -OutDir 'D:\out\champloo'
#>
[CmdletBinding()]
param(
  [string]$MediaBase = '',
  [string]$OutDir = ''
)

$ErrorActionPreference = 'Stop'
$src = Split-Path -Parent $PSScriptRoot
if (-not $OutDir) { $OutDir = Join-Path $src 'dist' }

# ---------- 1. 清理 ----------
if (Test-Path -LiteralPath $OutDir) {
  Remove-Item -LiteralPath $OutDir -Recurse -Force
}
New-Item -ItemType Directory -Path $OutDir -Force | Out-Null

# ---------- 2. 站点根文件 ----------
$rootFiles = 'index.html', 'style.css', 'script.js', 'ost-data.js', 'config.js', 'favicon.svg'
foreach ($f in $rootFiles) {
  $p = Join-Path $src $f
  if (-not (Test-Path -LiteralPath $p)) { throw "缺少站点文件: $f" }
  Copy-Item -LiteralPath $p -Destination $OutDir -Force
}

# ---------- 2.5 Cloudflare Pages 响应头 ----------
# _headers 必须是 dist 根目录下的字面文件，Pages 构建时才会读取。
$headersSrc = Join-Path $PSScriptRoot '_headers'
if (Test-Path -LiteralPath $headersSrc) {
  Copy-Item -LiteralPath $headersSrc -Destination $OutDir -Force
} else {
  Write-Warning "缺少 deploy\_headers，线上会退回 Pages 默认的 max-age=0（每张图都要重新校验）"
}

# ---------- 3. 资源目录 ----------
# robocopy 退出码 0-7 都属正常（1=有文件被复制），>=8 才是真失败
function Copy-Tree([string]$From, [string]$To) {
  if (-not (Test-Path -LiteralPath $From)) { throw "缺少资源目录: $From" }
  robocopy $From $To /E /NFL /NDL /NJH /NJS /NP | Out-Null
  if ($LASTEXITCODE -ge 8) { throw "robocopy 失败 (exit $LASTEXITCODE): $From" }
}

Copy-Tree (Join-Path $src 'wallpaper')      (Join-Path $OutDir 'wallpaper')
Copy-Tree (Join-Path $src 'ART BOOK\opt')   (Join-Path $OutDir 'ART BOOK\opt')
Copy-Tree (Join-Path $src 'character\opt')  (Join-Path $OutDir 'character\opt')
Copy-Tree (Join-Path $src 'story\opt')      (Join-Path $OutDir 'story\opt')

# ---------- 4. 写入生产 mediaBase ----------
if ($MediaBase) {
  if ($MediaBase -notmatch '/$') { $MediaBase += '/' }
  $cfgPath = Join-Path $OutDir 'config.js'
  $cfg = Get-Content -LiteralPath $cfgPath -Raw -Encoding UTF8
  if ($cfg -notmatch "mediaBase:\s*''") { throw "config.js 里找不到 mediaBase: '' 这一行，无法注入" }
  # 用 .Replace() 而非 -replace，避免 URL 里的 $ 被当成正则替换组
  $cfg = $cfg.Replace("mediaBase: ''", "mediaBase: '$MediaBase'")
  Set-Content -LiteralPath $cfgPath -Value $cfg -Encoding utf8 -NoNewline
}

# ---------- 5. 报告 ----------
$files = @(Get-ChildItem -LiteralPath $OutDir -Recurse -File)
$sum = ($files | Measure-Object Length -Sum).Sum
Write-Host ''
Write-Host "dist 目录 : $OutDir"
Write-Host ("文件数量 : {0}" -f $files.Count)
Write-Host ("自身体积 : {0} MB" -f [math]::Round($sum / 1MB, 2))
if ($MediaBase) {
  Write-Host "mediaBase: $MediaBase  (音频走 CDN)"
} else {
  Write-Host "mediaBase: ''  (本地预览模式，音频仍指向 samurai_champloo_ost/output/)"
}
