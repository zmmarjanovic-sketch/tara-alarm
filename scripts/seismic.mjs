// Zvanična karta seizmičkog hazarda Srbije (Republički seizmološki zavod, 2018): shapefile u UTM 34N.
// Pri objavi sajta skinemo zip, pročitamo sve slojeve (intenzitet / ubrzanje za 95, 475 i 975 godina)
// i za svaku zonu sajta i za mrežu preko mape upišemo vrednost. Ako nešto ne uspe, sajt radi i bez ovoga.
import { inflateRawSync } from 'node:zlib';

const URLS = ['https://seismo.gov.rs/Seizmicnost/SH_2018_WGS84UTM34.zip', 'https://www.seismo.gov.rs/Seizmicnost/SH_2018_WGS84UTM34.zip'];

// zip preko centralnog direktorijuma (radi i kad lokalna zaglavlja nemaju veličine)
export function unzipCD(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error('nije zip');
  const n = buf.readUInt16LE(e + 10); let p = buf.readUInt32LE(e + 16); const o = {};
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const meth = buf.readUInt16LE(p + 10), cs = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.slice(p + 46, p + 46 + nl).toString('latin1');
    const lnl = buf.readUInt16LE(lo + 26), lel = buf.readUInt16LE(lo + 28), raw = buf.slice(lo + 30 + lnl + lel, lo + 30 + lnl + lel + cs);
    if (!name.endsWith('/')) o[name] = meth === 8 ? inflateRawSync(raw) : raw;
    p += 46 + nl + el + cl;
  }
  return o;
}

export function readDbf(b) {
  const n = b.readUInt32LE(4), hl = b.readUInt16LE(8), rl = b.readUInt16LE(10), F = [];
  for (let p = 32; b[p] !== 0x0d && p < hl; p += 32) F.push({ name: b.slice(p, p + 11).toString('latin1').replace(/\0.*$/, '').trim(), t: String.fromCharCode(b[p + 11]), len: b[p + 16] });
  const R = [];
  for (let i = 0; i < n; i++) {
    let p = hl + i * rl + 1; const r = {};
    for (const f of F) { r[f.name] = b.slice(p, p + f.len).toString('latin1').trim(); p += f.len; }
    R.push(r);
  }
  return { F, R };
}

// shp: tačke (1) i poligoni (5); linije se preskaču
export function readShp(b) {
  const type = b.readInt32LE(32), S = []; let p = 100;
  while (p + 8 <= b.length) {
    const len = b.readInt32BE(p + 4) * 2, c = p + 8, t = b.readInt32LE(c);
    if (t === 1 || t === 11 || t === 21) S.push({ t: 1, x: b.readDoubleLE(c + 4), y: b.readDoubleLE(c + 12) });
    else if (t === 5 || t === 15 || t === 25) {
      const np = b.readInt32LE(c + 36), nv = b.readInt32LE(c + 40), parts = [];
      for (let i = 0; i < np; i++) parts.push(b.readInt32LE(c + 44 + i * 4));
      const v0 = c + 44 + np * 4, rings = [];
      for (let i = 0; i < np; i++) {
        const a = parts[i], z = i + 1 < np ? parts[i + 1] : nv, ring = new Float64Array((z - a) * 2);
        for (let k = a; k < z; k++) { ring[(k - a) * 2] = b.readDoubleLE(v0 + k * 16); ring[(k - a) * 2 + 1] = b.readDoubleLE(v0 + k * 16 + 8); }
        rings.push(ring);
      }
      S.push({ t: 5, box: [b.readDoubleLE(c + 4), b.readDoubleLE(c + 12), b.readDoubleLE(c + 20), b.readDoubleLE(c + 28)], rings });
    } else S.push({ t: 0 });
    p = c + len;
  }
  return { type, S };
}

function inRings(rings, x, y) { // par-nepar pravilo preko svih prstenova (rupe rade same)
  let inside = false;
  for (const r of rings) for (let i = 0, j = r.length / 2 - 1; i < r.length / 2; j = i++) {
    const xi = r[i * 2], yi = r[i * 2 + 1], xj = r[j * 2], yj = r[j * 2 + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const SKIP = /^(fid|objectid|id|shape_.*|area|perimeter|shape_leng|shape_area|len|length)$/i;
function pickField(F, R) {
  const cand = F.filter(f => !SKIP.test(f.name) && R.some(r => r[f.name] !== ''));
  return cand.find(f => /int|mcs|ems|msk|pga|acc|ubrz|grid|val|klas|class|zon|hazard|ag/i.test(f.name)) || cand.find(f => f.t === 'N' || f.t === 'F') || cand[0];
}

export function layerValues(shp, dbf, pts, proj) {
  const { S } = readShp(shp), { F, R } = readDbf(dbf), f = pickField(F, R);
  if (!f) return null;
  const ll = S.some(s => (s.t === 5 && Math.abs(s.box[0]) <= 180) || (s.t === 1 && Math.abs(s.x) <= 180));
  const at = (lat, lon) => {
    const [x, y] = ll ? [lon, lat] : proj(lat, lon);
    let best = null, bd = Infinity;
    for (let i = 0; i < S.length; i++) {
      const s = S[i];
      if (s.t === 5) { if (x >= s.box[0] && x <= s.box[2] && y >= s.box[1] && y <= s.box[3] && inRings(s.rings, x, y)) return R[i][f.name]; }
      else if (s.t === 1) { const d = (s.x - x) ** 2 + (s.y - y) ** 2; if (d < bd) { bd = d; best = R[i][f.name]; } }
    }
    const lim = ll ? 0.15 : 15000;
    return best != null && Math.sqrt(bd) < lim ? best : null;
  };
  return { field: f.name, fields: F.map(q => q.name), shapes: S.length, kinds: [...new Set(S.map(s => s.t))], at, vals: [...new Set(R.map(r => r[f.name]))].slice(0, 20) };
}

const kindOf = n => /int|mcs|ems|msk/i.test(n) ? 'int' : /acc|ubrz|pga|ag/i.test(n) ? 'acc' : '?';
const perOf = n => (n.match(/(?:^|[^0-9])(95|475|975|2475)(?:[^0-9]|$)/) || [])[1];

// zones: [{id, ll:[lat,lon]}]; grid: {x0,y0,nx,ny,d, inv:(mx,my)=>[lat,lon]}
export function hazardFromZip(buf, zones, grid, proj, log = () => {}) {
  const files = unzipCD(buf), names = Object.keys(files), layers = [];
  for (const n of names.filter(q => /\.shp$/i.test(q))) {
    const base = n.replace(/\.shp$/i, ''), dn = names.find(q => q.toLowerCase() === (base + '.dbf').toLowerCase());
    if (!dn) continue;
    let L; try { L = layerValues(files[n], files[dn], null, proj); } catch (e) { log('sloj', n, 'nije pročitan:', e.message); continue; }
    if (!L) continue;
    const name = base.split('/').pop();
    log('sloj', name, '· polja', L.fields.join(','), '· koristim', L.field, '· oblika', L.shapes, '· tipovi', L.kinds.join(','), '· vrednosti', L.vals.slice(0, 8).join(' | '));
    if (!L.kinds.includes(5) && !L.kinds.includes(1)) continue;
    const z = {}; zones.forEach(q => { z[q.id] = L.at(q.ll[0], q.ll[1]); });
    const vals = [], idx = [];
    for (let j = 0; j < grid.ny; j++) for (let i = 0; i < grid.nx; i++) {
      const [la, lo] = grid.inv(grid.x0 + (i + .5) * grid.d, grid.y0 + (j + .5) * grid.d), v = L.at(la, lo);
      let k = v == null ? 255 : vals.indexOf(v); if (v != null && k < 0) { vals.push(v); k = vals.length - 1; } idx.push(k);
    }
    layers.push({ name, kind: kindOf(name + ' ' + L.field), T: perOf(name) || null, field: L.field, z, g: vals.length <= 250 ? { nx: grid.nx, ny: grid.ny, x0: grid.x0, y0: grid.y0, d: grid.d, vals, b64: Buffer.from(idx).toString('base64') } : null });
  }
  if (!layers.length) throw new Error('u zip-u nema čitljivih slojeva (' + names.join(', ') + ')');
  return layers;
}

let ZIP = null; // isti zip koristi i Tara i mapa Srbije u jednoj izgradnji
export async function seismicHazard(zones, grid, proj, log) {
  let lastErr;
  if (ZIP) return { at: new Date().toISOString().slice(0, 10), src: ZIP.u, layers: hazardFromZip(ZIP.buf, zones, grid, proj, log) };
  for (const u of URLS) {
    try {
      const r = await fetch(u, { signal: AbortSignal.timeout(60000), headers: { 'user-agent': 'TaraAlarm/1.0 (javni sajt o riziku za Bajinu Bastu)' } });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const buf = Buffer.from(await r.arrayBuffer());
      ZIP = { u, buf };
      return { at: new Date().toISOString().slice(0, 10), src: u, layers: hazardFromZip(buf, zones, grid, proj, log) };
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}
