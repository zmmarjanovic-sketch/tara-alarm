// Mapa Srbije: prognoza za 183 grada i opštine (sa Kosovom i Metohijom) (središte opštine), zemljotresi u regionu.
// Osvežava se svakog sata (deo zakazane funkcije refresh), čuva se u Netlify Blobs pod ključem 'srbija'.
//
// Open-Meteo besplatno: najviše 600 poziva u minuti, 5.000 na sat i 10.000 dnevno, a jedna tačka sa više od
// 10 promenljivih ili više od 2 nedelje podataka računa se kao više poziva. Zato se ne vuče sve svakog sata:
// - svakog sata: prognoza od juče do 7 dana unapred, zajedno sa snegom na tlu i vidljivošću (oko 240 poziva)
// - istorija 60 dana za FWI (suvoća šume): jednom dnevno, u 4 dela, najviše jedan deo po satu (oko 220 poziva)
// - kvalitet vazduha (drugi Open-Meteo servis, CAMS se menja retko): na 3 sata
// Ako istorija nedostaje ili je starija od 2 dana, jednom se povuče sve odjednom, kao ranije.
import { srCalc, srSnowDepth, srFog } from './srbija-calc.mjs';
import { fetchReke } from './srbija-reke.mjs';

import { OPST } from './srbija-opst.mjs';
export { OPST };
const LAT = OPST.map(o => o[2]).join(','), LON = OPST.map(o => o[3]).join(',');
const DV = ['temperature_2m_max', 'relative_humidity_2m_min', 'precipitation_sum', 'wind_speed_10m_max', 'wind_gusts_10m_max', 'temperature_2m_min', 'uv_index_max', 'wind_direction_10m_dominant', 'snowfall_sum', 'weather_code', 'rain_sum'];
const PAST = 60;
const wUrl = (lat, lon, q) => 'https://api.open-meteo.com/v1/forecast?latitude=' + lat + '&longitude=' + lon + '&daily=' + DV.join(',') + '&timezone=Europe%2FBelgrade' + q;
const W_URL = wUrl(LAT, LON, '&past_days=' + PAST + '&forecast_days=7');
// svakog sata: dnevne promenljive od juče + sneg na tlu i vidljivost po satu, u jednom zahtevu
const F_URL = wUrl(LAT, LON, '&hourly=snow_depth,visibility&past_days=1&forecast_days=7');
const AQ_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + LAT + '&longitude=' + LON +
  '&hourly=pm2_5,pm10,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,ragweed_pollen&past_days=1&forecast_days=5&domains=cams_europe&timezone=Europe%2FBelgrade';
// istorija u 4 dela po redu opština
const NCH = 4, CHS = Math.ceil(OPST.length / NCH);
const chunk = c => OPST.slice(c * CHS, (c + 1) * CHS);
const H_URL = c => wUrl(chunk(c).map(o => o[2]).join(','), chunk(c).map(o => o[3]).join(','), '&past_days=' + PAST + '&forecast_days=1');
export const SR_MAX_AGE_MIN = 55;        // zakazano osvežavanje: svakog sata
export const SR_VISIT_MAX_AGE_MIN = 150; // posetilac pokreće osvežavanje samo ako zakazano nije radilo
const HIST_REFRESH_H = 20, HIST_MAX_H = 48, AQ_MAX_MIN = 175, AQ_KEEP_H = 12;

async function getJSON(fetchFn, url, ms = 25000) {
  const r = await fetchFn(url, { signal: AbortSignal.timeout(ms) });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' za ' + url.split('?')[0]);
  return r.json();
}
const belgradeDay = d => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Belgrade' }).format(d);
const belgrade = d => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Belgrade', dateStyle: 'short', timeStyle: 'short' }).format(d).replace(' ', 'T');
const r1 = v => (v == null ? null : Math.round(v * 10) / 10);

export async function fetchSrQuakes(fetchFn, now = new Date()) {
  const st = new Date(now.getTime() - 30 * 864e5).toISOString().slice(0, 19);
  const r = await fetchFn('https://www.seismicportal.eu/fdsnws/event/1/query?minlat=41.7&maxlat=46.6&minlon=18.3&maxlon=23.4&minmag=2&format=json&limit=500&start=' + st, { signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const j = r.status === 204 ? {} : await r.json();
  return { src: 'EMSC', ev: (j.features || []).map(f => { const p = f.properties; return [Date.parse(p.time), Math.round(p.lat * 1000) / 1000, Math.round(p.lon * 1000) / 1000, Math.round(+p.depth || 10), +p.mag, p.unid || '']; }) };
}

const SD_URL = 'https://api.open-meteo.com/v1/forecast?latitude=' + LAT + '&longitude=' + LON + '&hourly=snow_depth,visibility&forecast_days=7&timezone=Europe%2FBelgrade';

const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dayDiff = (a, b) => Math.round((Date.parse(b + 'T12:00:00Z') - Date.parse(a + 'T12:00:00Z')) / 864e5);
const ageH = (x, now) => (x && x.ts ? (now - Date.parse(x.ts)) / 36e5 : Infinity);
const arr = j => (Array.isArray(j) ? j : [j]);
const histOf = (L, now) => ({ ts: now.toISOString(), t: L[0].daily.time[0], z: L.map(x => DV.map(k => x.daily[k])) });

// Spaja istoriju (iz Blobs) i svežu prognozu u isti oblik kao ranije: PAST dana unazad + 7 dana
function mergeW(F, hist) {
  const f0 = F[0].daily.time[0], nf = F[0].daily.time.length, start = addDays(f0, 1 - PAST), lead = PAST - 1;
  const z = F.map((x, i) => {
    const c = Math.floor(i / CHS), h = hist.ch[c], hz = h.z[i - c * CHS], off = dayDiff(h.t, start);
    return DV.map((k, vi) => Array.from({ length: lead + nf }, (_, d) => (d >= lead ? x.daily[k][d - lead] : (hz[vi][d + off] ?? null))));
  });
  return { t: start, n: lead + nf, z };
}

async function getW(fetchFn, store, now) {
  let hist = null;
  try { hist = await store.get('srbija-hist', { type: 'json' }); } catch (e) {}
  const ok = hist && hist.v === 1 && hist.ch && hist.ch.length === NCH && hist.ch.every(h => h && ageH(h, now) < HIST_MAX_H);
  if (!ok) {
    // prvi put ili istorija zastarela: sve odjednom (kao ranije), pa se istorija zapamti
    const [w, sd] = await Promise.all([
      getJSON(fetchFn, W_URL),
      getJSON(fetchFn, SD_URL).catch(e => { console.error('Srbija sneg na tlu:', e.message); return null; }),
    ]);
    const a = arr(w);
    if (a.length !== OPST.length) throw new Error('Open-Meteo vratio ' + a.length + ' tačaka');
    hist = { v: 1, ch: Array.from({ length: NCH }, (_, c) => histOf(a.slice(c * CHS, (c + 1) * CHS), now)) };
    await store.setJSON('srbija-hist', hist).catch(e => console.error('Srbija istorija:', e.message));
    return { W: { t: a[0].daily.time[0], n: a[0].daily.time.length, z: a.map(x => DV.map(k => x.daily[k])) }, sd, el: a.map(x => x.elevation), mode: 'sve' };
  }
  // najstariji deo istorije se obnavlja ako je stariji od HIST_REFRESH_H (najviše jedan deo po satu)
  let oc = 0; hist.ch.forEach((h, c) => { if (ageH(h, now) > ageH(hist.ch[oc], now)) oc = c; });
  const due = ageH(hist.ch[oc], now) > HIST_REFRESH_H;
  const [f, hc] = await Promise.all([
    getJSON(fetchFn, F_URL),
    due ? getJSON(fetchFn, H_URL(oc)).catch(e => { console.error('Srbija istorija ' + (oc + 1) + '/' + NCH + ':', e.message); return null; }) : null,
  ]);
  const F = arr(f);
  if (F.length !== OPST.length) throw new Error('Open-Meteo vratio ' + F.length + ' tačaka');
  let mode = 'sat';
  if (hc) {
    const L = arr(hc);
    if (L.length === chunk(oc).length) { hist.ch[oc] = histOf(L, now); mode = 'sat+istorija ' + (oc + 1) + '/' + NCH; await store.setJSON('srbija-hist', hist).catch(e => console.error('Srbija istorija:', e.message)); }
  }
  return { W: mergeW(F, hist), sd: F, el: F.map(x => x.elevation), mode };
}

async function getAQ(fetchFn, store, now) {
  let c = null;
  try { c = await store.get('srbija-aq', { type: 'json' }); } catch (e) {}
  // posle ponoći uvek novo, da peti dan ne ostane bez podataka
  if (c && c.AQ && ageH(c, now) * 60 < AQ_MAX_MIN && belgradeDay(new Date(c.ts)) === belgradeDay(now)) return c.AQ;
  try {
    const L = arr(await getJSON(fetchFn, AQ_URL));
    if (L.length !== OPST.length) throw new Error('vraćeno ' + L.length + ' tačaka');
    const AQ = { t0: L[0].hourly.time[0], z: L.map(x => [x.hourly.pm2_5.map(r1), x.hourly.pm10.map(r1), ...['alder_pollen', 'birch_pollen', 'grass_pollen', 'mugwort_pollen', 'ragweed_pollen'].map(k => (x.hourly[k] || []).map(r1))]) };
    await store.setJSON('srbija-aq', { ts: now.toISOString(), AQ }).catch(e => console.error('Srbija vazduh keš:', e.message));
    return AQ;
  } catch (e) {
    console.error('Srbija vazduh:', e.message);
    return c && c.AQ && ageH(c, now) < AQ_KEEP_H ? c.AQ : null;
  }
}

import { fetchObs, applyObs } from './srbija-obs.mjs';
import { fetchIzvori } from './srbija-izvori.mjs';
import { odroniIst } from './odroni-istorija.mjs';
import { tacnost } from './srbija-tacnost.mjs';
export async function fetchSrbija(fetchFn, now = new Date(), prev = null, store) {
  const [w, AQ, eq, obs, izv] = await Promise.all([
    getW(fetchFn, store, now),
    getAQ(fetchFn, store, now),
    fetchSrQuakes(fetchFn, now).catch(e => { console.error('Srbija zemljotresi:', e.message); return null; }),
    fetchObs(fetchFn).catch(e => { console.error('Srbija RHMZ merenja:', e.message); return null; }),
    fetchIzvori(fetchFn, now, prev),
  ]);
  const reke = await fetchReke(fetchFn, prev && prev.reke).catch(e => { console.error('Srbija reke:', e.message); return null; });
  const today = belgradeDay(now), res = applyObs(srFog(srSnowDepth(srCalc(w.W, AQ, today), w.sd), w.sd), obs, w.el);
  const tac = await tacnost(store, res, obs, w.el, today).catch(e => { console.error('Srbija tačnost:', e.message); return null; });
  const odist = await odroniIst(store, izv.putevi).catch(e => { console.error('Istorija odrona:', e.message); return null; });
  return { v: 12, at: belgrade(now), ts: now.toISOString(), ...res, air: !!AQ, eq, reke, ...izv, tac: tac || (prev && prev.tac) || null, odist: odist || (prev && prev.odist) || null, mode: w.mode };
}

export async function refreshSrbija({ fetchFn, store, now = new Date(), force = false, maxAgeMin = SR_MAX_AGE_MIN }) {
  let cur = null;
  try { cur = await store.get('srbija', { type: 'json' }); } catch (e) {}
  if (!force && cur && cur.v === 12 && cur.ts && now - Date.parse(cur.ts) < maxAgeMin * 60000) return cur;
  const data = await fetchSrbija(fetchFn, now, cur, store);
  await store.setJSON('srbija', data);
  return data;
}
