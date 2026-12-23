// Koliko prognoza pogađa: prognoza sačuvana veče pre poredi se sa satnim merenjima RHMZ sutradan.
// Čuva se u Blobs pod 'srbija-tac'. Podaci se ne mogu nadoknaditi unazad, zato se skuplja od prvog dana.
import { OPST } from './srbija-opst.mjs';
const KEEP = 60, MIN_H = 16;
const km = (a, b, c, d) => Math.hypot((d - b) * Math.cos((a + c) / 2 * Math.PI / 180) * 111.32, (c - a) * 110.57);
const magla = w => /magla/i.test(w || ''); // „sumaglica“ nije magla: vidljivost je iznad 1 km

export function tacStep(T, res, obs, el, today) {
  T = T && T.v === 1 ? T : { v: 1, od: today, fc: {}, ob: {}, days: [] };
  if (!obs || !obs.st || !res.d) return T;
  // 1) prognoza za sutra, za opštinu najbližu svakoj stanici (do 25 km i najviše 200 m razlike u visini)
  const d1 = res.dates[1];
  if (res.dates[0] === today && d1) {
    const F = {};
    obs.st.forEach(s => {
      let b = -1, bd = 25; OPST.forEach((o, i) => { const d = km(o[2], o[3], s[1], s[2]); if (d < bd && (!el || el[i] == null || Math.abs(el[i] - s[3]) <= 200)) { b = i; bd = d; } });
      const v = b >= 0 && res.d[b][1]; if (v) F[s[0]] = [(v[29] || 1) >= 2 ? 1 : 0, v[23] ? 1 : 0, v[11], v[8]];
    });
    T.fc[d1] = F;
  }
  // 2) merenja ovog sata
  const od = (obs.at || '').slice(0, 10);
  if (od) {
    const O = T.ob[od] = T.ob[od] || { at: '', s: {} };
    if (obs.at > O.at) {
      O.at = obs.at;
      obs.st.forEach(s => { const t = s[5]; if (t == null && !s[6]) return; const x = O.s[s[0]] = O.s[s[0]] || [0, null, null, 0, 0]; x[0]++; if (t != null) { x[1] = x[1] == null ? t : Math.min(x[1], t); x[2] = x[2] == null ? t : Math.max(x[2], t); } if (magla(s[6])) x[3]++; if (s[7] >= 2) x[4]++; });
    }
  }
  // 3) završeni dani: poređenje [bilo i najavljeno, bilo a nije najavljeno, najavljeno a nije bilo, ni jedno ni drugo]
  Object.keys(T.ob).filter(d => d < today).sort().forEach(d => {
    const F = T.fc[d], O = T.ob[d].s, R = { d, magla: [0, 0, 0, 0], led: [0, 0, 0, 0], tn: [0, 0], tx: [0, 0] }; let n = 0;
    if (F) Object.keys(O).forEach(s => { const o = O[s], f = F[s]; if (!f || o[0] < MIN_H) return; n++;
      const put = (A, y, p) => A[y ? (p ? 0 : 1) : (p ? 2 : 3)]++; put(R.magla, o[3] > 0, f[0]); put(R.led, o[4] > 0, f[1]);
      if (o[1] != null && f[2] != null) { R.tn[0] += Math.abs(o[1] - f[2]); R.tn[1]++; } if (o[2] != null && f[3] != null) { R.tx[0] += Math.abs(o[2] - f[3]); R.tx[1]++; } });
    if (n >= 8) { R.n = n; R.tn[0] = Math.round(R.tn[0] * 10) / 10; R.tx[0] = Math.round(R.tx[0] * 10) / 10; T.days = T.days.filter(x => x.d !== d).concat(R); }
    delete T.ob[d];
  });
  Object.keys(T.fc).forEach(d => { if (d < today) delete T.fc[d]; });
  T.days = T.days.sort((a, b) => (a.d < b.d ? -1 : 1)).slice(-KEEP);
  return T;
}
// Zbir za sajt: poslednjih 30 dana
export function tacSum(T) {
  if (!T) return null; const L = T.days.slice(-30), z = k => L.reduce((a, r) => a.map((x, i) => x + r[k][i]), L.length ? L[0][k].map(() => 0) : []);
  const av = k => { const [s, n] = z(k); return n ? Math.round(s / n * 10) / 10 : null; };
  return { od: T.od, n: L.length, p: L.length ? L[0].d : null, k: L.length ? L[L.length - 1].d : null, sd: L.reduce((a, r) => a + r.n, 0), magla: z('magla'), led: z('led'), tn: av('tn'), tx: av('tx') };
}
export async function tacnost(store, res, obs, el, today) {
  let T = null; try { T = await store.get('srbija-tac', { type: 'json' }); } catch (e) { return null; } // čitanje palo: ne prepisuj sačuvano
  T = tacStep(T, res, obs, el, today); await store.setJSON('srbija-tac', T); return tacSum(T);
}
