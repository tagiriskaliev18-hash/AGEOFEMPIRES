#![windows_subsystem = "windows"]

use std::collections::HashMap;
use std::env;
use std::fs::{self, File};
use std::io::{BufRead, BufReader, Read, Write};
use std::net::{SocketAddr, TcpListener, TcpStream, ToSocketAddrs};
use std::os::windows::process::CommandExt;
use std::path::{Component, Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{Arc, Mutex};
use std::thread;
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

const CREATE_NO_WINDOW: u32 = 0x0800_0000;
const MB_OK: u32 = 0x0000_0000;
const MB_ICONERROR: u32 = 0x0000_0010;
const WS_MAGIC: &str = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const DEFAULT_CIVS: [&str; 5] = ["oda", "takeda", "tokugawa", "iga", "uesugi"];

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

// ==================== PURE-STD SHA-1 + BASE64 (RFC-6455) ====================
fn sha1_digest(data: &[u8]) -> [u8; 20] {
    let mut h0: u32 = 0x6745_2301;
    let mut h1: u32 = 0xEFCD_AB89;
    let mut h2: u32 = 0x98BA_DCFE;
    let mut h3: u32 = 0x1032_5476;
    let mut h4: u32 = 0xC3D2_E1F0;

    let bit_len = (data.len() as u64).wrapping_mul(8);
    let mut msg = data.to_vec();
    msg.push(0x80);
    while (msg.len() % 64) != 56 {
        msg.push(0);
    }
    msg.extend_from_slice(&bit_len.to_be_bytes());

    let mut w = [0u32; 80];
    for chunk in msg.chunks_exact(64) {
        for i in 0..16 {
            w[i] = u32::from_be_bytes([
                chunk[i * 4],
                chunk[i * 4 + 1],
                chunk[i * 4 + 2],
                chunk[i * 4 + 3],
            ]);
        }
        for i in 16..80 {
            w[i] = (w[i - 3] ^ w[i - 8] ^ w[i - 14] ^ w[i - 16]).rotate_left(1);
        }
        let (mut a, mut b, mut c, mut d, mut e) = (h0, h1, h2, h3, h4);
        for i in 0..80 {
            let (f, k) = match i {
                0..=19 => ((b & c) | ((!b) & d), 0x5A82_7999u32),
                20..=39 => (b ^ c ^ d, 0x6ED9_EBA1u32),
                40..=59 => ((b & c) | (b & d) | (c & d), 0x8F1B_BCDC_u32),
                _ => (b ^ c ^ d, 0xCA62_C1D6_u32),
            };
            let temp = a
                .rotate_left(5)
                .wrapping_add(f)
                .wrapping_add(e)
                .wrapping_add(k)
                .wrapping_add(w[i]);
            e = d;
            d = c;
            c = b.rotate_left(30);
            b = a;
            a = temp;
        }
        h0 = h0.wrapping_add(a);
        h1 = h1.wrapping_add(b);
        h2 = h2.wrapping_add(c);
        h3 = h3.wrapping_add(d);
        h4 = h4.wrapping_add(e);
    }

    let mut out = [0u8; 20];
    out[0..4].copy_from_slice(&h0.to_be_bytes());
    out[4..8].copy_from_slice(&h1.to_be_bytes());
    out[8..12].copy_from_slice(&h2.to_be_bytes());
    out[12..16].copy_from_slice(&h3.to_be_bytes());
    out[16..20].copy_from_slice(&h4.to_be_bytes());
    out
}

fn base64_encode(input: &[u8]) -> String {
    const TABLE: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(((input.len() + 2) / 3) * 4);
    let mut i = 0;
    while i < input.len() {
        let b0 = input[i] as u32;
        let b1 = if i + 1 < input.len() { input[i + 1] as u32 } else { 0 };
        let b2 = if i + 2 < input.len() { input[i + 2] as u32 } else { 0 };
        let n = (b0 << 16) | (b1 << 8) | b2;
        out.push(TABLE[((n >> 18) & 63) as usize] as char);
        out.push(TABLE[((n >> 12) & 63) as usize] as char);
        if i + 1 < input.len() {
            out.push(TABLE[((n >> 6) & 63) as usize] as char);
        } else {
            out.push('=');
        }
        if i + 2 < input.len() {
            out.push(TABLE[(n & 63) as usize] as char);
        } else {
            out.push('=');
        }
        i += 3;
    }
    out
}

fn ws_accept_key(client_key: &str) -> String {
    let combined = format!("{}{}", client_key.trim(), WS_MAGIC);
    let hash = sha1_digest(combined.as_bytes());
    base64_encode(&hash)
}

fn encode_ws_text(text: &str) -> Vec<u8> {
    let bytes = text.as_bytes();
    let len = bytes.len();
    let mut frame = Vec::with_capacity(len + 10);
    frame.push(0x81u8); // FIN + Text
    if len < 126 {
        frame.push(len as u8);
    } else if len < 65536 {
        frame.push(126u8);
        frame.extend_from_slice(&(len as u16).to_be_bytes());
    } else {
        frame.push(127u8);
        frame.extend_from_slice(&(len as u64).to_be_bytes());
    }
    frame.extend_from_slice(bytes);
    frame
}

fn read_ws_frame<R: Read>(reader: &mut R) -> std::io::Result<Option<(u8, Vec<u8>)>> {
    let mut hdr = [0u8; 2];
    match reader.read_exact(&mut hdr) {
        Ok(()) => {}
        Err(e) if e.kind() == std::io::ErrorKind::UnexpectedEof => return Ok(None),
        Err(e) => return Err(e),
    }
    let opcode = hdr[0] & 0x0F;
    let masked = (hdr[1] & 0x80) != 0;
    let mut payload_len = (hdr[1] & 0x7F) as u64;
    if payload_len == 126 {
        let mut ext = [0u8; 2];
        reader.read_exact(&mut ext)?;
        payload_len = u16::from_be_bytes(ext) as u64;
    } else if payload_len == 127 {
        let mut ext = [0u8; 8];
        reader.read_exact(&mut ext)?;
        payload_len = u64::from_be_bytes(ext);
    }
    if payload_len > 16 * 1024 * 1024 {
        return Ok(None);
    }
    let mut mask = [0u8; 4];
    if masked {
        reader.read_exact(&mut mask)?;
    }
    let mut payload = vec![0u8; payload_len as usize];
    if payload_len > 0 {
        reader.read_exact(&mut payload)?;
        if masked {
            for (i, b) in payload.iter_mut().enumerate() {
                *b ^= mask[i & 3];
            }
        }
    }
    Ok(Some((opcode, payload)))
}

// ==================== TINY ZERO-CRATE JSON HELPERS ====================
fn json_escape(s: &str) -> String {
    let mut out = String::with_capacity(s.len() + 4);
    for ch in s.chars() {
        match ch {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => {}
            c => out.push(c),
        }
    }
    out
}

fn json_str_field(json: &str, key: &str) -> Option<String> {
    let needle = format!("\"{}\"", key);
    let idx = json.find(&needle)?;
    let rest = &json[idx + needle.len()..];
    let colon = rest.find(':')?;
    let after = rest[colon + 1..].trim_start();
    if !after.starts_with('"') {
        return None;
    }
    let mut out = String::new();
    let mut chars = after[1..].chars();
    while let Some(c) = chars.next() {
        if c == '\\' {
            if let Some(esc) = chars.next() {
                match esc {
                    '"' => out.push('"'),
                    '\\' => out.push('\\'),
                    'n' => out.push('\n'),
                    'r' => out.push('\r'),
                    't' => out.push('\t'),
                    other => out.push(other),
                }
            }
        } else if c == '"' {
            return Some(out);
        } else {
            out.push(c);
        }
    }
    None
}

fn json_u64_field(json: &str, key: &str) -> Option<u64> {
    let needle = format!("\"{}\"", key);
    let idx = json.find(&needle)?;
    let rest = &json[idx + needle.len()..];
    let colon = rest.find(':')?;
    let after = rest[colon + 1..].trim_start();
    let num_str: String = after.chars().take_while(|c| c.is_ascii_digit()).collect();
    if num_str.is_empty() {
        None
    } else {
        num_str.parse::<u64>().ok()
    }
}

/// Extracts raw JSON value for a top-level field (object/array/primitive) so we can forward `cmd` or `config` verbatim!
fn json_raw_field<'a>(json: &'a str, key: &str) -> Option<&'a str> {
    let needle = format!("\"{}\"", key);
    let idx = json.find(&needle)?;
    let rest = &json[idx + needle.len()..];
    let colon = rest.find(':')?;
    let after = rest[colon + 1..].trim_start();
    let first = after.as_bytes().first().copied()?;
    if first == b'{' || first == b'[' {
        let open = first;
        let close = if first == b'{' { b'}' } else { b']' };
        let mut depth = 0i32;
        let mut in_str = false;
        let mut escaped = false;
        for (i, b) in after.bytes().enumerate() {
            if in_str {
                if escaped {
                    escaped = false;
                } else if b == b'\\' {
                    escaped = true;
                } else if b == b'"' {
                    in_str = false;
                }
                continue;
            }
            if b == b'"' {
                in_str = true;
            } else if b == open {
                depth += 1;
            } else if b == close {
                depth -= 1;
                if depth == 0 {
                    return Some(&after[..=i]);
                }
            }
        }
        None
    } else {
        let end = after
            .find(|c: char| c == ',' || c == '}' || c == ']')
            .unwrap_or(after.len());
        Some(after[..end].trim())
    }
}

// ==================== MULTIPLAYER ROOM RELAY ====================
#[derive(Clone)]
struct MpSlot {
    team: u8,
    name: String,
    civ: String,
    is_human: bool,
    is_host: bool,
    connected: bool,
}

struct MpPeerEntry {
    writer: Arc<Mutex<TcpStream>>,
    team: i8,
    is_host: bool,
    name: String,
}

struct MpRoom {
    next_peer_id: u64,
    host_id: Option<u64>,
    player_count: u8,
    starting_age: u8,
    started: bool,
    slots: Vec<MpSlot>,
    peers: HashMap<u64, MpPeerEntry>,
}

impl MpRoom {
    fn new() -> Self {
        Self {
            next_peer_id: 1,
            host_id: None,
            player_count: 2,
            starting_age: 1,
            started: false,
            slots: Self::build_slots(2, &[]),
            peers: HashMap::new(),
        }
    }

    fn build_slots(count: u8, prev: &[MpSlot]) -> Vec<MpSlot> {
        let mut out = Vec::with_capacity(count as usize);
        for t in 0..count {
            if let Some(p) = prev.get(t as usize) {
                out.push(p.clone());
            } else {
                out.push(MpSlot {
                    team: t,
                    name: if t == 0 {
                        "Сёгун-Хост".to_string()
                    } else {
                        format!("ИИ Клан {}", t + 1)
                    },
                    civ: DEFAULT_CIVS[(t as usize) % DEFAULT_CIVS.len()].to_string(),
                    is_human: false,
                    is_host: false,
                    connected: false,
                });
            }
        }
        out
    }

    fn lobby_json(&self) -> String {
        let mut s = format!(
            "{{\"playerCount\":{},\"startingAge\":{},\"started\":{},\"slots\":[",
            self.player_count, self.starting_age, self.started
        );
        for (i, slot) in self.slots.iter().enumerate() {
            if i > 0 {
                s.push(',');
            }
            s.push_str(&format!(
                "{{\"team\":{},\"name\":\"{}\",\"civ\":\"{}\",\"isHuman\":{},\"isHost\":{},\"connected\":{}}}",
                slot.team,
                json_escape(&slot.name),
                json_escape(&slot.civ),
                slot.is_human,
                slot.is_host,
                slot.connected
            ));
        }
        s.push_str("]}");
        s
    }

    fn send_to_writer(writer: &Arc<Mutex<TcpStream>>, payload: &str) {
        let frame = encode_ws_text(payload);
        if let Ok(mut guard) = writer.lock() {
            let _ = guard.write_all(&frame);
        }
    }

    fn broadcast_raw(&self, payload: &str, except_id: Option<u64>) {
        let frame = encode_ws_text(payload);
        for (&id, peer) in &self.peers {
            if except_id == Some(id) {
                continue;
            }
            if let Ok(mut guard) = peer.writer.lock() {
                let _ = guard.write_all(&frame);
            }
        }
    }

    fn broadcast_lobby(&self) {
        let msg = format!("{{\"type\":\"lobby_state\",\"lobby\":{}}}", self.lobby_json());
        self.broadcast_raw(&msg, None);
    }

    fn handle_message(&mut self, peer_id: u64, raw: &str) {
        let Some(msg_type) = json_str_field(raw, "type") else {
            return;
        };
        match msg_type.as_str() {
            "host_open" => {
                let name = json_str_field(raw, "name").unwrap_or_else(|| "Сёгун-Хост".into());
                let civ = json_str_field(raw, "civ").unwrap_or_else(|| "oda".into());
                let p_count = json_u64_field(raw, "playerCount").unwrap_or(2).clamp(2, 5) as u8;
                let start_age = json_u64_field(raw, "startingAge").unwrap_or(1).clamp(1, 4) as u8;

                self.host_id = Some(peer_id);
                self.player_count = p_count;
                self.starting_age = start_age;
                self.started = false;
                self.slots = Self::build_slots(p_count, &[]);
                if let Some(s0) = self.slots.get_mut(0) {
                    s0.name = name.clone();
                    s0.civ = civ;
                    s0.is_human = true;
                    s0.is_host = true;
                    s0.connected = true;
                }
                let writer = if let Some(p) = self.peers.get_mut(&peer_id) {
                    p.is_host = true;
                    p.team = 0;
                    p.name = name;
                    Some(Arc::clone(&p.writer))
                } else {
                    None
                };
                if let Some(w) = writer {
                    let welcome = format!(
                        "{{\"type\":\"welcome\",\"team\":0,\"isHost\":true,\"lobby\":{}}}",
                        self.lobby_json()
                    );
                    Self::send_to_writer(&w, &welcome);
                }
                self.broadcast_lobby();
            }
            "join" => {
                let writer = match self.peers.get(&peer_id) {
                    Some(p) => Arc::clone(&p.writer),
                    None => return,
                };
                if self.host_id.is_none() {
                    Self::send_to_writer(&writer, "{\"type\":\"error\",\"message\":\"На этом сервере ещё не создана комната хоста.\"}");
                    return;
                }
                if self.started {
                    Self::send_to_writer(&writer, "{\"type\":\"error\",\"message\":\"Битва на сервере уже началась.\"}");
                    return;
                }
                let free_idx = self.slots.iter().position(|s| !s.is_human && s.team > 0);
                let Some(idx) = free_idx else {
                    Self::send_to_writer(&writer, "{\"type\":\"error\",\"message\":\"Все слоты игроков уже заняты.\"}");
                    return;
                };
                let name = json_str_field(raw, "name").unwrap_or_else(|| format!("Самурай {}", idx + 1));
                let slot = &mut self.slots[idx];
                slot.name = name.clone();
                slot.is_human = true;
                slot.is_host = false;
                slot.connected = true;
                let assigned_team = slot.team;

                if let Some(p) = self.peers.get_mut(&peer_id) {
                    p.is_host = false;
                    p.team = assigned_team as i8;
                    p.name = name.clone();
                }

                let welcome = format!(
                    "{{\"type\":\"welcome\",\"team\":{},\"isHost\":false,\"lobby\":{}}}",
                    assigned_team,
                    self.lobby_json()
                );
                Self::send_to_writer(&writer, &welcome);
                self.broadcast_lobby();
                let chat = format!(
                    "{{\"type\":\"chat\",\"sender\":\"Система\",\"text\":\"{} вошёл в лобби (Клан {}).\"}}",
                    json_escape(&name),
                    assigned_team + 1
                );
                self.broadcast_raw(&chat, None);
            }
            "set_civ" => {
                let Some(t) = json_u64_field(raw, "team") else { return; };
                let Some(civ) = json_str_field(raw, "civ") else { return; };
                let (is_host, p_team) = match self.peers.get(&peer_id) {
                    Some(p) => (p.is_host, p.team),
                    None => return,
                };
                if is_host || p_team == t as i8 {
                    if let Some(slot) = self.slots.get_mut(t as usize) {
                        slot.civ = civ;
                        self.broadcast_lobby();
                    }
                }
            }
            "set_config" => {
                if self.host_id != Some(peer_id) {
                    return;
                }
                let next_count = json_u64_field(raw, "playerCount")
                    .unwrap_or(self.player_count as u64)
                    .clamp(2, 5) as u8;
                let next_age = json_u64_field(raw, "startingAge")
                    .unwrap_or(self.starting_age as u64)
                    .clamp(1, 4) as u8;
                self.player_count = next_count;
                self.starting_age = next_age;
                self.slots = Self::build_slots(next_count, &self.slots);
                self.broadcast_lobby();
            }
            "chat" => {
                let Some(text) = json_str_field(raw, "text") else { return; };
                let trimmed = text.trim();
                if trimmed.is_empty() {
                    return;
                }
                let sender = self
                    .peers
                    .get(&peer_id)
                    .map(|p| p.name.clone())
                    .unwrap_or_else(|| "Игрок".into());
                let chat = format!(
                    "{{\"type\":\"chat\",\"sender\":\"{}\",\"text\":\"{}\"}}",
                    json_escape(&sender),
                    json_escape(trimmed)
                );
                self.broadcast_raw(&chat, None);
            }
            "start_match" => {
                if self.host_id != Some(peer_id) {
                    return;
                }
                self.started = true;
                if let Some(cfg_raw) = json_raw_field(raw, "config") {
                    let payload = format!(
                        "{{\"type\":\"start_match\",\"config\":{},\"lobby\":{}}}",
                        cfg_raw,
                        self.lobby_json()
                    );
                    self.broadcast_raw(&payload, None);
                }
            }
            "net_cmd" => {
                let Some(hid) = self.host_id else { return; };
                let p_team = self.peers.get(&peer_id).map(|p| p.team).unwrap_or(-1);
                if p_team < 0 {
                    return;
                }
                if let (Some(host_peer), Some(cmd_raw)) = (self.peers.get(&hid), json_raw_field(raw, "cmd")) {
                    let fwd = format!("{{\"type\":\"net_cmd\",\"team\":{},\"cmd\":{}}}", p_team, cmd_raw);
                    Self::send_to_writer(&host_peer.writer, &fwd);
                }
            }
            "state_sync" => {
                if self.host_id != Some(peer_id) {
                    return;
                }
                self.broadcast_raw(raw, Some(peer_id));
            }
            _ => {}
        }
    }

    fn remove_peer(&mut self, peer_id: u64) {
        let removed = self.peers.remove(&peer_id);
        if self.host_id == Some(peer_id) {
            self.host_id = None;
            self.started = false;
            self.broadcast_raw(
                "{\"type\":\"host_closed\",\"message\":\"Хост остановил сервер.\"}",
                None,
            );
            return;
        }
        if let Some(p) = removed {
            if p.team >= 0 {
                let idx = p.team as usize;
                if let Some(slot) = self.slots.get_mut(idx) {
                    slot.name = format!("ИИ Клан {}", idx + 1);
                    slot.is_human = false;
                    slot.is_host = false;
                    slot.connected = false;
                }
                self.broadcast_lobby();
                let chat = format!(
                    "{{\"type\":\"chat\",\"sender\":\"Система\",\"text\":\"{} покинул лобби (слот передан ИИ).\"}}",
                    json_escape(&p.name)
                );
                self.broadcast_raw(&chat, None);
            }
        }
    }
}

struct MpHostServer {
    port: u16,
    stop: Arc<AtomicBool>,
    join: Option<thread::JoinHandle<()>>,
}

struct MpManager {
    active: Option<MpHostServer>,
}

impl MpManager {
    fn new() -> Self {
        Self { active: None }
    }

    fn stop_server(&mut self) {
        if let Some(mut srv) = self.active.take() {
            srv.stop.store(true, Ordering::Relaxed);
            if let Some(h) = srv.join.take() {
                let _ = h.join();
            }
        }
    }

    fn start_server(&mut self, port: u16, dist_dir: PathBuf) -> Result<u16, String> {
        self.stop_server();
        let listener = TcpListener::bind(("0.0.0.0", port))
            .map_err(|e| format!("Порт {} занят или недоступен ({})", port, e))?;
        let _ = listener.set_nonblocking(true);
        let actual_port = listener.local_addr().map(|a| a.port()).unwrap_or(port);

        let stop = Arc::new(AtomicBool::new(false));
        let stop_bg = Arc::clone(&stop);
        let room = Arc::new(Mutex::new(MpRoom::new()));

        let handle = thread::spawn(move || {
            let dummy_act = Arc::new(AtomicU64::new(now_secs()));
            while !stop_bg.load(Ordering::Relaxed) {
                match listener.accept() {
                    Ok((stream, _)) => {
                        let root_c = dist_dir.clone();
                        let room_c = Arc::clone(&room);
                        let act_c = Arc::clone(&dummy_act);
                        thread::spawn(move || {
                            handle_mp_lan_connection(stream, &root_c, &room_c, &act_c);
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

        self.active = Some(MpHostServer {
            port: actual_port,
            stop,
            join: Some(handle),
        });
        Ok(actual_port)
    }

    fn status_json(&self) -> String {
        let ips = detect_lan_ips();
        let ips_json: Vec<String> = ips.iter().map(|ip| format!("\"{}\"", json_escape(ip))).collect();
        match &self.active {
            Some(srv) => format!(
                "{{\"ok\":true,\"running\":true,\"port\":{},\"ips\":[{}],\"wsPath\":\"/ws\"}}",
                srv.port,
                ips_json.join(",")
            ),
            None => format!(
                "{{\"ok\":true,\"running\":false,\"port\":0,\"ips\":[{}],\"wsPath\":\"/ws\"}}",
                ips_json.join(",")
            ),
        }
    }
}

fn detect_lan_ips() -> Vec<String> {
    let mut ips = Vec::new();
    if let Ok(host) = env::var("COMPUTERNAME") {
        if let Ok(addrs) = (host.as_str(), 0u16).to_socket_addrs() {
            for addr in addrs {
                if let SocketAddr::V4(v4) = addr {
                    let ip = v4.ip().to_string();
                    if ip != "0.0.0.0" && !ip.starts_with("127.") && !ip.starts_with("169.254.") && !ips.contains(&ip) {
                        ips.push(ip);
                    }
                }
            }
        }
    }
    if ips.is_empty() {
        ips.push("127.0.0.1".to_string());
    }
    ips
}

fn handle_mp_lan_connection(
    mut stream: TcpStream,
    root: &Path,
    room: &Arc<Mutex<MpRoom>>,
    last_activity: &AtomicU64,
) {
    last_activity.store(now_secs(), Ordering::Relaxed);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(10)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));

    let mut req_line = String::new();
    let mut headers: HashMap<String, String> = HashMap::new();
    {
        let mut reader = BufReader::new(&stream);
        if reader.read_line(&mut req_line).is_err() || req_line.is_empty() {
            return;
        }
        loop {
            let mut line = String::new();
            match reader.read_line(&mut line) {
                Ok(0) | Err(_) => break,
                Ok(_) => {
                    if line == "\r\n" || line == "\n" {
                        break;
                    }
                    if let Some((k, v)) = line.split_once(':') {
                        headers.insert(k.trim().to_ascii_lowercase(), v.trim().to_string());
                    }
                }
            }
        }
    }

    let mut parts = req_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let raw_target = parts.next().unwrap_or("/");
    let path_only = raw_target.split('?').next().unwrap_or("/");

    // Upgrade GET /ws to live RFC-6455 WebSocket peer!
    if method == "GET" && path_only == "/ws" {
        if let Some(ws_key) = headers.get("sec-websocket-key") {
            let accept = ws_accept_key(ws_key);
            let resp = format!(
                "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: {}\r\n\r\n",
                accept
            );
            if stream.write_all(resp.as_bytes()).is_err() {
                return;
            }
            let _ = stream.flush();
            let _ = stream.set_read_timeout(None);

            let Ok(write_clone) = stream.try_clone() else {
                return;
            };
            let writer_arc = Arc::new(Mutex::new(write_clone));
            let peer_id = {
                let mut guard = room.lock().unwrap();
                let id = guard.next_peer_id;
                guard.next_peer_id += 1;
                guard.peers.insert(
                    id,
                    MpPeerEntry {
                        writer: Arc::clone(&writer_arc),
                        team: -1,
                        is_host: false,
                        name: "Игрок".into(),
                    },
                );
                id
            };

            let mut reader = BufReader::new(stream);
            loop {
                match read_ws_frame(&mut reader) {
                    Ok(Some((opcode, payload))) => match opcode {
                        0x8 => break, // Close
                        0x9 => {
                            // Ping -> Pong
                            let mut pong = Vec::with_capacity(payload.len().min(125) + 2);
                            let len = payload.len().min(125);
                            pong.push(0x8Au8);
                            pong.push(len as u8);
                            pong.extend_from_slice(&payload[..len]);
                            if let Ok(mut w) = writer_arc.lock() {
                                let _ = w.write_all(&pong);
                            }
                        }
                        0x1 => {
                            if let Ok(text) = String::from_utf8(payload) {
                                if let Ok(mut guard) = room.lock() {
                                    guard.handle_message(peer_id, &text);
                                }
                            }
                        }
                        _ => {}
                    },
                    _ => break,
                }
            }

            if let Ok(mut guard) = room.lock() {
                guard.remove_peer(peer_id);
            }
            return;
        }
    }

    // Serve static game files over LAN so friends can even play in browser via http://<HOST_IP>:<PORT>/
    serve_static_file(&mut stream, root, method, raw_target);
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
        let req = format!(
            "HEAD / HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n",
            port
        );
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

fn write_json_response(stream: &mut TcpStream, status: &str, body: &str) {
    let hdr = format!(
        "HTTP/1.1 {}\r\nContent-Type: application/json; charset=utf-8\r\nAccess-Control-Allow-Origin: *\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n",
        status,
        body.len()
    );
    let _ = stream.write_all(hdr.as_bytes());
    let _ = stream.write_all(body.as_bytes());
    let _ = stream.flush();
}

fn parse_query_port(raw_target: &str) -> u16 {
    if let Some((_, query)) = raw_target.split_once('?') {
        for pair in query.split('&') {
            if let Some((k, v)) = pair.split_once('=') {
                if k == "port" {
                    if let Ok(p) = v.parse::<u16>() {
                        if p >= 1024 {
                            return p;
                        }
                    }
                }
            }
        }
    }
    7777
}

fn serve_static_file(stream: &mut TcpStream, root: &Path, method: &str, raw_target: &str) {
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

fn handle_client(
    mut stream: TcpStream,
    root: &Path,
    last_activity: &AtomicU64,
    mp_mgr: &Arc<Mutex<MpManager>>,
) {
    last_activity.store(now_secs(), Ordering::Relaxed);
    let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
    let _ = stream.set_write_timeout(Some(Duration::from_secs(30)));

    let mut request_line = String::new();
    {
        let mut reader = BufReader::new(&stream);
        if reader.read_line(&mut request_line).is_err() || request_line.is_empty() {
            return;
        }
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
    }

    let mut parts = request_line.split_whitespace();
    let method = parts.next().unwrap_or("");
    let raw_target = parts.next().unwrap_or("/");
    let path_only = raw_target.split('?').next().unwrap_or("/");

    if method == "OPTIONS" {
        let _ = stream.write_all(
            b"HTTP/1.1 204 No Content\r\nAccess-Control-Allow-Origin: *\r\nAccess-Control-Allow-Methods: GET, POST, OPTIONS\r\nAccess-Control-Allow-Headers: Content-Type\r\nConnection: close\r\n\r\n",
        );
        return;
    }

    // Embedded Host-on-PC Multiplayer Control API
    if path_only == "/api/mp/status" {
        let body = mp_mgr.lock().unwrap().status_json();
        write_json_response(&mut stream, "200 OK", &body);
        return;
    }
    if path_only == "/api/mp/host" && (method == "POST" || method == "GET") {
        let port = parse_query_port(raw_target);
        let mut mgr = mp_mgr.lock().unwrap();
        match mgr.start_server(port, root.to_path_buf()) {
            Ok(_) => {
                let body = mgr.status_json();
                write_json_response(&mut stream, "200 OK", &body);
            }
            Err(err) => {
                let body = format!("{{\"ok\":false,\"error\":\"{}\"}}", json_escape(&err));
                write_json_response(&mut stream, "200 OK", &body);
            }
        }
        return;
    }
    if path_only == "/api/mp/stop" && (method == "POST" || method == "GET") {
        let mut mgr = mp_mgr.lock().unwrap();
        mgr.stop_server();
        let body = mgr.status_json();
        write_json_response(&mut stream, "200 OK", &body);
        return;
    }

    serve_static_file(&mut stream, root, method, raw_target);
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
    for target in ["/", "/assets/models/tree_sakura.glb", "/assets/models/unit_hero_shiro.glb"] {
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

    // Verify native Rust Host-on-PC MP server start + RFC-6455 WebSocket handshake + stop!
    let mp_test_port: u16 = 17877;
    let addr: SocketAddr = ([127, 0, 0, 1], port).into();
    if let Ok(mut s) = TcpStream::connect_timeout(&addr, Duration::from_secs(2)) {
        let _ = s.set_read_timeout(Some(Duration::from_secs(3)));
        let req = format!(
            "POST /api/mp/host?port={} HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n",
            mp_test_port, port
        );
        if s.write_all(req.as_bytes()).is_err() {
            return false;
        }
        let mut resp = String::new();
        if s.read_to_string(&mut resp).is_err() || !resp.contains("\"running\":true") {
            return false;
        }
    } else {
        return false;
    }

    // Perform real RFC-6455 WebSocket upgrade on the spawned MP port
    let ws_addr: SocketAddr = ([127, 0, 0, 1], mp_test_port).into();
    let ws_ok = if let Ok(mut ws) = TcpStream::connect_timeout(&ws_addr, Duration::from_secs(2)) {
        let _ = ws.set_read_timeout(Some(Duration::from_secs(2)));
        let upgrade = format!(
            "GET /ws HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\r\n",
            mp_test_port
        );
        if ws.write_all(upgrade.as_bytes()).is_ok() {
            let mut buf = [0u8; 256];
            if let Ok(n) = ws.read(&mut buf) {
                let s = String::from_utf8_lossy(&buf[..n]);
                s.contains("101 Switching Protocols") && s.contains("s3pPLMBiTxaQ9kYGzzhZRbK+xOo=")
            } else {
                false
            }
        } else {
            false
        }
    } else {
        false
    };

    if let Ok(mut s) = TcpStream::connect_timeout(&addr, Duration::from_secs(2)) {
        let req = format!(
            "POST /api/mp/stop HTTP/1.1\r\nHost: 127.0.0.1:{}\r\nConnection: close\r\n\r\n",
            port
        );
        let _ = s.write_all(req.as_bytes());
    }

    ws_ok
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
                            .arg("--ignore-gpu-blocklist")
                            .arg("--enable-gpu-rasterization")
                            .arg("--disable-gpu-vsync")
                            .arg("--disable-frame-rate-limit")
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
    let mp_mgr = Arc::new(Mutex::new(MpManager::new()));

    let stop_srv = Arc::clone(&stop_flag);
    let act_srv = Arc::clone(&last_activity);
    let mp_srv = Arc::clone(&mp_mgr);
    let root_srv = dist_dir.clone();

    let server_thread = thread::spawn(move || {
        while !stop_srv.load(Ordering::Relaxed) {
            match listener.accept() {
                Ok((stream, _)) => {
                    let root_c = root_srv.clone();
                    let act_c = Arc::clone(&act_srv);
                    let mp_c = Arc::clone(&mp_srv);
                    thread::spawn(move || {
                        handle_client(stream, &root_c, &act_c, &mp_c);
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
        mp_mgr.lock().unwrap().stop_server();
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
            .arg("--ignore-gpu-blocklist")
            .arg("--enable-gpu-rasterization")
            .arg("--disable-gpu-vsync")
            .arg("--disable-frame-rate-limit")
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

    mp_mgr.lock().unwrap().stop_server();
    stop_flag.store(true, Ordering::Relaxed);
    let _ = fs::remove_file(&pf);
    let _ = server_thread.join();
}
