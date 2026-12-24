// Pamti na kojim deonicama je koji dan prijavljen odron (Blobs, ključ 'srbija-odroni').
// Izveštaj Puteva Srbije nema arhivu, pa se dani koji nisu zapisani ne mogu nadoknaditi.
import { deonica } from './putevi-geo.mjs';
const KEEP = 400;
export function odroniStep(H, P) {
  H = H && H.v === 1 ? H : { v: 1, d: {} }; const day = P.at.slice(0, 10), L = new Set(H.d[day] || []), n0 = H.d[day] ? L.size : -1;
  P.odron.forEach(r => L.add(r.join('|'))); H.d[day] = [...L];
  const k = Object.keys(H.d).sort(); while (k.length > KEEP) delete H.d[k.shift()];
  return { H, nov: L.size !== n0 };
}
export function odroniSum(H) {
  const D = Object.keys(H.d).sort(), C = new Map(); D.forEach(d => H.d[d].forEach(x => { const c = C.get(x) || [0, '']; c[0]++; c[1] = d; C.set(x, c); }));
  return { od: D[0], n: D.length, top: [...C].sort((a, b) => b[1][0] - a[1][0] || (b[1][1] > a[1][1] ? 1 : -1)).slice(0, 15).map(([x, [n, z]]) => { const r = x.split('|'); let g = null; try { g = deonica(r); } catch (e) {} return [r[0], r[1], n, z, g && g.s]; }) };
}
export async function odroniIst(store, P) {
  if (!P) return null; let H = null; try { H = await store.get('srbija-odroni', { type: 'json' }); } catch (e) { console.error('Istorija odrona, čitanje:', e.message); return null; }
  const s = odroniStep(H, P); if (s.nov) await store.setJSON('srbija-odroni', s.H); return odroniSum(s.H);
}
