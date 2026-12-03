<#
.SYNOPSIS
    把 OST 音频重编码到更低的码率，生成一份"轻量版"媒体目录，供上传使用。

.DESCRIPTION
    为什么要做：现在 77 首 mp3 平均约 255 kbps、共 539 MB，一首约 7 MB。
    Cloudflare 到国内的跨境线路在晚高峰只有 1-3 MB/s，一首歌要缓冲 3-10 秒，
    这是全站唯一的速度瓶颈（站点本体只有 28 MB，且大部分是只在点下载时才碰的原图）。

    160 kbps 的 mp3 约能减到原来的 60%（约 330 MB），128 kbps 约减到 48%（约 270 MB）。
    文件名、目录结构、ID3 标签、内嵌封面全部保持不变，所以 ost-data.js、upload-media.ps1
    都不用改 —— 只是把上传源目录换成这里生成的目录。

    原目录不会被修改。

.EXAMPLE
    # 先看能省多少，不实际编码
    .\optimize-media.ps1 -DryRun

.EXAMPLE
    # 编码到 160 kbps
    .\optimize-media.ps1 -Bitrate 160k

.EXAMPLE
    # 再压缩一点
    .\optimize-media.ps1 -Bitrate 128k -OutDir 'deploy\_media-lite-128'
#>
[CmdletBinding()]
param(
  # 源媒体目录，默认 samurai_champloo_ost/output
  [string]$Source,

  # 输出目录，默认 deploy/_media-lite
  [string]$OutDir,

  # mp3 目标码率：128k / 160k / 192k
  [ValidateSet('96k', '128k', '160k', '192k')]
  [string]$Bitrate = '160k',

  # 只处理文件名匹配该通配符的文件
  [string]$Filter = '*.mp3',

  # 已存在且比源文件新的输出跳过
  [switch]$SkipExisting,

  # 只估算，不编码
  [switch]$DryRun
)

$ErrorActionPreference = 'Stop'

if (-not $Source) {
  $Source = Join-Path (Split-Path -Parent $PSScriptRoot) 'samurai_champloo_ost\output'
}
if (-not $OutDir) { $OutDir = Join-Path $PSScriptRoot '_media-lite' }
if (-not (Test-Path -LiteralPath $Source)) { throw "找不到源目录: $Source" }

$ffmpeg = (Get-Command ffmpeg -ErrorAction SilentlyContinue).Source
$ffprobe = (Get-Command ffprobe -ErrorAction SilentlyContinue).Source
if (-not $ffmpeg -or -not $ffprobe) {
  throw '需要 ffmpeg 和 ffprobe。Windows 上最省事的装法： winget install Gyan.FFmpeg'
}

$kbps = [int]($Bitrate -replace 'k$', '')
$srcFull = (Resolve-Path -LiteralPath $Source).Path.TrimEnd('\')

$files = @(Get-ChildItem -LiteralPath $srcFull -Recurse -File -Filter $Filter)
if ($files.Count -eq 0) { throw "没有匹配 $Filter 的文件：$srcFull" }

$totalIn = ($files | Measure-Object Length -Sum).Sum

Write-Host ''
Write-Host "源目录   : $srcFull"
Write-Host "输出目录 : $OutDir"
Write-Host "目标码率 : $Bitrate"
Write-Host ("待处理   : {0} 个文件 / {1:N1} MB" -f $files.Count, ($totalIn / 1MB))

if ($DryRun) {
  Write-Host "`n[DryRun] 逐个估算（读时长，不改文件）：" -ForegroundColor Yellow
  $est = 0
  $i = 0
  foreach ($f in $files) {
    $i++
    $dur = [double](& $ffprobe -v error -show_entries format=duration -of csv=p=0 $f.FullName)
    $bytes = $dur * $kbps * 1000 / 8
    $est += $bytes
    Write-Host ("  {0,3}. {1,6:N1} MB -> {2,5:N1} MB   {3}" -f $i, ($f.Length / 1MB), ($bytes / 1MB), $f.Name)
  }
  Write-Host ''
  Write-Host ("合计 : {0:N0} MB -> {1:N0} MB  （省 {2:N0} MB，{3:P0}）" -f `
      ($totalIn / 1MB), ($est / 1MB), (($totalIn - $est) / 1MB), (1 - $est / $totalIn)) -ForegroundColor Cyan
  Write-Host "去掉 -DryRun 即开始编码。" -ForegroundColor Yellow
  exit 0
}

New-Item -ItemType Directory -Path $OutDir -Force | Out-Null

$done = 0; $skipped = 0; $failed = @(); $outBytes = 0
$sw = [Diagnostics.Stopwatch]::StartNew()

foreach ($f in $files) {
  $rel = $f.FullName.Substring($srcFull.Length + 1)
  $dst = Join-Path $OutDir $rel
  $dstDir = Split-Path -Parent $dst
  if (-not (Test-Path -LiteralPath $dstDir)) { New-Item -ItemType Directory -Path $dstDir -Force | Out-Null }

  $label = "{0,3}/{1}" -f ($done + $skipped + $failed.Count + 1), $files.Count

  if ($SkipExisting -and (Test-Path -LiteralPath $dst)) {
    $d = Get-Item -LiteralPath $dst
    if ($d.LastWriteTime -ge $f.LastWriteTime -and $d.Length -gt 0) {
      Write-Host "  [$label] 已存在，跳过  $rel" -ForegroundColor DarkGray
      $skipped++; $outBytes += $d.Length
      continue
    }
  }

  # -map 0 保留全部流（ID3、内嵌封面都带上），只把音频重编码
  & $ffmpeg -hide_banner -loglevel error -y -i $f.FullName `
      -map 0 -c copy -c:a libmp3lame -b:a $Bitrate -id3v2_version 3 `
      $dst 2>&1 | ForEach-Object { Write-Host "          $_" -ForegroundColor DarkYellow }

  if ($LASTEXITCODE -ne 0 -or -not (Test-Path -LiteralPath $dst)) {
    $failed += $rel
    Write-Host "  [$label] 失败  $rel" -ForegroundColor Red
    continue
  }

  $newSize = (Get-Item -LiteralPath $dst).Length
  $outBytes += $newSize
  $done++
  Write-Host ("  [{0}] OK {1,6:N1} MB -> {2,5:N1} MB  {3}" -f $label, ($f.Length / 1MB), ($newSize / 1MB), $rel) -ForegroundColor Green
}

$sw.Stop()
Write-Host ''
Write-Host '================ 编码结果 ================' -ForegroundColor Cyan
Write-Host ("成功 : {0} 个" -f $done)
Write-Host ("跳过 : {0} 个" -f $skipped)
Write-Host ("失败 : {0} 个" -f $failed.Count)
Write-Host ("体积 : {0:N0} MB -> {1:N0} MB  （省 {2:N0} MB，{3:P0}）" -f `
    ($totalIn / 1MB), ($outBytes / 1MB), (($totalIn - $outBytes) / 1MB), (1 - $outBytes / $totalIn))
Write-Host ("耗时 : {0:hh\:mm\:ss}" -f $sw.Elapsed)

if ($failed.Count) {
  Write-Host "`n失败清单：" -ForegroundColor Red
  $failed | ForEach-Object { Write-Host "  $_" -ForegroundColor Red }
  exit 1
}

Write-Host ''
Write-Host '下一步：把上传源目录换成这个输出目录（注意 -Source）' -ForegroundColor Yellow
Write-Host "  pwsh -File deploy\upload-media.ps1 -Endpoint '...' -Bucket 'samurai' ``" -ForegroundColor Gray
Write-Host "       -AccessKey '...' -SecretKey '...' -Source '$OutDir'" -ForegroundColor Gray
