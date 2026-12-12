// The live input. Soundwerk's page sends what it is playing to /api/live?role=source and this hands
// it on to every Patchwerk page. A WebSocket ignores the browser's same-origin rule, so the check is
// here: a sender must be a Soundwerk or AI-DJ page, a listener one of ours. Nothing is looked at, and
// only the source's latest text (the shape of its set) is kept, for a page that opens after it was sent.
import { WebSocketServer } from 'ws';
import { sameOrigin } from './outputs.mjs';

const SENDERS = new Set((process.env.PATCHWERK_LIVE_ORIGINS ?? 'http://localhost:8280,http://127.0.0.1:8280,http://localhost:8460,http://127.0.0.1:8460').split(','));
// The broadcast director (live-dj-patchwerk-demo) may steer the pages: { control: { id, op, ... } } goes to
// every page, and a page's { reply: { id, ... } } goes back to it. Nothing of it is kept.
const CONTROLLERS = new Set((process.env.PATCHWERK_CONTROL_ORIGINS ?? 'http://localhost:8470,http://127.0.0.1:8470').split(','));
const BACKLOG = 1 << 17; // bytes queued for a page: past this it misses a frame rather than falls behind

export function attachLive(server) {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1 << 16 });
  const pages = new Set();
  let source = null;
  let said = null;     // the source's last text message, sent only when it changes
  const tell = (ws) => ws.send(JSON.stringify({ source: !!source }));

  const addSource = (ws) => {
    source?.close();   // the newest one wins
    source = ws;
    said = null;
    ws.on('message', (data, binary) => {
      if (ws !== source) return;
      if (!binary) said = data;
      for (const page of pages) if (page.bufferedAmount < BACKLOG) page.send(data, { binary });
    });
    ws.on('close', () => {
      if (ws !== source) return;
      source = null;
      said = null;
      pages.forEach(tell);
    });
    pages.forEach(tell);
  };

  let controller = null;
  const addController = (ws) => {
    controller?.close();
    controller = ws;
    ws.on('message', (data, binary) => {
      if (binary || ws !== controller) return;
      let m; try { m = JSON.parse(data); } catch { return; }
      if (!m?.control || typeof m.control !== 'object') return;
      const out = JSON.stringify({ control: m.control });
      if (!pages.size) ws.send(JSON.stringify({ reply: { id: m.control.id, ok: false, error: 'no Patchwerk page is open' } }));
      for (const page of pages) page.send(out);
    });
    ws.on('close', () => { if (controller === ws) controller = null; });
  };

  const addPage = (ws) => {
    pages.add(ws);
    ws.on('message', (data, binary) => {
      if (binary || !controller) return;
      let m; try { m = JSON.parse(data); } catch { return; }
      if (m?.reply) controller.send(JSON.stringify({ reply: m.reply }));
    });
    ws.on('close', () => pages.delete(ws));
    tell(ws);
    if (said) ws.send(said, { binary: false });
  };

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://x');
    if (url.pathname !== '/api/live') return;
    const role = url.searchParams.get('role');
    if (role === 'control') {
      if (!CONTROLLERS.has(req.headers.origin)) { socket.destroy(); return; }
      wss.handleUpgrade(req, socket, head, addController);
      return;
    }
    const sending = role === 'source';
    if (sending ? !SENDERS.has(req.headers.origin) : !sameOrigin(req)) { socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, sending ? addSource : addPage);
  });
}
