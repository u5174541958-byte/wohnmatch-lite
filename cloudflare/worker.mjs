// wohnmatch-sync. Bind WOHNMATCH_KV and set SYNC_KEY as a Worker secret.
const ORIGIN = 'https://u5174541958-byte.github.io';
const KEY = 'auto-search:v1';
const MAX_BYTES = 256 * 1024;

const label = v => typeof v === 'string' && v.trim().length > 0 && v.length <= 200;
const coordinate = (n, limit) => Number.isFinite(n) && Math.abs(n) <= limit;
const point = p => Array.isArray(p) && p.length === 2 &&
  coordinate(p[0], 90) && coordinate(p[1], 180);
const area = a => a && Object.keys(a).length === 2 && label(a.name) &&
  Array.isArray(a.points) && a.points.length >= 3 && a.points.every(point);

function valid(v) {
  return v && Object.keys(v).length === 4 && typeof v.enabled === 'boolean' &&
    Number.isFinite(v.max) && v.max >= 0 && v.max <= 10000 &&
    Array.isArray(v.cities) && v.cities.every(label) &&
    Array.isArray(v.areas) && v.areas.every(area);
}

async function authorized(header, key) {
  if (!header?.startsWith('Bearer ') || header.length > 1024) return false;
  const digest = async text => new Uint8Array(
    await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  );
  const [a, b] = await Promise.all([digest(header.slice(7)), digest(key)]);
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) mismatch |= a[i] ^ b[i];
  return mismatch === 0;
}

export default {
  async fetch(request, env) {
    const headers = {
      'Access-Control-Allow-Origin': ORIGIN,
      'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
      'Access-Control-Allow-Headers': 'Authorization, Content-Type',
      'Cache-Control': 'no-store',
      'Vary': 'Origin'
    };
    const reply = (data, status = 200) => Response.json(data, { headers, status });
    const origin = request.headers.get('Origin');
    if (origin !== null && origin !== ORIGIN) return reply({ error: 'origin' }, 403);
    if (new URL(request.url).pathname !== '/settings') return reply({ error: 'path' }, 404);
    if (request.method === 'OPTIONS') return new Response(null, { headers, status: 204 });
    if (!['GET', 'PUT'].includes(request.method)) return reply({ error: 'method' }, 405);
    if (!env.SYNC_KEY || !env.WOHNMATCH_KV) return reply({ error: 'configuration' }, 503);
    if (!await authorized(request.headers.get('Authorization'), env.SYNC_KEY))
      return reply({ error: 'unauthorized' }, 401);

    try {
      if (request.method === 'GET') {
        const value = await env.WOHNMATCH_KV.get(KEY, 'json');
        if (value !== null && !valid(value)) return reply({ error: 'invalid_record' }, 500);
        return reply(value);
      }
      if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json')
        return reply({ error: 'content_type' }, 415);
      const length = request.headers.get('Content-Length');
      if (Number(length) > MAX_BYTES) return reply({ error: 'size' }, 413);
      const reader = request.body?.getReader();
      if (!reader) return reply({ error: 'settings' }, 400);
      let bytes = 0, text = '';
      const decoder = new TextDecoder();
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > MAX_BYTES) {
          await reader.cancel();
          return reply({ error: 'size' }, 413);
        }
        text += decoder.decode(value, { stream: true });
      }
      let data;
      try { data = JSON.parse(text + decoder.decode()); }
      catch { return reply({ error: 'json' }, 400); }
      if (!valid(data)) return reply({ error: 'settings' }, 400);
      await env.WOHNMATCH_KV.put(KEY, JSON.stringify(data));
      return reply(data);
    } catch {
      return reply({ error: 'storage' }, 503);
    }
  }
};
