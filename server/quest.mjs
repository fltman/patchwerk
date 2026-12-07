// Meta Quest (or any WebXR headset): the picture, as 360° video around you.
// The Patchwerk page sends its canvas and its sound over WebRTC straight to the
// headset's browser; this only introduces the two. Patchwerk itself stays on
// 127.0.0.1, so for the headset a second, https-only server opens on the
// network while the Quest switch is on (WebXR needs https), and it serves just
// the viewer page behind a short code, nothing else of the app.
//
//   page    ⇄ ws://localhost:PORT/api/quest        (the one Patchwerk page that sends)
//   headset ⇄ wss://<this machine>:QUEST_PORT/<code>/ws
//
// Chrome hides the page's own address in its connection offers behind a random
// name.local, which a headset often can't look up. The page runs on this
// machine, so the address the headset reached us on is the one it needs: such
// names are swapped for it on the way through, and the headset's names for the
// address it came from.
import { createServer } from 'node:https';
import { createServer as createHttpServer } from 'node:http';
import { createServer as createNetServer } from 'node:net';
import { readFile } from 'node:fs/promises';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir, networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { randomInt } from 'node:crypto';
import { WebSocketServer } from 'ws';
import { questCertificate } from './cert.mjs';
import { sameOrigin } from './outputs.mjs';

const VIEWER = new URL('../src/quest/', import.meta.url);
const FILES = {
  '': ['viewer.html', 'text/html; charset=utf-8'],
  'viewer.js': ['viewer.js', 'text/javascript; charset=utf-8'],
  'sphere.js': ['sphere.js', 'text/javascript; charset=utf-8'],
};
const MAX_VIEWERS = 4; // each one is encoded on its own
const MDNS = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.local\b/gi;
const DIR = process.env.PATCHWERK_QUEST_DIR || join(homedir(), '.patchwerk'); // outside the folder the app serves
const CODE_FILE = join(DIR, 'quest-code');
const PROJECTIONS = ['auto', 'sphere', 'mirror', 'dome', 'screen'];

// IPv4 addresses a headset on the same network could reach, home networks first
export function lanAddresses() {
  const out = [];
  for (const [ifname, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      const lan = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address);
      const wired = /^(en|eth|wl|wlan|Wi-Fi|Ethernet)/i.test(ifname);
      out.push({ address: a.address, rank: (lan ? 0 : 2) + (wired ? 0 : 1) });
    }
  }
  return out.sort((a, b) => a.rank - b.rank).map((a) => a.address);
}

// a random .local name stands in for an address of the machine that wrote the message
export const unmask = (text, ip) => text.replace(MDNS, ip);
const plainIp = (addr) => String(addr ?? '').replace(/^::ffff:/, '');

// the same short code every time, so a headset's open tab finds its way back after a restart
function questCode() {
  try {
    const saved = readFileSync(CODE_FILE, 'utf8').trim();
    if (/^[a-z2-9]{4}$/.test(saved)) return saved;
  } catch { /* none yet */ }
  const ABC = 'abcdefghjkmnpqrstuvwxyz23456789';
  const code = Array.from({ length: 4 }, () => ABC[randomInt(ABC.length)]).join('');
  try {
    mkdirSync(DIR, { recursive: true, mode: 0o700 });
    writeFileSync(CODE_FILE, code);
  } catch { /* a new code next time, then */ }
  return code;
}

export function attachQuest(server, { port }) {
  const pageWss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });
  const viewerWss = new WebSocketServer({ noServer: true, maxPayload: 1 << 20 });
  const viewers = new Map(); // id → ws
  let page = null;           // the Patchwerk page that sends
  let lan = null;            // the https server, while it is open
  let opening = null;
  let error = null;
  let projection = 'auto';
  let nextId = 1;
  const code = questCode();

  const send = (ws, msg) => { if (ws && ws.readyState === ws.OPEN) ws.send(typeof msg === 'string' ? msg : JSON.stringify(msg)); };
  const state = () => send(page, {
    state: {
      on: !!lan, viewers: viewers.size, error,
      urls: lan ? lanAddresses().map((ip) => `https://${ip}:${port}/${code}`) : [],
    },
  });

  async function serve(req, res) {
    const url = new URL(req.url, 'https://x');
    const [, first, ...rest] = url.pathname.split('/');
    if (first !== code) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Patchwerk: type the whole address that Patchwerk shows, code and all.');
      return;
    }
    if (!rest.length) { res.writeHead(302, { Location: `/${code}/` }); res.end(); return; } // relative imports need the slash
    const file = FILES[rest.join('/')];
    if (!file) { res.writeHead(404); res.end(); return; }
    try {
      const body = await readFile(new URL(file[0], VIEWER));
      res.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-store' });
      res.end(body);
    } catch {
      res.writeHead(500); res.end();
    }
  }

  function addViewer(ws, req) {
    if (viewers.size >= MAX_VIEWERS) { ws.close(4001, 'too many headsets'); return; }
    const id = nextId++;
    const local = plainIp(req.socket.localAddress);
    const remote = plainIp(req.socket.remoteAddress);
    ws.local = local;
    viewers.set(id, ws);
    ws.on('message', (data, binary) => {
      if (binary) return;
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      if (msg.description || msg.candidate) send(page, unmask(JSON.stringify({ from: id, description: msg.description, candidate: msg.candidate }), remote));
    });
    ws.on('close', () => {
      viewers.delete(id);
      send(page, { leave: id });
      state();
    });
    send(ws, { projection });
    send(page, { join: id });
    state();
  }

  async function open() {
    if (lan) return;
    const { key, cert } = questCertificate(lanAddresses(), join(DIR, 'quest-cert.json'));
    const s = createServer({ key, cert }, (req, res) => { serve(req, res).catch(() => {}); });
    s.on('upgrade', (req, socket, head) => {
      if (new URL(req.url, 'https://x').pathname !== `/${code}/ws` || !sameOrigin(req)) return socket.destroy();
      viewerWss.handleUpgrade(req, socket, head, (ws) => addViewer(ws, req));
      return undefined;
    });
    s.on('tlsClientError', () => {}); // a browser that hasn't trusted the certificate yet hangs up; that's fine
    // A headset's browser turns an address typed without https:// into http://. Both
    // arrive on the one port: a TLS handshake starts with 0x16, anything else is
    // plain http and is sent on to the https address.
    const plain = createHttpServer((req, res) => {
      res.writeHead(301, { Location: `https://${req.headers.host ?? `localhost:${port}`}${req.url}` });
      res.end();
    });
    const front = createNetServer((socket) => {
      socket.on('error', () => {});
      socket.once('data', (first) => {
        socket.pause();
        socket.unshift(first);
        (first[0] === 0x16 ? s : plain).emit('connection', socket);
        process.nextTick(() => socket.resume());
      });
    });
    await new Promise((ok, no) => {
      front.once('error', no);
      front.listen(port, '0.0.0.0', () => { front.off('error', no); ok(); });
    });
    front.on('error', (e) => console.error(`Quest: ${e.message}`));
    s.front = front;
    s.plain = plain;
    lan = s;
  }

  function close() {
    if (!lan) return;
    for (const ws of viewers.values()) ws.close(1001, 'Patchwerk stopped sending');
    viewers.clear();
    lan.front.close();
    lan.closeAllConnections();
    lan.plain.closeAllConnections();
    lan = null;
  }

  async function turn(on) {
    error = null;
    if (on) {
      try { await (opening ??= open()); } catch (e) {
        error = e.code === 'EADDRINUSE' ? `port ${port} is taken; start with PATCHWERK_QUEST_PORT=another` : e.message;
        console.error(`Quest: ${error}`);
      } finally { opening = null; }
    } else close();
    state();
  }

  function addPage(ws) {
    if (page) page.close(4000, 'another Patchwerk page took over'); // the newest wins
    page = ws;
    ws.on('message', (data, binary) => {
      if (binary || ws !== page) return;
      let msg;
      try { msg = JSON.parse(data); } catch { return; }
      if (typeof msg.on === 'boolean') turn(msg.on);
      if (PROJECTIONS.includes(msg.projection)) {
        projection = msg.projection;
        for (const v of viewers.values()) send(v, { projection });
      }
      const to = viewers.get(msg.to);
      if (to && (msg.description || msg.candidate)) send(to, unmask(JSON.stringify({ description: msg.description, candidate: msg.candidate }), to.local));
    });
    ws.on('close', () => {
      if (ws !== page) return;
      page = null;
      close();
    });
    state();
    for (const id of viewers.keys()) send(ws, { join: id }); // a reloaded page picks up the headsets still there
  }

  server.on('upgrade', (req, socket, head) => {
    if (new URL(req.url, 'http://x').pathname !== '/api/quest') return;
    if (!sameOrigin(req)) { socket.destroy(); return; }
    pageWss.handleUpgrade(req, socket, head, addPage);
  });
}
