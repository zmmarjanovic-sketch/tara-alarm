// Tara Alarm — zajednička logika za serverske funkcije.
// Bez zavisnosti: prima fetch i skladište spolja, pa može da se testira lokalno.

export const ZONES = [
  { id: 'bb',  n: 'Bajina Bašta',    ll: [43.9714, 19.5667] },
  { id: 'per', n: 'Perućac',         ll: [43.9600, 19.4300] },
  { id: 'mit', n: 'Mitrovac',        ll: [43.9222, 19.4243] },
  { id: 'kb',  n: 'Kaluđerske Bare', ll: [43.8915, 19.5583] },
  { id: 'zao', n: 'Zaovine',         ll: [43.8700, 19.3900] },
  { id: 'pk',  n: 'Predov krst',     ll: [43.9416, 19.3097] },
  { id: 'rac', n: 'Rača',            ll: [43.9312, 19.5411] },
  { id: 'bac', n: 'Bačevci',         ll: [44.0913, 19.5120] },
  { id: 'pil', n: 'Pilica',          ll: [43.9396, 19.6376] },
];
export const DRINA_ZONES = ['bb', 'per', 'rac', 'bac'];
export const DRINA_T = [650, 950, 1300, 1650];   // GloFAS kod Bajine Bašte, kalibrisano na talase 1999–2026
export const UP_T = [800, 1000];                 // Drina uzvodno od Perućca: najava većeg ispuštanja
const LV = ['', 'Niska', 'Umerena', 'Visoka', 'Vrlo visoka', 'Izuzetna'];
// Kanadski FWI (Van Wagner 1987), isti kao na sajtu
const EL=[6.5,7.5,9,12.8,13.9,13.9,12.4,10.9,9.4,8,7,6],FLD=[-1.6,-1.6,-1.6,0.9,3.8,5.8,6.4,5,2.4,0.4,-1.6,-1.6];
function fwiStep(T,H,W,P,mon,s){
  H=Math.min(100,Math.max(0,H));W=Math.max(0,W);P=Math.max(0,P);
  let mo=147.2*(101-s.ffmc)/(59.5+s.ffmc);
  if(P>0.5){const rf=P-0.5;let mr=mo+42.5*rf*Math.exp(-100/(251-mo))*(1-Math.exp(-6.93/rf));if(mo>150)mr+=0.0015*(mo-150)**2*Math.sqrt(rf);mo=Math.min(mr,250)}
  const ed=0.942*H**0.679+11*Math.exp((H-100)/10)+0.18*(21.1-T)*(1-Math.exp(-0.115*H));let m;
  if(mo>ed){const ko=0.424*(1-(H/100)**1.7)+0.0694*Math.sqrt(W)*(1-(H/100)**8);m=ed+(mo-ed)*10**(-ko*0.581*Math.exp(0.0365*T))}
  else{const ew=0.618*H**0.753+10*Math.exp((H-100)/10)+0.18*(21.1-T)*(1-Math.exp(-0.115*H));
    if(mo<ew){const k1=0.424*(1-((100-H)/100)**1.7)+0.0694*Math.sqrt(W)*(1-((100-H)/100)**8);m=ew-(ew-mo)*10**(-k1*0.581*Math.exp(0.0365*T))}else m=mo}
  const ffmc=Math.max(0,Math.min(101,59.5*(250-m)/(147.2+m)));
  const rk=1.894*(Math.max(T,-1.1)+1.1)*(100-H)*EL[mon]*1e-4;let pr=s.dmc;
  if(P>1.5){const re=0.92*P-1.27,mo2=20+Math.exp(5.6348-s.dmc/43.43),b=s.dmc<=33?100/(0.5+0.3*s.dmc):s.dmc<=65?14-1.3*Math.log(s.dmc):6.2*Math.log(s.dmc)-17.2;pr=Math.max(0,244.72-43.43*Math.log(mo2+1000*re/(48.77+b*re)-20))}
  const dmc=Math.max(0,pr+rk);
  const pe=Math.max(0,(0.36*(Math.max(T,-2.8)+2.8)+FLD[mon])/2);let dr=s.dc;
  if(P>2.8){const Qr=800*Math.exp(-s.dc/400)+3.937*(0.83*P-1.27);dr=Math.max(0,400*Math.log(800/Qr))}
  const dc=Math.max(0,dr+pe);
  const mo3=147.2*(101-ffmc)/(59.5+ffmc),isi=19.115*Math.exp(mo3*-0.1386)*(1+mo3**5.31/4.93e7)*Math.exp(0.05039*W);
  let bui=dmc<=0.4*dc?0.8*dc*dmc/(dmc+0.4*dc):dmc-(1-0.8*dc/(dmc+0.4*dc))*(0.92+(0.0114*dmc)**1.7);bui=Math.max(0,bui||0);
  const bb=bui<=80?0.1*isi*(0.626*bui**0.809+2):0.1*isi*(1000/(25+108.64*Math.exp(-0.023*bui)));
  const fwi=bb<=1?bb:Math.exp(2.72*(0.434*Math.log(bb))**0.647);
  s.ffmc=ffmc;s.dmc=dmc;s.dc=dc;return {ffmc,bui,isi,fwi};
}
const fwiClass=f=>f<11.2?1:f<21.3?2:f<38?3:f<50?4:5;
function fwiSeries(W0,tx,rh,ws,pr){const s={ffmc:85,dmc:6,dc:15};return tx.map((_,i)=>{const d=new Date(W0+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+i);return fwiStep(tx[i],rh[i],ws[i]*0.7,pr[i],d.getUTCMonth(),s)})}
export { fwiStep, fwiClass };
const KEYS = ['temperature_2m_max', 'temperature_2m_min', 'dew_point_2m_mean', 'relative_humidity_2m_min',
  'precipitation_sum', 'wind_speed_10m_max', 'wind_gusts_10m_max'];

const WEATHER_URL = 'https://api.open-meteo.com/v1/forecast?latitude=' + ZONES.map(z => z.ll[0]).join(',') +
  '&longitude=' + ZONES.map(z => z.ll[1]).join(',') + '&daily=' + KEYS.join(',') +
  '&timezone=Europe%2FBelgrade&past_days=92&forecast_days=7';
const FLOOD_URL = 'https://flood-api.open-meteo.com/v1/flood?latitude=44.025,43.72&longitude=19.575,19.21' +
  '&daily=river_discharge,river_discharge_max,river_discharge_p25,river_discharge_p75&past_days=30&forecast_days=30';

const belgrade = d => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Belgrade', dateStyle: 'short', timeStyle: 'short' })
  .format(d).replace(' ', 'T');

async function getJSON(fetchFn, url) {
  const r = await fetchFn(url, { signal: AbortSignal.timeout(12000) });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' za ' + url.split('?')[0]);
  return r.json();
}

// Povlači podatke i vraća isti oblik koji sajt koristi: {at, W, F}
// Izmereni vodostaji RHMZ Srbije: Drina kod Radalja i Lim kod Priboja (časovne vrednosti, 30 dana)
const RHMZ = 'https://www.hidmet.gov.rs/latin/osmotreni/';
async function getText(fetchFn, url) {
  const r = await fetchFn(url, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'TaraAlarm/1.0 (javni sajt o riziku za Bajinu Bastu)' } });
  if (!r.ok) throw new Error('HTTP ' + r.status + ' za ' + url.split('?')[0]);
  return r.text();
}
export function parseNrt(html) {
  const re = /(\d\d)\.(\d\d)\.(\d{4}) (\d\d):(\d\d)<\/td>\s*<td[^>]*>(?:&nbsp;)?\s*(-?\d+)/g; const o = []; let m;
  while ((m = re.exec(html))) if (m[5] === '00' && +m[4] % 3 === 0) o.push([`${m[3]}-${m[2]}-${m[1]}T${m[4]}`, +m[6]]);
  o.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  // popuni rupe: niz na svaka 3 sata od prvog termina
  if (!o.length) return null;
  const t0 = o[0][0], ms = s => Date.parse(s + ':00:00Z'), map = new Map(o);
  const n = Math.round((ms(o[o.length - 1][0]) - ms(t0)) / 108e5) + 1, h = [];
  for (let i = 0; i < n; i++) { const k = new Date(ms(t0) + i * 108e5).toISOString().slice(0, 13); h.push(map.has(k) ? map.get(k) : null); }
  return { t0, h };
}
export function parseStanje(html, name) {
  const i = html.indexOf('>' + name) >= 0 ? html.indexOf('>' + name) : html.indexOf(name); if (i < 0) return null;
  const row = html.slice(i, html.indexOf('</tr>', i)).replace(/<[^>]+>/g, '|').replace(/&nbsp;/g, ' ').split('|').map(x => x.trim()).filter(Boolean);
  const num = v => (v && /^-?[\d.]+$/.test(v) ? +v : null);
  return { h: num(row[1]), chg: num(row[2]), q: num(row[3]) };
}
export async function fetchRhmz(fetchFn) {
  const [st, rad, pri] = await Promise.all([getText(fetchFn, RHMZ + 'stanje_voda.php'),
    getText(fetchFn, RHMZ + 'nrt_tabela_grafik.php?hm_id=45882&period=30'), getText(fetchFn, RHMZ + 'nrt_tabela_grafik.php?hm_id=45842&period=30')]);
  const R = parseNrt(rad), P = parseNrt(pri), sr = parseStanje(st, 'RADALJ') || {}, sp = parseStanje(st, 'PRIBOJ') || {};
  if (!R) throw new Error('RHMZ: nema podataka za Radalj');
  const last = R.t0 && R.h.length ? new Date(Date.parse(R.t0 + ':00:00Z') + (R.h.length - 1) * 108e5).toISOString().slice(0, 13) + ':00' : null;
  return { at: last, t0: R.t0, step: 3, rad: { h: R.h, q: sr.q, chg: sr.chg, red: 380, van: 480 }, pri: P ? { t0: P.t0, h: P.h, chg: sp.chg } : null };
}

// Zemljotresi u poslednjih 30 dana: EMSC (uključuje i slabe potrese iz domaćih mreža), rezerva USGS
export async function fetchQuakes(fetchFn, now = new Date()) {
  const st = new Date(now.getTime() - 30 * 864e5).toISOString().slice(0, 19);
  const r1 = v => Math.round(v * 1000) / 1000;
  try {
    const r = await fetchFn('https://www.seismicportal.eu/fdsnws/event/1/query?lat=43.97&lon=19.57&maxradius=1.6&minmag=1.5&format=json&limit=300&start=' + st, { signal: AbortSignal.timeout(12000) });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const j = r.status === 204 ? {} : await r.json(); // 204 = nema potresa
    return { at: now.toISOString(), src: 'EMSC', ev: (j.features || []).map(f => { const p = f.properties; return [Date.parse(p.time), r1(+p.lat), r1(+p.lon), Math.round(+p.depth || 10), +p.mag, p.unid || '']; }) };
  } catch (e) { console.error('EMSC:', e.message); }
  const j = await getJSON(fetchFn, 'https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&latitude=43.97&longitude=19.57&maxradiuskm=180&minmagnitude=2&starttime=' + st);
  return { at: now.toISOString(), src: 'USGS', ev: (j.features || []).map(f => { const c = f.geometry.coordinates; return [f.properties.time, r1(c[1]), r1(c[0]), Math.round(c[2] || 10), f.properties.mag]; }) };
}

export async function fetchData(fetchFn, now = new Date()) {
  const [w, f, rhmz, eq] = await Promise.all([getJSON(fetchFn, WEATHER_URL), getJSON(fetchFn, FLOOD_URL), fetchRhmz(fetchFn).catch(e => { console.error('RHMZ:', e.message); return null; }), fetchQuakes(fetchFn, now).catch(e => { console.error('Zemljotresi:', e.message); return null; })]);
  const a = Array.isArray(w) ? w : [w];
  const fa = Array.isArray(f) ? f : [f], fb = fa[0], fu = fa[1] && fa[1].daily ? fa[1] : null;
  if (a.length !== ZONES.length) throw new Error('Open-Meteo vratio ' + a.length + ' tačaka');
  const r1 = v => (v == null ? 0 : Math.round(v * 10) / 10);
  const r0 = v => (v == null ? null : Math.round(v));
  return {
    at: belgrade(now), ts: now.toISOString(),
    W: { t: a[0].daily.time[0], n: a[0].daily.time.length, z: a.map(x => KEYS.map(k => x.daily[k].map(r1))) },
    F: { t: fb.daily.time[0], n: fb.daily.time.length, q: fb.daily.river_discharge.map(r0),
      mx: fb.daily.river_discharge_max.map(r0), p25: fb.daily.river_discharge_p25.map(r0), p75: fb.daily.river_discharge_p75.map(r0),
      u: fu ? fu.daily.river_discharge.map(r0) : null, umx: fu ? fu.daily.river_discharge_max.map(r0) : null },
    rhmz,
    eq,
  };
}

const addDays = (iso, n) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dayDiff = (a, b) => Math.round((new Date(b + 'T12:00:00Z') - new Date(a + 'T12:00:00Z')) / 864e5);

// Isti model kao na sajtu (Nesterov, kiša 24/72 h, Drina, vetar)
export function compute(data) {
  const { W, F, at } = data; const today = at.slice(0, 10);
  const i0 = Math.max(0, Math.min(W.n - 7, dayDiff(W.t, today)));
  const f0 = Math.max(0, Math.min(F.n - 1, dayDiff(F.t, today)));
  const dates = Array.from({ length: 7 }, (_, k) => addDays(W.t, i0 + k));
  const drina = dates.map((_, k) => { const q = F.q[Math.min(F.n - 1, f0 + k)] ?? 0; return { q, l: q >= DRINA_T[3] ? 5 : q >= DRINA_T[2] ? 4 : q >= DRINA_T[1] ? 3 : q >= DRINA_T[0] ? 2 : 1 }; });
  const zones = ZONES.map((z, zi) => {
    if (!W.z[zi]) return null;
    const [tx, , , rh, pr, ws, wg] = W.z[zi]; const FS = fwiSeries(W.t, tx, rh, ws, pr);
    const days = dates.map((d, k) => {
      const i = i0 + k, n = FS[i].fwi, fc = fwiClass(n), g = wg[i];
      const p24 = pr[i], p72 = pr[i] + (pr[i - 1] || 0) + (pr[i - 2] || 0);
      let wet = 0; for (let j = 1; j <= 7; j++) wet += pr[i - j] || 0;
      let rl = Math.max(p24 >= 60 ? 4 : p24 >= 40 ? 3 : p24 >= 20 ? 2 : 1, p72 >= 120 ? 4 : p72 >= 80 ? 3 : p72 >= 50 ? 2 : 1);
      if (wet > 40 && p24 >= 15 && rl < 4) rl++;
      const wl = g >= 100 ? 4 : g >= 80 ? 3 : g >= 60 ? 2 : 1;
      const dr = DRINA_ZONES.includes(z.id) ? drina[k].l : 1;
      const fl = fc;
      return { d, tx: tx[i], rh: rh[i], p24, p72, g, n, fc, fl, rl, wl, dr, max: Math.max(fl, rl, wl, dr) };
    });
    return { z, days };
  }).filter(Boolean);
  return { dates, zones, drina };
}

// Sezonska prognoza: ECMWF SEAS5 (mesečno), EC46 (nedeljno), GloFAS (Drina, 6 meseci), po delovima opštine
const SEAS_AREAS=[['dolina',43.9714,19.5667],['tara',43.9222,19.4243],['sever',44.0913,19.5120],['istok',43.9450,19.6850]];
export async function fetchSeasonal(fetchFn,now){
  const MV='precipitation_mean,precipitation_anomaly,snowfall_mean,snowfall_anomaly,snow_depth_mean,snow_depth_anomaly,temperature_2m_mean,temperature_2m_anomaly';
  const WV='precipitation_mean,precipitation_anomaly,precipitation_anomaly_gt0,precipitation_anomaly_gt10,snowfall_mean,snowfall_anomaly,temperature_2m_anomaly';
  const base='https://seasonal-api.open-meteo.com/v1/seasonal?timezone=Europe%2FBelgrade&';
  const get=async u=>{const r=await fetchFn(u,{signal:AbortSignal.timeout(15000)});if(!r.ok)throw new Error('HTTP '+r.status);return r.json()};
  const r1=v=>v==null?null:Math.round(v*10)/10,r0=v=>v==null?null:Math.round(v);const M=MV.split(',');
  const pack=d=>Object.fromEntries([['time',d.monthly.time],...M.map(k=>[k,d.monthly[k].map(k.startsWith('snow_depth')?(v=>v==null?null:Math.round(v*100)):r1)])]);
  const areas={};
  await Promise.all(SEAS_AREAS.map(async([id,la,lo])=>{const [m,w]=await Promise.all([get(base+'latitude='+la+'&longitude='+lo+'&models=ecmwf_seas5&monthly='+MV),get(base+'latitude='+la+'&longitude='+lo+'&models=ecmwf_ec46&weekly='+WV)]);
    const wk=w.weekly,wi=wk.time.map((t,i)=>i).filter(i=>wk.precipitation_mean[i]!=null);
    areas[id]={elev:m.elevation,cell:[m.latitude,m.longitude].map(v=>Math.round(v*100)/100),m:pack(m),w:Object.fromEntries(['time',...WV.split(',')].map(k=>[k,wi.map(i=>k==='time'?wk.time[i]:r1(wk[k][i]))]))}}));
  const f=await get('https://flood-api.open-meteo.com/v1/flood?latitude=44.025&longitude=19.575&daily=river_discharge_median,river_discharge_max,river_discharge_p25,river_discharge_p75&forecast_days=183');
  const at=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Belgrade',dateStyle:'short',timeStyle:'short'}).format(now||new Date()).replace(' ','T');
  return {at,ts:(now||new Date()).toISOString(),areas,
    drina:{t:f.daily.time[0],med:f.daily.river_discharge_median.map(r0),p25:f.daily.river_discharge_p25.map(r0),p75:f.daily.river_discharge_p75.map(r0),mx:f.daily.river_discharge_max.map(r0)}};
}

// Jedno osvežavanje: povuci i sačuvaj. store mora imati setJSON(key,val).
export async function refresh({ fetchFn, store, now = new Date() }) {
  const data = await fetchData(fetchFn, now);
  await store.setJSON('latest', data);
  // sezonska prognoza se menja retko: osvežava se dvaput dnevno
  let seasonal = null;
  try { seasonal = await store.get('seasonal', { type: 'json' }); } catch (e) {}
  if (!seasonal || !seasonal.areas || !seasonal.ts || now - Date.parse(seasonal.ts) > 12 * 3600e3) {
    try { await store.setJSON('seasonal', await fetchSeasonal(fetchFn, now)); } catch (e) { console.error('Sezonska prognoza:', e.message); }
  }
  return { at: data.at };
}
