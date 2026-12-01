#![windows_subsystem = "windows"]

use std::env;
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream};
use std::os::windows::process::CommandExt;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::Arc;
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const MB_OK: u32 = 0x0000_0000;
const MB_ICONERROR: u32 = 0x0000_0010;

#[link(name = "user32")]
extern "system" {
    fn MessageBoxW(hwnd: isize, text: *const u16, caption: *const u16, utype: u32) -> i32;
}

fn to_wide(s: &str) -> Vec<u16> {
    s.encode_utf16().chain(std::iter::once(0)).collect()
}

fn show_error(title: &str, msg: &str) {
    let t = to_wide(title);
    let m = to_wide(msg);
    unsafe {
        MessageBoxW(0, m.as_ptr(), t.as_ptr(), MB_OK | MB_ICONERROR);
    }
}

fn now_secs() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0)
}

fn find_dist_dir() -> Option<PathBuf> {
    if let Ok(exe) = env::current_exe() {
        if let Some(dir) = exe.parent() {
            let direct = dir.join("dist");
            if direct.join("index.html").is_file() {
                return Some(direct);
            }
            let repo_rel = dir.join("..").join("..").join("game").join("dist");
            if repo_rel.join("index.html").is_file() {
                return Some(repo_rel);
            }
        }
    }
    if let Ok(cwd) = env::current_dir() {
        let c1 = cwd.join("dist");
        if c1.join("index.html").is_file() {
            return Some(c1);
        }
        let c2 = cwd.join("game").join("dist");
        if c2.join("index.html").is_file() {
            return Some(c2);
        }
    }
    None
}

fn app_data_dir() -> PathBuf {
    let base = env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(|| env::temp_dir());
    let dir = base.join("OkamiAgeOfShoguns");
    let _ = fs::create_dir_all(&dir);
    dir
}

fn port_file_path() -> PathBuf {
    app_data_dir().join("running_port.txt")
}

fn check_existing_server(port: u16) -> bool {
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    if let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_millis(180)) {
        let _ = stream.set_read_timeout(Some(Duration::from_millis(300)));
        let _ = stream.set_write_timeout(Some(Duration::from_millis(300)));
        let req = format!("HEAD / HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n", port);
        if stream.write_all(req.as_bytes()).is_ok() {
            let mut buf = [0u8; 64];
            if let Ok(n) = stream.read(&mut buf) {
                if n > 0 {
                    let s = String::from_utf8_lossy(&buf[..n]);
                    return s.contains("200 OK");
                }
            }
        }
    }
    false
}

fn bind_server() -> Option<(TcpListener, u16)> {
    for port in 4173u16..=4220u16 {
        if let Ok(listener) = TcpListener::bind(("127.0.0.1", port)) {
            return Some((listener, port));
        }
    }
    if let Ok(listener) = TcpListener::bind(("127.0.0.1", 0)) {
        if let Ok(addr) = listener.local_addr() {
            return Some((listener, addr.port()));
        }
    }
    None
}

fn mime_for(path: &Path) -> &'static str {
    let ext = path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .unwrap_or_default();
    match ext.as_str() {
        "html" | "htm" => "text/html; charset=utf-8",
        "js" | "mjs" => "application/javascript; charset=utf-8",
        "css" => "text/css; charset=utf-8",
        "json" => "application/json; charset=utf-8",
        "svg" => "image/svg+xml",
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "webp" => "image/webp",
        "gif" => "image/gif",
        "ico" => "image/x-icon",
        "glb" => "model/gltf-binary",
        "gltf" => "model/gltf+json",
        "bin" => "application/octet-stream",
        "ttf" => "font/ttf",
        "otf" => "font/otf",
        "woff" => "font/woff",
        "woff2" => "font/woff2",
        "wasm" => "application/wasm",
        "wav" => "audio/wav",
        "mp3" => "audio/mpeg",
        "ogg" => "audio/ogg",
        "txt" => "text/plain; charset=utf-8",
        _ => "application/octet-stream",
    }
}

fn percent_decode(input: &str) -> String {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' && i + 2 < bytes.len() {
            if let Ok(hex) = std::str::from_utf8(&bytes[i + 1..i + 3]) {
                if let Ok(val) = u8::from_str_radix(hex, 16) {
                    out.push(val);
                    i += 3;
                    continue;
                }
            }
        }
        out.push(bytes[i]);
        i += 1;
    }
    String::from_utf8_lossy(&out).into_owned()
}

fn resolve_safe_path(root: &Path, url_path: &str) -> Option<PathBuf> {
    let stripped = url_path.split('?').next().unwrap_or("/");
    let stripped = stripped.split('#').next().unwrap_or("/");
    let decoded = percent_decode(stripped);
    let rel = decoded.trim_start_matches('/');
    let mut candidate = root.to_path_buf();

    if rel.is_empty() {
        candidate.push("index.html");
    } else {
        for comp in Path::new(rel).components() {
            match comp {
                Component::Normal(seg) => candidate.push(seg),
                Component::CurDir => {}
                Component::ParentDir | Component::RootDir | Component::Prefix(_) => return None,
            }
        }
    }

    if candidate.is_dir() {
        candidate.push("index.html");
    }

    if candidate.is_file() {
        Some(candidate)
    } else {
        None
    }
}

fn handle_client(mut stream: TcpStream, root: &Path, last_activity: &AtomicU64) {
    last_activity.store(now_secs(), Ordering::Relaxed);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));

    let mut reader = BufReader::new(&stream);
    let mut request_line = String::new();
    if reader.read_line(&mut request_line).is_err() || request_line.is_empty() {
        return;
    }
    // Drain request headers
    loop {
        let mut line = String::new();
        match reader.read_line(&mut line) {
            Ok(0) | Err(_) => break,
            Ok(_) => {
                if line == "\r\n" || line == "\n" {
                    break;
                }
            }
        }
    }

    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let raw_target = parts.next().unwrap_or("/");

    if method != "GET" && method != "HEAD" {
        let _ = stream.write_all(
            b"HTTP/1.1 405 Method Not Allowed\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
        );
        return;
    }

    let file_path = match resolve_safe_path(root, raw_target) {
        Some(p) => p,
        None => {
            let body = b"404 Not Found";
            let hdr = format!(
                "HTTP/1.1 404 Not Found\r\nContent-Type: text/plain; charset=utf-8\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            let _ = stream.write_all(hdr.as_bytes());
            if method == "GET" {
                let _ = stream.write_all(body);
            }
            return;
        }
    };

    let meta = match fs::metadata(&file_path) {
        Ok(m) => m,
        Err(_) => {
            let _ = stream.write_all(
                b"HTTP/1.1 500 Internal Server Error\r\nContent-Length: 0\r\nConnection: close\r\n\r\n",
            );
            return;
        }
    };

    let mime = mime_for(&file_path);
    let is_html = file_path
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.eq_ignore_ascii_case("html"))
        .unwrap_or(false);
    let cache_ctrl = if is_html {
        "no-cache, no-store, must-revalidate"
    } else {
        "public, max-age=3600"
    };

    let hdr = format!(
        "HTTP/1.1 200 OK\r\nContent-Type: {}\r\nContent-Length: {}\r\nCache-Control: {}\r\nX-Content-Type-Options: nosniff\r\nConnection: close\r\n\r\n",
        mime,
        meta.len(),
        cache_ctrl
    );

    if stream.write_all(hdr.as_bytes()).is_err() {
        return;
    }

    if method == "GET" {
        if let Ok(mut f) = File::open(&file_path) {
            let mut buf = [0u8; 65536];
            loop {
                match f.read(&mut buf) {
                    Ok(0) => break,
                    Ok(n) => {
                        if stream.write_all(&buf[..n]).is_err() {
                            break;
                        }
                    }
                    Err(_) => break,
                }
            }
        }
    }
    let _ = stream.flush();
}

fn find_chromium_browser() -> Option<PathBuf> {
    let local_app = env::var("LOCALAPPDATA").unwrap_or_default();
    let prog_files = env::var("ProgramFiles").unwrap_or_else(|_| r"C:\Program Files".into());
    let prog_x86 =
        env::var("ProgramFiles(x86)").unwrap_or_else(|_| r"C:\Program Files (x86)".into());

    let candidates = [
        format!(r"{}\Microsoft\Edge\Application\msedge.exe", prog_x86),
        format!(r"{}\Microsoft\Edge\Application\msedge.exe", prog_files),
        format!(r"{}\Google\Chrome\Application\chrome.exe", prog_files),
        format!(r"{}\Google\Chrome\Application\chrome.exe", prog_x86),
        format!(r"{}\Google\Chrome\Application\chrome.exe", local_app),
        format!(r"{}\BraveSoftware\Brave-Browser\Application\brave.exe", prog_files),
        format!(r"{}\BraveSoftware\Brave-Browser\Application\brave.exe", local_app),
    ];

    for c in candidates {
        let p = PathBuf::from(&c);
        if p.is_file() {
            return Some(p);
        }
    }
    None
}

fn run_self_test(port: u16) -> bool {
    for target in ["/", "/assets/models/tree_sakura.glb"] {
        let addr: SocketAddr = ([127, 0, 0, 1], port).into();
        let Ok(mut stream) = TcpStream::connect_timeout(&addr, Duration::from_secs(2)) else {
            return false;
        };
        let _ = stream.set_read_timeout(Some(Duration::from_secs(3)));
        let req = format!(
            "GET {} HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n",
            target, port
        );
        if stream.write_all(req.as_bytes()).is_err() {
            return false;
        }
        let mut data = Vec::new();
        if stream.read_to_end(&mut data).is_err() {
            return false;
        }
        let head = String::from_utf8_lossy(&data[..data.len().min(200)]);
        if !head.contains("200 OK") || data.len() < 512 {
            return false;
        }
    }
    true
}

fn main() {
    let args: Vec<String> = env::args().collect();
    let self_test = args.iter().any(|a| a == "--self-test");

    let dist_dir = match find_dist_dir() {
        Some(d) => d,
        None => {
            if !self_test {
                show_error(
                    "ŌKAMI: Эпоха Сёгуната",
                    "Не найдена папка с файлами игры (dist/index.html).\nПереустановите игру через Okami_AgeOfShoguns_Setup.exe.",
                );
            }
            std::process::exit(1);
        }
    };

    // Single-instance check (skip during self-test)
    if !self_test {
        let pf = port_file_path();
        if let Ok(s) = fs::read_to_string(&pf) {
            if let Ok(existing_port) = s.trim().parse::<u16>() {
                if check_existing_server(existing_port) {
                    let url = format!("http://127.0.0.1:{}/", existing_port);
                    if let Some(browser) = find_chromium_browser() {
                        let profile = app_data_dir().join("browser_profile");
                        let _ = Command::new(&browser)
                            .arg(format!("--app={}", url))
                            .arg("--start-maximized")
                            .arg(format!("--user-data-dir={}", profile.display()))
                            .spawn();
                    } else {
                        let _ = Command::new("cmd")
                            .args(["/C", "start", "", &url])
                            .creation_flags(CREATE_NO_WINDOW)
                            .spawn();
                    }
                    return;
                }
            }
        }
    }

    let (listener, port) = match bind_server() {
        Some(pair) => pair,
        None => {
            if !self_test {
                show_error(
                    "ŌKAMI: Эпоха Сёгуната",
                    "Не удалось открыть локальный порт для запуска игры.",
                );
            }
            std::process::exit(2);
        }
    };

    let _ = listener.set_nonblocking(true);
    let stop_flag = Arc::new(AtomicBool::new(false));
    let last_activity = Arc::new(AtomicU64::new(now_secs()));

    let stop_srv = Arc::clone(&stop_flag);
    let act_srv = Arc::clone(&last_activity);
    let root_srv = dist_dir.clone();

    let server_thread = thread::spawn(move || {
        while !stop_srv.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((stream, _)) => {
                    let root_c = root_srv.clone();
                    let act_c = Arc::clone(&act_srv);
                    thread::spawn(move || {
                        handle_client(stream, &root_c, &act_c);
                    });
                }
                Err(ref e) if e.kind() == std::io::ErrorKind::WouldBlock => {
                    thread::sleep(Duration::from_millis(12));
                }
                Err(_) => {
                    thread::sleep(Duration::from_millis(30));
                }
            }
        }
    });

    if self_test {
        let ok = run_self_test(port);
        stop_flag.store(true, Ordering::Relaxed);
        let _ = server_thread.join();
        std::process::exit(if ok { 0 } else { 3 });
    }

    let pf = port_file_path();
    let _ = fs::write(&pf, port.to_string());

    let url = format!("http://127.0.0.1:{}/", port);
    let profile_dir = app_data_dir().join("browser_profile");
    let _ = fs::create_dir_all(&profile_dir);

    let start = Instant::now();
    let mut waited_cleanly = false;

    if let Some(browser) = find_chromium_browser() {
        if let Ok(mut child) = Command::new(&browser)
            .arg(format!("--app={}", url))
            .arg("--start-maximized")
            .arg(format!("--user-data-dir={}", profile_dir.display()))
            .arg("--no-first-run")
            .arg("--no-default-browser-check")
            .arg("--disable-features=msEdgeSidebarV2")
            .spawn()
        {
            let _ = child.wait();
            if start.elapsed() >= Duration::from_secs(4) {
                waited_cleanly = true;
            }
        }
    } else {
        let _ = Command::new("cmd")
            .args(["/C", "start", "", &url])
            .creation_flags(CREATE_NO_WINDOW)
            .spawn();
    }

    // Fallback keep-alive if browser handed off to an already-open instance or non-Chromium browser
    if !waited_cleanly {
        let grace_until = now_secs() + 180;
        loop {
            thread::sleep(Duration::from_secs(5));
            let now = now_secs();
            let last = last_activity.load(Ordering::Relaxed);
            if now > grace_until && now.saturating_sub(last) > 900 {
                break;
            }
        }
    }

    stop_flag.store(true, Ordering::Relaxed);
    let _ = fs::remove_file(&pf);
    let _ = server_thread.join();
}
