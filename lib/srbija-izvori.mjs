// Dodatni zvanični izvori za Srbiju (svaki može da padne, a da ostatak sajta radi):
// - upozorenja RHMZ preko Meteoalarma (na srpskom, po 11 regiona)
// - izveštaj zimske službe Puteva Srbije (odroni, magla, zabrane za kamione)
// - vatra koju su videli sateliti u poslednja 24 h (NASA FIRMS, VIIRS, otvoreni CSV bez ključa)
import { putGeo } from './putevi-geo.mjs';
import { parseGranice } from './granice.mjs';
const UA = { 'User-Agent': 'Mozilla/5.0 (compatible; TaraAlarm/1.0; +https://tara-alarm.com)' };
const get = async (f, u, ms = 20000) => { const r = await f(u, { headers: UA, signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error('HTTP ' + r.status + ' za ' + u.split('?')[0]); return r; };
const loc = d => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Belgrade', dateStyle: 'short', timeStyle: 'short' }).format(d).replace(' ', 'T');

// ---------- upozorenja RHMZ ----------
export const REG = { 1: 'Banat', 2: 'Bačka', 3: 'Beograd', 4: 'Istočna Srbija', 5: 'Jugoistočna Srbija', 6: 'Jugozapadna Srbija', 7: 'Kosovo i Metohija', 8: 'Pomoravlje', 9: 'Srem', 10: 'Šumadija', 11: 'Zapadna Srbija' };
// region RHMZ (EMMA_ID RS001–RS011) za svaku opštinu, istim redom kao OPST; dobijeno iz zvaničnih granica regiona
export const OREG = [2,2,9,1,1,1,2,11,11,5,5,10,5,6,5,4,8,8,8,10,6,11,6,3,4,4,4,4,5,4,4,4,4,4,8,4,8,8,8,4,4,8,8,8,6,6,6,2,2,2,2,1,5,5,11,9,9,9,9,9,2,9,1,1,1,1,1,1,1,1,2,1,1,1,1,2,2,2,2,2,2,9,2,9,2,2,2,2,11,11,11,11,5,5,5,5,5,5,5,5,5,5,5,5,5,5,5,8,10,8,5,6,5,5,5,4,5,8,4,4,10,10,8,10,8,10,10,10,10,6,6,11,10,11,11,11,6,11,6,11,11,6,11,8,8,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7,7];
const par = (i, n) => ((i.parameter || []).find(p => p.valueName === n) || {}).value || '';
export function parseUpoz(j, now = new Date()) {
  const m = new Map(), txt = [];
  const ti = s => { s = (s || '').replace(/\s+/g, ' ').trim().slice(0, 420); if (!s || /^nema posebn/i.test(s)) return -1; let k = txt.indexOf(s); if (k < 0) k = txt.push(s) - 1; return k; };
  for (const w of (j && j.warnings) || []) {
    const a = w.alert; if (!a || a.status !== 'Actual') continue;
    const i = (a.info || []).find(x => x.language === 'sr-Latn') || (a.info || [])[0]; if (!i) continue;
    const l = a.msgType === 'Cancel' ? 1 : parseInt(par(i, 'awareness_level'), 10) || 0, t = parseInt(par(i, 'awareness_type'), 10) || 0;
    if (!l || !t || !i.expires || Date.parse(i.expires) <= now) continue;
    for (const ar of i.area || []) for (const g of ar.geocode || []) {
      const r = /^RS0*(\d+)$/.exec(g.value || ''); if (!r || !REG[+r[1]]) continue;
      const on = i.onset || i.effective, k = r[1] + '|' + t + '|' + String(on).slice(0, 10), old = m.get(k), sent = Date.parse(a.sent);
      // novije upozorenje menja starije za isti region, pojavu i dan (i kad ga spušta na zeleno)
      if (old && (old.sent > sent || (old.sent === sent && old.l >= l))) continue;
      m.set(k, { sent, l, r: +r[1], t, on, ex: i.expires, d: i.description, n: i.instruction });
    }
  }
  const a = [...m.values()].filter(x => x.l >= 2).sort((x, y) => y.l - x.l || Date.parse(x.on) - Date.parse(y.on) || x.r - y.r)
    .map(x => [x.r, x.t, x.l, loc(new Date(x.on)), loc(new Date(x.ex)), ti(x.d), ti(x.n)]);
  return { at: loc(now), a, txt };
}
export async function fetchUpoz(f, now = new Date()) {
  const j = await (await get(f, 'https://feeds.meteoalarm.org/api/v1/warnings/feeds-serbia')).json();
  if (!j || !Array.isArray(j.warnings)) throw new Error('Meteoalarm: nepoznat oblik');
  return parseUpoz(j, now);
}

// ---------- Putevi Srbije ----------
const C2L = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', ђ: 'đ', е: 'e', ж: 'ž', з: 'z', и: 'i', ј: 'j', к: 'k', л: 'l', љ: 'lj', м: 'm', н: 'n', њ: 'nj', о: 'o', п: 'p', р: 'r', с: 's', т: 't', ћ: 'ć', у: 'u', ф: 'f', х: 'h', ц: 'c', ч: 'č', џ: 'dž', ш: 'š' };
export const lat = s => s.replace(/[Ѐ-ӿ]/g, (c, i) => {
  const lo = c.toLowerCase(), v = C2L[lo]; if (v == null) return c; if (c === lo) return v;
  const nx = s[i + 1] || '', pv = s[i - 1] || '', up = x => /[Ѐ-ӿ]/.test(x) && x !== x.toLowerCase();
  return v.length > 1 && (up(nx) || (up(pv) && !/[Ѐ-ӿ]/.test(nx))) ? v.toUpperCase() : v[0].toUpperCase() + v.slice(1);
});
const strip = h => h.replace(/<(br|\/p|\/div|\/tr|\/li|\/center|\/strong)[^>]*>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&[a-z]+;/g, ' ');
export function parsePutevi(html) {
  const L = lat(strip(html)).split('\n').map(x => x.replace(/\s+/g, ' ').trim()).filter(Boolean), all = L.join('\n');
  const m = /na dan (\d\d)\.(\d\d)\.(\d{4})\.?\s*g?\.? u (\d\d?):(\d\d)/i.exec(all);
  if (!m) throw new Error('Putevi Srbije: nema vremena izveštaja');
  const out = { at: m[3] + '-' + m[2] + '-' + m[1] + 'T' + m[4].padStart(2, '0') + ':' + m[5], sneg: [], odron: [], magla: [], kamion: [], nap: [], sum: [] };
  // „Napomena za Požegu“ je ponekad u svom redu, a tekst u sledećem
  for (let i = 0; i < L.length - 1; i++) if (/^napomena za .{2,30}$/i.test(L[i]) && !/: ./.test(L[i])) { L[i] = L[i].replace(/:?$/, ':') + ' ' + L[i + 1].replace(/^:\s*/, ''); L.splice(i + 1, 1); }
  let cur = null;
  for (const x of L) {
    if (/^zabrane? za šlepere/i.test(x)) { cur = 'kamion'; continue; }
    if (/^odrona ima/i.test(x)) { cur = 'odron'; continue; }
    if (/^magle ima/i.test(x)) { cur = 'magla'; continue; }
    if (/sneg\w* ima na sledećim|na kojima ima snega/i.test(x)) { cur = 'sneg'; continue; }
    // „II A-197   Kumanica - Preko Brdo - Duga Poljana“
    const r = /^((?:I{1,2}\s?[AB]|OP)\s?-\s?\d+)\s+(.{3,160})$/.exec(x);
    if (r) { if (cur) out[cur].push([r[1].replace(/\s?-\s?/, '-').replace(/^(I+)\s?([AB])/, '$1$2'), r[2].trim()]); continue; }
    if (/^napomena za/i.test(x)) { out.nap.push(x.replace(/\b(I{1,2}|I I) ([AB]) (\d+)/g, (_, r, b, n) => r.replace(' ', '') + b + '-' + n).replace(/\( /g, '(').replace(/ \)/g, ')').slice(0, 700)); cur = null; continue; }
    if (/priorite?ta održavanja/i.test(x)) { out.sum.push(x.replace(/\s*Preporučuje se oprezna vožnja!?/i, '').slice(0, 400)); cur = null; continue; }
    if (x.length > 60 || /^(poledica|magla)$/i.test(x)) cur = null;
  }
  return out;
}
export async function fetchPutevi(f) {
  const p = parsePutevi(await (await get(f, 'https://www.putevi-srbije.rs/zimska-sluzba/izvestaj/izvestaj_cir.html', 15000)).text());
  try { p.geo = putGeo(p); } catch (e) { console.error('Putevi na mapi:', e.message); }
  return p;
}

// ---------- granice (AMSS) ----------
export async function fetchGranice(f, now = new Date()) {
  return { at: loc(now), g: parseGranice(await (await get(f, 'https://www.amss.org.rs/na-putu/stanje-na-putu/strana/mapa', 15000)).text()) };
}

// ---------- vatra sa satelita ----------
const FU = ['noaa-20-viirs-c2/csv/J1_VIIRS_C2', 'noaa-21-viirs-c2/csv/J2_VIIRS_C2', 'suomi-npp-viirs-c2/csv/SUOMI_VIIRS_C2'].map(x => 'https://firms.modaps.eosdis.nasa.gov/data/active_fire/' + x + '_Europe_24h.csv');
// stalni izvori toplote koje satelit vidi svake noći, a nisu požari: [ime, širina, dužina, krug km]
export const IND = [
  ['železara Smederevo', 44.600, 20.970, 3], ['topionica Bor', 44.080, 22.100, 3], ['cementara Kosjerić', 44.012, 19.886, 2],
  ['termoelektrane Kostolac', 44.725, 21.190, 5], ['TENT A Obrenovac', 44.671, 20.157, 3], ['TENT B Ušće', 44.655, 20.003, 3], ['TE Kolubara', 44.481, 20.293, 3],
  ['rafinerija Pančevo', 44.830, 20.690, 3], ['cementara Beočin', 45.205, 19.715, 2], ['cementara Popovac', 43.905, 21.510, 2],
  ['termoelektrane Obilić', 42.690, 21.070, 4], ['Feronikl Glogovac', 42.625, 20.890, 3],
];
const km = (a, b, c, d) => Math.hypot((d - b) * Math.cos((a + c) / 2 * Math.PI / 180) * 111.32, (c - a) * 110.57);
export function parseFirms(csvs) {
  const P = [];
  for (const c of csvs) {
    const L = c.trim().split('\n'), h = L[0].split(',').map(x => x.trim()), ix = n => h.indexOf(n);
    if (ix('latitude') < 0 || ix('acq_time') < 0) continue;
    for (const x of L.slice(1)) {
      const v = x.split(','), la = +v[ix('latitude')], lo = +v[ix('longitude')];
      if (!(la > 41.8 && la < 46.25 && lo > 18.8 && lo < 23.05) || v[ix('confidence')] === 'low') continue;
      const hm = v[ix('acq_time')].padStart(4, '0');
      P.push({ la, lo, t: Date.parse(v[ix('acq_date')] + 'T' + hm.slice(0, 2) + ':' + hm.slice(2) + ':00Z'), f: +v[ix('frp')] || 0 });
    }
  }
  // tačke bliže od 1,5 km su isto mesto (piksel satelita je oko 375 m)
  const G = [];
  P.sort((a, b) => b.f - a.f).forEach(p => { const g = G.find(q => km(q.la, q.lo, p.la, p.lo) < 1.5); if (g) { g.n++; g.t = Math.max(g.t, p.t); } else G.push({ ...p, n: 1 }); });
  const ind = [], ev = [];
  G.forEach(g => { const k = IND.find(i => km(i[1], i[2], g.la, g.lo) <= i[3]); if (k) { if (!ind.includes(k[0])) ind.push(k[0]); } else ev.push([Math.round(g.la * 1e4) / 1e4, Math.round(g.lo * 1e4) / 1e4, g.t, Math.round(g.f * 10) / 10, g.n]); });
  return { ev: ev.sort((a, b) => b[2] - a[2]).slice(0, 250), ind };
}
export async function fetchPozari(f, now = new Date()) {
  const R = await Promise.allSettled(FU.map(async u => (await get(f, u)).text())), ok = R.filter(r => r.status === 'fulfilled').map(r => r.value);
  if (!ok.length) throw new Error('NASA FIRMS: ' + (R[0].reason && R[0].reason.message));
  return { at: loc(now), sat: ok.length, ...parseFirms(ok) };
}

// Sve zajedno; ako neki izvor padne, uzima se prethodni dok nije prestar
export async function fetchIzvori(f, now = new Date(), prev = null) {
  const keep = (k, h) => { const p = prev && prev[k]; return p && p.ts && now - Date.parse(p.ts) < h * 36e5 ? p : null; };
  const one = (k, fn, h) => fn().then(x => ({ ...x, ts: now.toISOString() })).catch(e => { console.error('Srbija ' + k + ':', e.message); return keep(k, h); });
  const [upoz, putevi, pozari, granice] = await Promise.all([one('upoz', () => fetchUpoz(f, now), 6), one('putevi', () => fetchPutevi(f), 12), one('pozari', () => fetchPozari(f, now), 6), one('granice', () => fetchGranice(f, now), 4)]);
  // sačuvana upozorenja koja su u međuvremenu istekla se izbacuju
  if (upoz) { const n = loc(now); upoz.a = upoz.a.filter(x => x[4] > n); }
  return { upoz, putevi, pozari, granice };
}

// Deo za stranicu Tara i Bajina Bašta: region Zapadna Srbija, vatra do 60 km, putevi u okolini
const TP = /bajina|bajine|kosjerić|kaona|bačevci|užic|čajetin|kremna|mokra gora|zlatibor|ljubovij|rogačic|debelo brdo|perućac|kaluđersk|jelova gora/i;
export function taraIzv(s) {
  if (!s || !s.ts) return null; const u = s.upoz, p = s.putevi, f = s.pozari;
  return { at: s.at, upoz: u && { ...u, a: u.a.filter(x => x[0] === 11) },
    pozari: f && { at: f.at, ev: f.ev.map(e => [...e, Math.round(km(43.93, 19.5, e[0], e[1]))]).filter(e => e[5] <= 60) },
    putevi: p && { at: p.at, r: ['sneg', 'odron', 'magla', 'kamion'].flatMap(k => p[k].filter(x => TP.test(x[1])).map(x => [k, ...x])), nap: p.nap.filter(x => TP.test(x)) } };
}
