[CmdletBinding()]
param(
    [ValidateRange(1024, 65535)][int] $Port = 8787,
    [string] $WebOrigin = '',
    [string] $DatabasePath = '',
    [switch] $CheckOnly
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$project = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).ProviderPath
$entry = Join-Path $project 'src\research\server.mjs'
$index = Join-Path $project 'dist\index.html'
$node = Get-Command -Name 'node.exe' -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1
if (-not $node) {
    throw '找不到 node.exe。請先安裝 Node.js 24 或更新版本，再重新開啟。'
}
$version = & $node.Source -p 'process.versions.node'
if ($LASTEXITCODE -ne 0 -or [int]($version.Split('.')[0]) -lt 24) {
    throw '請使用 Node.js 24 或更新版本。'
}
if (-not (Test-Path -LiteralPath $entry -PathType Leaf)) {
    throw '課堂包不完整。請確認已解壓縮全部資料夾，包含 src\research\server.mjs。'
}
if (-not (Test-Path -LiteralPath $index -PathType Leaf)) {
    throw '找不到 dist\index.html。請改用含 dist 的完整課堂包。若使用原始碼，請另在開發副本執行 npm ci 和 npm run build。'
}
if (-not $DatabasePath) {
    $DatabasePath = Join-Path ([Environment]::GetFolderPath('UserProfile')) '.tideport\collector.sqlite'
}
if (-not [System.IO.Path]::IsPathRooted($DatabasePath)) {
    throw '資料庫路徑必須使用絕對路徑。'
}
$database = [System.IO.Path]::GetFullPath($DatabasePath)
if ($database.StartsWith($project + '\', [StringComparison]::OrdinalIgnoreCase) -or
    [System.IO.Path]::GetExtension($database) -ne '.sqlite') {
    throw '請選擇遊戲目錄以外的私人資料夾，並使用 .sqlite 副檔名。'
}
if (Test-Path -LiteralPath $database) {
    if (-not (Test-Path -LiteralPath $database -PathType Leaf)) { throw '資料庫路徑指向資料夾。' }
    Write-Host '沿用既有資料庫。若需獨立研究空間，請先停止並指定另一個資料庫路徑。' -ForegroundColor Yellow
} else {
    Write-Host '首次執行將建立新的資料庫。'
}
$allowed = @("http://127.0.0.1:$Port", "http://localhost:$Port")
if ($WebOrigin) {
    foreach ($item in $WebOrigin.Split(',')) {
        $site = $item.Trim().TrimEnd('/')
        $uri = [Uri] $site
        if (-not $uri.IsAbsoluteUri -or $uri.Scheme -ne 'https' -or $uri.UserInfo -or
            $uri.AbsolutePath -ne '/' -or $uri.Query -or $uri.Fragment -or $uri.Host.Contains('*')) {
            throw '每個網頁來源必須是完整 HTTPS 網域，不含子路徑、查詢字串或萬用字元。'
        }
        $allowed += $uri.GetLeftPart([System.UriPartial]::Authority)
    }
}
$probe = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
try {
    $probe.ExclusiveAddressUse = $true
    $probe.Start()
} catch {
    throw "無法使用本機連接埠 $Port。請勿重複開啟同一服務，可指定其他 -Port。"
} finally { $probe.Stop() }
Write-Host ''
Write-Host '潮港交易室　集中回收' -ForegroundColor Cyan
Write-Host "Node.js $version"
Write-Host "資料庫　$database"
Write-Host "本機網頁　http://127.0.0.1:$Port/"
Write-Host ('允許來源　' + ($allowed -join '、'))
if ($CheckOnly) {
    Write-Host '環境檢查通過。尚未啟動服務或開啟資料庫。' -ForegroundColor Green
    return
}

$secret = Read-Host '請設定本次研究者登入密碼，至少 16 字元，不會寫入檔案' -AsSecureString
$pointer = [IntPtr]::Zero
$oldEnv = @{}
foreach ($name in @('PORT','TIDEPORT_ADMIN_SECRET','TIDEPORT_HOST','TIDEPORT_DB','TIDEPORT_ORIGINS')) {
    $oldEnv[$name] = [Environment]::GetEnvironmentVariable($name, 'Process')
}
Push-Location -LiteralPath $project
try {
    if ($secret.Length -lt 16) { throw '密碼不足 16 字元，服務未啟動。' }
    $env:PORT = [string] $Port
    $env:TIDEPORT_HOST = '127.0.0.1'
    $env:TIDEPORT_DB = $database
    $env:TIDEPORT_ORIGINS = $allowed -join ','
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secret)
    $env:TIDEPORT_ADMIN_SECRET = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    $pointer = [IntPtr]::Zero
    Write-Host '請等候服務啟動訊息，再開啟上方本機網址。停止服務請按 Ctrl+C。'
    if ($Port -ne 8787) {
        Write-Host "進入研究者工作站或加入活動時，請選集中回收並輸入 http://127.0.0.1:$Port"
    }
    & $node.Source $entry
    if ($LASTEXITCODE -ne 0) { throw '服務結束。請檢查上方訊息及資料夾寫入權限。' }
} finally {
    if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
    $secret.Dispose()
    foreach ($name in $oldEnv.Keys) { [Environment]::SetEnvironmentVariable($name, $oldEnv[$name], 'Process') }
    Pop-Location
}
