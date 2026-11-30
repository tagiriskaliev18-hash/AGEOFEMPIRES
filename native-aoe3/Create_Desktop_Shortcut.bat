@echo off
setlocal
set "EXE_PATH=%~dp0build\AGEOFEMPIRES_Demo.exe"
set "WORK_DIR=%~dp0build"

if not exist "%EXE_PATH%" (
    echo [ERROR] File not found: "%EXE_PATH%"
    pause
    exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell; " ^
  "$desk = [Environment]::GetFolderPath('Desktop'); " ^
  "$sc = $ws.CreateShortcut((Join-Path $desk 'Age of Empires III Demo.lnk')); " ^
  "$sc.TargetPath = $env:EXE_PATH; " ^
  "$sc.WorkingDirectory = $env:WORK_DIR; " ^
  "$sc.IconLocation = ($env:EXE_PATH + ',0'); " ^
  "$sc.Description = 'Age of Empires III: Remastered - Native 3D Demo'; " ^
  "$sc.Save()"

if %ERRORLEVEL% EQU 0 (
    echo Shortcut "Age of Empires III Demo" created on your Desktop!
) else (
    echo Failed to create Desktop shortcut.
)
pause
