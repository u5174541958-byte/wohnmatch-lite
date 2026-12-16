import assert from 'node:assert/strict';
import worker from './worker.mjs';
let record = null;
const env = { SYNC_KEY: crypto.randomUUID(), WOHNMATCH_KV: {
  get: async () => JSON.parse(record),
  put: async (_, value) => { record = value; }
}};
const origin = 'https://u5174541958-byte.github.io';
function call(method, value, headers = {}) {
  const body = JSON.stringify(value);
  return worker.fetch(new Request('https://example.org/settings', {
    method, body, headers: {
      Origin: origin, Authorization: 'Bearer ' + env.SYNC_KEY,
      'Content-Type': 'application/json',
      ...(body && {'Content-Length': Buffer.byteLength(body)}), ...headers
    }
  }), env);
}
const settings = { enabled: true, max: 1350, cities: ['Basdorf'], areas: [
  { name: 'Зона', points: [[52,13],[52,14],[53,13]] }
]};
const preflight = await call('OPTIONS', undefined, {Authorization:''});
assert.equal(preflight.status, 204);
assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), origin);
assert.equal((await call('GET', undefined, {Origin:'null'})).status,403);
assert.equal((await call('GET', undefined, {Authorization:''})).status,401);
assert.equal((await call('PUT', settings, {Authorization:'Bearer wrong'})).status,401);
assert.equal(await (await call('GET')).json(),null);
assert.deepEqual(await (await call('PUT',settings)).json(),settings);
for (const patch of [{max:10001},{max:-1},{enabled:1},{profile:{}},{cities:[1]},{areas:[{name:'a',points:[[91,0],[1,1],[2,2]]}]}])
  assert.equal((await call('PUT',{...settings,...patch})).status,400);
assert.deepEqual(await (await call('GET')).json(),settings);
