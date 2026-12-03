<#
.SYNOPSIS
    上线后验证：把 ost-data.js 里的 85 条媒体路径，按线上 mediaBase 逐条 HEAD 一遍。

.DESCRIPTION
    解决三个问题：
      1. 有没有漏传（404）
      2. 桶里 key 结构对不对（是不是多/少了一层 output/）
      3. 元数据对不对（content-type、cache-control、accept-ranges）

    另外单独对第一首 mp3 发一个 Range 请求，确认返回 206 —— 拖播放进度条靠它。

.EXAMPLE
    .\verify-live.ps1 -MediaBase 'https://media.samurai-champloo.cc.cd/'

.EXAMPLE
    # 只看失败的
    .\verify-live.ps1 -MediaBase 'https://media.samurai-champloo.cc.cd/' -OnlyFails
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$MediaBase,
  [int]$TimeoutSec = 30,
  [switch]$OnlyFails
)

$ErrorActionPreference = 'Stop'
if ($MediaBase -notmatch '/$') { $MediaBase += '/' }

$projRoot = Split-Path -Parent $PSScriptRoot
$dataPath = Join-Path $projRoot 'ost-data.js'
if (-not (Test-Path -LiteralPath $dataPath)) { throw "找不到 ost-data.js: $dataPath" }

$PREFIX = 'samurai_champloo_ost/output/'
$raw = Get-Content -LiteralPath $dataPath -Raw
$items = [regex]::Matches($raw, '"(?:cover|file)"\s*:\s*"([^"]+)"') | ForEach-Object { $_.Groups[1].Value }
$items = @($items | Where-Object { $_.StartsWith($PREFIX) } | Select-Object -Unique)

if ($items.Count -eq 0) { throw "ost-data.js 里没找到 $PREFIX 开头的路径" }

function Get-LiveUrl([string]$p) {
  $rel = $p.Substring($PREFIX.Length)
  # 和浏览器 encodeURI 等价：保留 / ? & = 等，编码空格、中文、括号
  $enc = [System.Uri]::EscapeUriString($rel).Replace('#', '%23')
  return $MediaBase + $enc
}

Add-Type -AssemblyName System.Net.Http -ErrorAction SilentlyContinue
$http = [System.Net.Http.HttpClient]::new()
$http.Timeout = [TimeSpan]::FromSeconds($TimeoutSec)

Write-Host ''
Write-Host "媒体根地址 : $MediaBase"
Write-Host "引用条目   : $($items.Count)"
Write-Host ''

$ok = 0; $bad = 0; $fails = @(); $noCache = 0; $totalBytes = 0
$i = 0
foreach ($p in $items) {
  $i++
  $url = Get-LiveUrl $p
  $label = $p.Substring($PREFIX.Length)
  try {
    $req = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Head, $url)
    try {
      $resp = $http.SendAsync($req).GetAwaiter().GetResult()
      $code = [int]$resp.StatusCode
      $len = $resp.Content.Headers.ContentLength
      $ct = if ($resp.Content.Headers.ContentType) { $resp.Content.Headers.ContentType.MediaType } else { '' }
      $cc = ($resp.Content.Headers.CacheControl | ForEach-Object { $_.ToString() })
      $ar = if ($resp.Headers.AcceptRanges.Count) { $resp.Headers.AcceptRanges -join ',' } else { '' }
      $resp.Dispose()

      if ($code -ge 200 -and $code -lt 300) {
        $ok++
        $totalBytes += [long]$len
        if (-not $cc -or $cc -match 'max-age=0') { $noCache++ }
        if (-not $OnlyFails) {
          Write-Host ("  [{0,3}/{1}] {2}  {3,7:N2} MB  ct={4,-11} cc={5}" -f `
              $i, $items.Count, $code, ([double]$len / 1MB), $ct, $cc) -ForegroundColor Green
        }
      } else {
        $bad++
        $fails += [pscustomobject]@{ Url = $url; Code = $code }
        Write-Host ("  [{0,3}/{1}] {2}  {3}" -f $i, $items.Count, $code, $label) -ForegroundColor Red
      }
    } finally { $req.Dispose() }
  } catch {
    $bad++
    $fails += [pscustomobject]@{ Url = $url; Code = $_.Exception.Message }
    Write-Host ("  [{0,3}/{1}] ERR  {2}`n        {3}" -f $i, $items.Count, $label, $_.Exception.Message) -ForegroundColor Red
  }
}

# ---- Range 请求：确认支持分段（拖进度条）----
$firstMp3 = $items | Where-Object { $_ -like '*.mp3' } | Select-Object -First 1
$rangeOk = $null
if ($firstMp3) {
  $url = Get-LiveUrl $firstMp3
  $req = [System.Net.Http.HttpRequestMessage]::new([System.Net.Http.HttpMethod]::Get, $url)
  try {
    $req.Headers.Range = [System.Net.Http.Headers.RangeHeaderValue]::new(0, 1023)
    $resp = $http.SendAsync($req).GetAwaiter().GetResult()
    $rangeOk = [int]$resp.StatusCode
    $resp.Dispose()
  } finally { $req.Dispose() }
}

$http.Dispose()

Write-Host ''
Write-Host '================ 验证结果 ================' -ForegroundColor Cyan
Write-Host ("成功 : {0} / {1}" -f $ok, $items.Count)
Write-Host ("失败 : {0}" -f $bad)
Write-Host ("总大小 : {0:N1} MB" -f ($totalBytes / 1MB))
if ($noCache -gt 0) {
  Write-Host ("没有长缓存的条目 : {0}  （正常应为 0，检查上传时是否带上了 Cache-Control）" -f $noCache) -ForegroundColor Yellow
}
if ($rangeOk -ne $null) {
  if ($rangeOk -eq 206) { Write-Host "Range 分段请求 : 206 ✓（可拖动进度条）" -ForegroundColor Green }
  else { Write-Host "Range 分段请求 : $rangeOk ✗（应为 206，拖动进度条会失败）" -ForegroundColor Red }
}

if ($bad -gt 0) {
  Write-Host ''
  Write-Host '失败清单：' -ForegroundColor Red
  $fails | ForEach-Object { Write-Host ("  {0}`n    {1}" -f $_.Url, $_.Code) -ForegroundColor Red }
  Write-Host ''
  Write-Host '常见原因：' -ForegroundColor Yellow
  Write-Host '  404 → 桶里没有这个 key；检查是不是多/少了一层 output/'
  Write-Host '  403 → 桶没绑自定义域名，或域名还没生效'
  Write-Host '  ERR → DNS 未解析 / 证书未签发'
  exit 1
}

Write-Host ''
Write-Host '全部通过 ✓' -ForegroundColor Green
