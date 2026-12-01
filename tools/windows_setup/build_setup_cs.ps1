param(
    [string]$OutDownloadsPath = "c:\Users\tagir\Downloads\Okami_AgeOfShoguns_Setup.exe",
    [string]$OutDownloadsZip  = "c:\Users\tagir\Downloads\Okami_AgeOfShoguns_Для_Друзей.zip",
    [string]$OutRepoPath      = "c:\Users\tagir\OneDrive\Desktop\AOE-like strategy game\Okami_AgeOfShoguns_Setup.exe"
)

$ErrorActionPreference = 'Stop'

$scriptDir    = Split-Path -Parent $MyInvocation.MyCommand.Path
$repoRoot     = (Resolve-Path (Join-Path $scriptDir '..\..')).Path
$distDir      = Join-Path $repoRoot 'game\dist'
$icoPath      = Join-Path $scriptDir 'okami.ico'
$manifestPath = Join-Path $scriptDir 'okami_app.manifest'
$launcherCs   = Join-Path $scriptDir 'okami_launcher.cs'
$setupCs      = Join-Path $scriptDir 'okami_setup.cs'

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
if (-not (Test-Path $manifestPath)) {
    Write-Error "Manifest file not found: $manifestPath"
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

    Write-Host '[1/5] Compiling Okami_AgeOfShoguns.exe (zero-dependency C# launcher)...'
    & $csc /nologo /target:winexe /platform:anycpu /optimize+ /warnaserror+ `
        "/win32icon:$icoPath" "/win32manifest:$manifestPath" `
        '/r:System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll' `
        "/out:$launcherExe" $launcherCs
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to compile okami_launcher.cs (exit code $LASTEXITCODE)"
        exit $LASTEXITCODE
    }

    Write-Host '[2/5] Compiling setup_stub.exe (Washi-Gold WinForms setup wizard)...'
    & $csc /nologo /target:winexe /platform:anycpu /optimize+ /warnaserror+ `
        "/win32icon:$icoPath" "/win32manifest:$manifestPath" `
        '/r:System.dll,System.Core.dll,System.Drawing.dll,System.Windows.Forms.dll,System.IO.Compression.dll,System.IO.Compression.FileSystem.dll' `
        "/out:$setupStub" $setupCs
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Failed to compile okami_setup.cs (exit code $LASTEXITCODE)"
        exit $LASTEXITCODE
    }

    Write-Host '[3/5] Staging Okami_AgeOfShoguns.exe + okami.ico + game\dist into compressed ZIP payload...'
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

    Write-Host "[4/5] Assembling self-extracting installer -> $OutDownloadsPath"
    $outParent = Split-Path -Parent $OutDownloadsPath
    if ($outParent -and -not (Test-Path $outParent)) {
        New-Item -ItemType Directory -Force -Path $outParent | Out-Null
    }
    if (Test-Path $OutDownloadsPath) { Remove-Item -Force $OutDownloadsPath }

    $outStream = [System.IO.File]::Create($OutDownloadsPath)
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

    if ($OutRepoPath -and ($OutRepoPath -ne $OutDownloadsPath)) {
        $repoOutParent = Split-Path -Parent $OutRepoPath
        if ($repoOutParent -and -not (Test-Path $repoOutParent)) {
            New-Item -ItemType Directory -Force -Path $repoOutParent | Out-Null
        }
        Copy-Item -Force $OutDownloadsPath $OutRepoPath
        Write-Host "      Copied installer -> $OutRepoPath"
    }

    if ($OutDownloadsZip) {
        Write-Host "[5/5] Packaging friend-friendly ZIP -> $OutDownloadsZip"
        $zipOutParent = Split-Path -Parent $OutDownloadsZip
        if ($zipOutParent -and -not (Test-Path $zipOutParent)) {
            New-Item -ItemType Directory -Force -Path $zipOutParent | Out-Null
        }
        if (Test-Path $OutDownloadsZip) { Remove-Item -Force $OutDownloadsZip }

        $zipStageDir = Join-Path $buildTmp 'friend_zip'
        New-Item -ItemType Directory -Force -Path $zipStageDir | Out-Null
        Copy-Item -Force $OutDownloadsPath (Join-Path $zipStageDir 'Okami_AgeOfShoguns_Setup.exe')

        $readmeLines = @(
            "OKAMI: Эпоха Сёгуната — Памятка для запуска",
            "1) Распакуйте этот архив в любую папку.",
            "2) Запустите Okami_AgeOfShoguns_Setup.exe.",
            "3) Если Windows SmartScreen напишет «Система Windows защитила ваш компьютер» — нажмите «Подробнее» -> «Выполнить в любом случае».",
            "4) Игра установится в AppData\Local\Okami_AgeOfShoguns и создаст один ярлык на Рабочем столе.",
            "5) Node.js и дополнительные программы не требуются — просто играйте!"
        )
        $readmePath = Join-Path $zipStageDir 'ПРОЧТИ_МЕНЯ.txt'
        $utf8Bom = New-Object System.Text.UTF8Encoding($true)
        [System.IO.File]::WriteAllText($readmePath, ($readmeLines -join "`r`n") + "`r`n", $utf8Bom)

        [System.IO.Compression.ZipFile]::CreateFromDirectory(
            $zipStageDir,
            $OutDownloadsZip,
            [System.IO.Compression.CompressionLevel]::NoCompression,
            $false
        )
        $zipOutInfo = Get-Item $OutDownloadsZip
        Write-Host ("      Packaged friend ZIP -> {0} ({1:N2} MB)" -f $zipOutInfo.FullName, ($zipOutInfo.Length / 1MB))
    }

    $finalInfo = Get-Item $OutDownloadsPath
    Write-Host ("SUCCESS! Built {0} ({1:N2} MB)" -f $finalInfo.FullName, ($finalInfo.Length / 1MB))
} finally {
    if (Test-Path $buildTmp) {
        Remove-Item -Recurse -Force $buildTmp -ErrorAction SilentlyContinue
    }
}
