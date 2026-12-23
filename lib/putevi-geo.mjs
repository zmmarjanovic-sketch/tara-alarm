// Deonica iz izveštaja („IIA-197, Kumanica - Preko Brdo - Duga Poljana“) → linija na mapi.
// Put se traži po broju, mesta po imenu i samo uz taj put, a linija ide putem od prvog do poslednjeg prepoznatog mesta.
// Ako broj ili mesta ne mogu pouzdano da se nađu, deonica ostaje samo u spisku (null).
import { PUT, MES } from './putevi-mreza.mjs';
const KX = 0.0803, KY = 0.1112; // km po hiljaditom delu stepena
const dist = (a, b) => Math.hypot((a[0] - b[0]) * KX, (a[1] - b[1]) * KY);
export const norm = s => s.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/đ/g, 'dj').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\b(petlja|prevoj|klisura|granica opstine|selo|he|manastir)\b/g, ' ').replace(/\bk\.\s*/g, 'kosovska ').replace(/[^a-z0-9]+/g, ' ').trim();
const G = {};
function graph(ref) {
  if (G[ref] !== undefined) return G[ref]; if (!PUT[ref]) return G[ref] = null;
  const N = [], E = [], ends = [];
  const link = (a, b, w, gap) => { E[a].push([b, w, gap]); E[b].push([a, w, gap]); };
  PUT[ref].forEach((s, c) => {
    const v = s.split(',').map(Number); let x = 0, y = 0, prev = -1;
    for (let i = 0; i < v.length; i += 2) {
      x += v[i]; y += v[i + 1]; const p = [x, y, c];
      if (prev >= 0) { const q = N[prev], d = dist(q, p), n = Math.floor(d / .7); let l = prev; for (let k = 1; k <= n; k++) { const f = k / (n + 1), id = N.push([q[0] + (x - q[0]) * f, q[1] + (y - q[1]) * f, c, 1]) - 1; E.push([]); link(l, id, dist(N[l], N[id]), 0); l = id; } const id = N.push(p) - 1; E.push([]); link(l, id, dist(N[l], p), 0); prev = id; }
      else { prev = N.push(p) - 1; E.push([]); ends.push(prev); }
    }
    ends.push(prev);
  });
  // kraj jednog dela se nadovezuje na najbližu tačku svakog drugog dela (kroz gradove put često menja broj)
  ends.forEach(e => { const best = {}; N.forEach((p, i) => { if (p[2] === N[e][2]) return; const d = dist(N[e], p); if (d < 6 && (!best[p[2]] || d < best[p[2]][1])) best[p[2]] = [i, d]; }); Object.values(best).forEach(([i, d]) => link(e, i, d < .4 ? d : d * 3, d < .4 ? 0 : 1)); });
  return G[ref] = { N, E };
}
function cand(g, name) {
  const m = MES[name]; if (!m) return []; const v = m.split(',').map(Number), o = [];
  for (let i = 0; i < v.length; i += 3) { let b = null; g.N.forEach((p, j) => { const d = dist(p, [v[i], v[i + 1]]); if (!b || d < b[1]) b = [j, d]; }); if (b && b[1] <= (v[i + 2] <= 2 ? 5 : v[i + 2] === 3 ? 4 : 1.5)) { const q = o.find(z => dist(g.N[z.n], g.N[b[0]]) < 3); if (!q) o.push({ n: b[0], off: b[1] }); else if (b[1] < q.off) { q.n = b[0]; q.off = b[1]; } } }
  return o;
}
function path(g, a) {
  const D = new Float64Array(g.N.length).fill(Infinity), P = new Int32Array(g.N.length).fill(-1), Q = [[0, a]]; D[a] = 0;
  while (Q.length) { let m = 0; for (let i = 1; i < Q.length; i++) if (Q[i][0] < Q[m][0]) m = i; const [d, u] = Q[m]; Q[m] = Q[Q.length - 1]; Q.pop(); if (d > D[u]) continue; for (const [v, w] of g.E[u]) if (d + w < D[v]) { D[v] = d + w; P[v] = u; Q.push([D[v], v]); } }
  return { D, P };
}
export function deonica([oz, txt]) {
  const m = /^(IA|IB|IIA|IIB)-(\d+)$/.exec(oz); if (!m) return null;
  const g = graph(m[1] === 'IA' ? 'A' + m[2] : m[2]); if (!g) return null;
  const names = txt.split(/\s+-\s+/).map(norm).filter(Boolean), C = names.map(n => cand(g, n)).filter(c => c.length);
  if (!C.length) return null;
  if (C.length < 2) { if (names.length > 1 && C[0].length > 1) return null; const p = g.N[C[0][0].n]; return { t: 1, s: Math.round(p[0]) + ',' + Math.round(p[1]) }; }
  // od svih istoimenih mesta uzima se par prvog i poslednjeg koji daje najkraći put
  const A = C[0], B = C[C.length - 1]; let best = null;
  for (const a of A) { const R = path(g, a.n); for (const b of B) { const c = R.D[b.n] + a.off + b.off; if (b.n !== a.n && c < 1e6 && (!best || c < best.c)) best = { c, a: a.n, b: b.n, R }; } }
  if (!best || best.c > 110) return null;
  const L = []; let cur = [], u = best.b; while (u >= 0) { cur.push(g.N[u]); const p = best.R.P[u]; if (p < 0) break; const e = g.E[u].find(x => x[0] === p && Math.abs(best.R.D[p] + x[1] - best.R.D[u]) < 1e-9); if (e && e[2]) { L.push(cur); cur = []; } u = p; }
  L.push(cur);
  let km = 0; const s = L.filter(l => l.length > 1).map(l => { let px = 0, py = 0; const o = []; l.forEach((p, i) => { if (i) km += dist(l[i - 1], p); if (p[3] && i && i < l.length - 1) return; const x = Math.round(p[0]), y = Math.round(p[1]); if (o.length && x === px && y === py) return; o.push(x - px, y - py); px = x; py = y; }); return o.join(','); }).join(';');
  return s ? { t: 2, s, km: Math.round(km) } : null;
}
// geometrija za svaku listu u izveštaju, istim redom; null = nije nađeno na karti
export function putGeo(P) {
  const o = {}; for (const k of ['odron', 'magla', 'sneg', 'kamion']) o[k] = P[k].map(r => { try { const g = deonica(r); return g && g.s; } catch (e) { return null; } }); return o;
}
