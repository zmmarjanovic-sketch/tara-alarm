// Nova prijava posetioca, ide na čekanje. Najviše 3 u minutu sa jedne adrese.
import { getStore } from '@netlify/blobs';
import { primi } from '../../lib/prijave.mjs';
export default req => primi(req, { store: getStore({ name: 'tara-prijave', consistency: 'strong' }), kljuc: process.env.PRIJAVE_KLJUC });
export const config = { path: '/api/prijavi', rateLimit: { windowLimit: 3, windowSize: 60, aggregateBy: ['ip', 'domain'] } };
