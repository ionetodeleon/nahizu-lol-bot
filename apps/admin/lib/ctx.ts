import { loadConfig } from '../../proxy/src/config.js';
import { getKV } from './kv';

/** `kv` y la config del proxy (las mismas variables que usa el proxy: límites, zona horaria, cuotas). */
export const ctx = () => ({ kv: getKV(), cfg: loadConfig(process.env) });
