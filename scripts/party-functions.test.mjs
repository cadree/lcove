// Exercise the party-track-url handler with boundary fakes: no network, no real
// users, no storage. Access itself is the database's job (see listening-party-db.test.mjs);
// this checks the function asks the database as the caller and signs only what it allows.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { transform } from 'esbuild';
import { partyUrlTtlSeconds, UUID_RE, partyInviteMessages, partyReminderMessages, formatPartyTime } from '../supabase/functions/_shared/listening-party.mjs';

async function load(name, mocks) {
  let handler;
  const source = (await readFile(`supabase/functions/${name}/index.ts`, 'utf8')).replace(/^import .*;\n/gm, '');
  const { code } = await transform(source, { loader: 'ts' });
  const bindings = { serve: fn => { handler = fn; }, partyUrlTtlSeconds, UUID_RE, partyInviteMessages, partyReminderMessages, ...mocks };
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

// ---- notify-listening-party ----
const HOST = 'host-user', GUEST_A = 'guest-a', GUEST_B = 'guest-b';
const START = '2026-12-05T02:00:00.000Z';
let sentPush = [], inserted = [], enqueued = [], claims = [], partyRow = { host_id: HOST, starts_at: START };
const inviteRows = [
  { user_id: GUEST_A, email: 'a@example.invalid', host_name: 'Maya <Torres>', title: 'Night Drive', starts_at: START, starts_tz: 'America/New_York', wants_push: true, wants_email: true },
  { user_id: GUEST_B, email: 'b@example.invalid', host_name: 'Maya <Torres>', title: 'Night Drive', starts_at: START, starts_tz: 'America/New_York', wants_push: false, wants_email: false },
];
const reminderRows = [{ party_id: P, user_id: GUEST_A, host_name: 'Maya', title: 'Night Drive', wants_push: true }, { party_id: P, user_id: GUEST_B, host_name: 'Maya', title: 'Night Drive', wants_push: false }];
const notifyClient = (_url, key) => ({
  auth: { getUser: async token => ({ data: { user: token === 'host' ? { id: HOST } : token === 'guest' ? { id: GUEST_A } : null }, error: ['host', 'guest'].includes(token) ? null : new Error('bad') }) },
  from: table => {
    if (table === 'notifications') return { insert: async row => { inserted.push(row); return { error: null }; } };
    const chain = { select: () => chain, eq: () => chain, maybeSingle: async () => ({ data: partyRow, error: null }) };
    return chain;
  },
  rpc: async (name, args) => {
    claims.push({ name, args, key });
    if (name === 'claim_listening_party_invites') return { data: inviteRows, error: null };
    if (name === 'claim_listening_party_reminders') return { data: reminderRows, error: null };
    if (name === 'enqueue_email') { enqueued.push(args); return { data: 1, error: null }; }
    return { data: null, error: null };
  },
  functions: { invoke: async (name, { body }) => { sentPush.push({ name, body, key }); return { data: {}, error: null }; } },
});
const secretNames = [];
const requireInternalSecret = (req, h, name = 'INTERNAL_FUNCTION_SECRET') => { secretNames.push(name); return req.headers.get('x-internal-secret') === 'internal-test-secret' ? null : new Response('{}', { status: 401, headers: h }); };
const notify = await load('notify-listening-party', { createClient: notifyClient, Deno, requireInternalSecret });
const post = (body, hdrs = {}) => notify(new Request('https://f/notify-listening-party', { method: 'POST', headers: hdrs, body: JSON.stringify(body) }));
const reset = () => { sentPush = []; inserted = []; enqueued = []; claims = []; };

await check('invite: only the host of the party can send invites', async () => {
  reset();
  assert.equal((await post({ mode: 'invite', party_id: P }, { Authorization: 'Bearer guest' })).status, 403);
  assert.equal((await post({ mode: 'invite', party_id: P }, { Authorization: 'Bearer nope' })).status, 401);
  assert.equal((await post({ mode: 'invite', party_id: 'x' }, { Authorization: 'Bearer host' })).status, 400);
  assert.equal(claims.length, 0, 'nothing claimed for a refused caller');
});
await check('invite: push, in-app and email follow each guest\'s settings, claimed with the service key', async () => {
  reset();
  const res = await (await post({ mode: 'invite', party_id: P }, { Authorization: 'Bearer host' })).json();
  assert.deepEqual(res, { ok: true, invited: 2, inApp: 2, push: 1, email: 1 });
  assert.equal(claims[0].name, 'claim_listening_party_invites');
  assert.equal(claims[0].key, 'service-placeholder');
  assert.equal(sentPush.length, 1);
  assert.equal(sentPush[0].name, 'send-push-notification');
  assert.equal(sentPush[0].body.user_id, GUEST_A);
  assert.equal(sentPush[0].body.url, `/party/${P}`);
  assert.match(sentPush[0].body.body, /Night Drive starts Fri, Dec 4, 9:00 PM EST/);
  assert.equal(enqueued.length, 1);
  const mail = enqueued[0].payload;
  assert.equal(enqueued[0].queue_name, 'transactional_emails');
  assert.equal(mail.to, 'a@example.invalid');
  assert.equal(mail.idempotency_key, `party-invite-${P}-${GUEST_A}`);
  assert.match(mail.subject, /invited you to a listening party/);
  assert.match(mail.html, /Maya &lt;Torres&gt;/, 'names are escaped in the email');
  assert.ok(!mail.html.includes('<Torres>'));
  assert.match(mail.text, new RegExp(`https://etherbylcove.com/party/${P}`));
  assert.equal(inserted.length, 2);
  assert.equal(inserted[0].type, 'listening_party');
});
await check('invite: a party with no start time sends nothing (its chat card already notified)', async () => {
  reset(); partyRow = { host_id: HOST, starts_at: null };
  const res = await (await post({ mode: 'invite', party_id: P }, { Authorization: 'Bearer host' })).json();
  assert.equal(res.invited, 0);
  assert.equal(claims.length + sentPush.length + enqueued.length, 0);
  partyRow = { host_id: HOST, starts_at: START };
});
await check('due: needs the internal secret', async () => {
  reset();
  assert.equal((await post({ mode: 'due' })).status, 401);
  assert.equal((await post({ mode: 'due' }, { 'x-internal-secret': 'wrong' })).status, 401);
  assert.equal(secretNames.at(-1), 'LISTENING_PARTY_NOTIFY_SECRET', 'the wake uses its own secret, not the shared internal one');
  assert.equal(claims.length, 0);
});
await check('due: one reminder per claimed guest, push only where allowed, as event_reminder', async () => {
  reset();
  const res = await (await post({ mode: 'due' }, { 'x-internal-secret': 'internal-test-secret' })).json();
  assert.deepEqual(res, { ok: true, reminders: 2, inApp: 2, push: 1 });
  assert.equal(sentPush[0].body.notification_type, 'event_reminder');
  assert.equal(sentPush[0].body.url, `/party/${P}`);
  assert.equal(enqueued.length, 0, 'no reminder email');
});
await check('time labels use the host zone and fall back to UTC', async () => {
  assert.equal(formatPartyTime(START, 'America/Los_Angeles'), 'Fri, Dec 4, 6:00 PM PST');
  assert.equal(formatPartyTime(START, 'Not/AZone'), 'Sat, Dec 5, 2:00 AM UTC');
  assert.equal(formatPartyTime('nope', 'UTC'), '');
  assert.match(partyReminderMessages({ partyId: P, hostName: '', title: 'T' }).push.body, /^An artist: T/);
  assert.equal(partyInviteMessages({ partyId: P, hostName: 'H', title: 'x'.repeat(300), startsAt: START, startsTz: 'UTC' }).push.body.length < 200, true);
});
console.log(`# ${n} checks passed`);
