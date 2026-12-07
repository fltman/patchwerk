// The Quest output's parts that don't need a browser: the certificate, the
// address swap in connection offers, the viewer's maths, the codec order.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPrivateKey, X509Certificate } from 'node:crypto';
import { request, createServer } from 'node:https';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeCertificate, questCertificate } from '../server/cert.mjs';
import { unmask } from '../server/quest.mjs';
import { headingOf, invert, lookView, multiply, perspective, rotationOnly, autoMode } from '../src/quest/sphere.js';
import { bitrateFor, preferH264, withStartBitrate } from '../src/ui/quest.js';

test('the certificate is one TLS accepts, for the names it was made for', async () => {
  const { key, cert } = makeCertificate({ dns: ['localhost', 'studio.local'], ips: ['127.0.0.1', '192.168.1.40', 'fe80::1'] });
  const x = new X509Certificate(cert);
  assert.equal(x.subject, 'CN=Patchwerk');
  assert.ok(x.verify(x.publicKey), 'signed by its own key');
  assert.ok(x.checkPrivateKey(createPrivateKey(key)));
  assert.equal(x.subjectAltName, 'DNS:localhost, DNS:studio.local, IP Address:127.0.0.1, IP Address:192.168.1.40');
  assert.ok(x.checkIP('192.168.1.40'));
  const days = (Date.parse(x.validTo) - Date.now()) / 86400e3;
  assert.ok(days > 390 && days <= 397, `valid for ${days.toFixed(1)} days`);

  const server = createServer({ key, cert }, (req, res) => res.end('hello'));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const body = await new Promise((ok, no) => {
    request({ host: '127.0.0.1', port: server.address().port, ca: cert, servername: 'localhost' }, (res) => {
      let s = '';
      res.on('data', (d) => { s += d; });
      res.on('end', () => ok(s));
    }).on('error', no).end();
  });
  server.close();
  assert.equal(body, 'hello', 'a client that trusts it connects without warnings');
});

test('the kept certificate is reused, and made again for a new address', () => {
  const dir = mkdtempSync(join(tmpdir(), 'patchwerk-cert-'));
  try {
    const file = join(dir, 'c.json');
    const a = questCertificate(['192.168.1.40'], file);
    assert.equal(questCertificate(['192.168.1.40'], file).cert, a.cert, 'same machine, same certificate: the headset need not ask again');
    const b = questCertificate(['10.0.0.7'], file);
    assert.notEqual(b.cert, a.cert);
    assert.ok(new X509Certificate(b.cert).checkIP('10.0.0.7'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('a hidden .local address becomes the one the headset can reach', () => {
  const c = 'candidate:1 1 udp 2122260223 3f2a1b4c-9d8e-4f00-a1b2-c3d4e5f60718.local 54321 typ host generation 0';
  assert.equal(unmask(c, '192.168.1.40'), 'candidate:1 1 udp 2122260223 192.168.1.40 54321 typ host generation 0');
  const sdp = JSON.stringify({ sdp: 'c=IN IP4 0.0.0.0\r\na=candidate:2 1 udp 1 AABBCCDD-0000-4000-8000-000000000000.local 9 typ host\r\n' });
  assert.match(unmask(sdp, '10.0.0.2'), / 10\.0\.0\.2 9 typ host/);
  assert.equal(unmask('studio.local and 192.168.1.1', '1.2.3.4'), 'studio.local and 192.168.1.1', 'only the random names');
});

// where the middle of a view looks, worked out through the inverse the shader gets
function centreRay(proj, view) {
  const inv = invert(multiply(proj, rotationOnly(view)));
  const p = [0, 0, -1, 1];
  const o = [0, 1, 2, 3].map((r) => [0, 1, 2, 3].reduce((s, k) => s + inv[k * 4 + r] * p[k], 0));
  const d = o.slice(0, 3).map((v) => v / o[3]);
  const n = Math.hypot(...d);
  return d.map((v) => v / n);
}
const close = (a, b, eps = 1e-5) => a.every((v, i) => Math.abs(v - b[i]) < eps);
const deg = (d) => (d * Math.PI) / 180;

test('a view turned right and up looks right and up', () => {
  const proj = perspective(deg(90), 1.5);
  assert.ok(close(centreRay(proj, lookView(0, 0)), [0, 0, -1]), 'straight ahead is −z');
  const yaw = deg(30), pitch = deg(20);
  const want = [Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)];
  assert.ok(close(centreRay(proj, lookView(yaw, pitch)), want));
  // where the head is doesn't matter: the picture is infinitely far
  const moved = Float32Array.from(lookView(yaw, pitch));
  moved[12] = 0.3; moved[13] = -1.6; moved[14] = 2;
  assert.ok(close(centreRay(proj, moved), want));
});

test('a headset’s heading comes out of its orientation', () => {
  for (const d of [0, 45, 90, -120, 179]) {
    const a = deg(-d) / 2; // turning right is turning about +y the negative way
    assert.ok(Math.abs(headingOf({ x: 0, y: Math.sin(a), z: 0, w: Math.cos(a) }) - deg(d)) < 1e-9, `${d}°`);
  }
  // looking down while turned: still the same heading
  const yaw = deg(-60) / 2, pitch = deg(-40) / 2;
  const qy = { x: 0, y: Math.sin(yaw), z: 0, w: Math.cos(yaw) }, qx = { x: Math.sin(pitch), y: 0, z: 0, w: Math.cos(pitch) };
  const q = { w: qy.w * qx.w, x: qy.w * qx.x, y: qy.y * qx.w, z: -qy.y * qx.x }; // qy × qx: pitch, then yaw
  assert.ok(Math.abs(headingOf(q) - deg(60)) < 1e-9);
});

test('auto picks the sphere only for a 2:1 picture', () => {
  assert.equal(autoMode(2), 'sphere');
  assert.equal(autoMode(16 / 9), 'mirror');
  assert.equal(autoMode(1), 'mirror');
});

test('H.264 goes first, high profile before baseline, the rest after', () => {
  const codecs = [
    { mimeType: 'video/VP8' }, { mimeType: 'video/rtx' },
    { mimeType: 'video/H264', sdpFmtpLine: 'level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f' },
    { mimeType: 'video/H264', sdpFmtpLine: 'level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=640c1f' },
  ];
  const sorted = preferH264(codecs);
  assert.deepEqual(sorted.map((c) => c.sdpFmtpLine?.slice(-6) ?? c.mimeType), ['640c1f', '42e01f', 'video/VP8', 'video/rtx']);
});

test('bitrate grows with the picture and stays within what Wi-Fi carries', () => {
  assert.equal(bitrateFor(640, 360), 4e6);
  assert.ok(bitrateFor(2048, 1024) > bitrateFor(1280, 720));
  assert.equal(bitrateFor(3840, 1920), 44236800);
  assert.equal(bitrateFor(7680, 3840), 50e6);
});

test('the answer tells Chrome where to start, for every video codec and nothing else', () => {
  const sdp = [
    'v=0', 'm=video 9 UDP/TLS/RTP/SAVPF 96 97 102 103', 'a=rtpmap:96 VP8/90000', 'a=rtpmap:97 rtx/90000', 'a=fmtp:97 apt=96',
    'a=rtpmap:102 H264/90000', 'a=fmtp:102 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f',
    'a=rtpmap:103 rtx/90000', 'a=fmtp:103 apt=102', 'm=audio 9 UDP/TLS/RTP/SAVPF 111', 'a=rtpmap:111 opus/48000/2', 'a=fmtp:111 minptime=10;useinbandfec=1', '',
  ].join('\r\n');
  const out = withStartBitrate(sdp, 9000).split('\r\n');
  assert.ok(out.includes('a=fmtp:102 level-asymmetry-allowed=1;packetization-mode=1;profile-level-id=42e01f;x-google-start-bitrate=9000'));
  assert.equal(out[out.indexOf('a=rtpmap:96 VP8/90000') + 1], 'a=fmtp:96 x-google-start-bitrate=9000', 'a codec without parameters gets a line');
  assert.ok(out.includes('a=fmtp:97 apt=96') && out.includes('a=fmtp:103 apt=102') && out.includes('a=fmtp:111 minptime=10;useinbandfec=1'), 'rtx and audio untouched');
  assert.equal(withStartBitrate(withStartBitrate(sdp, 9000), 9000), withStartBitrate(sdp, 9000), 'only once');
  assert.ok(withStartBitrate(sdp, 9000).endsWith('\r\n'));
});
