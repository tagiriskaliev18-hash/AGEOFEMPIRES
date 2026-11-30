Set WshShell = CreateObject("WScript.Shell")
repoDir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
cmd = "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File """ & repoDir & "\tools\launch_game.ps1"""
WshShell.Run cmd, 0, False
