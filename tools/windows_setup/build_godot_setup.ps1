param(
    [string]$OutSetupPath = "C:\Users\user\Desktop\Okami_AgeOfShoguns_Setup.exe",
    [string]$GodotExePath = "C:\Users\user\Desktop\overwatchlike\Godot_Prototype\tools\Godot_v4.7.2-stable_win64.exe"
)

$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot  = (Resolve-Path (Join-Path $scriptDir '..\..')).Path
$godotGame = Join-Path $repoRoot 'godot_game'
$icoPath   = Join-Path $scriptDir 'okami.ico'
$resPath   = Join-Path $scriptDir 'okami_icon.res'
$buildTmp  = Join-Path $env:TEMP 'okami_godot_setup_tmp'

if (-not (Test-Path (Join-Path $godotGame 'project.godot'))) {
    throw "godot_game/project.godot not found!"
}
if (-not (Test-Path $GodotExePath)) {
    throw "Godot 4.7.2 runtime not found at $GodotExePath"
}

if (Test-Path $buildTmp) { Remove-Item -Recurse -Force $buildTmp }
New-Item -ItemType Directory -Force -Path $buildTmp | Out-Null

$launcherExe = Join-Path $buildTmp 'Okami_AgeOfShoguns.exe'
$setupStub   = Join-Path $buildTmp 'setup_stub.exe'

Write-Host '[1/4] Compiling native zero-dependency Godot Launcher Okami_AgeOfShoguns.exe...'
& rustc --edition 2021 -O -C target-feature=+crt-static -C "link-arg=$resPath" `
    (Join-Path $scriptDir 'okami_godot_launcher.rs') -o $launcherExe
if ($LASTEXITCODE -ne 0) { throw "Failed to compile okami_godot_launcher.rs" }

Write-Host '[2/4] Compiling native Windows Setup Stub (with new Japanese okami_icon.ico)...'
& rustc --edition 2021 -O -C target-feature=+crt-static -C "link-arg=$resPath" `
    (Join-Path $scriptDir 'okami_setup.rs') -o $setupStub
if ($LASTEXITCODE -ne 0) { throw "Failed to compile okami_setup.rs" }

Write-Host '[3/4] Staging portable Godot 4.7.2 Vulkan Engine + godot_game + Launcher...'
$stageDir  = Join-Path $buildTmp 'stage'
$engDir    = Join-Path $stageDir 'engine'
$gameStage = Join-Path $stageDir 'game'
New-Item -ItemType Directory -Force -Path $engDir, $gameStage | Out-Null

Copy-Item -Force $launcherExe (Join-Path $stageDir 'Okami_AgeOfShoguns.exe')
Copy-Item -Force $icoPath     (Join-Path $stageDir 'okami.ico')
Copy-Item -Force $GodotExePath (Join-Path $engDir 'OkamiEngine.exe')

# Copy godot_game cleanly (including pre-imported .godot/imported so friends launch INSTANTLY with zero waiting!)
Copy-Item -Recurse -Force (Join-Path $godotGame 'project.godot') $gameStage
Copy-Item -Recurse -Force (Join-Path $godotGame 'assets') $gameStage
Copy-Item -Recurse -Force (Join-Path $godotGame 'scenes') $gameStage
Copy-Item -Recurse -Force (Join-Path $godotGame 'scripts') $gameStage
Copy-Item -Recurse -Force (Join-Path $godotGame 'shaders') $gameStage
if (Test-Path (Join-Path $godotGame '.godot')) {
    Copy-Item -Recurse -Force (Join-Path $godotGame '.godot') $gameStage
}

$payloadZip = Join-Path $buildTmp 'okami_payload.zip'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
Write-Host '      Compressing portable payload ZIP (Optimal)...'
[System.IO.Compression.ZipFile]::CreateFromDirectory(
    $stageDir,
    $payloadZip,
    [System.IO.Compression.CompressionLevel]::Optimal,
    $false
)

$zipLen = (Get-Item $payloadZip).Length
Write-Host ("      Payload ZIP size: {0:N2} MB" -f ($zipLen / 1MB))

Write-Host "[4/4] Assembling single-file portable Setup.exe -> $OutSetupPath"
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
Write-Host ("SUCCESS! Built portable Godot 4.7 Vulkan Setup: {0} ({1:N2} MB)" -f $finalInfo.FullName, ($finalInfo.Length / 1MB))

# Clean temp folder
Remove-Item -Recurse -Force $buildTmp
