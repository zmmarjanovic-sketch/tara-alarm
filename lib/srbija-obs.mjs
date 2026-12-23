// Stvarno stanje sada: merenja RHMZ sa glavnih meteoroloških stanica
// - sneg.php: visina snežnog pokrivača (cm), 4 termina dnevno, samo zimi
// - index.php: temperatura i opis vremena po satu (ledena kiša, rosulja, sneg…)
// Služi da se današnji sneg na tlu i poledica po opštinama približe stvarnom stanju,
// jer model ume da drži sneg kojeg nema ili da ne vidi ledenu kišu.
import { OPST } from './srbija-opst.mjs';

// [ime na sajtu RHMZ, širina, dužina, nadmorska visina m] — približne koordinate stanica
export const OBST = [
  ['Palić', 46.10, 19.77, 102], ['Sombor', 45.78, 19.08, 88], ['Novi Sad', 45.33, 19.85, 84], ['Zrenjanin', 45.36, 20.42, 80],
  ['Kikinda', 45.85, 20.47, 81], ['B. Karlovac', 45.05, 21.02, 100], ['Loznica', 44.55, 19.23, 121], ['S. Mitrovica', 44.97, 19.63, 82],
  ['Valjevo', 44.28, 19.92, 176], ['Beograd', 44.80, 20.47, 132], ['Kragujevac', 44.03, 20.93, 185], ['S. Palanka', 44.37, 20.95, 121],
  ['V. Gradište', 44.75, 21.52, 80], ['Negotin', 44.23, 22.55, 42], ['Zlatibor', 43.73, 19.72, 1028], ['Sjenica', 43.27, 20.00, 1038],
  ['Požega', 43.85, 20.03, 310], ['Kraljevo', 43.72, 20.70, 215], ['Kopaonik', 43.28, 20.80, 1711], ['Kuršumlija', 43.13, 21.27, 383],
  ['Kruševac', 43.57, 21.35, 166], ['Ćuprija', 43.93, 21.38, 123], ['Niš', 43.33, 21.90, 204], ['Leskovac', 42.98, 21.95, 230],
  ['Zaječar', 43.88, 22.28, 144], ['Dimitrovgrad', 43.02, 22.78, 450], ['Vranje', 42.55, 21.92, 432],
];
const BYN = Object.fromEntries(OBST.map(s => [s[0], s]));
const BASE = 'https://www.hidmet.gov.rs/latin/osmotreni/';
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; TaraAlarm/1.0; +https://tara-alarm.com)' };

const txt = h => h.replace(/<img[^>]*alt="([^"]*)"[^>]*>/g, ' $1 ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/g, ' ').replace(/\s+/g, ' ').trim();
const rows = html => [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/g)].map(m => [...m[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g)].map(c => txt(c[1])));

// 0 nema, 1 inje ili mraz uz maglu, 2 poledica (kiša ili rosulja na minusu), 3 ledena kiša
export function iceOf(t, w) {
  const s = (w || '').toLowerCase();
  if (/ledena|poledic/.test(s)) return 3;
  if (t != null && t <= 0 && /rosulja|kiša|kisa|susnežica|susnezica/.test(s)) return 2;
  if (t != null && t <= -1 && /magla|sumaglica|inje/.test(s)) return 1;
  return 0;
}
export function parseNow(html) {
  const out = {};
  for (const c of rows(html)) {
    if (c.length >= 9 && BYN[c[0]]) { const t = parseFloat(c[1]); out[c[0]] = { t: isNaN(t) ? null : t, w: c[c.length - 1] }; }
  }
  return out;
}
export function parseSnow(html) {
  const hd = [...html.matchAll(/Sneg \(cm\)<br \/>(\d\d):00 UTC<br \/>(\d\d)\.(\d\d)\.(\d{4})/g)].map(m => Date.UTC(+m[4], +m[3] - 1, +m[2], +m[1]));
  if (!hd.length) return null;
  const out = {};
  for (const c of rows(html)) {
    if (c.length !== hd.length + 1 || !BYN[c[0]]) continue;
    let best = null, bt = -1;
    c.slice(1).forEach((v, j) => { const n = parseInt(v, 10); if (!isNaN(n) && hd[j] > bt) { best = n; bt = hd[j]; } });
    out[c[0]] = { cm: best == null ? 0 : best, at: bt > 0 ? new Date(bt).toISOString() : null };
  }
  return out;
}
export async function fetchObs(fetchFn) {
  const get = async u => { const r = await fetchFn(BASE + u, { headers: UA, signal: AbortSignal.timeout(15000) }); if (!r.ok) throw new Error(u + ' ' + r.status); return r.text(); };
  const [a, b] = await Promise.all([get('index.php'), get('sneg.php').catch(() => '')]);
  const now = parseNow(a), sn = b ? parseSnow(b) : null;
  const m = (txt(a).match(/(\d\d)\.(\d\d)\.(\d{4})\.?\s*vreme:\s*(\d\d):(\d\d)/) || []);
  const st = OBST.map(([n, la, lo, el]) => { const o = now[n] || {}, s = sn && sn[n]; return [n, la, lo, el, s ? s.cm : null, o.t ?? null, o.w || '', iceOf(o.t, o.w)]; })
    .filter(x => x[4] != null || x[5] != null);
  if (st.length < 10) throw new Error('RHMZ osmotreni: premalo stanica (' + st.length + ')');
  return { at: m[0] ? m[3] + '-' + m[2] + '-' + m[1] + 'T' + m[4] + ':' + m[5] : null, sneg: !!sn, st };
}

const km = (a, b, c, d) => { const x = (d - b) * Math.cos((a + c) / 2 * Math.PI / 180) * 111.32, y = (c - a) * 110.57; return Math.hypot(x, y); };
// Danas (k=0): sneg na tlu i poledica po opštinama prema merenjima. el = nadmorska visina tačke opštine (m).
// Na mesto 26 upisuje oznaku izvora: 1 sneg prema RHMZ, 2 poledica prema RHMZ, 4 magla prema RHMZ (zbir).
export function applyObs(res, obs, el) {
  if (!res || !obs || !obs.st || !res.d) return res;
  res.d.forEach((Z, i) => {
    const v = Z[0]; if (!v) return; const o = OPST[i], e = el && el[i] != null ? el[i] : null; let src = 0;
    const near = obs.st.map(s => ({ s, d: km(o[2], o[3], s[1], s[2]) })).sort((a, b) => a.d - b.d);
    // sneg: stanice do 50 km i sličnih visina (±350 m)
    if (obs.sneg) {
      const C = near.filter(x => x.d <= 50 && x.s[4] != null && (e == null || Math.abs(x.s[3] - e) <= 350));
      if (C.length) { let w = 0, s = 0; C.forEach(x => { const k = 1 / Math.max(25, x.d * x.d); w += k; s += x.s[4] * k; }); v[25] = Math.round(s / w); src |= 1; }
    }
    // poledica: najbliža stanica do 40 km koja je javlja
    const I = near.find(x => x.d <= 40 && x.s[7] >= 2);
    if (I) { v[23] = Math.max(v[23] || 0, I.s[7]); src |= 2; }
    const SN = v[22], snl = SN == null ? 1 : SN >= 50 ? 5 : SN >= 30 ? 4 : SN >= 15 ? 3 : SN >= 5 ? 2 : 1;
    v[24] = Math.max(snl, v[23] ? v[23] + 1 : 1);
    // magla: najbliža stanica do 25 km i slične visine (±200 m) javlja maglu (sumaglica se ne računa)
    const G = near.find(x => x.d <= 25 && (e == null || Math.abs(x.s[3] - e) <= 200));
    if (G && /magla/i.test(G.s[6]) && v[29] != null) { v[29] = Math.max(v[29], 2); src |= 4; }
    v[26] = src;
  });
  res.obs = obs;
  return res;
}
