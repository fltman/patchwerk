// A self-signed certificate for the headset page. WebXR only runs on https, and a
// headset on the network can't reach "localhost", so the Quest viewer is served
// over https with this certificate; the headset's browser asks once to trust it.
// Node can make keys and sign, but not write a certificate, so this writes the
// few bytes of DER an X.509 certificate is by hand: an ECDSA P-256 key, the
// machine's names and addresses as subject alt names, valid for 397 days.
// It is kept outside the folder the app serves, so it is the same next time and
// the headset doesn't ask again.
import { createPrivateKey, generateKeyPairSync, randomBytes, sign, X509Certificate } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { dirname } from 'node:path';

const DAY = 86400e3;
const VALID_DAYS = 397; // browsers refuse longer, even for certificates they were told to trust

// ── DER, just enough of it ──────────────────────────────
function len(n) {
  if (n < 0x80) return Buffer.from([n]);
  const bytes = [];
  for (; n; n >>= 8) bytes.unshift(n & 0xff);
  return Buffer.from([0x80 | bytes.length, ...bytes]);
}
const tlv = (tag, ...parts) => {
  const body = Buffer.concat(parts);
  return Buffer.concat([Buffer.from([tag]), len(body.length), body]);
};
const seq = (...parts) => tlv(0x30, ...parts);
const set = (...parts) => tlv(0x31, ...parts);
const explicit = (n, ...parts) => tlv(0xa0 | n, ...parts);
const octets = (buf) => tlv(0x04, buf);
const bits = (buf) => tlv(0x03, Buffer.from([0]), buf);
const utf8 = (s) => tlv(0x0c, Buffer.from(s, 'utf8'));
function int(buf) {
  let b = buf;
  while (b.length > 1 && b[0] === 0 && !(b[1] & 0x80)) b = b.subarray(1);
  if (b[0] & 0x80) b = Buffer.concat([Buffer.from([0]), b]);
  return tlv(0x02, b);
}
function oid(dotted) {
  const [a, b, ...rest] = dotted.split('.').map(Number);
  const out = [40 * a + b];
  for (let n of rest) {
    const chunk = [n & 0x7f];
    for (n >>= 7; n; n >>= 7) chunk.unshift(0x80 | (n & 0x7f));
    out.push(...chunk);
  }
  return tlv(0x06, Buffer.from(out));
}
function time(date) {
  const iso = date.toISOString().replace(/[-:T]/g, '').slice(0, 14); // YYYYMMDDHHMMSS
  return date.getUTCFullYear() < 2050 ? tlv(0x17, Buffer.from(`${iso.slice(2)}Z`)) : tlv(0x18, Buffer.from(`${iso}Z`));
}
const name = (cn) => seq(set(seq(oid('2.5.4.3'), utf8(cn))));
function ipBytes(ip) {
  if (ip.includes(':')) return null; // IPv4 only: what a headset types
  const parts = ip.split('.').map(Number);
  return parts.length === 4 && parts.every((p) => p >= 0 && p < 256) ? Buffer.from(parts) : null;
}

export function makeCertificate({ dns = ['localhost'], ips = ['127.0.0.1'], now = new Date() } = {}) {
  const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const ecdsaSha256 = seq(oid('1.2.840.10045.4.3.2'));
  const alt = [
    ...dns.map((d) => tlv(0x82, Buffer.from(d, 'ascii'))),
    ...ips.map(ipBytes).filter(Boolean).map((b) => tlv(0x87, b)),
  ];
  const tbs = seq(
    explicit(0, int(Buffer.from([2]))),          // v3
    int(randomBytes(16)),
    ecdsaSha256,
    name('Patchwerk'),
    seq(time(new Date(now.getTime() - DAY)), time(new Date(now.getTime() + VALID_DAYS * DAY))),
    name('Patchwerk'),
    publicKey.export({ type: 'spki', format: 'der' }),
    explicit(3, seq(
      seq(oid('2.5.29.19'), octets(seq())),                                // basic constraints: not a CA
      seq(oid('2.5.29.37'), octets(seq(oid('1.3.6.1.5.5.7.3.1')))),        // for a web server
      seq(oid('2.5.29.17'), octets(seq(...alt))),                          // the names it is for
    )),
  );
  const der = seq(tbs, ecdsaSha256, bits(sign('sha256', tbs, privateKey)));
  const cert = `-----BEGIN CERTIFICATE-----\n${der.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert };
}

// The one kept in `file`, made again when it runs out or doesn't name this machine's addresses.
export function questCertificate(ips, file) {
  try {
    const saved = JSON.parse(readFileSync(file, 'utf8'));
    const x = new X509Certificate(saved.cert);
    const names = x.subjectAltName ?? '';
    const fresh = Date.parse(x.validTo) - Date.now() > 7 * DAY;
    if (fresh && ips.every((ip) => names.includes(`IP Address:${ip}`)) && x.checkPrivateKey(createPrivateKey(saved.key))) return saved;
  } catch { /* none yet, or unreadable: make one */ }
  const made = makeCertificate({ dns: ['localhost', `${hostname().replace(/\.local$/, '')}.local`], ips: ['127.0.0.1', ...ips] });
  try {
    mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    writeFileSync(file, JSON.stringify(made), { mode: 0o600 });
  } catch (e) {
    console.error(`Quest: could not keep the certificate (${e.message}); the headset will ask to trust a new one next time`);
  }
  return made;
}
