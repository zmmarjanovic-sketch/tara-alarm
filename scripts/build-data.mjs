// Tara Alarm — priprema detaljnih podataka iz OpenStreetMap-a pri svakom postavljanju (Netlify build).
// Pravi public/data/osm.json: reke, potoke i jezera u punoj detaljnosti i mrežu vegetacije od ~130 m.
// Ako Overpass ne odgovori, skripta završava bez greške i sajt koristi ugrađene, grublje podatke.
import { writeFileSync, mkdirSync, readFileSync } from 'node:fs';
import { inflateRawSync } from 'node:zlib';
import { seismicHazard } from './seismic.mjs';
import { buildSrbija } from './srbija-geo.mjs';
import { ZONES } from '../lib/core.mjs';

const LON0 = 19.25, LAT1 = 44.03, SX = 2500, SY = 3475;            // ista projekcija kao na sajtu (1 jedinica ≈ 32 m)
const MX0 = -128, MX1 = 1400, MY0 = -521, MY1 = 800;
const BBOX = [43.80, 19.19, 44.19, 19.82];                          // jug, zapad, sever, istok
const EP = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter'];
const P = g => [(g.lon - LON0) * SX, (LAT1 - g.lat) * SY];
const log = (...a) => console.log('[osm]', ...a);
const DEADLINE = Date.now() + 9 * 60e3;                            // ne produžavaj izgradnju sajta preko ~9 minuta

async function overpass(q, tries = 2) {
  for (let t = 0; t < tries; t++) for (const ep of EP) {
    if (Date.now() > DEADLINE) throw new Error('isteklo vreme za preuzimanje');
    try {
      const r = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'content-type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout(Math.max(10000, Math.min(150000, DEADLINE - Date.now()))) });
      const txt = await r.text();
      if (txt[0] === '{') return JSON.parse(txt).elements;
      log('odgovor nije JSON sa', ep, txt.slice(0, 60).replace(/\s+/g, ' '));
    } catch (e) { log('greška', ep, e.message); }
    await new Promise(r => setTimeout(r, 5000));
  }
  throw new Error('Overpass nije odgovorio');
}

function tiles(n) {
  const [s, w, nn, e] = BBOX, out = [];
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++)
    out.push(`(${(s + (nn - s) * i / n).toFixed(4)},${(w + (e - w) * j / n).toFixed(4)},${(s + (nn - s) * (i + 1) / n).toFixed(4)},${(w + (e - w) * (j + 1) / n).toFixed(4)})`);
  return out;
}

// Douglas–Peucker (zatvoreni prsten se ne urušava)
function dp(pts, tol) {
  if (pts.length < 3) return pts;
  const a = pts[0], b = pts[pts.length - 1], dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  let m = 0, k = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const d = L < 1e-9 ? Math.hypot(pts[i][0] - a[0], pts[i][1] - a[1]) : Math.abs(dy * pts[i][0] - dx * pts[i][1] + b[0] * a[1] - b[1] * a[0]) / L;
    if (d > m) { m = d; k = i; }
  }
  return m > tol ? dp(pts.slice(0, k + 1), tol).slice(0, -1).concat(dp(pts.slice(k), tol)) : [a, b];
}
const r1 = v => Math.round(v * 10) / 10;
const toPath = (geom, tol, close) => { const p = dp(geom.map(P), tol); return p.length < 2 ? '' : 'M' + p.map(q => r1(q[0]) + ' ' + r1(q[1])).join('L') + (close ? 'Z' : ''); };

// spajanje delova prstena iz članova relacije
function rings(members, role = 'outer') {
  const segs = members.filter(m => m.role === role && m.geometry).map(m => m.geometry.slice()), out = [];
  const same = (p, q) => p.lat === q.lat && p.lon === q.lon;
  while (segs.length) {
    let r = segs.shift(), ch = true;
    while (ch && !same(r[0], r[r.length - 1])) {
      ch = false;
      for (let i = 0; i < segs.length; i++) {
        const s = segs[i], e = r[r.length - 1];
        if (same(s[0], e)) { r = r.concat(s.slice(1)); segs.splice(i, 1); ch = true; break; }
        if (same(s[s.length - 1], e)) { r = r.concat(s.slice().reverse().slice(1)); segs.splice(i, 1); ch = true; break; }
      }
    }
    out.push(r);
  }
  return out;
}

async function water() {
  const els = new Map();
  for (const B of tiles(2)) {
    const q = `[out:json][timeout:120];(way["waterway"~"^(river|stream|canal)$"]${B};way["natural"="water"]${B};relation["natural"="water"]${B};way["landuse"="reservoir"]${B};);out geom;`;
    (await overpass(q)).forEach(e => els.set(e.type + e.id, e));
  }
  const drina = [], riv = [], stream = [], lake = [];
  for (const e of els.values()) {
    const t = e.tags || {};
    if (e.type === 'way' && t.waterway) {
      const p = toPath(e.geometry, t.waterway === 'stream' ? 0.6 : 0.4);
      if (!p) continue;
      if (/Drina|Дрина/.test(t.name || '') && t.waterway === 'river') drina.push(p);
      else if (t.waterway === 'river' || t.waterway === 'canal') riv.push(p);
      else stream.push(p);
    } else if (t.natural === 'water' || t.landuse === 'reservoir') {
      const rs = e.type === 'way' ? [e.geometry] : rings(e.members || []);
      rs.forEach(g => { if (g.length > 3) { const p = toPath(g, 0.4, true); if (p.length > 20) lake.push(p); } });
    }
  }
  log('voda:', drina.length, riv.length, stream.length, lake.length);
  return { DRINA: drina.join(''), RIV: riv.join(''), STREAM: stream.join(''), LAKE: lake.join('') };
}

// vegetacija: 0 nepoznato, 1 četinari, 2 lišćari, 3 šuma bez vrste, 4 livade/šikara, 5 njive/voćnjaci, 6 naselja, 7 kamenjar
const cls = t => {
  if (t.landuse === 'forest' || t.natural === 'wood') return t.leaf_type === 'needleleaved' ? 1 : t.leaf_type === 'broadleaved' ? 2 : 3;
  if (/^(meadow|grass)$/.test(t.landuse || '') || /^(scrub|grassland|heath)$/.test(t.natural || '')) return 4;
  if (/^(farmland|orchard|farmyard|vineyard)$/.test(t.landuse || '')) return 5;
  if (/^(residential|industrial|commercial)$/.test(t.landuse || '')) return 6;
  if (t.natural === 'bare_rock' || t.natural === 'scree') return 7;
  return 0;
};

function fillRing(grid, nx, ny, d, ring, val) {
  const pts = ring.map(P).map(([x, y]) => [(x - MX0) / d, (y - MY0) / d]);
  let ymin = Infinity, ymax = -Infinity;
  for (const p of pts) { ymin = Math.min(ymin, p[1]); ymax = Math.max(ymax, p[1]); }
  const j0 = Math.max(0, Math.floor(ymin)), j1 = Math.min(ny - 1, Math.ceil(ymax));
  for (let j = j0; j <= j1; j++) {
    const yc = j + 0.5, xs = [];
    for (let i = 0, k = pts.length - 1; i < pts.length; k = i++) {
      const [xa, ya] = pts[k], [xb, yb] = pts[i];
      if ((ya > yc) !== (yb > yc)) xs.push(xa + (yc - ya) / (yb - ya) * (xb - xa));
    }
    xs.sort((a, b) => a - b);
    for (let q = 0; q + 1 < xs.length; q += 2) {
      const i0 = Math.max(0, Math.ceil(xs[q] - 0.5)), i1 = Math.min(nx - 1, Math.floor(xs[q + 1] - 0.5));
      for (let i = i0; i <= i1; i++) grid[j * nx + i] = val;
    }
  }
}

async function landcover() {
  const els = new Map();
  for (const B of tiles(3)) {
    const q = `[out:json][timeout:120];(way["landuse"~"^(forest|meadow|grass|farmland|orchard|farmyard|vineyard|residential|industrial|commercial)$"]${B};way["natural"~"^(wood|scrub|grassland|heath|bare_rock|scree)$"]${B};relation["landuse"~"^(forest|meadow|farmland|residential)$"]${B};relation["natural"~"^(wood|scrub|grassland)$"]${B};);out geom;`;
    (await overpass(q)).forEach(e => els.set(e.type + e.id, e));
  }
  const d = 4, nx = Math.ceil((MX1 - MX0) / d), ny = Math.ceil((MY1 - MY0) / d), grid = new Uint8Array(nx * ny);
  const byC = {};
  for (const e of els.values()) {
    const c = cls(e.tags || {}); if (!c) continue;
    const rs = e.type === 'way' ? [e.geometry] : rings(e.members || []);
    (byC[c] = byC[c] || []).push(...rs.filter(r => r && r.length > 2));
  }
  for (const c of [4, 5, 3, 2, 1, 7, 6]) (byC[c] || []).forEach(r => fillRing(grid, nx, ny, d, r, c));
  const h = new Array(8).fill(0); grid.forEach(v => h[v]++);
  log('vegetacija:', els.size, 'elemenata, mreža', nx, 'x', ny, 'klase', h.join(','));
  return { nx, ny, x0: MX0, y0: MY0, d, b64: Buffer.from(grid).toString('base64') };
}

// Službe važne u nuždi (vatrogasci, zdravstvo, policija, opština, helidrom, zborna mesta)
async function poi() {
  const B = `(${BBOX.join(',')})`;
  const q = `[out:json][timeout:60];(nwr["amenity"~"^(fire_station|hospital|clinic|doctors|police|townhall)$"]${B};nwr["emergency"~"^(ambulance_station|assembly_point|mountain_rescue)$"]${B};nwr["aeroway"="helipad"]${B};nwr["healthcare"~"^(hospital|clinic|doctor|centre)$"]${B};);out center tags;`;
  const T = { fire_station: 'v', hospital: 'h', clinic: 'h', doctors: 'h', doctor: 'h', centre: 'h', ambulance_station: 'h', police: 'p', townhall: 'o', helipad: 'x', assembly_point: 'z', mountain_rescue: 'g' };
  const seen = new Set(), out = [];
  for (const e of await overpass(q)) {
    const t = e.tags || {}, k = T[t.amenity] || T[t.emergency] || T[t.aeroway] || T[t.healthcare]; if (!k) continue;
    const lat = e.lat ?? e.center?.lat, lon = e.lon ?? e.center?.lon; if (lat == null) continue;
    const key = k + Math.round(lat * 2000) + ',' + Math.round(lon * 2000); if (seen.has(key)) continue; seen.add(key);
    out.push([k, t['name:sr-Latn'] || t.name || '', +lon.toFixed(5), +lat.toFixed(5), [t['addr:street'], t['addr:housenumber']].filter(Boolean).join(' '), t.phone || t['contact:phone'] || '', t.opening_hours || '']);
  }
  log('službe:', out.length);
  return out;
}

// Registar klizišta i karta osetljivosti (AHP) projekta BEWARE, otvoreni podaci GeolISS-a
const BW = 'https://geoliss.mre.gov.rs/beware/webgis/Beware/';
function utm34(lat, lon) {
  const a = 6378137, f = 1 / 298.257223563, k0 = 0.9996, e2 = f * (2 - f), ep2 = e2 / (1 - e2), l0 = 21 * Math.PI / 180, p = lat * Math.PI / 180, l = lon * Math.PI / 180;
  const N = a / Math.sqrt(1 - e2 * Math.sin(p) ** 2), T = Math.tan(p) ** 2, C = ep2 * Math.cos(p) ** 2, A = Math.cos(p) * (l - l0);
  const M = a * ((1 - e2 / 4 - 3 * e2 * e2 / 64 - 5 * e2 ** 3 / 256) * p - (3 * e2 / 8 + 3 * e2 * e2 / 32 + 45 * e2 ** 3 / 1024) * Math.sin(2 * p) + (15 * e2 * e2 / 256 + 45 * e2 ** 3 / 1024) * Math.sin(4 * p) - (35 * e2 ** 3 / 3072) * Math.sin(6 * p));
  return [k0 * N * (A + (1 - T + C) * A ** 3 / 6 + (5 - 18 * T + T * T + 72 * C - 58 * ep2) * A ** 5 / 120) + 500000,
    k0 * (M + N * Math.tan(p) * (A * A / 2 + (5 - T + 9 * C + 4 * C * C) * A ** 4 / 24 + (61 - 58 * T + T * T + 600 * C - 330 * ep2) * A ** 6 / 720))];
}
export function unzip(buf) {
  const o = {}; let p = 0;
  while (p < buf.length - 30 && buf.readUInt32LE(p) === 0x04034b50) {
    const meth = buf.readUInt16LE(p + 8), cs = buf.readUInt32LE(p + 18), nl = buf.readUInt16LE(p + 26), el = buf.readUInt16LE(p + 28);
    const name = buf.slice(p + 30, p + 30 + nl).toString(), off = p + 30 + nl + el, raw = buf.slice(off, off + cs);
    o[name] = meth === 8 ? inflateRawSync(raw) : raw; p = off + cs;
  }
  return o;
}
// GeoTIFF bez kompresije, 8 bita, u pločicama ili trakama
export function tiff(b) {
  const le = b[0] === 0x49, u16 = o => (le ? b.readUInt16LE(o) : b.readUInt16BE(o)), u32 = o => (le ? b.readUInt32LE(o) : b.readUInt32BE(o)), f64 = o => (le ? b.readDoubleLE(o) : b.readDoubleBE(o));
  const ifd = u32(4), n = u16(ifd), T = {};
  for (let i = 0; i < n; i++) { const o = ifd + 2 + i * 12, tag = u16(o), typ = u16(o + 2), cnt = u32(o + 4); T[tag] = { typ, cnt, v: typ === 3 && cnt === 1 ? u16(o + 8) : u32(o + 8) }; }
  if ((T[259]?.v || 1) !== 1 || (T[258]?.v || 8) !== 8) throw new Error('nepodržan TIFF');
  const arr = t => (t.cnt === 1 ? [t.v] : Array.from({ length: t.cnt }, (_, i) => (t.typ === 3 ? u16(t.v + i * 2) : u32(t.v + i * 4))));
  const W = T[256].v, H = T[257].v, sc = [f64(T[33550].v), f64(T[33550].v + 8)], tie = [f64(T[33922].v + 24), f64(T[33922].v + 32)];
  let px;
  if (T[322]) { const tw = T[322].v, th = T[323].v, tx = Math.ceil(W / tw), off = arr(T[324]);
    px = (c, r) => (c < 0 || r < 0 || c >= W || r >= H ? 0 : b[off[Math.floor(r / th) * tx + Math.floor(c / tw)] + (r % th) * tw + (c % tw)]); }
  else { const rps = T[278]?.v || H, off = arr(T[273]); px = (c, r) => (c < 0 || r < 0 || c >= W || r >= H ? 0 : b[off[Math.floor(r / rps)] + (r % rps) * W + c]); }
  return { W, H, sc, tie, px };
}
async function beware() {
  const out = {};
  const r = await fetch(BW + 'json/xml-BajinaBasta.json', { signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error('BEWARE JSON HTTP ' + r.status);
  const j = JSON.parse((await r.text()).replace(/^﻿/, ''));
  const TIPS = ['Kliženje', 'Tečenje', 'Odronjavanje'], OBJ = ['Nema', 'Minimalna', 'Značajna', 'Totalna'], PRE = ['Bez preporuke', 'Monitoring', 'Sanacione mere', 'Evakuacija', 'Detaljna istraživanja'];
  const bits = (s, L) => L.reduce((a, n, i) => a + ((s || '').includes(n) ? 1 << i : 0), 0);
  out.bw = (j.egzo_pojave.klizista.egzoBajina_Basta || []).map(x => {
    const u = x.ugrozenost || {}, sg = u.stepen_ugrozenosti || {};
    return [+x.Koordinate.X_WGS, +x.Koordinate.Y_WGS, x.lokalnost || '', bits(x.proces?.tip_pojave, TIPS), (x.datum_reaktiviranja || '').slice(0, 7),
      sg.ljudski_zivoti === 'Da' ? 1 : 0, Math.max(0, OBJ.indexOf(sg.objekti_stanovanja || 'Nema')), bits(u.preporuke, PRE), +String(x['@URI'] || '').split('id=')[1] || 0];
  }).filter(x => x[0] && x[1]);
  log('BEWARE klizišta:', out.bw.length);
  try {
    const z = await fetch(BW + 'ahp/AHP_BajinaBasta.zip', { signal: AbortSignal.timeout(90000) });
    if (!z.ok) throw new Error('HTTP ' + z.status);
    const files = unzip(Buffer.from(await z.arrayBuffer())), name = Object.keys(files).find(k => /\.tif$/i.test(k));
    const t = tiff(files[name]), d = 4, nx = Math.ceil((MX1 - MX0) / d), ny = Math.ceil((MY1 - MY0) / d), g = new Uint8Array(nx * ny);
    const ox = t.tie[0], oy = t.tie[1], ps = t.sc[0];
    for (let jy = 0; jy < ny; jy++) for (let ix = 0; ix < nx; ix++) {
      const X = MX0 + (ix + 0.5) * d, Y = MY0 + (jy + 0.5) * d, [ux, uy] = utm34(LAT1 - Y / SY, LON0 + X / SX);
      const c0 = Math.floor((ux - ox - 60) / ps), r0 = Math.floor((oy - uy - 55) / ps); let m = 0;
      for (let a = 0; a < 4; a++) for (let b2 = 0; b2 < 4; b2++) { const v = t.px(c0 + b2, r0 + a); if (v >= 2 && v <= 10 && v > m) m = v; }
      g[jy * nx + ix] = m ? m / 2 : 0;
    }
    out.ahp = { nx, ny, x0: MX0, y0: MY0, d, b64: Buffer.from(g).toString('base64') };
    log('BEWARE karta osetljivosti:', t.W, 'x', t.H, 'piksela');
  } catch (e) { log('karta osetljivosti preskočena:', e.message); }
  return out;
}
async function extras(o) {
  let ch = false;
  if (!o.poi) try { o.poi = await poi(); ch = true; } catch (e) { log('službe preskočene:', e.message); }
  if (!o.bw || !o.ahp) try { Object.assign(o, await beware()); ch = true; } catch (e) { log('BEWARE preskočen:', e.message); }
  if (!o.sh) try {
    const grid = { x0: MX0, y0: MY0, d: 32, nx: Math.ceil((MX1 - MX0) / 32), ny: Math.ceil((MY1 - MY0) / 32), inv: (mx, my) => [LAT1 - my / SY, LON0 + mx / SX] };
    o.sh = await seismicHazard(ZONES, grid, utm34, (...a) => log('[hazard]', ...a)); ch = true;
    log('karta seizmičkog hazarda:', o.sh.layers.map(l => l.name + '=' + (o.sh.layers.length && l.z.bb)).join(', '));
  } catch (e) { log('karta seizmičkog hazarda preskočena:', e.message); }
  return ch;
}

// Overpass treba štedeti: ako objavljeni sajt već ima sveže podatke (do 30 dana), samo ih prepiši.
async function reuse() {
  const base = process.env.URL || process.env.DEPLOY_PRIME_URL;
  if (!base || process.env.OSM_REFRESH === '1') return false;
  try {
    const r = await fetch(base.replace(/\/$/, '') + '/data/osm.json', { signal: AbortSignal.timeout(20000) });
    if (!r.ok) return false;
    const o = await r.json();
    if (!o.at || Date.now() - Date.parse(o.at) > 30 * 864e5 || !(o.DRINA && o.lc)) return false;
    await extras(o);
    mkdirSync('public/data', { recursive: true });
    writeFileSync('public/data/osm.json', JSON.stringify(o));
    log('preuzeto sa objavljenog sajta, od', o.at.slice(0, 10));
    return true;
  } catch (e) { return false; }
}
const isMain = (process.argv[1] || '').endsWith('build-data.mjs');
// pregled linka (WhatsApp, Viber, Fejsbuk) traži punu adresu; Netlify je daje u promenljivoj URL (glavni domen sajta)
function siteMeta() {
  const site = (process.env.URL || '').replace(/\/$/, '');
  if (!site) return;
  try {
    for (const [f, path] of [['public/index.html', '/'], ['public/srbija/index.html', '/srbija/']]) {
      let h; try { h = readFileSync(f, 'utf8'); } catch (e) { continue; }
      h = h.replace(/(property="og:(?:url|image)" content=")\//g, `$1${site}/`);
      if (!h.includes('rel="canonical"')) h = h.replace('<meta property="og:url"', `<link rel="canonical" href="${site}${path}">\n<meta property="og:url"`);
      writeFileSync(f, h);
    }
    log('pregled linka za', site);
  } catch (e) { log('pregled linka preskočen:', e.message); }
}
if (isMain) await (async () => {
siteMeta();
try { await buildSrbija(log, utm34); } catch (e) { log('Srbija preskočena:', e.message); }
if (await reuse()) return;

const out = { at: new Date().toISOString() };
try { Object.assign(out, await water()); } catch (e) { log('reke preskočene:', e.message); }
try { out.lc = await landcover(); } catch (e) { log('vegetacija preskočena:', e.message); }
await extras(out);
if (out.DRINA || out.lc || out.poi || out.bw) {
  mkdirSync('public/data', { recursive: true });
  writeFileSync('public/data/osm.json', JSON.stringify(out));
  log('upisano public/data/osm.json', Math.round(JSON.stringify(out).length / 1024), 'KB');
} else log('ništa nije preuzeto, sajt koristi ugrađene podatke');

})();
export { utm34 };
