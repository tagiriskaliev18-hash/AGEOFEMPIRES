#![windows_subsystem = "windows"]

use std::env;
use std::fs::{self, File};
use std::io::{Read, Seek, SeekFrom, Write};
use std::os::windows::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::Command;

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const MAGIC: &[u8; 8] = b"OKAMIZIP";

const MB_OK: u32 = 0x0000_0000;
const MB_YESNO: u32 = 0x0000_0004;
const MB_ICONERROR: u32 = 0x0000_0010;
const MB_ICONINFORMATION: u32 = 0x0000_0040;
const IDYES: i32 = 6;

#[link(name = "user32")]
extern "system" {
    fn MessageBoxW(hwnd: isize, text: *const u16, caption: *const u16, utype: u32) -> i32;
}

fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn msg_box(title: &str, text: &str, flags: u32) -> i32 {
    let t = to_wide(title);
    let m = to_wide(text);
    unsafe { MessageBoxW(0, m.as_ptr(), t.as_ptr(), flags) }
}

fn base64_encode(bytes: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((bytes.len() + 2) / 3) * 4);
    let mut i = 0;
    while i < bytes.len() {
        let b0 = bytes[i];
        let b1 = if i + 1 < bytes.len() { bytes[i + 1] } else { 0 };
        let b2 = if i + 2 < bytes.len() { bytes[i + 2] } else { 0 };
        out.push(TABLE[(b0 >> 2) as usize] as char);
        out.push(TABLE[(((b0 & 0x03) << 4) | (b1 >> 4)) as usize] as char);
        if i + 1 < bytes.len() {
            out.push(TABLE[(((b1 & 0x0f) << 2) | (b2 >> 6)) as usize] as char);
        } else {
            out.push('=');
        }
        if i + 2 < bytes.len() {
            out.push(TABLE[(b2 & 0x3f) as usize] as char);
        } else {
            out.push('=');
        }
        i += 3;
    }
    out
}

fn ps_encoded_command(script: &str) -> String {
    let mut utf16le = Vec::with_capacity(script.len() * 2);
    for unit in script.encode_utf16() {
        utf16le.extend_from_slice(&unit.to_le_bytes());
    }
    base64_encode(&utf16le)
}

fn run_ps_hidden(script: &str) -> Result<(), String> {
    let encoded = ps_encoded_command(script);
    let status = Command::new("powershell.exe")
        .args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-WindowStyle",
            "Hidden",
            "-EncodedCommand",
            &encoded,
        ])
        .creation_flags(CREATE_NO_WINDOW)
        .status()
        .map_err(|e| format!("Не удалось запустить PowerShell: {}", e))?;

    if status.success() {
        Ok(())
    } else {
        Err(format!("PowerShell завершился с кодом {:?}", status.code()))
    }
}

fn extract_embedded_zip(dest_zip: &Path) -> Result<u64, String> {
    let exe_path = env::current_exe().map_err(|e| format!("current_exe: {}", e))?;
    let mut file = File::open(&exe_path).map_err(|e| format!("open exe: {}", e))?;
    let total_len = file
        .metadata()
        .map_err(|e| format!("metadata: {}", e))?
        .len();

    if total_len < 32 {
        return Err("Файл установщика повреждён (слишком малый размер).".into());
    }

    file.seek(SeekFrom::End(-16))
        .map_err(|e| format!("seek trailer: {}", e))?;
    let mut trailer = [0u8; 16];
    file.read_exact(&mut trailer)
        .map_err(|e| format!("read trailer: {}", e))?;

    if &trailer[0..8] != MAGIC {
        return Err("В установщике не найден встроенный архив игры (OKAMIZIP).".into());
    }

    let zip_len = u64::from_le_bytes(trailer[8..16].try_into().unwrap());
    if zip_len == 0 || zip_len + 16 > total_len {
        return Err("Некорректный размер встроенного архива игры.".into());
    }

    let zip_start = total_len - 16 - zip_len;
    file.seek(SeekFrom::Start(zip_start))
        .map_err(|e| format!("seek payload: {}", e))?;

    let mut out = File::create(dest_zip).map_err(|e| format!("create temp zip: {}", e))?;
    let mut remaining = zip_len;
    let mut buf = [0u8; 131_072];
    while remaining > 0 {
        let to_read = (remaining as usize).min(buf.len());
        file.read_exact(&mut buf[..to_read])
            .map_err(|e| format!("read payload: {}", e))?;
        out.write_all(&buf[..to_read])
            .map_err(|e| format!("write temp zip: {}", e))?;
        remaining -= to_read as u64;
    }
    out.flush().map_err(|e| format!("flush zip: {}", e))?;
    Ok(zip_len)
}

fn unpack_zip(zip_path: &Path, install_dir: &Path) -> Result<(), String> {
    fs::create_dir_all(install_dir).map_err(|e| format!("create install_dir: {}", e))?;

    // Clean old dist folder for clean upgrades
    let old_dist = install_dir.join("dist");
    if old_dist.exists() {
        let _ = fs::remove_dir_all(&old_dist);
    }

    // Fast path: Windows built-in tar.exe (Win10 1803+ / Win11) extracts ZIP in <0.5s
    let tar_exe = PathBuf::from(r"C:\Windows\System32\tar.exe");
    if tar_exe.is_file() {
        if let Ok(status) = Command::new(&tar_exe)
            .arg("-xf")
            .arg(zip_path)
            .arg("-C")
            .arg(install_dir)
            .creation_flags(CREATE_NO_WINDOW)
            .status()
        {
            if status.success() && install_dir.join("dist").join("index.html").is_file() {
                return Ok(());
            }
        }
    }

    // Fallback: .NET ZipFile via hidden PowerShell
    let z = zip_path.display().to_string().replace('\'', "''");
    let d = install_dir.display().to_string().replace('\'', "''");
    let ps = format!(
        "Add-Type -AssemblyName System.IO.Compression.FileSystem; \
         [System.IO.Compression.ZipFile]::ExtractToDirectory('{}', '{}', $true)",
        z, d
    );
    run_ps_hidden(&ps)?;

    if install_dir.join("dist").join("index.html").is_file() {
        Ok(())
    } else {
        Err("Распаковка завершилась, но файл dist/index.html не найден.".into())
    }
}

fn create_uninstaller(install_dir: &Path) -> Result<PathBuf, String> {
    let uninstall_bat = install_dir.join("Uninstall_Okami.bat");
    let content = r#"@echo off
chcp 65001 >nul
echo Удаление ŌKAMI: Эпоха Сёгуната...
taskkill /F /IM Okami_AgeOfShoguns.exe >nul 2>&1
powershell -NoProfile -WindowStyle Hidden -Command "$d=[Environment]::GetFolderPath('Desktop'); $s=[Environment]::GetFolderPath('Programs'); Remove-Item -Force -ErrorAction SilentlyContinue (Join-Path $d 'ŌKAMI — Эпоха Сёгуната.lnk'), (Join-Path $s 'ŌKAMI — Эпоха Сёгуната.lnk'); Remove-Item -Recurse -Force -ErrorAction SilentlyContinue 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\OkamiAgeOfShoguns'"
set "DIR=%~dp0"
start "" /min cmd /C "ping 127.0.0.1 -n 3 >nul & rd /s /q "%DIR%""
echo Готово! Игра удалена.
"#;
    fs::write(&uninstall_bat, content).map_err(|e| format!("write uninstaller: {}", e))?;
    Ok(uninstall_bat)
}

fn create_shortcuts_and_registry(install_dir: &Path) -> Result<(), String> {
    let dir_esc = install_dir.display().to_string().replace('\'', "''");
    let ps = format!(
        r#"$ErrorActionPreference = 'Stop'
$installDir = '{dir}'
$exePath    = Join-Path $installDir 'Okami_AgeOfShoguns.exe'
$icoPath    = Join-Path $installDir 'okami.ico'
$uninstPath = Join-Path $installDir 'Uninstall_Okami.bat'
$lnkName    = 'ŌKAMI — Эпоха Сёгуната.lnk'

$ws = New-Object -ComObject WScript.Shell
$desktop = [Environment]::GetFolderPath('Desktop')
$programs = [Environment]::GetFolderPath('Programs')

foreach ($folder in @($desktop, $programs)) {{
    if (Test-Path $folder) {{
        $lnk = $ws.CreateShortcut((Join-Path $folder $lnkName))
        $lnk.TargetPath = $exePath
        $lnk.WorkingDirectory = $installDir
        $lnk.Description = 'ŌKAMI: Эпоха Сёгуната — Japanese Sumi-e 3D RTS'
        if (Test-Path $icoPath) {{
            $lnk.IconLocation = "$icoPath,0"
        }} else {{
            $lnk.IconLocation = "$exePath,0"
        }}
        $lnk.Save()
    }}
}}

$regPath = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\OkamiAgeOfShoguns'
New-Item -Path $regPath -Force | Out-Null
New-ItemProperty -Path $regPath -Name 'DisplayName' -Value 'ŌKAMI: Эпоха Сёгуната' -PropertyType String -Force | Out-Null
New-ItemProperty -Path $regPath -Name 'DisplayVersion' -Value '2.0.0' -PropertyType String -Force | Out-Null
New-ItemProperty -Path $regPath -Name 'Publisher' -Value 'ŌKAMI Studio (Tagir Iskaliev)' -PropertyType String -Force | Out-Null
New-ItemProperty -Path $regPath -Name 'InstallLocation' -Value $installDir -PropertyType String -Force | Out-Null
New-ItemProperty -Path $regPath -Name 'DisplayIcon' -Value $icoPath -PropertyType String -Force | Out-Null
New-ItemProperty -Path $regPath -Name 'UninstallString' -Value "cmd.exe /C `"$uninstPath`"" -PropertyType String -Force | Out-Null
New-ItemProperty -Path $regPath -Name 'EstimatedSize' -Value 105000 -PropertyType DWord -Force | Out-Null
New-ItemProperty -Path $regPath -Name 'NoModify' -Value 1 -PropertyType DWord -Force | Out-Null
New-ItemProperty -Path $regPath -Name 'NoRepair' -Value 1 -PropertyType DWord -Force | Out-Null
"#,
        dir = dir_esc
    );
    run_ps_hidden(&ps)
}

fn main() {
    let args: Vec<String> = env::args().collect();

    // Headless automated verification mode: --verify-payload <target_dir>
    if let Some(pos) = args.iter().position(|a| a == "--verify-payload") {
        let target = args
            .get(pos + 1)
            .map(PathBuf::from)
            .unwrap_or_else(|| env::temp_dir().join("okami_verify_extract"));
        let temp_zip = env::temp_dir().join("okami_verify_payload.zip");
        let res = extract_embedded_zip(&temp_zip).and_then(|_| unpack_zip(&temp_zip, &target));
        let _ = fs::remove_file(&temp_zip);
        match res {
            Ok(_) => {
                let exe_ok = target.join("Okami_AgeOfShoguns.exe").is_file();
                let html_ok = target.join("dist").join("index.html").is_file();
                let ico_ok = target.join("okami.ico").is_file();
                std::process::exit(if exe_ok && html_ok && ico_ok { 0 } else { 4 });
            }
            Err(_) => std::process::exit(5),
        }
    }

    let local_app = env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| env::temp_dir());
    let install_dir = local_app.join("OkamiAgeOfShoguns");

    let prompt = format!(
        "Установить игру «ŌKAMI: Эпоха Сёгуната» (3D RTS)?\n\n\
         • Папка установки: {}\n\
         • Будут созданы ярлыки на рабочем столе и в меню «Пуск»\n\
         • Node.js и дополнительные программы НЕ требуются\n\n\
         Начать установку?",
        install_dir.display()
    );

    let answer = msg_box(
        "Установка — ŌKAMI: Эпоха Сёгуната",
        &prompt,
        MB_YESNO | MB_ICONINFORMATION,
    );
    if answer != IDYES {
        return;
    }

    // Close running game launcher if upgrading
    let _ = Command::new("taskkill")
        .args(["/F", "/IM", "Okami_AgeOfShoguns.exe"])
        .creation_flags(CREATE_NO_WINDOW)
        .status();

    let temp_zip = env::temp_dir().join(format!("okami_setup_{}.zip", std::process::id()));
    let install_result = extract_embedded_zip(&temp_zip)
        .and_then(|_| unpack_zip(&temp_zip, &install_dir))
        .and_then(|_| create_uninstaller(&install_dir))
        .and_then(|_| create_shortcuts_and_registry(&install_dir));
    let _ = fs::remove_file(&temp_zip);

    if let Err(err) = install_result {
        msg_box(
            "Ошибка установки — ŌKAMI: Эпоха Сёгуната",
            &format!("Не удалось завершить установку:\n\n{}", err),
            MB_OK | MB_ICONERROR,
        );
        std::process::exit(1);
    }

    let launch_now = msg_box(
        "ŌKAMI: Эпоха Сёгуната — Установка завершена",
        "Игра «ŌKAMI: Эпоха Сёгуната» успешно установлена!\n\n\
         Ярлык «ŌKAMI — Эпоха Сёгуната» добавлен на рабочий стол и в меню «Пуск».\n\n\
         Запустить игру прямо сейчас?",
        MB_YESNO | MB_ICONINFORMATION,
    );

    if launch_now == IDYES {
        let exe = install_dir.join("Okami_AgeOfShoguns.exe");
        let _ = Command::new(&exe).current_dir(&install_dir).spawn();
    }
}
