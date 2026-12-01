import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DIST_DIR = path.resolve(__dirname, 'dist');
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4173);

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

let mpChild = null;
let mpPort = null;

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
  if (!ips.includes('127.0.0.1')) {
    ips.push('127.0.0.1');
  }
  ips.sort((a, b) => getIpPriority(a) - getIpPriority(b));
  return ips;
}

function waitForPort(port, timeoutMs = 3000) {
  return new Promise((resolve) => {
    const deadline = Date.now() + timeoutMs;
    let settled = false;
    let timer = null;

    const finish = (ok) => {
      if (settled) return;
      settled = true;
      if (timer) {
        clearTimeout(timer);
        timer = null;
      }
      resolve(ok);
    };

    const probe = () => {
      if (settled) return;
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        finish(false);
        return;
      }

      const socket = net.createConnection({ host: '127.0.0.1', port });
      socket.setTimeout(Math.min(remaining, 250));

      const retry = () => {
        socket.destroy();
        if (settled) return;
        const left = deadline - Date.now();
        if (left <= 0) {
          finish(false);
        } else {
          timer = setTimeout(probe, Math.min(80, left));
        }
      };

      socket.once('connect', () => {
        socket.destroy();
        finish(true);
      });
      socket.once('timeout', retry);
      socket.once('error', retry);
    };

    probe();
  });
}

function killMpChild() {
  if (mpChild && !mpChild.killed) {
    try {
      mpChild.kill();
    } catch {
      // Ignore cleanup errors
    }
  }
  mpChild = null;
  mpPort = null;
}

process.on('exit', killMpChild);
process.on('SIGINT', () => {
  killMpChild();
  process.exit(0);
});
process.on('SIGTERM', () => {
  killMpChild();
  process.exit(0);
});

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function sendError(res, statusCode, message) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(message);
}

const server = http.createServer(async (req, res) => {
  if (!req.url) {
    sendError(res, 400, 'Bad Request');
    return;
  }

  let reqUrl;
  let pathname;
  try {
    reqUrl = new URL(req.url, `http://${HOST}:${PORT}`);
    pathname = decodeURIComponent(reqUrl.pathname);
  } catch {
    sendError(res, 400, 'Invalid URL');
    return;
  }

  const method = req.method || 'GET';

  if (method === 'POST' && pathname === '/api/mp/host') {
    const rawPort = Number(reqUrl.searchParams.get('port'));
    const port = Math.max(
      1024,
      Math.min(65535, Number.isFinite(rawPort) && rawPort > 0 ? Math.trunc(rawPort) : 7777)
    );

    if (mpChild && !mpChild.killed && mpPort !== port) {
      killMpChild();
    }

    let listening = await waitForPort(port, 160);
    if (!listening) {
      const child = spawn(
        process.execPath,
        [path.resolve(__dirname, 'server', 'mp-server.mjs'), String(port)],
        { stdio: 'ignore' }
      );
      mpChild = child;
      mpPort = port;
      child.once('exit', () => {
        if (mpChild === child) {
          mpChild = null;
          mpPort = null;
        }
      });
      child.once('error', () => {
        if (mpChild === child) {
          mpChild = null;
          mpPort = null;
        }
      });

      listening = await waitForPort(port, 3000);
      if (!listening) {
        killMpChild();
        sendJson(res, 200, {
          ok: false,
          error: `Multiplayer server failed to open port ${port} within 3000ms.`,
        });
        return;
      }
    }

    sendJson(res, 200, { ok: true, port, ips: getLanIps() });
    return;
  }

  if (method === 'POST' && pathname === '/api/mp/stop') {
    killMpChild();
    sendJson(res, 200, { ok: true });
    return;
  }

  if (method === 'GET' && pathname === '/api/rooms') {
    sendJson(res, 200, { ok: true, rooms: [] });
    return;
  }

  if (method === 'GET' && pathname === '/api/mp/mode') {
    sendJson(res, 200, { ok: true, mode: 'local', wsPath: '/ws' });
    return;
  }

  if (method !== 'GET' && method !== 'HEAD') {
    sendError(res, 405, 'Method Not Allowed');
    return;
  }

  if (pathname === '/') {
    pathname = '/index.html';
  }

  const relativePath = pathname.replace(/^\/+/, '');
  const resolvedPath = path.resolve(DIST_DIR, relativePath);

  if (resolvedPath !== DIST_DIR && !resolvedPath.startsWith(DIST_DIR + path.sep)) {
    sendError(res, 403, 'Forbidden');
    return;
  }

  fs.stat(resolvedPath, (statErr, stats) => {
    if (statErr || !stats.isFile()) {
      sendError(res, 404, 'Not Found');
      return;
    }

    const ext = path.extname(resolvedPath).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    const cacheControl = ext === '.html' ? 'no-cache' : 'no-cache, must-revalidate';

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stats.size,
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
    });

    if (method === 'HEAD') {
      res.end();
      return;
    }

    const stream = fs.createReadStream(resolvedPath);
    stream.on('error', () => {
      if (!res.headersSent) {
        sendError(res, 500, 'Internal Server Error');
      } else {
        res.destroy();
      }
    });
    stream.pipe(res);
  });
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`[serve] Port ${PORT} is already in use on ${HOST}.`);
    process.exit(1);
  }
  console.error('[serve] Server error:', err);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  console.log(`Age of Empires: Millennium serving ${DIST_DIR} at http://${HOST}:${PORT}/`);
});
