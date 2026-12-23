// /api/data — sajt čita sačuvanu prognozu odavde, umesto da svaki posetilac zove Open-Meteo.
import { getStore } from '@netlify/blobs';
import { fetchData, fetchSeasonal } from '../../lib/core.mjs';
import { taraIzv } from '../../lib/srbija-izvori.mjs';

const MAX_AGE_MIN = 90; // ako je keš stariji (npr. zakazana funkcija nije radila), osveži odmah

export default async () => {
  const store = getStore('tara-alarm');
  let data = await store.get('latest', { type: 'json' }).catch(() => null);
  const age = data && data.ts ? (Date.now() - Date.parse(data.ts)) / 60000 : Infinity;
  if (!data || age > MAX_AGE_MIN) {
    try { data = await fetchData(fetch); await store.setJSON('latest', data); }
    catch (e) { if (!data) return new Response(JSON.stringify({ error: e.message }), { status: 503, headers: { 'content-type': 'application/json' } }); }
  }
  let seasonal = await store.get('seasonal', { type: 'json' }).catch(() => null);
  if (!seasonal || !seasonal.areas || !seasonal.ts || Date.now() - Date.parse(seasonal.ts) > 36 * 3600e3) {
    try { seasonal = await fetchSeasonal(fetch); await store.setJSON('seasonal', seasonal); } catch (e) { /* sajt ima rezervu */ }
  }
  // zvanična upozorenja, vatra sa satelita i putevi za ovaj kraj: iz već sačuvanih podataka za Srbiju
  const sr = await store.get('srbija', { type: 'json' }).then(taraIzv).catch(() => null);
  const body = { ...data, seasonal, sr };
  return new Response(JSON.stringify(body), {
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=300' },
  });
};

export const config = { path: '/api/data' };
