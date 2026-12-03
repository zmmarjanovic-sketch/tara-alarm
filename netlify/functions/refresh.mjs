// Pokreće se svakog sata: povuče prognozu i sačuva je za sve posetioce.
import { getStore } from '@netlify/blobs';
import { refresh } from '../../lib/core.mjs';
import { refreshSrbija } from '../../lib/srbija.mjs';

export default async () => {
  const store = getStore('tara-alarm');
  try {
    const r = await refresh({ fetchFn: fetch, store });
    console.log('Osveženo', JSON.stringify(r));
  } catch (e) {
    console.error('Osvežavanje nije uspelo:', e.message);
  }
  // mapa Srbije: na 3 sata (funkcija sama preskoči ako je keš svež)
  try { const s = await refreshSrbija({ fetchFn: fetch, store }); console.log('Srbija', s.at); }
  catch (e) { console.error('Srbija nije osvežena:', e.message); }
};

export const config = { schedule: '@hourly' };
