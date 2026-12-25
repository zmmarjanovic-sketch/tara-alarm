// Pokreće se svakog sata: povuče prognozu i sačuva je za sve posetioce.
import { getStore } from '@netlify/blobs';
import { refresh } from '../../lib/core.mjs';
import { refreshSrbija } from '../../lib/srbija.mjs';
import { ocisti } from '../../lib/prijave.mjs';

export default async () => {
  const store = getStore('tara-alarm');
  try {
    const r = await refresh({ fetchFn: fetch, store });
    console.log('Osveženo', JSON.stringify(r));
  } catch (e) {
    console.error('Osvežavanje nije uspelo:', e.message);
  }
  // mapa Srbije: svakog sata (prognoza svaki put, istorija i vazduh ređe, vidi lib/srbija.mjs)
  try { const s = await refreshSrbija({ fetchFn: fetch, store }); console.log('Srbija', s.at, s.mode || ''); }
  catch (e) { console.error('Srbija nije osvežena:', e.message); }
  try { await ocisti({ store: getStore('tara-prijave') }); } catch (e) { console.error('Prijave nisu očišćene:', e.message); }
};

export const config = { schedule: '@hourly' };
