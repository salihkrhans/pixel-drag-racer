import fs from 'node:fs/promises';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import QRCode from 'qrcode';
import { WebSocket, WebSocketServer } from 'ws';
import { createRoomManager } from './roomManager.mjs';

const PORT = Number(process.env.PORT) || 3001;
const DIST_DIR = path.resolve(process.cwd(), 'dist');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

function getLanIpv4Addresses() {
  const nets = os.networkInterfaces();
  const candidates = [];

  for (const [ifaceName, addrs] of Object.entries(nets)) {
    if (!addrs) continue;
    for (const addr of addrs) {
      if (addr.family !== 'IPv4' || addr.internal) continue;
      // Score private hotspot / Wi-Fi interfaces higher than virtual adapters
      let score = 0;
      if (/wi-?fi|wlan|hotspot|ethernet|en0|eth0/i.test(ifaceName)) score += 3;
      if (addr.address.startsWith('192.168.43.') || addr.address.startsWith('192.168.137.')) {
        score += 5; // Android / Windows Mobile Hotspot common subnets
      } else if (addr.address.startsWith('192.168.')) {
        score += 4;
      } else if (addr.address.startsWith('10.') || addr.address.startsWith('172.')) {
        score += 2;
      }
      candidates.push({ ifaceName, address: addr.address, score });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  return candidates;
}

async function resolveStaticFile(urlPathname) {
  const safePath = path.normalize(decodeURIComponent(urlPathname)).replace(/^(\.\.[/\\])+/, '');
  let target = path.join(DIST_DIR, safePath === '/' || safePath === '\\' ? 'index.html' : safePath);

  try {
    const stat = await fs.stat(target);
    if (stat.isDirectory()) {
      target = path.join(target, 'index.html');
    }
    return target;
  } catch {
    // SPA fallback to dist/index.html
    return path.join(DIST_DIR, 'index.html');
  }
}

async function startServer() {
  const peers = new Map();
  let nextPeerId = 1;

  const manager = createRoomManager({
    sendToPeer: (peerId, msg) => {
      const ws = peers.get(peerId);
      if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify(msg));
      }
    },
  });

  const server = http.createServer(async (req, res) => {
    const reqUrl = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);

    // Allow APK WebViews & local dev servers to query /api/lan-info cleanly
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.setHeader('Access-Control-Allow-Private-Network', 'true');
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    if (reqUrl.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true, rooms: manager.rooms.size }));
      return;
    }

    if (reqUrl.pathname === '/api/lan-info') {
      const interfaces = getLanIpv4Addresses();
      const urls = interfaces.map((i) => `http://${i.address}:${PORT}`);
      const primaryUrl = urls[0] ?? `http://127.0.0.1:${PORT}`;
      let qrDataUrl = null;
      try {
        qrDataUrl = await QRCode.toDataURL(primaryUrl, {
          margin: 1,
          width: 220,
          color: { dark: '#0f172a', light: '#f8fafc' },
        });
      } catch {
        qrDataUrl = null;
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(
        JSON.stringify({
          port: PORT,
          urls,
          primaryUrl,
          qrDataUrl,
        })
      );
      return;
    }

    try {
      const filePath = await resolveStaticFile(reqUrl.pathname);
      const data = await fs.readFile(filePath);
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, {
        'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=3600',
      });
      res.end(data);
    } catch {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('dist/ bulunamadi. Lutfen once "npm run host:build" calistirin.');
    }
  });

  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname !== '/ws' && reqUrl.pathname !== '/ws/') {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws) => {
    const peerId = `p_${nextPeerId++}`;
    peers.set(peerId, ws);

    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString());
        manager.handleMessage(peerId, parsed);
      } catch {
        // Ignore malformed packets
      }
    });

    ws.on('close', () => {
      peers.delete(peerId);
      manager.removePeer(peerId);
    });

    ws.on('error', () => {
      peers.delete(peerId);
      manager.removePeer(peerId);
    });
  });

  server.listen(PORT, '0.0.0.0', async () => {
    const interfaces = getLanIpv4Addresses();
    const primaryUrl =
      interfaces.length > 0
        ? `http://${interfaces[0].address}:${PORT}`
        : `http://127.0.0.1:${PORT}`;

    console.log('\n=======================================================');
    console.log('  PIKSEL DRAG — LAN / HOTSPOT SUNUCUSU HAZIR');
    console.log('=======================================================');
    console.log(`  Yerel PC : http://localhost:${PORT}`);
    if (interfaces.length > 0) {
      for (const iface of interfaces) {
        console.log(`  LAN / IP : http://${iface.address}:${PORT}  (${iface.ifaceName})`);
      }
    } else {
      console.log('  Uyari    : Harici LAN/Hotspot IPv4 bulunamadi.');
    }
    console.log(`  WebSocket: ws://${interfaces[0]?.address ?? '127.0.0.1'}:${PORT}/ws`);
    console.log('-------------------------------------------------------');
    console.log('  Telefon/APK baglantisi icin bu QR kodu okutabilirsiniz:\n');
    try {
      const terminalQr = await QRCode.toString(primaryUrl, {
        type: 'terminal',
        small: true,
      });
      console.log(terminalQr);
    } catch {
      // Ignore terminal QR render issues
    }
    console.log('=======================================================\n');
  });
}

startServer();
