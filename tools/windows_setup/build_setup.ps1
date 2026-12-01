param(
    [string]$OutSetupPath = "C:\Users\user\Desktop\Okami_AgeOfShoguns_Setup.exe"
)

$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot  = (Resolve-Path (Join-Path $scriptDir '..\..')).Path
$distDir   = Join-Path $repoRoot 'game\dist'
$icoPath   = Join-Path $scriptDir 'okami.ico'
$resPath   = Join-Path $scriptDir 'okami_icon.res'
$buildTmp  = Join-Path $env:TEMP 'okami_setup_build_tmp'

if (-not (Test-Path (Join-Path $distDir 'index.html'))) {
    throw "game/dist/index.html not found! Run 'npm run build' in game/ first."
}
if (-not (Test-Path $resPath)) {
    throw "okami_icon.res not found in $scriptDir"
}

if (Test-Path $buildTmp) { Remove-Item -Recurse -Force $buildTmp }
New-Item -ItemType Directory -Force -Path $buildTmp | Out-Null

$launcherExe = Join-Path $buildTmp 'Okami_AgeOfShoguns.exe'
$setupStub   = Join-Path $buildTmp 'setup_stub.exe'

Write-Host '[1/4] Compiling native zero-dependency Okami_AgeOfShoguns.exe (static CRT)...'
& rustc --edition 2021 -O -C target-feature=+crt-static -C "link-arg=$resPath" `
    (Join-Path $scriptDir 'okami_launcher.rs') -o $launcherExe
if ($LASTEXITCODE -ne 0) { throw "Failed to compile okami_launcher.rs" }

Write-Host '[2/4] Compiling native setup stub (static CRT)...'
& rustc --edition 2021 -O -C target-feature=+crt-static -C "link-arg=$resPath" `
    (Join-Path $scriptDir 'okami_setup.rs') -o $setupStub
if ($LASTEXITCODE -ne 0) { throw "Failed to compile okami_setup.rs" }

Write-Host '[3/4] Packaging game/dist + launcher + icon into compressed payload...'
$stageDir = Join-Path $buildTmp 'stage'
New-Item -ItemType Directory -Force -Path $stageDir | Out-Null
Copy-Item -Force $launcherExe (Join-Path $stageDir 'Okami_AgeOfShoguns.exe')
Copy-Item -Force $icoPath (Join-Path $stageDir 'okami.ico')
Copy-Item -Recurse -Force $distDir (Join-Path $stageDir 'dist')

$payloadZip = Join-Path $buildTmp 'okami_payload.zip'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::CreateFromDirectory(
    $stageDir,
    $payloadZip,
    [System.IO.Compression.CompressionLevel]::Optimal,
    $false
)

$zipLen = (Get-Item $payloadZip).Length
Write-Host ("      Payload ZIP size: {0:N2} MB" -f ($zipLen / 1MB))

Write-Host "[4/4] Assembling single-file installer -> $OutSetupPath"
$outParent = Split-Path -Parent $OutSetupPath
if ($outParent -and -not (Test-Path $outParent)) {
    New-Item -ItemType Directory -Force -Path $outParent | Out-Null
}
if (Test-Path $OutSetupPath) { Remove-Item -Force $OutSetupPath }

$outStream = [System.IO.File]::Create($OutSetupPath)
try {
    $stubBytes = [System.IO.File]::ReadAllBytes($setupStub)
    $outStream.Write($stubBytes, 0, $stubBytes.Length)

    $zipStream = [System.IO.File]::OpenRead($payloadZip)
    try {
        $zipStream.CopyTo($outStream)
    } finally {
        $zipStream.Dispose()
    }

    $magic = [System.Text.Encoding]::ASCII.GetBytes('OKAMIZIP')
    $lenBytes = [System.BitConverter]::GetBytes([UInt64]$zipLen)
    $outStream.Write($magic, 0, 8)
    $outStream.Write($lenBytes, 0, 8)
} finally {
    $outStream.Dispose()
}

$finalInfo = Get-Item $OutSetupPath
Write-Host ("SUCCESS! Built {0} ({1:N2} MB)" -f $finalInfo.FullName, ($finalInfo.Length / 1MB))

# Cleanup temp build folder
Remove-Item -Recurse -Force $buildTmp
