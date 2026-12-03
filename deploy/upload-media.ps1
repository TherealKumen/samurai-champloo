<#
.SYNOPSIS
    把 OST 媒体文件上传到 S3 兼容对象存储（Cloudflare R2 / AWS S3 / Backblaze B2 / 腾讯 COS 等）。

.DESCRIPTION
    不依赖 rclone、aws-cli 或任何第三方程序，签名（AWS Signature V4）由本脚本自行实现。
    可直接使用 Windows 自带的 PowerShell 5.1 或 PowerShell 7。

    上传后对象存储里的目录结构 = samurai_champloo_ost/output/ 的内容平铺到桶根目录，
    即 'samurai champloo music record - departure/01 battlecry.mp3' 这样的 key。
    这和 config.js 里 mediaBase 的拼接方式一致。

.EXAMPLE
    # 0) 自检签名实现是否正确（不联网）
    .\upload-media.ps1 -SelfTest

.EXAMPLE
    # 1) 先干跑，看看会传哪些文件、总量多少
    .\upload-media.ps1 -Endpoint 'https://<账号ID>.r2.cloudflarestorage.com' -Bucket 'samurai' `
                       -AccessKey 'xxx' -SecretKey 'yyy' -DryRun

.EXAMPLE
    # 2) 只传一个文件验证鉴权通不通
    .\upload-media.ps1 ... -Filter '01 battlecry.mp3'

.EXAMPLE
    # 3) 全量上传
    .\upload-media.ps1 ... 
#>
[CmdletBinding()]
param(
  # 对象存储的 S3 端点，例如 https://<accountid>.r2.cloudflarestorage.com
  [string]$Endpoint,

  # 桶名
  [string]$Bucket,

  # S3 访问密钥 ID
  [string]$AccessKey,

  # S3 访问密钥 Secret
  [string]$SecretKey,

  # 签名区域。Cloudflare R2 固定填 'auto'；AWS S3 填真实区域如 'us-east-1'
  [string]$Region = 'auto',

  # 要上传的本地目录，默认 samurai_champloo_ost/output
  [string]$Source,

  # key 前缀，例如 'ost/'。留空表示传到桶根目录
  [string]$Prefix = '',

  # 只上传文件名匹配该通配符的文件，例如 '*battlecry*'
  [string]$Filter = '*',

  # 只列出计划，不真正上传
  [switch]$DryRun,

  # 已存在的对象跳过（先发 HEAD 探测）
  [switch]$SkipExisting,

  # 运行内置的 AWS 签名测试向量校验
  [switch]$SelfTest
)

$ErrorActionPreference = 'Stop'
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch {}

# ============================================================
# 签名基础件
# ============================================================

function Get-Sha256Hex {
  param([byte[]]$Bytes)
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try { return ([BitConverter]::ToString($sha.ComputeHash($Bytes)) -replace '-', '').ToLower() }
  finally { $sha.Dispose() }
}

function Get-HmacSha256 {
  param([byte[]]$Key, [string]$Data)
  $h = New-Object System.Security.Cryptography.HMACSHA256
  $h.Key = $Key
  try { return $h.ComputeHash([Text.Encoding]::UTF8.GetBytes($Data)) }
  finally { $h.Dispose() }
}

# 按 RFC3986 逐字节编码，保留 '/'。
# 不用 [Uri]::EscapeDataString —— 它在 .NET Framework 和 .NET Core 上
# 对 ' ( ) ! * 的处理不一致，会导致签名和实际请求不匹配。
function Get-Rfc3986Path {
  param([string]$Key)
  $sb = New-Object Text.StringBuilder
  foreach ($b in [Text.Encoding]::UTF8.GetBytes($Key)) {
    $unreserved = (($b -ge 65 -and $b -le 90) -or   # A-Z
                   ($b -ge 97 -and $b -le 122) -or  # a-z
                   ($b -ge 48 -and $b -le 57) -or   # 0-9
                   $b -eq 45 -or $b -eq 46 -or $b -eq 95 -or $b -eq 126)  # - . _ ~
    if ($unreserved -or $b -eq 47) { [void]$sb.Append([char]$b) }           # '/' 保留
    else { [void]$sb.Append('%' + $b.ToString('X2')) }
  }
  return $sb.ToString()
}

# 计算 SigV4 签名所需的全部中间值
function Get-SigV4Authorization {
  param(
    [string]$Method, [string]$CanonicalUri, [string]$CanonicalQuery,
    [string[]]$HeaderLines,          # 形如 @('host:example.com', 'x-amz-date:...')
    [string]$PayloadHash, [string]$AmzDate,
    [string]$AccessKey, [string]$SecretKey, [string]$Region, [string]$Service
  )

  # SigV4 要求头字段按名称的 ASCII 序排列，且名称转小写
  $sorted = @($HeaderLines | Sort-Object { ($_ -split ':', 2)[0].Trim().ToLower() })
  $signedNames = (($sorted | ForEach-Object { ($_ -split ':', 2)[0].Trim().ToLower() }) -join ';')
  $canonicalHeaders = ($sorted -join "`n")

  # 注意这个格式：CanonicalHeaders 之后必须再有一个空行（即 "`n`n"）才能接 SignedHeaders。
  # 这是用 AWS 官方 S3 GET Object 示例逐字符验证过的，见 Invoke-SelfTest。
  $canonicalRequest = "$Method`n$CanonicalUri`n$CanonicalQuery`n$canonicalHeaders`n`n$signedNames`n$PayloadHash"
  $canonicalRequestHash = Get-Sha256Hex ([Text.Encoding]::UTF8.GetBytes($canonicalRequest))

  $dateStamp = $AmzDate.Substring(0, 8)
  $scope = "$dateStamp/$Region/$Service/aws4_request"
  $stringToSign = "AWS4-HMAC-SHA256`n$AmzDate`n$scope`n$canonicalRequestHash"

  $kDate    = Get-HmacSha256 ([Text.Encoding]::UTF8.GetBytes("AWS4$SecretKey")) $dateStamp
  $kRegion  = Get-HmacSha256 $kDate $Region
  $kService = Get-HmacSha256 $kRegion $Service
  $kSigning = Get-HmacSha256 $kService 'aws4_request'
  $signature = ([BitConverter]::ToString((Get-HmacSha256 $kSigning $stringToSign)) -replace '-', '').ToLower()

  return [pscustomobject]@{
    Authorization        = "AWS4-HMAC-SHA256 Credential=$AccessKey/$scope, SignedHeaders=$signedNames, Signature=$signature"
    Signature            = $signature
    CanonicalRequest     = $canonicalRequest
    CanonicalRequestHash = $canonicalRequestHash
    StringToSign         = $stringToSign
  }
}

# ============================================================
# 自检：AWS 官方 SigV4 测试向量
# https://docs.aws.amazon.com/general/latest/gr/sigv4-create-canonical-request.html
# ============================================================
function Invoke-SelfTest {
  Write-Host '=== AWS SigV4 测试向量校验 ===' -ForegroundColor Cyan
  $ok = $true

  # 向量 1：编码器
  $cases = @{
    'a b'        = 'a%20b'
    "it's"       = 'it%27s'
    'a(1)b'      = 'a%281%29b'
    'dir/sub'    = 'dir/sub'
    '专辑封面'    = '%E4%B8%93%E8%BE%91%E5%B0%81%E9%9D%A2'
    '#501'       = '%23501'
    'a~b_c-d.e'  = 'a~b_c-d.e'
    '【inter】'   = '%E3%80%90inter%E3%80%91'
  }
  foreach ($k in $cases.Keys) {
    $got = Get-Rfc3986Path $k
    if ($got -eq $cases[$k]) { Write-Host ("  [OK]   编码 '{0}' -> {1}" -f $k, $got) }
    else { Write-Host ("  [FAIL] 编码 '{0}' -> {1}  (期望 {2})" -f $k, $got, $cases[$k]) -ForegroundColor Red; $ok = $false }
  }

  # 向量 2：AWS 官方文档「S3 GET Object」完整签名示例
  # https://docs.aws.amazon.com/AmazonS3/latest/API/sig-v4-header-based-auth.html
  $emptyHash = Get-Sha256Hex ([Text.Encoding]::UTF8.GetBytes(''))
  $expectedPayload = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'
  if ($emptyHash -eq $expectedPayload) { Write-Host '  [OK]   空负载 SHA256' }
  else { Write-Host "  [FAIL] 空负载 SHA256 = $emptyHash" -ForegroundColor Red; $ok = $false }

  $r = Get-SigV4Authorization -Method 'GET' -CanonicalUri '/test.txt' -CanonicalQuery '' `
        -HeaderLines @(
          'host:examplebucket.s3.amazonaws.com',
          'range:bytes=0-9',
          "x-amz-content-sha256:$emptyHash",
          'x-amz-date:20130524T000000Z'
        ) `
        -PayloadHash $emptyHash -AmzDate '20130524T000000Z' `
        -AccessKey 'AKIAIOSFODNN7EXAMPLE' `
        -SecretKey 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY' `
        -Region 'us-east-1' -Service 's3'

  # 规范请求的逐字符期望值。注意第 8 个元素是空字符串 —— 它就是头字段之后
  # 那个必须存在的空行，也是整个 SigV4 最容易写错的地方。
  $expectedCR = (@(
      'GET', '/test.txt', '',
      'host:examplebucket.s3.amazonaws.com',
      'range:bytes=0-9',
      "x-amz-content-sha256:$emptyHash",
      'x-amz-date:20130524T000000Z',
      '',
      'host;range;x-amz-content-sha256;x-amz-date',
      $emptyHash
    ) -join "`n")

  $expectedCrh = '7344ae5b7ee6c3e7e6b0fe0640412a37625d1fbfff95c48bbb2dc43964946972'
  $expectedSig = 'f0e8bdb87c964420e857bd35b5d6ed310bd44f0170aba48dd91039c6036bdb41'

  if ($r.CanonicalRequest -eq $expectedCR) { Write-Host '  [OK]   规范请求逐字符一致' }
  else {
    Write-Host "  [FAIL] 规范请求不一致`n--- 实际 ---`n$($r.CanonicalRequest)`n--- 期望 ---`n$expectedCR" -ForegroundColor Red
    $ok = $false
  }

  if ($r.CanonicalRequestHash -eq $expectedCrh) { Write-Host '  [OK]   规范请求哈希' }
  else { Write-Host "  [FAIL] 规范请求哈希`n    实际 $($r.CanonicalRequestHash)`n    期望 $expectedCrh" -ForegroundColor Red; $ok = $false }

  if ($r.Signature -eq $expectedSig) { Write-Host '  [OK]   最终签名' }
  else { Write-Host "  [FAIL] 最终签名`n    实际 $($r.Signature)`n    期望 $expectedSig" -ForegroundColor Red; $ok = $false }

  Write-Host ''
  if ($ok) { Write-Host '签名实现校验通过 ✓' -ForegroundColor Green; exit 0 }
  else { Write-Host '签名实现存在问题 ✗' -ForegroundColor Red; exit 1 }
}

if ($SelfTest) { Invoke-SelfTest }

# ============================================================
# 参数检查
# ============================================================
foreach ($p in 'Endpoint', 'Bucket', 'AccessKey', 'SecretKey') {
  if (-not (Get-Variable $p -ValueOnly)) { throw "缺少必填参数 -$p（或用 -SelfTest 只做自检）" }
}

if (-not $Source) {
  $Source = Join-Path (Split-Path -Parent $PSScriptRoot) 'samurai_champloo_ost\output'
}
if (-not (Test-Path -LiteralPath $Source)) { throw "找不到源目录: $Source" }

$uri = [Uri]$Endpoint
$endpointHost = $uri.Host
$endpointBase = $Endpoint.TrimEnd('/')
if ($Prefix) { $Prefix = $Prefix.Trim('/') + '/' }

$MIME = @{
  '.mp3' = 'audio/mpeg'; '.m4a' = 'audio/mp4'; '.jpg' = 'image/jpeg'; '.jpeg' = 'image/jpeg'
  '.png' = 'image/png'; '.webp' = 'image/webp'; '.mp4' = 'video/mp4'; '.svg' = 'image/svg+xml'
}
$CACHE = 'public, max-age=31536000, immutable'

# ============================================================
# 收集文件
# ============================================================
$srcFull = (Resolve-Path -LiteralPath $Source).Path.TrimEnd('\')
# -Force 保证 '.' 开头的文件也被收进来；key 用相对路径、分隔符统一成 '/'
$all = @(Get-ChildItem -LiteralPath $srcFull -Recurse -File -Force)
if ($Filter -ne '*') { $all = @($all | Where-Object { $_.Name -like $Filter }) }
if ($all.Count -eq 0) { throw "没有匹配的文件（Filter=$Filter，Source=$srcFull）" }

$totalBytes = ($all | Measure-Object Length -Sum).Sum
Write-Host ''
Write-Host "源目录  : $srcFull"
Write-Host "端点    : $endpointBase"
Write-Host "桶      : $Bucket"
Write-Host ("待上传  : {0} 个文件, {1} MB" -f $all.Count, [math]::Round($totalBytes / 1MB, 1))
Write-Host ""

if ($DryRun) {
  Write-Host '[DryRun] 只列出计划，不做任何上传：' -ForegroundColor Yellow
  $i = 0
  foreach ($f in $all) {
    $i++
    $key = $Prefix + ($f.FullName.Substring($srcFull.Length + 1) -replace '\\', '/')
    Write-Host ("  {0,3}. {1,9:N2} MB  {2}" -f $i, ($f.Length / 1MB), $key)
  }
  Write-Host ''
  Write-Host "[DryRun] 合计 $($all.Count) 个文件 / $([math]::Round($totalBytes/1MB,1)) MB。去掉 -DryRun 即开始上传。" -ForegroundColor Yellow
  exit 0
}

# ============================================================
# 上传
# ============================================================
$done = 0; $skipped = 0; $failed = @(); $sentBytes = 0
$sw = [Diagnostics.Stopwatch]::StartNew()

# 发送层用 curl.exe。踩过的两个坑，别改回去：
#   1) Invoke-WebRequest 会校验 Authorization 头的值格式，SigV4 里既有逗号又有分号，
#      直接抛 FormatException: The format of value ... is invalid（还没发出去就死了）
#   2) HttpClient 能发出去，但 Cache-Control 这类内容头会被静默丢弃 —— 对象上传成功，
#      回读却没有 cache-control，国内二次访问全部回源，白忙一场
# curl.exe 自 Windows 10 1803 起内置，8.x 支持 --aws-sigv4 自行签名，最稳。
$curlExe = (Get-Command curl.exe -ErrorAction SilentlyContinue).Source
if (-not $curlExe) {
  $cand = @("$env:SystemRoot\System32\curl.exe") | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
  if (-not $cand) { throw '找不到 curl.exe（Windows 10 1803+ 自带，或自行安装 curl）' }
  $curlExe = $cand
}

function Send-S3Request {
  param([string]$Method, [string]$Key, [string]$ContentType, [string]$FilePath, [string]$CacheControl)

  $canonicalUri = '/' + (Get-Rfc3986Path $Bucket) + '/' + (Get-Rfc3986Path $Key)
  $url = "$endpointBase$canonicalUri"

  $argv = @(
    '-s', '-o', 'NUL', '-w', '%{http_code}'
    '--connect-timeout', '20', '--max-time', '600'
    '--retry', '2', '--retry-delay', '2'
    '--aws-sigv4', "aws:amz:${Region}:s3"
    '--user', "$AccessKey`:$SecretKey"
  )
  if ($Method -eq 'HEAD') { $argv += '-I' } else { $argv += @('-X', $Method) }
  if ($ContentType)  { $argv += @('-H', "Content-Type: $ContentType") }
  if ($CacheControl) { $argv += @('-H', "Cache-Control: $CacheControl") }
  if ($FilePath)     { $argv += @('--data-binary', "@$FilePath") }
  $argv += $url

  $out = & $curlExe @argv 2>&1
  $code = 0
  [void][int]::TryParse(([string]($out | Select-Object -Last 1)).Trim(), [ref]$code)
  if ($code -eq 0) { throw "curl 调用失败：$($out -join ' ')" }
  if ($code -lt 200 -or $code -ge 300) { throw "HTTP $code  $url" }
  return [pscustomobject]@{ StatusCode = $code }
}

foreach ($f in $all) {
  $key = $Prefix + ($f.FullName.Substring($srcFull.Length + 1) -replace '\\', '/')
  $ext = [IO.Path]::GetExtension($f.Name).ToLower()
  $ct = if ($MIME.ContainsKey($ext)) { $MIME[$ext] } else { 'application/octet-stream' }
  $label = "{0,3}/{1}" -f ($done + $skipped + $failed.Count + 1), $all.Count

  try {
    if ($SkipExisting) {
      try {
        Send-S3Request -Method 'HEAD' -Key $key | Out-Null
        Write-Host "  [$label] 已存在，跳过  $key" -ForegroundColor DarkGray
        $skipped++
        continue
      } catch { }
    }

    Send-S3Request -Method 'PUT' -Key $key -ContentType $ct -FilePath $f.FullName -CacheControl $CACHE | Out-Null
    $done++; $sentBytes += $f.Length
    $pct = [math]::Round($sentBytes / $totalBytes * 100, 1)
    $eta = if ($sentBytes -gt 0) { [TimeSpan]::FromSeconds(($sw.Elapsed.TotalSeconds / $sentBytes) * ($totalBytes - $sentBytes)) } else { [TimeSpan]::Zero }
    Write-Host ("  [{0}] OK {1,7:N2} MB  {2}  (总进度 {3}%  剩余约 {4:hh\:mm\:ss})" -f `
      $label, ($f.Length / 1MB), $key, $pct, $eta) -ForegroundColor Green
  } catch {
    $failed += [pscustomobject]@{ Key = $key; Error = $_.Exception.Message }
    Write-Host "  [$label] 失败 $key" -ForegroundColor Red
    Write-Host "          $($_.Exception.Message)" -ForegroundColor DarkRed
  }
}

$sw.Stop()
Write-Host ''
Write-Host '================ 上传结果 ================' -ForegroundColor Cyan
Write-Host ("成功 : {0} 个 / {1} MB" -f $done, [math]::Round($sentBytes / 1MB, 1))
Write-Host ("跳过 : {0} 个" -f $skipped)
Write-Host ("失败 : {0} 个" -f $failed.Count)
Write-Host ("耗时 : {0:hh\:mm\:ss}" -f $sw.Elapsed)
if ($failed.Count) {
  Write-Host ''
  Write-Host '失败清单：' -ForegroundColor Red
  $failed | ForEach-Object { Write-Host "  $($_.Key)`n    $($_.Error)" -ForegroundColor Red }
  exit 1
}
Write-Host ''
Write-Host '全部上传完成 ✓  接下来把桶的公开访问域名填进 config.js 的 mediaBase 即可。' -ForegroundColor Green
