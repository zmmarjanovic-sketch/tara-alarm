// Odobrene prijave posetilaca za mapu.
import { getStore } from '@netlify/blobs';
import { javno } from '../../lib/prijave.mjs';
export default req => javno(req, { store: getStore({ name: 'tara-prijave', consistency: 'strong' }), kljuc: process.env.PRIJAVE_KLJUC });
export const config = { path: '/api/prijave' };
