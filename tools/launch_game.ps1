$ErrorActionPreference = 'Stop'

$repoDir = (Split-Path -Parent $PSScriptRoot).TrimEnd('\')
$gameDir = Join-Path $repoDir 'game'
$distIndex = Join-Path $gameDir 'dist\index.html'
$serveScript = Join-Path $gameDir 'serve.mjs'
$gameHost = '127.0.0.1'
$gamePort = 4173
$gameUrl = "http://${gameHost}:${gamePort}/"

function Test-PortListening {
    param(
        [string]$Address = '127.0.0.1',
        [int]$Port = 4173
    )
    $client = $null
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $iar = $client.BeginConnect($Address, $Port, $null, $null)
        if ($iar.AsyncWaitHandle.WaitOne(250, $false)) {
            $client.EndConnect($iar)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        if ($null -ne $client) {
            $client.Dispose()
        }
    }
}

$nodeCmd = Get-Command node -ErrorAction SilentlyContinue
if (-not $nodeCmd) {
    Write-Error '[ERROR] Node.js not found in PATH. Please install Node.js 18+ to run the game.'
    exit 1
}

if (-not (Test-Path -LiteralPath $distIndex)) {
    Write-Host '[BUILD] Building Age of Empires: Millennium (first-time setup)...'
    $npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not $npmCmd) {
        $npmCmd = Get-Command npm -ErrorAction SilentlyContinue
    }
    if (-not $npmCmd) {
        Write-Error '[ERROR] npm not found in PATH.'
        exit 1
    }

    Push-Location -LiteralPath $gameDir
    try {
        if (-not (Test-Path -LiteralPath (Join-Path $gameDir 'node_modules'))) {
            & $npmCmd.Source install
            if ($LASTEXITCODE -ne 0) {
                throw 'npm install failed.'
            }
        }
        & $npmCmd.Source run build
        if ($LASTEXITCODE -ne 0) {
            throw 'npm run build failed.'
        }
    } finally {
        Pop-Location
    }
}

if (-not (Test-Path -LiteralPath $serveScript)) {
    Write-Error "[ERROR] Server script not found: $serveScript"
    exit 1
}

$serverProc = $null
if (-not (Test-PortListening -Address $gameHost -Port $gamePort)) {
    Write-Host "[SERVER] Starting local game server on $gameUrl ..."
    $serverProc = Start-Process -FilePath $nodeCmd.Source `
        -ArgumentList @("`"$serveScript`"") `
        -WorkingDirectory $gameDir `
        -WindowStyle Hidden `
        -PassThru

    $ready = $false
    for ($i = 0; $i -lt 40; $i++) {
        if (Test-PortListening -Address $gameHost -Port $gamePort) {
            $ready = $true
            break
        }
        if ($serverProc.HasExited) {
            break
        }
        Start-Sleep -Milliseconds 200
    }

    if (-not $ready) {
        if ($null -ne $serverProc -and -not $serverProc.HasExited) {
            Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue
        }
        Write-Error "[ERROR] Game server failed to start on port $gamePort."
        exit 1
    }
} else {
    Write-Host "[SERVER] Local game server is already running on $gameUrl"
}

$browserCandidates = @(
    (Join-Path $env:ProgramFiles 'Google\Chrome\Application\chrome.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Google\Chrome\Application\chrome.exe'),
    (Join-Path $env:LOCALAPPDATA 'Google\Chrome\Application\chrome.exe'),
    (Join-Path ${env:ProgramFiles(x86)} 'Microsoft\Edge\Application\msedge.exe'),
    (Join-Path $env:ProgramFiles 'Microsoft\Edge\Application\msedge.exe'),
    (Join-Path $env:LOCALAPPDATA 'Microsoft\Edge\Application\msedge.exe')
)

$browserExe = $browserCandidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -First 1

try {
    if ($browserExe) {
        $profileDir = Join-Path $env:LOCALAPPDATA 'AgeOfEmpiresMillennium\BrowserProfile'
        New-Item -ItemType Directory -Path $profileDir -Force | Out-Null

        $browserArgs = @(
            "--user-data-dir=`"$profileDir`"",
            "--app=$gameUrl",
            '--start-fullscreen',
            '--no-first-run',
            '--no-default-browser-check',
            '--ignore-gpu-blocklist',
            '--enable-gpu-rasterization',
            '--enable-zero-copy',
            '--enable-webgl',
            '--use-angle=d3d11',
            '--force-high-performance-gpu',
            '--enable-accelerated-2d-canvas',
            '--disable-background-timer-throttling',
            '--disable-renderer-backgrounding',
            '--disable-backgrounding-occluded-windows',
            '--disable-features=Translate,msEdgeSidebarV2,CalculateNativeWinOcclusion,UseEcoQoSForBackgroundProcess'
        )

        $env:SHIM_MCCOMPAT = '0x800000001'
        $env:DISABLE_LAYER_AMD_SWITCHABLE_GRAPHICS_1 = '1'
        $env:GPU_MAX_ALLOC_PERCENT = '100'
        $env:GPU_USE_SYNC_OBJECTS = '1'

        Write-Host '[LAUNCH] Opening Age of Empires: Millennium in fullscreen GPU mode...'
        $browserProc = Start-Process -FilePath $browserExe -ArgumentList $browserArgs -PassThru -Wait

        if ($null -ne $serverProc) {
            Start-Sleep -Milliseconds 1000
            while ($true) {
                $alive = Get-CimInstance Win32_Process -Filter "Name='chrome.exe' OR Name='msedge.exe'" -ErrorAction SilentlyContinue |
                    Where-Object { $_.CommandLine -like '*AgeOfEmpiresMillennium*' }
                if (-not $alive) {
                    break
                }
                Start-Sleep -Seconds 2
            }
        }
    } else {
        Write-Host "[LAUNCH] Opening $gameUrl in default browser..."
        Start-Process $gameUrl
        if ($null -ne $serverProc) {
            Write-Host '[SERVER] Keeping local server alive (close this window or stop node.exe when done).'
            $serverProc.WaitForExit()
        }
    }
} finally {
    if ($null -ne $serverProc -and -not $serverProc.HasExited) {
        Stop-Process -Id $serverProc.Id -Force -ErrorAction SilentlyContinue
    }
}
