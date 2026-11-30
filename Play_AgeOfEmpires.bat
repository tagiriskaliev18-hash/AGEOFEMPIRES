@echo off
setlocal EnableExtensions

set "ROOT=%~dp0"
set "GAME_DIR=%ROOT%game"
set "DIST_INDEX=%GAME_DIR%\dist\index.html"
set "LAUNCH_PS1=%ROOT%tools\launch_game.ps1"

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js not found in PATH. Please install Node.js 18+ to run the game.
    pause
    exit /b 1
)

if not exist "%DIST_INDEX%" (
    echo [BUILD] Building Age of Empires: Millennium ^(first-time setup^)...
    pushd "%GAME_DIR%"
    if not exist "node_modules" (
        call npm install
        if errorlevel 1 (
            popd
            echo [ERROR] npm install failed.
            pause
            exit /b 1
        )
    )
    call npm run build
    if errorlevel 1 (
        popd
        echo [ERROR] npm run build failed.
        pause
        exit /b 1
    )
    popd
)

if not exist "%LAUNCH_PS1%" (
    echo [ERROR] Launcher script not found: "%LAUNCH_PS1%"
    pause
    exit /b 1
)

echo [LAUNCH] Starting Age of Empires: Millennium ^(Fullscreen^)...
powershell -NoProfile -ExecutionPolicy Bypass -File "%LAUNCH_PS1%"
if errorlevel 1 (
    echo [ERROR] Failed to launch Age of Empires: Millennium.
    pause
    exit /b 1
)

exit /b 0
