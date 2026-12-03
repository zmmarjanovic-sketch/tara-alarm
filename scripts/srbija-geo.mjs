// Pri objavi: detaljne granice 145 opština (geoBoundaries, otvoreni podaci) i zvanična karta seizmičkog hazarda po opštini.
// Kosovo i Metohija: geoBoundaries XKX, imena prevedena na srpski preko KXN.
// Rezultat: public/srbija/opstine.json. Ako ne uspe, stranica /srbija koristi ugrađene grublje granice.
import { writeFileSync, mkdirSync } from 'node:fs';
import { OPST, KXN } from '../lib/srbija-opst.mjs';
import { seismicHazard } from './seismic.mjs';

const GB = 'https://media.githubusercontent.com/media/wmgeolab/geoBoundaries/main/releaseData/gbOpen/SRB/ADM2/geoBoundaries-SRB-ADM2_simplified.geojson';
const GBK = GB.replace(/SRB/g, 'XKX');
const slug = s => s.startsWith('Municipality of ') ? (KXN[s.slice(16)] || s) : s.replace(/ (City|Municipality|Municipal\*)$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

export function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let md = 0, mi = -1; const [x1, y1] = pts[a], [x2, y2] = pts[b], dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy || 1e-12;
    for (let i = a + 1; i < b; i++) { const t = Math.max(0, Math.min(1, ((pts[i][0] - x1) * dx + (pts[i][1] - y1) * dy) / L)), px = x1 + t * dx - pts[i][0], py = y1 + t * dy - pts[i][1], d = px * px + py * py; if (d > md) { md = d; mi = i; } }
    if (md > tol * tol) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
export function encodeGeo(gj, tol = 0.004, q = 1000) {
  const g = {};
  for (const f of gj.features) {
    const id = slug(f.properties.shapeName), geom = f.geometry, polys = geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates, rings = [];
    for (const p of polys) {
      const s = simplify(p[0].map(c => [c[0] * 0.72, c[1]]), tol).map(c => [c[0] / 0.72, c[1]]);
      let px = 0, py = 0; const a = [];
      s.forEach(c => { const x = Math.round(c[0] * q), y = Math.round(c[1] * q); if (a.length && x === px && y === py) return; a.push(x - px, y - py); px = x; py = y; });
      if (a.length >= 6) rings.push(a.join(','));
    }
    if (rings.length) g[id] = rings.join(';');
  }
  return { q, g };
}

export async function buildSrbija(log, utm34) {
  const out = { at: new Date().toISOString().slice(0, 10) };
  try {
    const get = async u => { const r = await fetch(u, { signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); };
    const gj = await get(GB);
    try { gj.features.push(...(await get(GBK)).features); } catch (e) { log('Srbija: granice KiM preskočene:', e.message); }
    const e = encodeGeo(gj), ids = OPST.map(o => o[0]), miss = ids.filter(id => !e.g[id]);
    if (miss.length > 45) throw new Error('ne poklapaju se imena opština: ' + miss.slice(0, 5).join(', '));
    Object.assign(out, e); log('Srbija: granice', Object.keys(e.g).length, 'opština' + (miss.length ? ', bez granica: ' + miss.join(', ') : ''));
  } catch (e) { log('Srbija: granice preskočene:', e.message); }
  try {
    const zones = OPST.map(o => ({ id: o[0], ll: [o[2], o[3]] }));
    const h = await seismicHazard(zones, { x0: 0, y0: 0, d: 1, nx: 0, ny: 0, inv: () => [0, 0] }, utm34, () => {});
    const L = h.layers.find(l => l.kind === 'int' && l.T === '475') || h.layers.find(l => l.kind === 'int');
    if (L) { out.sh = L.z; out.shT = L.T; log('Srbija: karta hazarda', Object.values(L.z).filter(v => v != null).length, 'opština, sloj', L.name); }
  } catch (e) { log('Srbija: karta hazarda preskočena:', e.message); }
  if (!out.g && !out.sh) return false;
  mkdirSync('public/srbija', { recursive: true });
  writeFileSync('public/srbija/opstine.json', JSON.stringify(out));
  log('upisano public/srbija/opstine.json', Math.round(JSON.stringify(out).length / 1024), 'KB');
  return true;
}
