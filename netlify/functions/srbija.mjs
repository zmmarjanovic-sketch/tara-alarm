// /api/srbija — prognoza za sve opštine Srbije (keš na 3 sata).
import { getStore } from '@netlify/blobs';
import { refreshSrbija } from '../../lib/srbija.mjs';

export default async () => {
  const store = getStore('tara-alarm');
  let data = null;
  try { data = await refreshSrbija({ fetchFn: fetch, store }); }
  catch (e) {
    data = await store.get('srbija', { type: 'json' }).catch(() => null);
    if (!data) return new Response(JSON.stringify({ error: e.message }), { status: 503, headers: { 'content-type': 'application/json' } });
  }
  return new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=900' } });
};

export const config = { path: '/api/srbija' };
