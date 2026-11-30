@echo off
setlocal EnableExtensions

set "REPO_DIR=%~dp0"
set "VBS_PATH=%REPO_DIR%Launch_AgeOfEmpires.vbs"
set "ICON_PATH=%REPO_DIR%res\app.ico"

if not exist "%VBS_PATH%" (
    echo [ERROR] File not found: "%VBS_PATH%"
    exit /b 1
)

if not exist "%ICON_PATH%" (
    echo [ERROR] Icon not found: "%ICON_PATH%"
    exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$repo = $env:REPO_DIR.TrimEnd('\'); " ^
  "$ws = New-Object -ComObject WScript.Shell; " ^
  "$desk = [Environment]::GetFolderPath('Desktop'); " ^
  "$vbs = Join-Path $repo 'Launch_AgeOfEmpires.vbs'; " ^
  "$ico = (Join-Path $repo 'res\app.ico') + ',0'; " ^
  "$desc = \"Okami: Age of Shoguns $([char]0x2014) Japanese Sumi-e 3D RTS (Fullscreen)\"; " ^
  "foreach ($name in @('Age of Empires Millennium.lnk', 'Okami Age of Shoguns.lnk')) { " ^
  "  $lnkPath = Join-Path $desk $name; " ^
  "  $sc = $ws.CreateShortcut($lnkPath); " ^
  "  $sc.TargetPath = 'C:\Windows\System32\wscript.exe'; " ^
  "  $sc.Arguments = '\"' + $vbs + '\"'; " ^
  "  $sc.WorkingDirectory = $repo; " ^
  "  $sc.IconLocation = $ico; " ^
  "  $sc.Description = $desc; " ^
  "  $sc.Save(); " ^
  "  Write-Host ('Created shortcut: ' + $lnkPath) " ^
  "}"

exit /b %ERRORLEVEL%
