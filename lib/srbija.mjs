// Mapa Srbije: prognoza za 183 grada i opštine (sa Kosovom i Metohijom) (središte opštine), zemljotresi u regionu.
// Osvežava se na 3 sata (deo zakazane funkcije refresh), čuva se u Netlify Blobs pod ključem 'srbija'.
import { srCalc, srSnowDepth } from './srbija-calc.mjs';
import { fetchReke } from './srbija-reke.mjs';

import { OPST } from './srbija-opst.mjs';
export { OPST };
const LAT = OPST.map(o => o[2]).join(','), LON = OPST.map(o => o[3]).join(',');
const W_URL = 'https://api.open-meteo.com/v1/forecast?latitude=' + LAT + '&longitude=' + LON +
  '&daily=temperature_2m_max,relative_humidity_2m_min,precipitation_sum,wind_speed_10m_max,wind_gusts_10m_max,temperature_2m_min,uv_index_max,wind_direction_10m_dominant,snowfall_sum,weather_code,rain_sum&timezone=Europe%2FBelgrade&past_days=60&forecast_days=7';
const AQ_URL = 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + LAT + '&longitude=' + LON +
  '&hourly=pm2_5,pm10,alder_pollen,birch_pollen,grass_pollen,mugwort_pollen,ragweed_pollen&past_days=1&forecast_days=5&domains=cams_europe&timezone=Europe%2FBelgrade';
export const SR_MAX_AGE_MIN = 175;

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

const SD_URL = 'https://api.open-meteo.com/v1/forecast?latitude=' + OPST.map(o => o[2]).join(',') + '&longitude=' + OPST.map(o => o[3]).join(',') + '&hourly=snow_depth&forecast_days=7&timezone=Europe%2FBelgrade';

import { fetchObs, applyObs } from './srbija-obs.mjs';
export async function fetchSrbija(fetchFn, now = new Date(), prev = null) {
  const [w, aq, eq, sd] = await Promise.all([
    getJSON(fetchFn, W_URL),
    getJSON(fetchFn, AQ_URL).catch(e => { console.error('Srbija vazduh:', e.message); return null; }),
    fetchSrQuakes(fetchFn, now).catch(e => { console.error('Srbija zemljotresi:', e.message); return null; }),
    getJSON(fetchFn, SD_URL).catch(e => { console.error('Srbija sneg na tlu:', e.message); return null; }),
  ]);
  const obs = await fetchObs(fetchFn).catch(e => { console.error('Srbija RHMZ merenja:', e.message); return null; });
  const reke = await fetchReke(fetchFn, prev && prev.reke).catch(e => { console.error('Srbija reke:', e.message); return null; });
  const a = Array.isArray(w) ? w : [w];
  if (a.length !== OPST.length) throw new Error('Open-Meteo vratio ' + a.length + ' tačaka');
  const W = { t: a[0].daily.time[0], n: a[0].daily.time.length, z: a.map(x => ['temperature_2m_max', 'relative_humidity_2m_min', 'precipitation_sum', 'wind_speed_10m_max', 'wind_gusts_10m_max', 'temperature_2m_min', 'uv_index_max', 'wind_direction_10m_dominant', 'snowfall_sum', 'weather_code', 'rain_sum'].map(k => x.daily[k])) };
  let AQ = null;
  if (aq) { const L = Array.isArray(aq) ? aq : [aq]; if (L.length === OPST.length) AQ = { t0: L[0].hourly.time[0], z: L.map(x => [x.hourly.pm2_5.map(r1), x.hourly.pm10.map(r1), ...['alder_pollen', 'birch_pollen', 'grass_pollen', 'mugwort_pollen', 'ragweed_pollen'].map(k => (x.hourly[k] || []).map(r1))]) }; }
  const res = applyObs(srSnowDepth(srCalc(W, AQ, belgradeDay(now)), sd), obs, a.map(x => x.elevation));
  return { v: 9, at: belgrade(now), ts: now.toISOString(), ...res, air: !!AQ, eq, reke };
}

export async function refreshSrbija({ fetchFn, store, now = new Date(), force = false }) {
  let cur = null;
  try { cur = await store.get('srbija', { type: 'json' }); } catch (e) {}
  if (!force && cur && cur.v === 9 && cur.ts && now - Date.parse(cur.ts) < SR_MAX_AGE_MIN * 60000) return cur;
  const data = await fetchSrbija(fetchFn, now, cur);
  await store.setJSON('srbija', data);
  return data;
}
