// Prijave posetilaca: stižu na čekanje, a na mapu izlaze tek kad ih vlasnik sajta odobri.
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
export const VRSTE = ['odron', 'poplava', 'pozar', 'kliziste', 'led', 'drvo', 'drugo'];
export const VIDI_H = 48;      // koliko sati odobrena prijava stoji na mapi
export const CUVA_D = 7;       // posle koliko dana se sve briše
export const MAX_CEKA = 150;   // zaštita od zatrpavanja
export const MAX_SLIKA = 900 * 1024;
const J = (o, status = 200, h = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...h } });
const err = (m, s = 400) => J({ greska: m }, s);
const IDR = /^\d{13}-[0-9a-f]{8}$/;

// JPEG bez EXIF-a, GPS-a i komentara: zadržava samo segmente potrebne za sliku; null ako nije ispravan JPEG
export function cistJpeg(b) {
  if (b.length < 100 || b[0] !== 0xff || b[1] !== 0xd8) return null;
  const out = [b.subarray(0, 2)]; let i = 2;
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1], n = b.readUInt16BE(i + 2);
    if (n < 2 || i + 2 + n > b.length) return null;
    if (m === 0xda) { const kraj = b.lastIndexOf(Buffer.from([0xff, 0xd9])); if (kraj < i) return null; out.push(b.subarray(i, kraj + 2)); return Buffer.concat(out); }
    if (!(m >= 0xe1 && m <= 0xef) && m !== 0xfe) out.push(b.subarray(i, i + 2 + n));
    i += 2 + n;
  }
  return null;
}
const tekst = s => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ').replace(/\s+/g, ' ').trim();

export function proveri(x) {
  if (!x || typeof x !== 'object') return { g: 'Prijava nije stigla cela. Pokušaj ponovo.' };
  if (!VRSTE.includes(x.v)) return { g: 'Izaberi šta prijavljuješ.' };
  const la = Number(x.la), lo = Number(x.lo);
  if (x.la == null || x.lo == null || !(la > 41.8 && la < 46.25 && lo > 18.8 && lo < 23.05)) return { g: 'Obeleži mesto u Srbiji.' };
  const t = tekst(x.t);
  if (t.length < 8) return { g: 'Napiši kratko šta se dešava i gde.' };
  if (t.length > 240) return { g: 'Opis je predugačak, najviše 240 slova.' };
  if (/https?:|www\./i.test(t)) return { g: 'Opis ne može da sadrži linkove.' };
  let s = null;
  if (x.s) {
    if (typeof x.s !== 'string' || x.s.length > MAX_SLIKA * 1.4) return { g: 'Slika je prevelika.' };
    const b = Buffer.from(x.s.replace(/^data:image\/jpeg;base64,/, ''), 'base64');
    s = b.length <= MAX_SLIKA ? cistJpeg(b) : null; if (!s) return { g: 'Slika nije ispravna. Izaberi drugu ili pošalji bez nje.' };
  }
  // mesto se zaokružuje na oko 10 m
  return { p: { v: x.v, la: Math.round(la * 1e4) / 1e4, lo: Math.round(lo * 1e4) / 1e4, t }, s };
}
const spisak = async (store, pre) => (await store.list({ prefix: pre })).blobs.map(b => b.key);
const sve = async (store, pre) => (await Promise.all((await spisak(store, pre)).map(k => store.get(k, { type: 'json' }).catch(() => null)))).filter(Boolean);

export const ukljuceno = kljuc => typeof kljuc === 'string' && kljuc.length >= 16;
export function isti(a, b) { if (!ukljuceno(b) || typeof a !== 'string') return false; const h = x => createHash('sha256').update(x).digest(); return timingSafeEqual(h(a), h(b)); }

// POST /api/prijavi
export async function primi(req, { store, kljuc, now = Date.now() }) {
  if (!ukljuceno(kljuc)) return err('Prijave trenutno nisu uključene.', 503);
  if (req.method !== 'POST') return err('Samo slanje.', 405);
  const raw = await req.text(); if (raw.length > MAX_SLIKA * 1.4 + 2000) return err('Slika je prevelika.', 413);
  let x; try { x = JSON.parse(raw); } catch (e) { return err('Prijava nije stigla cela. Pokušaj ponovo.'); }
  if (x && x.w) return J({ ok: true }); // skriveno polje popunjavaju samo roboti
  const r = proveri(x); if (r.g) return err(r.g);
  if ((await spisak(store, 'ceka/')).length >= MAX_CEKA) return err('Trenutno ima previše prijava. Pokušaj kasnije, a za hitno zovi 112.', 429);
  const id = now + '-' + randomBytes(4).toString('hex');
  if (r.s) await store.set('slika/' + id, r.s);
  await store.setJSON('ceka/' + id, { id, at: now, ...r.p, s: !!r.s });
  return J({ ok: true });
}
// GET /api/prijave i /api/prijave?slika=ID: samo odobreno
export async function javno(req, { store, kljuc, now = Date.now() }) {
  if (!ukljuceno(kljuc)) return J({ on: false, p: [] }, 200, { 'cache-control': 'public, max-age=300' });
  const id = new URL(req.url).searchParams.get('slika');
  const vidi = x => x && now - x.at < VIDI_H * 36e5;
  if (id != null) {
    const x = IDR.test(id) ? await store.get('ok/' + id, { type: 'json' }) : null, b = vidi(x) && x.s ? await store.get('slika/' + id, { type: 'arrayBuffer' }) : null;
    return b ? new Response(b, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'public, max-age=600', 'x-content-type-options': 'nosniff' } }) : err('Nema slike.', 404);
  }
  const p = (await sve(store, 'ok/')).filter(vidi).sort((a, b) => b.at - a.at).slice(0, 100).map(({ id, at, v, la, lo, t, s }) => ({ id, at, v, la, lo, t, s }));
  return J({ on: true, p }, 200, { 'cache-control': 'public, max-age=60', 'netlify-cdn-cache-control': 'public, s-maxage=60', 'netlify-vary': 'query=slika' });
}
// /api/prijave-pregled: samo uz ključ
export async function pregled(req, { store, kljuc }) {
  if (!ukljuceno(kljuc)) return err(kljuc ? 'Ključ na Netlify-ju je kraći od 16 znakova.' : 'Ključ PRIJAVE_KLJUC nije podešen na Netlify-ju.', 503);
  if (!isti(req.headers.get('x-kljuc'), kljuc)) return err('Pogrešan ključ.', 401);
  if (req.method === 'POST') {
    const x = await req.json().catch(() => null); if (!x || !IDR.test(x.id || '')) return err('Nepoznata prijava.');
    const c = await store.get('ceka/' + x.id, { type: 'json' });
    if (x.a === 'da') { if (!c) return err('Prijava više nije na čekanju.', 404); if (x.bezSlike && c.s) { await store.delete('slika/' + x.id); c.s = false; } await store.setJSON('ok/' + x.id, c); await store.delete('ceka/' + x.id); return J({ ok: true }); }
    if (x.a === 'ne') { for (const k of ['ceka/', 'ok/', 'slika/']) await store.delete(k + x.id); return J({ ok: true }); }
    return err('Nepoznata radnja.');
  }
  const id = new URL(req.url).searchParams.get('slika');
  if (id != null) { const b = IDR.test(id) ? await store.get('slika/' + id, { type: 'arrayBuffer' }) : null; return b ? new Response(b, { headers: { 'content-type': 'image/jpeg', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } }) : err('Nema slike.', 404); }
  const s = (a, b) => b.at - a.at;
  return J({ ceka: (await sve(store, 'ceka/')).sort(s), ok: (await sve(store, 'ok/')).sort(s) });
}
// svakog sata: briše sve starije od 7 dana
export async function ocisti({ store, now = Date.now() }) {
  let n = 0; for (const { key } of (await store.list()).blobs) if (now - Number(key.split('/')[1].split('-')[0]) > CUVA_D * 864e5) { await store.delete(key); n++; }
  return n;
}
