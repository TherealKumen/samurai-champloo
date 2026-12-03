#requires -Version 7
<#
.SYNOPSIS
    把本仓库推送到 GitHub：自动创建远端仓库 → 推送 main → 可选开启 GitHub Pages。

.DESCRIPTION
    Token 只用于本次命令，不会写进 .git/config 或任何文件。
    推荐 classic PAT，勾选 repo 权限（要开 Pages 还需 workflow 可选）。
    fine-grained PAT 需要：Administration: Read and write、Contents: Read and write。

.EXAMPLE
    pwsh -File deploy/push-to-github.ps1 -Token ghp_xxxxxxxx

.EXAMPLE
    $env:GITHUB_TOKEN = 'ghp_xxxxxxxx'
    pwsh -File deploy/push-to-github.ps1 -EnablePages
#>
param(
    [string]$Token = $env:GITHUB_TOKEN,
    [string]$Owner = 'TherealKumen',
    [string]$Repo = 'samurai-champloo',
    [string]$Description = 'SAMURAI CHAMPLOO 混沌武士同人站 —— 纯 HTML/CSS/JS 静态站点',
    [string]$Branch = 'main',
    [switch]$Private,
    [switch]$EnablePages
)

$ErrorActionPreference = 'Stop'

if (-not $Token) {
    throw '缺少 Token：用 -Token <PAT> 传入，或先设置 $env:GITHUB_TOKEN。'
}

$api = 'https://api.github.com'
$headers = @{
    Authorization          = "Bearer $Token"
    Accept                 = 'application/vnd.github+json'
    'X-GitHub-Api-Version' = '2022-11-28'
    'User-Agent'           = 'samurai-champloo-deploy'
}

function Invoke-GhApi {
    param(
        [Parameter(Mandatory)][string]$Method,
        [Parameter(Mandatory)][string]$Path,
        $Body
    )
    $params = @{ Method = $Method; Uri = "$api$Path"; Headers = $headers }
    if ($null -ne $Body) {
        $params.Body = ($Body | ConvertTo-Json -Depth 6)
        $params.ContentType = 'application/json'
    }
    Invoke-RestMethod @params
}

function Get-StatusCode($err) {
    try { return [int]$err.Exception.Response.StatusCode } catch { return 0 }
}

# ---- 1. 校验身份 ----
$me = Invoke-GhApi -Method GET -Path '/user'
Write-Host "已认证：$($me.login)" -ForegroundColor Cyan
if ($me.login -ne $Owner) {
    Write-Warning "Token 属于 $($me.login)，目标 Owner 是 $Owner。继续使用 $Owner 作为仓库归属。"
}

# ---- 2. 创建仓库（已存在则跳过） ----
$repoUrl = "https://github.com/$Owner/$Repo"
$exists = $true
try {
    $null = Invoke-GhApi -Method GET -Path "/repos/$Owner/$Repo"
} catch {
    if ((Get-StatusCode $_) -eq 404) { $exists = $false } else { throw }
}

if ($exists) {
    Write-Host "仓库已存在，直接推送：$repoUrl" -ForegroundColor Yellow
} else {
    $body = @{
        name        = $Repo
        description = $Description
        private     = [bool]$Private
        has_issues  = $true
        has_wiki    = $false
        auto_init   = $false
    }
    $created = Invoke-GhApi -Method POST -Path '/user/repos' -Body $body
    Write-Host "已创建仓库：$($created.html_url)" -ForegroundColor Green
}

# ---- 3. 推送 ----
$repoRoot = (git -C $PSScriptRoot rev-parse --show-toplevel)
if (-not $repoRoot) { throw "当前目录不是 Git 仓库：$PSScriptRoot" }
Push-Location $repoRoot
try {
    git remote remove origin 2>$null | Out-Null
    git remote add origin "https://github.com/$Owner/$Repo.git"

    # token 只出现在这一条命令里，不落盘
    $authUrl = "https://x-access-token:$Token@github.com/$Owner/$Repo.git"
    Write-Host "推送 $Branch → $repoUrl ..." -ForegroundColor Cyan
    git -c http.postBuffer=524288000 -c http.lowSpeedLimit=1000 -c http.lowSpeedTime=120 push $authUrl "HEAD:refs/heads/$Branch"
    if ($LASTEXITCODE -ne 0) { throw "git push 失败（exit $LASTEXITCODE）" }

    git fetch origin $Branch --quiet
    git branch --set-upstream-to="origin/$Branch" $Branch 2>$null | Out-Null
} finally {
    Pop-Location
}

# ---- 4. 可选：开启 GitHub Pages ----
if ($EnablePages) {
    if ($Private) {
        Write-Warning '私有仓库无法使用 GitHub Pages（免费计划），已跳过。'
    } else {
        try {
            $null = Invoke-GhApi -Method GET -Path "/repos/$Owner/$Repo/pages"
            Write-Host 'Pages 已处于开启状态。' -ForegroundColor Yellow
        } catch {
            if ((Get-StatusCode $_) -ne 404) { throw }
            $pagesBody = @{ source = @{ branch = $Branch; path = '/' } }
            $null = Invoke-GhApi -Method POST -Path "/repos/$Owner/$Repo/pages" -Body $pagesBody
            Write-Host "Pages 已开启：https://$Owner.github.io/$Repo/" -ForegroundColor Green
        }
    }
}

Write-Host ''
Write-Host "完成：$repoUrl" -ForegroundColor Green
