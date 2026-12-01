#!/usr/bin/env node
/**
 * ŌKAMI: Age of Shoguns — Zero-Dependency Host-on-PC HTTP + RFC-6455 WebSocket Server
 * Serves the game's static build (dist/) AND hosts live 2–5 player LAN/Internet rooms on /ws.
 *
 * Usage:
 *   node server/mp-server.mjs [port=7777]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const GAME_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.join(GAME_ROOT, 'dist');
const PORT = Math.max(1024, Math.min(65535, Number(process.argv[2] || process.env.PORT || 7777) || 7777));

const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const DEFAULT_CIVS = ['oda', 'takeda', 'tokugawa', 'iga', 'uesugi'];

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
};

function getLanIps() {
  const ips = [];
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (info.family === 'IPv4' && !info.internal) {
        ips.push(info.address);
      }
    }
  }
  if (ips.length === 0) ips.push('127.0.0.1');
  return ips;
}

// ==================== MINIMAL RFC-6455 WEBSOCKET CODEC ====================
function encodeWsFrame(text) {
  const payload = Buffer.from(text, 'utf8');
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x81; // FIN + text frame
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function encodeWsPong(payload) {
  const len = Math.min(125, payload.length);
  const hdr = Buffer.alloc(2);
  hdr[0] = 0x8a;
  hdr[1] = len;
  return Buffer.concat([hdr, payload.subarray(0, len)]);
}

function createWsPeer(socket, onMessage, onClose) {
  let buffer = Buffer.alloc(0);
  let closed = false;

  const peer = {
    id: crypto.randomUUID(),
    socket,
    team: -1,
    isHost: false,
    name: 'Игрок',
    send(obj) {
      if (closed || socket.destroyed) return;
      try {
        socket.write(encodeWsFrame(JSON.stringify(obj)));
      } catch {
        // Ignore broken pipe
      }
    },
    close() {
      if (closed) return;
      closed = true;
      try {
        socket.end();
      } catch {
        // Ignore
      }
      onClose(peer);
    },
  };

  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 2) {
      const b0 = buffer[0];
      const b1 = buffer[1];
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buffer.length < 4) return;
        payloadLen = buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buffer.length < 10) return;
        payloadLen = Number(buffer.readBigUInt64BE(2));
        offset = 10;
      }

      const maskLen = masked ? 4 : 0;
      if (buffer.length < offset + maskLen + payloadLen) return;

      const maskKey = masked ? buffer.subarray(offset, offset + 4) : null;
      offset += maskLen;
      const rawPayload = Buffer.from(buffer.subarray(offset, offset + payloadLen));
      buffer = buffer.subarray(offset + payloadLen);

      if (maskKey) {
        for (let i = 0; i < rawPayload.length; i++) {
          rawPayload[i] ^= maskKey[i & 3];
        }
      }

      if (opcode === 0x8) {
        peer.close();
        return;
      }
      if (opcode === 0x9) {
        try {
          socket.write(encodeWsPong(rawPayload));
        } catch {
          // Ignore
        }
        continue;
      }
      if (opcode === 0x1) {
        try {
          const msg = JSON.parse(rawPayload.toString('utf8'));
          onMessage(peer, msg);
        } catch {
          // Ignore malformed JSON
        }
      }
    }
  });

  socket.on('close', () => peer.close());
  socket.on('error', () => peer.close());
  return peer;
}

// ==================== ROOM / LOBBY STATE ====================
const peers = new Set();
let hostPeer = null;
const lobby = {
  playerCount: 2,
  startingAge: 1,
  started: false,
  slots: buildDefaultSlots(2),
};

function buildDefaultSlots(count, prevSlots = []) {
  const slots = [];
  for (let t = 0; t < count; t++) {
    const prev = prevSlots[t];
    const aiEnabled = prev ? prev.aiEnabled !== false : true;
    const isHuman = prev ? prev.isHuman : false;
    slots.push({
      team: t,
      name: prev
        ? prev.name
        : t === 0
          ? 'Сёгун-Хост'
          : aiEnabled
            ? `ИИ Клан ${t + 1}`
            : 'Пустой слот (без ИИ)',
      civ: prev ? prev.civ : DEFAULT_CIVS[t % DEFAULT_CIVS.length],
      isHuman,
      isHost: prev ? prev.isHost : false,
      connected: prev ? prev.connected : false,
      aiEnabled: isHuman ? true : aiEnabled,
    });
  }
  return slots;
}

function broadcast(msg, exceptPeer = null) {
  for (const p of peers) {
    if (p !== exceptPeer) p.send(msg);
  }
}

function broadcastLobby() {
  broadcast({ type: 'lobby_state', lobby });
}

function handlePeerMessage(peer, msg) {
  if (!msg || typeof msg.type !== 'string') return;

  switch (msg.type) {
    case 'host_open': {
      // Reset room for new host
      hostPeer = peer;
      peer.isHost = true;
      peer.team = 0;
      peer.name = String(msg.name || 'Сёгун-Хост').slice(0, 20);
      const pCount = Math.max(2, Math.min(5, Number(msg.playerCount) || 2));
      const startAge = Math.max(1, Math.min(4, Number(msg.startingAge) || 1));
      const disabledAiSet = new Set(
        Array.isArray(msg.disabledAiTeams) ? msg.disabledAiTeams.map((t) => Number(t)) : []
      );
      lobby.playerCount = pCount;
      lobby.startingAge = startAge;
      lobby.started = false;
      lobby.slots = buildDefaultSlots(pCount);
      for (const s of lobby.slots) {
        if (s.team > 0 && disabledAiSet.has(s.team)) {
          s.aiEnabled = false;
          s.name = 'Пустой слот (без ИИ)';
        }
      }
      lobby.slots[0] = {
        team: 0,
        name: peer.name,
        civ: msg.civ || 'oda',
        isHuman: true,
        isHost: true,
        connected: true,
        aiEnabled: true,
      };
      peer.send({ type: 'welcome', team: 0, isHost: true, lobby });
      broadcastLobby();
      break;
    }

    case 'join': {
      if (!hostPeer) {
        peer.send({ type: 'error', message: 'На этом сервере ещё не создана комната хоста.' });
        return;
      }
      if (lobby.started) {
        peer.send({ type: 'error', message: 'Битва на сервере уже началась.' });
        return;
      }
      const freeSlot = lobby.slots.find((s) => !s.isHuman && s.team > 0);
      if (!freeSlot) {
        peer.send({ type: 'error', message: `Все ${lobby.playerCount} слота уже заняты.` });
        return;
      }
      peer.isHost = false;
      peer.team = freeSlot.team;
      peer.name = String(msg.name || `Самурай ${freeSlot.team + 1}`).slice(0, 20);
      freeSlot.name = peer.name;
      freeSlot.isHuman = true;
      freeSlot.isHost = false;
      freeSlot.connected = true;
      freeSlot.aiEnabled = true;

      peer.send({ type: 'welcome', team: peer.team, isHost: false, lobby });
      broadcastLobby();
      broadcast({ type: 'chat', sender: 'Система', text: `${peer.name} вошёл в лобби (Клан ${peer.team + 1}).` });
      break;
    }

    case 'set_civ': {
      const t = Number(msg.team);
      const slot = lobby.slots[t];
      if (!slot) return;
      if (peer.isHost || peer.team === t) {
        slot.civ = String(msg.civ || slot.civ);
        broadcastLobby();
      }
      break;
    }

    case 'set_slot_ai': {
      if (!peer.isHost || lobby.started) return;
      const team = Number(msg.team);
      if (!Number.isInteger(team) || team < 1 || team >= lobby.slots.length) return;
      const slot = lobby.slots[team];
      if (!slot || slot.isHuman) return;
      slot.aiEnabled = Boolean(msg.enabled);
      slot.name = slot.aiEnabled ? `ИИ Клан ${team + 1}` : 'Пустой слот (без ИИ)';
      broadcastLobby();
      break;
    }

    case 'remove_all_ai': {
      if (!peer.isHost || lobby.started) return;
      const enabled = Boolean(msg.enabled);
      for (let i = 0; i < lobby.slots.length; i++) {
        const slot = lobby.slots[i];
        if (!slot || slot.isHuman || slot.isHost) continue;
        slot.aiEnabled = enabled;
        slot.name = enabled ? `ИИ Клан ${slot.team + 1}` : 'Пустой слот (без ИИ)';
      }
      broadcastLobby();
      break;
    }

    case 'set_config': {
      if (!peer.isHost) return;
      const nextCount = Math.max(2, Math.min(5, Number(msg.playerCount) || lobby.playerCount));
      const nextAge = Math.max(1, Math.min(4, Number(msg.startingAge) || lobby.startingAge));
      lobby.playerCount = nextCount;
      lobby.startingAge = nextAge;
      lobby.slots = buildDefaultSlots(nextCount, lobby.slots);
      broadcastLobby();
      break;
    }

    case 'chat': {
      const text = String(msg.text || '').trim().slice(0, 140);
      if (!text) return;
      broadcast({ type: 'chat', sender: peer.name, text });
      break;
    }

    case 'start_match': {
      if (!peer.isHost) return;
      lobby.started = true;
      broadcast({ type: 'start_match', config: msg.config, lobby });
      break;
    }

    case 'net_cmd': {
      if (!hostPeer || peer.team < 0) return;
      hostPeer.send({ type: 'net_cmd', team: peer.team, cmd: msg.cmd });
      break;
    }

    case 'state_sync': {
      if (!peer.isHost) return;
      broadcast(msg, peer);
      break;
    }

    default:
      break;
  }
}

function handlePeerClose(peer) {
  peers.delete(peer);
  if (peer === hostPeer) {
    hostPeer = null;
    lobby.started = false;
    broadcast({ type: 'host_closed', message: 'Хост остановил сервер.' });
    return;
  }
  if (peer.team >= 0 && lobby.slots[peer.team]) {
    const t = peer.team;
    const prevSlot = lobby.slots[t];
    const aiEnabled = prevSlot.aiEnabled !== false;
    lobby.slots[t] = {
      team: t,
      name: aiEnabled ? `ИИ Клан ${t + 1}` : 'Пустой слот (без ИИ)',
      civ: prevSlot.civ,
      isHuman: false,
      isHost: false,
      connected: false,
      aiEnabled,
    };
    broadcastLobby();
    broadcast({
      type: 'chat',
      sender: 'Система',
      text: `${peer.name} покинул лобби (${aiEnabled ? 'слот передан ИИ' : 'слот освобождён'}).`,
    });
  }
}

// ==================== HTTP SERVER (STATIC + /api/mp/*) ====================
const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  const pathname = url.pathname;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (pathname === '/api/mp/status' || pathname === '/api/mp/host') {
    const ips = getLanIps();
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, running: true, port: PORT, ips, wsPath: '/ws' }));
    return;
  }

  if (pathname === '/api/mp/stop') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: true, running: false }));
    return;
  }

  // Static file serving from game/dist/
  let rel = decodeURIComponent(pathname).replace(/^\/+/, '');
  if (!rel) rel = 'index.html';
  const safePath = path.normalize(path.join(DIST_DIR, rel));
  if (!safePath.startsWith(DIST_DIR) || !fs.existsSync(safePath) || fs.statSync(safePath).isDirectory()) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
    return;
  }

  const ext = path.extname(safePath).toLowerCase();
  res.writeHead(200, {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
  });
  fs.createReadStream(safePath).pipe(res);
});

server.on('upgrade', (req, socket) => {
  const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  if (url.pathname !== '/ws') {
    socket.destroy();
    return;
  }
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto.createHash('sha1').update(String(key) + WS_MAGIC).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${accept}\r\n\r\n`
  );
  const peer = createWsPeer(socket, handlePeerMessage, handlePeerClose);
  peers.add(peer);
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLanIps();
  console.log(`[OKAMI MP Server] Listening on 0.0.0.0:${PORT}`);
  console.log(`[OKAMI MP Server] LAN URLs: ${ips.map((ip) => `http://${ip}:${PORT}/`).join(', ')}`);
});
