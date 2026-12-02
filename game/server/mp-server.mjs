#!/usr/bin/env node
/**
 * ŌKAMI: Age of Shoguns — Zero-Dependency Cloud + Local LAN HTTP & RFC-6455 WebSocket Server
 * Serves the game's static build (dist/) with gzip + immutable caching AND hosts
 * isolated multi-room 2–5 player matches on /ws (Render/Railway/Koyeb/Docker/VPS + LAN).
 *
 * Usage:
 *   PORT=7777 node server/mp-server.mjs
 *   node server/mp-server.mjs [port=7777]
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { pipeline } from 'node:stream';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const GAME_ROOT = path.resolve(__dirname, '..');
const DIST_DIR = path.resolve(GAME_ROOT, 'dist');
const PORT = Math.max(1, Math.min(65535, Number(process.env.PORT || process.argv[2] || 7777) || 7777));

const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const WS_PING_FRAME = Buffer.from([0x89, 0x00]);
const WS_CLOSE_FRAME = Buffer.from([0x88, 0x00]);
const WS_KEEPALIVE_MS = 25000;
const RECONNECT_GRACE_MS = 25000;
const STATE_SYNC_BACKPRESSURE_LIMIT = 16000;
const MAX_WS_PAYLOAD = 16 * 1024 * 1024;

const DEFAULT_CIVS = ['oda', 'takeda', 'tokugawa', 'iga', 'uesugi'];
const SAMURAI_CODE_WORDS = [
  'ODA',
  'RYU',
  'KAZE',
  'SORA',
  'TORA',
  'KUMO',
  'MIZU',
  'HIKARI',
  'KAGE',
  'SHIN',
  'RONIN',
  'DAIMYO',
];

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

const COMPRESSIBLE_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.glb']);
const RAM_GZIP_EXTS = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg']);
const RAM_GZIP_MAX_FILE_BYTES = 4 * 1024 * 1024;
const RAM_GZIP_MAX_ENTRIES = 32;
const MAX_CONCURRENT_STREAM_GZIP = 6;
let activeStreamGzips = 0;
const staticGzipCache = new Map();
const IMMUTABLE_EXTS = new Set(['.glb', '.png', '.jpg', '.jpeg', '.webp', '.ttf', '.ico']);

function getIpPriority(ip) {
  if (!ip || ip === '127.0.0.1' || ip.startsWith('127.')) return 4;
  const parts = ip.split('.').map(Number);
  const a = parts[0];
  const b = parts[1];
  const c = parts[2];
  if (a === 26) return 0; // Radmin VPN
  if ((a === 100 && b >= 64 && b <= 127) || a === 10) return 1; // Tailscale / ZeroTier / VPN
  if (a === 192 && b === 168 && c !== 56 && c !== 137) return 2; // LAN (excluding VirtualBox & Windows ICS)
  return 3; // VirtualBox / ICS / WSL / Hyper-V / other
}

function getLanIps() {
  const ips = [];
  const ifaces = os.networkInterfaces();
  for (const entries of Object.values(ifaces)) {
    if (!entries) continue;
    for (const info of entries) {
      if (
        info.family === 'IPv4' &&
        !info.internal &&
        !info.address.startsWith('169.254.') &&
        !ips.includes(info.address)
      ) {
        ips.push(info.address);
      }
    }
  }
  if (ips.length === 0) ips.push('127.0.0.1');
  ips.sort((a, b) => getIpPriority(a) - getIpPriority(b));
  return ips;
}

// ==================== RFC-6455 WEBSOCKET CODEC ====================
function encodeWsFrameBuf(payload) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.allocUnsafe(2);
    header[0] = 0x81; // FIN + text frame
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x81;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x81;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function encodeWsFrame(text) {
  return encodeWsFrameBuf(Buffer.from(text, 'utf8'));
}

function encodeWsPong(payload) {
  const len = Math.min(125, payload.length);
  const hdr = Buffer.alloc(2);
  hdr[0] = 0x8a;
  hdr[1] = len;
  return Buffer.concat([hdr, payload.subarray(0, len)]);
}

function createWsPeer(socket, onMessage, onClose, onRawStateSync) {
  let buffer = Buffer.alloc(0);
  let fragChunks = [];
  let fragBytes = 0;
  let fragOpcode = 0;
  let closed = false;
  let pendingStateFrame = null;
  let drainListenerAttached = false;

  const peer = {
    id: crypto.randomUUID(),
    reconnectToken: crypto.randomBytes(12).toString('hex'),
    replacedByRejoin: false,
    socket,
    roomCode: null,
    team: -1,
    isHost: false,
    name: 'Игрок',
    send(obj) {
      if (closed || socket.destroyed) return;
      const isStateSync = Boolean(obj && obj.type === 'state_sync');
      if (isStateSync) {
        const isKeyframe =
          obj.isKeyframe === true ||
          obj.full === true ||
          obj.state?.full === true ||
          obj.state?.isDelta === false;
        this.sendRawFrame(encodeWsFrame(JSON.stringify(obj)), true, isKeyframe);
        return;
      }
      try {
        socket.write(encodeWsFrame(JSON.stringify(obj)));
      } catch {
        // Ignore broken pipe
      }
    },
    sendRawFrame(frame, isStateSync = false, isKeyframe = false) {
      if (closed || socket.destroyed) return;
      if (isStateSync && !isKeyframe && socket.writableLength > STATE_SYNC_BACKPRESSURE_LIMIT) {
        pendingStateFrame = frame;
        if (!drainListenerAttached) {
          drainListenerAttached = true;
          socket.once('drain', () => {
            drainListenerAttached = false;
            if (closed || socket.destroyed || !pendingStateFrame) return;
            const latest = pendingStateFrame;
            pendingStateFrame = null;
            try {
              socket.write(latest);
            } catch {
              // Ignore broken pipe
            }
          });
        }
        return;
      }
      if (isStateSync) {
        pendingStateFrame = null;
      }
      try {
        socket.write(frame);
      } catch {
        // Ignore broken pipe
      }
    },
    ping() {
      if (closed || socket.destroyed) return;
      try {
        socket.write(WS_PING_FRAME);
      } catch {
        // Ignore broken pipe
      }
    },
    close() {
      if (closed) return;
      closed = true;
      pendingStateFrame = null;
      fragChunks = [];
      fragBytes = 0;
      try {
        if (!socket.destroyed && socket.writable) {
          socket.end(WS_CLOSE_FRAME);
        }
      } catch {
        // Ignore
      }
      onClose(peer);
    },
  };

  function dispatchTextMessage(payloadBuf) {
    if (peer.isHost && payloadBuf.length > 22 && onRawStateSync) {
      const prefix = payloadBuf.subarray(0, 22).toString('latin1');
      if (prefix.startsWith('{"type":"state_sync"')) {
        const head = payloadBuf.subarray(0, Math.min(payloadBuf.length, 160)).toString('latin1');
        const isKeyframe = head.includes('"isDelta":false') || head.includes('"full":true') || head.includes('"removedUnitIds"') || head.includes('"removedBuildingIds"') || head.includes('"removedAnimalIds"');
        onRawStateSync(peer, payloadBuf, isKeyframe);
        return;
      }
    }
    try {
      const msg = JSON.parse(payloadBuf.toString('utf8'));
      onMessage(peer, msg);
    } catch {
      // Ignore malformed JSON
    }
  }

  socket.on('data', (chunk) => {
    if (closed) return;
    buffer = buffer.length === 0 ? chunk : Buffer.concat([buffer, chunk]);

    while (buffer.length >= 2) {
      const b0 = buffer[0];
      const b1 = buffer[1];
      const fin = (b0 & 0x80) !== 0;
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
        const bigLen = buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_WS_PAYLOAD)) {
          peer.close();
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > MAX_WS_PAYLOAD) {
        peer.close();
        return;
      }

      const maskLen = masked ? 4 : 0;
      if (buffer.length < offset + maskLen + payloadLen) return;

      const maskKey = masked ? buffer.subarray(offset, offset + 4) : null;
      offset += maskLen;
      const rawPayload = Buffer.from(buffer.subarray(offset, offset + payloadLen));
      const remaining = offset + payloadLen;
      buffer = remaining >= buffer.length ? Buffer.alloc(0) : Buffer.from(buffer.subarray(remaining));

      if (maskKey) {
        for (let i = 0; i < rawPayload.length; i++) {
          rawPayload[i] ^= maskKey[i & 3];
        }
      }

      // Control frames (may be interleaved inside fragmented messages per RFC-6455)
      if (opcode === 0x8) {
        peer.close();
        return;
      }
      if (opcode === 0x9) {
        try {
          if (!closed && !socket.destroyed) socket.write(encodeWsPong(rawPayload));
        } catch {
          // Ignore
        }
        continue;
      }
      if (opcode === 0xA) {
        // Pong received cleanly — do not close
        continue;
      }
      if (opcode >= 0x8) {
        continue;
      }

      // Data frames (text 0x1, binary 0x2, continuation 0x0)
      if (opcode === 0x1 || opcode === 0x2) {
        if (fin) {
          fragChunks = [];
          fragBytes = 0;
          fragOpcode = 0;
          if (opcode === 0x1) dispatchTextMessage(rawPayload);
        } else {
          fragOpcode = opcode;
          fragChunks = [rawPayload];
          fragBytes = rawPayload.length;
        }
      } else if (opcode === 0x0) {
        if (fragChunks.length === 0) continue;
        fragBytes += rawPayload.length;
        if (fragBytes > MAX_WS_PAYLOAD) {
          peer.close();
          return;
        }
        fragChunks.push(rawPayload);
        if (fin) {
          const fullPayload = Buffer.concat(fragChunks, fragBytes);
          const messageOpcode = fragOpcode;
          fragChunks = [];
          fragBytes = 0;
          fragOpcode = 0;
          if (messageOpcode === 0x1) dispatchTextMessage(fullPayload);
        }
      }
    }
  });

  socket.on('end', () => peer.close());
  socket.on('close', () => peer.close());
  socket.on('error', () => peer.close());
  return peer;
}

// ==================== MULTI-ROOM / LOBBY STATE ====================
const allPeers = new Set();
const rooms = new Map();

function generateRoomCode() {
  for (let i = 0; i < 200; i++) {
    const word = SAMURAI_CODE_WORDS[crypto.randomInt(0, SAMURAI_CODE_WORDS.length)];
    const num = crypto.randomInt(10, 100);
    const code = `${word}${num}`;
    if (!rooms.has(code)) return code;
  }
  while (true) {
    const code = `SAMURAI${crypto.randomInt(1000, 9999)}`;
    if (!rooms.has(code)) return code;
  }
}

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

function getPeerRoom(peer) {
  if (!peer.roomCode) return null;
  return rooms.get(peer.roomCode) || null;
}

function broadcastToRoom(room, msg, exceptPeer = null) {
  if (!room || room.peers.size === 0) return;
  const isStateSync = Boolean(msg && msg.type === 'state_sync');
  const isKeyframe =
    isStateSync &&
    (msg.isKeyframe === true ||
      msg.full === true ||
      msg.state?.full === true ||
      msg.state?.isDelta === false);
  // Serialize & frame ONCE for all peers in the room (cuts Render Free CPU usage by up to 4x!)
  const frame = encodeWsFrame(JSON.stringify(msg));
  for (const p of room.peers) {
    if (p !== exceptPeer) p.sendRawFrame(frame, isStateSync, isKeyframe);
  }
}

function handleRawStateSync(peer, payloadBuf, isKeyframe) {
  const room = getPeerRoom(peer);
  if (!room || !peer.isHost || room.peers.size <= 1) return;
  const frame = encodeWsFrameBuf(payloadBuf);
  for (const p of room.peers) {
    if (p !== peer) p.sendRawFrame(frame, true, isKeyframe);
  }
}

function broadcastLobby(room) {
  broadcastToRoom(room, { type: 'lobby_state', lobby: room.lobby });
}

function getOpenRoomsSummary() {
  const summary = [];
  for (const room of rooms.values()) {
    if (room.lobby.started) continue;
    const hostSlot = room.lobby.slots[0];
    const humanCount = room.lobby.slots.filter((s) => s.isHuman).length;
    summary.push({
      roomCode: room.code,
      hostName: hostSlot ? hostSlot.name : room.hostPeer?.name || 'Сёгун-Хост',
      humanCount,
      playerCount: room.lobby.playerCount,
      startingAge: room.lobby.startingAge,
      started: room.lobby.started,
    });
  }
  return summary;
}

function findDefaultJoinRoom() {
  let firstOpen = null;
  let firstAny = null;
  for (const room of rooms.values()) {
    if (!firstAny) firstAny = room;
    if (!room.lobby.started) {
      if (!firstOpen) firstOpen = room;
      if (room.lobby.slots.some((s) => !s.isHuman && s.team > 0)) {
        return room;
      }
    }
  }
  return firstOpen || firstAny;
}

function clearRoomGraceTimers(room) {
  if (!room || !room.graceSlots) return;
  for (const entry of room.graceSlots.values()) {
    clearTimeout(entry.timer);
  }
  room.graceSlots.clear();
}

function closeRoomPermanently(room, reason) {
  if (!room) return;
  clearRoomGraceTimers(room);
  room.hostPeer = null;
  room.lobby.started = false;
  for (const p of room.peers) {
    p.roomCode = null;
    p.team = -1;
    p.isHost = false;
    p.send({
      type: 'host_closed',
      reason,
      message: reason,
    });
  }
  room.peers.clear();
  rooms.delete(room.code);
}

function finalizeClientLeave(room, team, peerName) {
  if (!room || !room.lobby.slots[team]) return;
  const prevSlot = room.lobby.slots[team];
  const aiEnabled = prevSlot.aiEnabled !== false;
  room.lobby.slots[team] = {
    team,
    name: aiEnabled ? `ИИ Клан ${team + 1}` : 'Пустой слот (без ИИ)',
    civ: prevSlot.civ,
    isHuman: false,
    isHost: false,
    connected: false,
    aiEnabled,
  };
  broadcastLobby(room);
  broadcastToRoom(room, {
    type: 'chat',
    sender: 'Система',
    text: `${peerName} покинул матч (${aiEnabled ? 'слот передан ИИ' : 'слот освобождён'}).`,
  });
  if (room.peers.size === 0 && (!room.graceSlots || room.graceSlots.size === 0)) {
    rooms.delete(room.code);
  }
}

function leaveCurrentRoom(peer, allowGrace = false) {
  const room = getPeerRoom(peer);
  if (!room) {
    peer.roomCode = null;
    peer.team = -1;
    peer.isHost = false;
    return;
  }

  room.peers.delete(peer);
  const wasHost = peer === room.hostPeer || peer.isHost;
  const wasTeam = peer.team;
  const peerName = peer.name;
  const token = peer.reconnectToken;

  peer.roomCode = null;
  peer.team = -1;
  peer.isHost = false;

  if (allowGrace && room.lobby.started && wasTeam >= 0 && room.lobby.slots[wasTeam]) {
    if (wasHost) {
      room.hostPeer = null;
    }
    room.lobby.slots[wasTeam].connected = false;

    const existingGrace = room.graceSlots.get(wasTeam);
    if (existingGrace) {
      clearTimeout(existingGrace.timer);
    }

    const graceSeconds = Math.round(RECONNECT_GRACE_MS / 1000);
    const timer = setTimeout(() => {
      const currentRoom = rooms.get(room.code);
      if (!currentRoom) return;
      currentRoom.graceSlots.delete(wasTeam);
      if (wasHost) {
        closeRoomPermanently(currentRoom, 'Хост отключился (время ожидания переподключения истекло).');
      } else {
        finalizeClientLeave(currentRoom, wasTeam, peerName);
      }
    }, RECONNECT_GRACE_MS);

    room.graceSlots.set(wasTeam, {
      team: wasTeam,
      name: peerName,
      reconnectToken: token,
      isHost: wasHost,
      timer,
    });

    broadcastToRoom(room, {
      type: 'peer_reconnecting',
      team: wasTeam,
      name: peerName,
      graceSeconds,
    });
    broadcastLobby(room);
    return;
  }

  if (wasHost) {
    closeRoomPermanently(room, 'Хост закрыл комнату.');
  } else if (wasTeam >= 0 && room.lobby.slots[wasTeam]) {
    const prevSlot = room.lobby.slots[wasTeam];
    const aiEnabled = prevSlot.aiEnabled !== false;
    room.lobby.slots[wasTeam] = {
      team: wasTeam,
      name: aiEnabled ? `ИИ Клан ${wasTeam + 1}` : 'Пустой слот (без ИИ)',
      civ: prevSlot.civ,
      isHuman: false,
      isHost: false,
      connected: false,
      aiEnabled,
    };
    broadcastLobby(room);
    broadcastToRoom(room, {
      type: 'chat',
      sender: 'Система',
      text: `${peerName} покинул лобби (${aiEnabled ? 'слот передан ИИ' : 'слот освобождён'}).`,
    });
  }
}

function handlePeerMessage(peer, msg) {
  if (!msg || typeof msg.type !== 'string') return;

  switch (msg.type) {
    case 'host_open': {
      leaveCurrentRoom(peer, false);

      const requestedCode = String(msg.roomCode || '')
        .trim()
        .toUpperCase()
        .replace(/[^A-Z0-9_-]/g, '')
        .slice(0, 12);
      const code = requestedCode && !rooms.has(requestedCode) ? requestedCode : generateRoomCode();

      const pCount = Math.max(2, Math.min(5, Number(msg.playerCount) || 2));
      const startAge = Math.max(1, Math.min(4, Number(msg.startingAge) || 1));
      const disabledAiSet = new Set(
        Array.isArray(msg.disabledAiTeams) ? msg.disabledAiTeams.map((t) => Number(t)) : []
      );

      peer.roomCode = code;
      peer.isHost = true;
      peer.team = 0;
      peer.name = String(msg.name || 'Сёгун-Хост').slice(0, 20);

      const slots = buildDefaultSlots(pCount);
      for (const s of slots) {
        if (s.team > 0 && disabledAiSet.has(s.team)) {
          s.aiEnabled = false;
          s.name = 'Пустой слот (без ИИ)';
        }
      }
      slots[0] = {
        team: 0,
        name: peer.name,
        civ: String(msg.civ || 'oda'),
        isHuman: true,
        isHost: true,
        connected: true,
        aiEnabled: true,
      };

      const room = {
        code,
        hostPeer: peer,
        peers: new Set([peer]),
        graceSlots: new Map(),
        lobby: {
          roomCode: code,
          playerCount: pCount,
          startingAge: startAge,
          started: false,
          slots,
        },
      };
      rooms.set(code, room);

      peer.send({
        type: 'welcome',
        team: 0,
        isHost: true,
        roomCode: room.code,
        reconnectToken: peer.reconnectToken,
        lobby: room.lobby,
      });
      broadcastLobby(room);
      break;
    }

    case 'join': {
      leaveCurrentRoom(peer, false);

      const requestedCode = String(msg.roomCode || '').trim().toUpperCase();
      let room = null;
      if (requestedCode) {
        room = rooms.get(requestedCode) || null;
        if (!room) {
          peer.send({ type: 'error', message: `Комната ${requestedCode} не найдена.` });
          return;
        }
      } else {
        room = findDefaultJoinRoom();
        if (!room) {
          peer.send({ type: 'error', message: 'На этом сервере ещё не создана комната хоста.' });
          return;
        }
      }

      if (room.lobby.started) {
        peer.send({ type: 'error', message: 'Битва на сервере уже началась.' });
        return;
      }

      const freeSlot = room.lobby.slots.find((s) => !s.isHuman && s.team > 0);
      if (!freeSlot) {
        peer.send({ type: 'error', message: `Все ${room.lobby.playerCount} слота уже заняты.` });
        return;
      }

      peer.roomCode = room.code;
      peer.isHost = false;
      peer.team = freeSlot.team;
      peer.name = String(msg.name || `Самурай ${freeSlot.team + 1}`).slice(0, 20);
      freeSlot.name = peer.name;
      freeSlot.isHuman = true;
      freeSlot.isHost = false;
      freeSlot.connected = true;
      freeSlot.aiEnabled = true;
      room.peers.add(peer);

      peer.send({
        type: 'welcome',
        team: peer.team,
        isHost: false,
        roomCode: room.code,
        reconnectToken: peer.reconnectToken,
        lobby: room.lobby,
      });
      broadcastLobby(room);
      broadcastToRoom(room, {
        type: 'chat',
        sender: 'Система',
        text: `${peer.name} вошёл в лобби (Клан ${peer.team + 1}).`,
      });
      break;
    }

    case 'rejoin': {
      const requestedCode = String(msg.roomCode || '').trim().toUpperCase();
      const token = String(msg.reconnectToken || '').trim();
      if (!requestedCode || !token) {
        peer.send({ type: 'error', message: 'Некорректные данные для переподключения.' });
        return;
      }
      const room = rooms.get(requestedCode) || null;
      if (!room) {
        peer.send({ type: 'error', message: `Комната ${requestedCode} больше не существует.` });
        return;
      }

      let restoredTeam = -1;
      let restoredIsHost = false;
      let restoredName = String(msg.name || '').trim().slice(0, 20);

      let matchedGrace = null;
      for (const entry of room.graceSlots.values()) {
        if (entry.reconnectToken === token) {
          matchedGrace = entry;
          break;
        }
      }

      if (matchedGrace) {
        clearTimeout(matchedGrace.timer);
        room.graceSlots.delete(matchedGrace.team);
        restoredTeam = matchedGrace.team;
        restoredIsHost = matchedGrace.isHost;
        restoredName = matchedGrace.name || restoredName || 'Игрок';
      } else {
        // Handle half-open stale socket still in room.peers with matching token
        let stalePeer = null;
        for (const p of room.peers) {
          if (p !== peer && p.reconnectToken === token) {
            stalePeer = p;
            break;
          }
        }
        if (!stalePeer) {
          peer.send({ type: 'error', message: 'Время ожидания переподключения истекло.' });
          return;
        }
        restoredTeam = stalePeer.team;
        restoredIsHost = stalePeer.isHost;
        restoredName = stalePeer.name || restoredName || 'Игрок';
        room.peers.delete(stalePeer);
        stalePeer.replacedByRejoin = true;
        stalePeer.roomCode = null;
        stalePeer.team = -1;
        stalePeer.isHost = false;
        stalePeer.close();
      }

      peer.roomCode = room.code;
      peer.team = restoredTeam;
      peer.isHost = restoredIsHost;
      peer.name = restoredName;
      peer.reconnectToken = token;
      if (restoredIsHost) {
        room.hostPeer = peer;
      }
      const slot = room.lobby.slots[restoredTeam];
      if (slot) {
        slot.name = restoredName;
        slot.isHuman = true;
        slot.isHost = restoredIsHost;
        slot.connected = true;
        slot.aiEnabled = true;
      }
      room.peers.add(peer);

      peer.send({
        type: 'welcome',
        team: peer.team,
        isHost: peer.isHost,
        roomCode: room.code,
        reconnectToken: peer.reconnectToken,
        lobby: room.lobby,
        rejoined: true,
      });
      broadcastLobby(room);
      broadcastToRoom(
        room,
        {
          type: 'peer_rejoined',
          team: peer.team,
          name: peer.name,
        },
        peer
      );
      break;
    }

    case 'list_rooms': {
      peer.send({ type: 'rooms_list', rooms: getOpenRoomsSummary() });
      break;
    }

    case 'set_civ': {
      const room = getPeerRoom(peer);
      if (!room) return;
      const t = Number(msg.team);
      const slot = room.lobby.slots[t];
      if (!slot) return;
      if (peer.isHost || peer.team === t) {
        slot.civ = String(msg.civ || slot.civ);
        broadcastLobby(room);
      }
      break;
    }

    case 'set_slot_ai': {
      const room = getPeerRoom(peer);
      if (!room || !peer.isHost || room.lobby.started) return;
      const team = Number(msg.team);
      if (!Number.isInteger(team) || team < 1 || team >= room.lobby.slots.length) return;
      const slot = room.lobby.slots[team];
      if (!slot || slot.isHuman) return;
      slot.aiEnabled = Boolean(msg.enabled);
      slot.name = slot.aiEnabled ? `ИИ Клан ${team + 1}` : 'Пустой слот (без ИИ)';
      broadcastLobby(room);
      break;
    }

    case 'remove_all_ai': {
      const room = getPeerRoom(peer);
      if (!room || !peer.isHost || room.lobby.started) return;
      const enabled = Boolean(msg.enabled);
      for (let i = 0; i < room.lobby.slots.length; i++) {
        const slot = room.lobby.slots[i];
        if (!slot || slot.isHuman || slot.isHost) continue;
        slot.aiEnabled = enabled;
        slot.name = enabled ? `ИИ Клан ${slot.team + 1}` : 'Пустой слот (без ИИ)';
      }
      broadcastLobby(room);
      break;
    }

    case 'set_config': {
      const room = getPeerRoom(peer);
      if (!room || !peer.isHost || room.lobby.started) return;
      const nextCount = Math.max(2, Math.min(5, Number(msg.playerCount) || room.lobby.playerCount));
      const nextAge = Math.max(1, Math.min(4, Number(msg.startingAge) || room.lobby.startingAge));
      room.lobby.playerCount = nextCount;
      room.lobby.startingAge = nextAge;
      room.lobby.slots = buildDefaultSlots(nextCount, room.lobby.slots);
      broadcastLobby(room);
      break;
    }

    case 'chat': {
      const room = getPeerRoom(peer);
      if (!room) return;
      const text = String(msg.text || '').trim().slice(0, 140);
      if (!text) return;
      broadcastToRoom(room, { type: 'chat', sender: peer.name, text });
      break;
    }

    case 'start_match': {
      const room = getPeerRoom(peer);
      if (!room || !peer.isHost) return;
      room.lobby.started = true;
      broadcastToRoom(room, { type: 'start_match', config: msg.config, lobby: room.lobby });
      break;
    }

    case 'net_cmd': {
      const room = getPeerRoom(peer);
      if (!room || !room.hostPeer || peer.team < 0) return;
      room.hostPeer.send({ type: 'net_cmd', team: peer.team, cmd: msg.cmd });
      break;
    }

    case 'cmd_feedback': {
      const room = getPeerRoom(peer);
      if (!room || !peer.isHost) return;
      const targetTeam = Number(msg.targetTeam);
      if (!Number.isInteger(targetTeam) || targetTeam < 0) return;
      for (const p of room.peers) {
        if (p.team === targetTeam && p !== peer) {
          p.send({
            type: 'cmd_feedback',
            ok: Boolean(msg.ok),
            ...(typeof msg.reason === 'string' ? { reason: msg.reason } : {}),
          });
        }
      }
      break;
    }

    case 'state_sync': {
      const room = getPeerRoom(peer);
      if (!room || !peer.isHost) return;
      broadcastToRoom(room, msg, peer);
      break;
    }

    case 'net_ping': {
      peer.send({ type: 'net_pong', t: msg.t });
      break;
    }

    case 'e2e_ping': {
      const room = getPeerRoom(peer);
      if (!room || !room.hostPeer || peer === room.hostPeer || peer.team < 0) return;
      room.hostPeer.send({ type: 'e2e_ping', fromTeam: peer.team, t: msg.t });
      break;
    }

    case 'e2e_pong': {
      const room = getPeerRoom(peer);
      if (!room || !peer.isHost) return;
      const toTeam = Number(msg.toTeam);
      if (!Number.isInteger(toTeam) || toTeam < 0) return;
      for (const p of room.peers) {
        if (p.team === toTeam && p !== peer) {
          p.send({ type: 'e2e_pong', t: msg.t });
        }
      }
      break;
    }

    case 'request_keyframe': {
      const room = getPeerRoom(peer);
      if (!room || !room.hostPeer || peer === room.hostPeer) return;
      room.hostPeer.send({ type: 'request_keyframe', team: peer.team });
      break;
    }

    case 'client_rtt': {
      const room = getPeerRoom(peer);
      if (!room || !room.hostPeer || peer === room.hostPeer || peer.team < 0) return;
      room.hostPeer.send({
        type: 'client_rtt',
        team: peer.team,
        rtt: Math.max(0, Math.min(2000, Number(msg.rtt) || 0)),
      });
      break;
    }

    default:
      break;
  }
}

function handlePeerClose(peer) {
  allPeers.delete(peer);
  if (peer.replacedByRejoin) return;
  leaveCurrentRoom(peer, true);
}

// ==================== HTTP SERVER (CLOUD API + STATIC + GZIP) ====================
function sendJson(res, statusCode, payload) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(payload));
}

function serveStaticFile(req, res, filePath, pathname) {
  const ext = path.extname(filePath).toLowerCase();
  const isHtml = ext === '.html';
  const isImmutable = !isHtml && (pathname.startsWith('/assets/') || IMMUTABLE_EXTS.has(ext));
  const isCompressible = COMPRESSIBLE_EXTS.has(ext);
  const acceptEncoding = String(req.headers['accept-encoding'] || '').toLowerCase();
  const useGzip = isCompressible && /\bgzip\b/.test(acceptEncoding);

  const headers = {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': isHtml
      ? 'no-cache'
      : isImmutable
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=3600',
  };
  if (isCompressible) {
    headers['Vary'] = 'Accept-Encoding';
  }
  if (useGzip) {
    headers['Content-Encoding'] = 'gzip';
  }

  // Serve cached gzipped core bundles (.js/.css/.html/.svg/.json) directly from RAM to avoid CPU spikes on Render Free
  if (useGzip && RAM_GZIP_EXTS.has(ext)) {
    let cached = staticGzipCache.get(filePath);
    if (!cached) {
      try {
        const stat = fs.statSync(filePath);
        if (stat.size <= RAM_GZIP_MAX_FILE_BYTES) {
          const raw = fs.readFileSync(filePath);
          const gz = zlib.gzipSync(raw, { level: 6 });
          if (staticGzipCache.size >= RAM_GZIP_MAX_ENTRIES) {
            const oldestKey = staticGzipCache.keys().next().value;
            if (oldestKey) staticGzipCache.delete(oldestKey);
          }
          cached = { gz, mtimeMs: stat.mtimeMs };
          staticGzipCache.set(filePath, cached);
        }
      } catch {
        cached = undefined;
      }
    }
    if (cached) {
      headers['Content-Length'] = String(cached.gz.length);
      res.writeHead(200, headers);
      res.end(cached.gz);
      return;
    }
  }

  const allowStreamGzip = useGzip && activeStreamGzips < MAX_CONCURRENT_STREAM_GZIP;
  if (!allowStreamGzip && headers['Content-Encoding']) {
    delete headers['Content-Encoding'];
  }

  res.writeHead(200, headers);
  const fileStream = fs.createReadStream(filePath);
  if (allowStreamGzip) {
    activeStreamGzips++;
    let released = false;
    const releaseGzipSlot = () => {
      if (!released) {
        released = true;
        activeStreamGzips = Math.max(0, activeStreamGzips - 1);
      }
    };
    // Low-memory fast level-1 gzip for .glb: caps memory/CPU spikes under multi-user loads on Render
    const level = ext === '.glb' ? 1 : 6;
    const memLevel = ext === '.glb' ? 4 : 6;
    pipeline(fileStream, zlib.createGzip({ level, memLevel }), res, (err) => {
      releaseGzipSlot();
      if (err && !res.destroyed) res.destroy();
    });
  } else {
    pipeline(fileStream, res, (err) => {
      if (err && !res.destroyed) res.destroy();
    });
  }
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  let url;
  try {
    url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('400 Bad Request');
    return;
  }
  const pathname = url.pathname;

  if (pathname === '/healthz') {
    sendJson(res, 200, {
      ok: true,
      mode: 'cloud',
      rooms: rooms.size,
      peers: allPeers.size,
    });
    return;
  }

  if (pathname === '/api/mp/mode') {
    sendJson(res, 200, {
      ok: true,
      mode: 'cloud',
      wsPath: '/ws',
    });
    return;
  }

  if (pathname === '/api/rooms') {
    sendJson(res, 200, {
      ok: true,
      rooms: getOpenRoomsSummary(),
    });
    return;
  }

  if (pathname === '/api/mp/status' || pathname === '/api/mp/host') {
    const ips = getLanIps();
    sendJson(res, 200, { ok: true, running: true, port: PORT, ips, wsPath: '/ws' });
    return;
  }

  if (pathname === '/api/mp/stop') {
    sendJson(res, 200, { ok: true, running: false });
    return;
  }

  // Static file serving from game/dist/ (url.pathname already strips ?room=...)
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('400 Bad Request');
    return;
  }

  let rel = decodedPath.replace(/^\/+/, '');
  if (!rel) rel = 'index.html';
  let safePath = path.resolve(DIST_DIR, rel);

  if (safePath !== DIST_DIR && !safePath.startsWith(DIST_DIR + path.sep)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  let exists = fs.existsSync(safePath) && !fs.statSync(safePath).isDirectory();
  if (!exists && !path.extname(rel) && !pathname.startsWith('/api/') && !pathname.startsWith('/assets/')) {
    const indexFallback = path.join(DIST_DIR, 'index.html');
    if (fs.existsSync(indexFallback) && !fs.statSync(indexFallback).isDirectory()) {
      safePath = indexFallback;
      exists = true;
    }
  }

  if (!exists) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('404 Not Found');
    return;
  }

  serveStaticFile(req, res, safePath, pathname);
});

server.keepAliveTimeout = 65000;
server.headersTimeout = 66000;

server.on('upgrade', (req, socket) => {
  // Attach error handler immediately before any write to prevent EPIPE/ECONNRESET crashes
  socket.on('error', () => {
    try {
      socket.destroy();
    } catch {
      // Ignore
    }
  });
  socket.setNoDelay(true);
  let url;
  try {
    url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
  } catch {
    socket.destroy();
    return;
  }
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
  const peer = createWsPeer(socket, handlePeerMessage, handlePeerClose, handleRawStateSync);
  allPeers.add(peer);
});

const pingInterval = setInterval(() => {
  for (const peer of allPeers) {
    peer.ping();
  }
}, WS_KEEPALIVE_MS);

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[OKAMI MP Server] Received ${signal}, shutting down cleanly...`);
  clearInterval(pingInterval);
  for (const room of rooms.values()) {
    clearRoomGraceTimers(room);
  }
  for (const peer of Array.from(allPeers)) {
    peer.close();
  }
  server.close(() => {
    process.exit(0);
  });
  setTimeout(() => {
    process.exit(0);
  }, 2000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('uncaughtException', (err) => {
  console.error('[OKAMI MP Server] Uncaught exception (kept alive):', err?.message || err);
});
process.on('unhandledRejection', (reason) => {
  console.error('[OKAMI MP Server] Unhandled rejection (kept alive):', reason);
});

server.listen(PORT, '0.0.0.0', () => {
  const ips = getLanIps();
  console.log(`[OKAMI MP Server] Listening on 0.0.0.0:${PORT}`);
  console.log(`[OKAMI MP Server] LAN URLs: ${ips.map((ip) => `http://${ip}:${PORT}/`).join(', ')}`);
});
