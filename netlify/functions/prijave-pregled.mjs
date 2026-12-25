// Pregled prijava, samo za vlasnika sajta (ključ PRIJAVE_KLJUC).
import { getStore } from '@netlify/blobs';
import { pregled } from '../../lib/prijave.mjs';
export default req => pregled(req, { store: getStore({ name: 'tara-prijave', consistency: 'strong' }), kljuc: process.env.PRIJAVE_KLJUC });
export const config = { path: '/api/prijave-pregled', rateLimit: { windowLimit: 60, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
