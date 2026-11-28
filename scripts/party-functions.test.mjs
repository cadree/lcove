// Exercise the party-track-url handler with boundary fakes: no network, no real
// users, no storage. Access itself is the database's job (see listening-party-db.test.mjs);
// this checks the function asks the database as the caller and signs only what it allows.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';
import { partyUrlTtlSeconds, UUID_RE } from '../supabase/functions/_shared/listening-party.mjs';

async function load(name, mocks) {
  let handler;
  const source = (await readFile(`supabase/functions/${name}/index.ts`, 'utf8')).replace(/^import .*;\n/gm, '');
  const { code } = await transform(source, { loader: 'ts' });
  const bindings = { serve: fn => { handler = fn; }, partyUrlTtlSeconds, UUID_RE, ...mocks };
  new Function(...Object.keys(bindings), code)(...Object.values(bindings));
  return handler;
}

const P = '11111111-1111-4111-8111-111111111111';
const T = '22222222-2222-4222-8222-222222222222';
const env = { SUPABASE_URL: 'https://project.supabase.co', SUPABASE_ANON_KEY: 'public', SUPABASE_SERVICE_ROLE_KEY: 'service-placeholder' };
const Deno = { env: { get: n => env[n] } };
let allowed = true, rpcCalls = [], signed = [], keysUsed = [];
const expires = new Date(Date.now() + 2 * 3600_000).toISOString();
const createClient = (_url, key, opts) => {
  keysUsed.push({ key, auth: opts?.global?.headers?.Authorization ?? null });
  return {
    auth: { getUser: async token => ({ data: { user: token === 'valid' ? { id: 'guest' } : null }, error: token === 'valid' ? null : new Error('bad') }) },
    rpc: async (name, args) => { rpcCalls.push({ name, args, key }); return { data: allowed ? 'host/song.mp3' : null, error: null }; },
    from: table => {
      const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: table === 'listening_parties' ? { expires_at: expires } : { duration_seconds: 180 } }) };
      return chain;
    },
    storage: { from: bucket => ({ createSignedUrl: async (path, ttl, opts) => { signed.push({ bucket, path, ttl, opts, key }); return { data: { signedUrl: `https://project.supabase.co/sign/${path}?ttl=${ttl}` }, error: null }; } }) },
  };
};
const handler = await load('party-track-url', { createClient, Deno });
const call = (body, token = 'valid') => handler(new Request('https://f/party-track-url', { method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(body) }));
let n = 0;
const check = async (name, fn) => { await fn(); n++; console.log(`ok - ${name}`); };

await check('signed-out callers are refused', async () => {
  assert.equal((await call({ party_id: P, track_id: T }, 'nope')).status, 401);
});
await check('bad ids are refused before any database call', async () => {
  rpcCalls = [];
  assert.equal((await call({ party_id: 'x', track_id: T })).status, 400);
  assert.equal((await call({ party_id: P })).status, 400);
  assert.equal(rpcCalls.length, 0);
});
await check('access is asked as the caller (anon key + their JWT), not as service role', async () => {
  rpcCalls = []; keysUsed = []; signed = [];
  const res = await call({ party_id: P, track_id: T });
  assert.equal(res.status, 200);
  assert.equal(rpcCalls[0].name, 'party_track_path');
  assert.deepEqual(rpcCalls[0].args, { p_party: P, p_track: T });
  assert.equal(rpcCalls[0].key, 'public');
  assert.equal(keysUsed[0].auth, 'Bearer valid');
});
await check('allowed: a short-lived stream URL, never a download', async () => {
  signed = [];
  const body = await (await call({ party_id: P, track_id: T })).json();
  assert.equal(signed.length, 1);
  assert.equal(signed[0].bucket, 'music-private');
  assert.equal(signed[0].path, 'host/song.mp3');
  assert.equal(signed[0].ttl, 780);
  assert.equal(signed[0].opts, undefined, 'no download option');
  assert.equal(body.expires_in, 780);
  assert.match(body.url, /^https:\/\//);
});
await check('not invited, ended or blocked: 403 and nothing signed', async () => {
  allowed = false; signed = [];
  const res = await call({ party_id: P, track_id: T });
  assert.equal(res.status, 403);
  assert.equal(signed.length, 0);
  allowed = true;
});
await check('only POST', async () => {
  assert.equal((await handler(new Request('https://f/party-track-url', { method: 'GET' }))).status, 405);
});
console.log(`# ${n} checks passed`);
