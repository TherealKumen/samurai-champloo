<#
.SYNOPSIS
    直接对 R2 桶做体检：逐个 HEAD，确认对象存在、Content-Type 正确、带长缓存头。

.DESCRIPTION
    不需要公开域名，用 S3 签名直接问桶。适合在绑自定义域名之前先确认"东西传对了没有"。

    检查三项：
      1. 对象存在（HEAD 返回 200）
      2. Content-Type 与扩展名匹配（mp3 必须是 audio/mpeg，否则浏览器可能不播）
      3. 带 Cache-Control（没有的话国内二次访问全部回源，非常慢）

.EXAMPLE
    .\verify-r2.ps1 -Endpoint 'https://<账号ID>.r2.cloudflarestorage.com' -Bucket 'samurai' `
                    -AccessKey '<AK>' -SecretKey '<SK>'
#>
[CmdletBinding()]
param(
  [Parameter(Mandatory)][string]$Endpoint,
  [Parameter(Mandatory)][string]$Bucket,
  [Parameter(Mandatory)][string]$AccessKey,
  [Parameter(Mandatory)][string]$SecretKey,
  [string]$Region = 'auto',
  [string]$Source
)

$ErrorActionPreference = 'Stop'

if (-not $Source) {
  $projRoot = Split-Path -Parent $PSScriptRoot
  $Source = Join-Path $projRoot 'samurai_champloo_ost\output'
}
if (-not (Test-Path -LiteralPath $Source)) { throw "找不到源目录: $Source" }

$curlExe = (Get-Command curl.exe -ErrorAction SilentlyContinue).Source
if (-not $curlExe) { throw '找不到 curl.exe（Windows 10 1803+ 自带）' }

$endpointBase = $Endpoint.TrimEnd('/')
$srcFull = (Resolve-Path -LiteralPath $Source).Path.TrimEnd('\')
$files = @(Get-ChildItem -LiteralPath $srcFull -Recurse -File -Force)

$MIME = @{
  '.mp3' = 'audio/mpeg'; '.m4a' = 'audio/mp4'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'
  '.png' = 'image/png'; '.webp' = 'image/webp'; '.mp4' = 'video/mp4'; '.svg' = 'image/svg+xml'
}

function ConvertTo-Rfc3986([string]$s) {
  $sb = New-Object Text.StringBuilder
  foreach ($b in [Text.Encoding]::UTF8.GetBytes($s)) {
    $keep = (($b -ge 65 -and $b -le 90) -or ($b -ge 97 -and $b -le 122) -or
             ($b -ge 48 -and $b -le 57) -or $b -eq 45 -or $b -eq 46 -or $b -eq 95 -or $b -eq 126 -or $b -eq 47)
    if ($keep) { [void]$sb.Append([char]$b) } else { [void]$sb.Append('%' + $b.ToString('X2')) }
  }
  return $sb.ToString()
}

Write-Host ''
Write-Host "桶        : $Bucket"
Write-Host "端点      : $endpointBase"
Write-Host "待检查    : $($files.Count) 个对象"
Write-Host ''

$ok = 0; $missing = @(); $badType = @(); $noCache = @()
$i = 0
foreach ($f in $files) {
  $i++
  $key = ($f.FullName.Substring($srcFull.Length + 1) -replace '\\', '/')
  $url = "$endpointBase/$(ConvertTo-Rfc3986 $Bucket)/$(ConvertTo-Rfc3986 $key)"
  $raw = & $curlExe -s -I --aws-sigv4 "aws:amz:${Region}:s3" --user "$AccessKey`:$SecretKey" $url 2>&1
  $text = ($raw -join "`n")
  $code = if ($text -match 'HTTP/\S+\s+(\d{3})') { [int]$Matches[1] } else { 0 }

  if ($code -ne 200) { $missing += [pscustomobject]@{ Key = $key; Code = $code }; continue }

  $ct = if ($text -match '(?im)^content-type:\s*(\S+)') { $Matches[1] } else { '' }
  $cc = if ($text -match '(?im)^cache-control:\s*(.+)$') { $Matches[1].Trim() } else { '' }
  $want = $MIME[[IO.Path]::GetExtension($f.Name).ToLower()]

  $ok++
  if ($ct -ne $want) { $badType += [pscustomobject]@{ Key = $key; Got = $ct; Want = $want } }
  if (-not $cc) { $noCache += $key }

  if ($i % 15 -eq 0) { Write-Host ("  已检查 {0}/{1}" -f $i, $files.Count) -ForegroundColor DarkGray }
}

Write-Host ''
Write-Host '================ 体检结果 ================' -ForegroundColor Cyan
Write-Host ("OK        : {0} / {1}" -f $ok, $files.Count)
Write-Host ("缺失/异常 : {0}" -f $missing.Count) -ForegroundColor $(if ($missing.Count) { 'Red' } else { 'Green' })
Write-Host ("Content-Type 不匹配 : {0}" -f $badType.Count) -ForegroundColor $(if ($badType.Count) { 'Yellow' } else { 'Green' })
Write-Host ("缺 Cache-Control    : {0}" -f $noCache.Count) -ForegroundColor $(if ($noCache.Count) { 'Yellow' } else { 'Green' })

foreach ($m in $missing)   { Write-Host ("  缺失 HTTP {0}  {1}" -f $m.Code, $m.Key) -ForegroundColor Red }
foreach ($b in $badType)   { Write-Host ("  MIME {0} != {1}  {2}" -f $b.Got, $b.Want, $b.Key) -ForegroundColor Yellow }
foreach ($k in ($noCache | Select-Object -First 5)) { Write-Host "  无缓存头  $k" -ForegroundColor Yellow }

if ($missing.Count -or $badType.Count -or $noCache.Count) { exit 1 }
Write-Host ''
Write-Host '桶内容全部合格 ✓' -ForegroundColor Green
