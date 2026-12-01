#![windows_subsystem = "windows"]

use std::env;
use std::path::PathBuf;
use std::process::Command;

fn main() {
    let exe_path = match env::current_exe() {
        Ok(p) => p,
        Err(_) => return,
    };
    let root_dir = exe_path.parent().unwrap_or_else(|| std::path::Path::new("."));
    let engine_exe: PathBuf = root_dir.join("engine").join("OkamiEngine.exe");
    let game_dir: PathBuf = root_dir.join("game");

    if !engine_exe.exists() || !game_dir.exists() {
        let _ = Command::new("powershell")
            .args([
                "-NoProfile",
                "-WindowStyle",
                "Hidden",
                "-Command",
                "Add-Type -AssemblyName PresentationFramework; [System.Windows.MessageBox]::Show('Не найдены файлы движка (engine/OkamiEngine.exe или game/). Переустановите ŌKAMI: Эпоха Сёгуната.', 'ŌKAMI: Эпоха Сёгуната') | Out-Null",
            ])
            .status();
        return;
    }

    let extra_args: Vec<String> = env::args().skip(1).collect();
    let mut cmd = Command::new(&engine_exe);
    cmd.arg("--path").arg(&game_dir).current_dir(&game_dir);
    for a in extra_args {
        cmd.arg(a);
    }
    let _ = cmd.spawn();
}
