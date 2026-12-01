param(
    [string]$OutDesktopPath = "c:\Users\tagir\OneDrive\Desktop\Okami_AgeOfShoguns_Setup.exe",
    [string]$OutRepoPath    = "c:\Users\tagir\OneDrive\Desktop\AOE-like strategy game\Okami_AgeOfShoguns_Setup.exe"
)

$ErrorActionPreference = 'Stop'

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot  = (Resolve-Path (Join-Path $scriptDir '..\..')).Path
$distDir   = Join-Path $repoRoot 'game\dist'
$icoPath   = Join-Path $scriptDir 'okami.ico'
$launcherCs = Join-Path $scriptDir 'okami_launcher.cs'
$setupCs    = Join-Path $scriptDir 'okami_setup.cs'

$csc = 'C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe'
if (-not (Test-Path $csc)) {
    $csc = 'C:\Windows\Microsoft.NET\Framework\v4.0.30319\csc.exe'
}
if (-not (Test-Path $csc)) {
    Write-Error "C# compiler (csc.exe) not found under C:\Windows\Microsoft.NET."
    exit 1
}
if (-not (Test-Path $icoPath)) {
    Write-Error "Icon file not found: $icoPath"
    exit 1
}
if (-not (Test-Path (Join-Path $distDir 'index.html'))) {
    Write-Error "game\dist\index.html not found! Run 'npm run build' in game\ first."
    exit 1
}

$buildTmp = Join-Path $env:TEMP ('okami_cs_build_' + [System.Guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Force -Path $buildTmp | Out-Null

try {
    $launcherExe = Join-Path $buildTmp 'Okami_AgeOfShoguns.exe'
    $setupStub   = Join-Path $buildTmp 'setup_stub.exe'

    Write-Host '[1/4] Compiling Okami_AgeOfShoguns.exe (zero-dependency C# launcher)...'
    & $csc /nologo /target:winexe /optimize+ "/win32icon:$icoPath" `
        '/r:System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll' `
        "/out:$launcherExe" $launcherCs
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to compile okami_launcher.cs (exit code $LASTEXITCODE)"
        exit $LASTEXITCODE
    }

    Write-Host '[2/4] Compiling setup_stub.exe (Washi-Gold WinForms setup wizard)...'
    & $csc /nologo /target:winexe /optimize+ "/win32icon:$icoPath" `
        '/r:System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll,System.IO.Compression.dll,System.IO.Compression.FileSystem.dll' `
        "/out:$setupStub" $setupCs
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to compile okami_setup.cs (exit code $LASTEXITCODE)"
        exit $LASTEXITCODE
    }

    Write-Host '[3/4] Staging Okami_AgeOfShoguns.exe + okami.ico + game\dist into compressed ZIP payload...'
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

    Write-Host "[4/4] Assembling self-extracting installer -> $OutDesktopPath"
    $outParent = Split-Path -Parent $OutDesktopPath
    if ($outParent -and -not (Test-Path $outParent)) {
        New-Item -ItemType Directory -Force -Path $outParent | Out-Null
    }
    if (Test-Path $OutDesktopPath) { Remove-Item -Force $OutDesktopPath }

    $outStream = [System.IO.File]::Create($OutDesktopPath)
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

    if ($OutRepoPath -and ($OutRepoPath -ne $OutDesktopPath)) {
        $repoOutParent = Split-Path -Parent $OutRepoPath
        if ($repoOutParent -and -not (Test-Path $repoOutParent)) {
            New-Item -ItemType Directory -Force -Path $repoOutParent | Out-Null
        }
        Copy-Item -Force $OutDesktopPath $OutRepoPath
        Write-Host "      Copied installer -> $OutRepoPath"
    }

    $finalInfo = Get-Item $OutDesktopPath
    Write-Host ("SUCCESS! Built {0} ({1:N2} MB)" -f $finalInfo.FullName, ($finalInfo.Length / 1MB))
} finally {
    if (Test-Path $buildTmp) {
        Remove-Item -Recurse -Force $buildTmp -ErrorAction SilentlyContinue
    }
}
