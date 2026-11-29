// Pokreće se svakog sata: povuče prognozu i sačuva je za sve posetioce.
import { getStore } from '@netlify/blobs';
import { refresh } from '../../lib/core.mjs';

export default async () => {
  const store = getStore('tara-alarm');
  try {
    const r = await refresh({ fetchFn: fetch, store });
    console.log('Osveženo', JSON.stringify(r));
  } catch (e) {
    console.error('Osvežavanje nije uspelo:', e.message);
  }
};

export const config = { schedule: '@hourly' };
