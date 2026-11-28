// Fixture-backed stand-in for the Supabase client. Reads return fixture rows;
// writes succeed. Nothing leaves the browser.
import { conversations, partyView, tables } from "./fixtures";

const scenario = new URLSearchParams(location.search).get("s") ?? "";
const data = tables(scenario);
const ok = <T,>(value: T) => Promise.resolve({ data: value, error: null, count: Array.isArray(value) ? value.length : null });

// Updates and deletes change the in-memory fixture rows (matched by .eq filters) and are logged on
// window.__writes, so browser tests can see what the app asked for.
const writes: { table: string; op: string; payload?: unknown; filters: Record<string, unknown> }[] = [];
(window as unknown as { __writes: typeof writes }).__writes = writes;

function builder(table: string) {
  let single = false;
  let op = "select";
  let payload: Record<string, unknown> | undefined;
  const filters: Record<string, unknown> = {};
  const matches = (row: Record<string, unknown>) => Object.entries(filters).every(([k, v]) => row[k] === v);
  const run = () => {
    const rows = (data[table] ?? []) as Record<string, unknown>[];
    if (op === "update" || op === "delete") {
      writes.push({ table, op, payload, filters: { ...filters } });
      if (op === "update") rows.filter(matches).forEach((r) => Object.assign(r, payload));
      else data[table] = rows.filter((r) => !matches(r));
      return ok(null);
    }
    return ok(single ? rows[0] ?? null : rows);
  };
  const chain: Record<string, unknown> = {};
  const self = new Proxy(chain, {
    get(_t, prop: string) {
      if (prop === "then") return (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => run().then(res, rej);
      if (prop === "single" || prop === "maybeSingle") return () => { single = true; return self; };
      if (prop === "update") return (v: Record<string, unknown>) => { op = "update"; payload = v; return self; };
      if (prop === "delete") return () => { op = "delete"; return self; };
      if (prop === "eq") return (k: string, v: unknown) => { if (op !== "select") filters[k] = v; return self; };
      return () => self;
    },
  });
  return self;
}

const channel = () => {
  const c: Record<string, unknown> = {};
  Object.assign(c, {
    on: () => c,
    subscribe: () => c,
    track: async () => "ok",
    untrack: async () => "ok",
    send: async () => "ok",
    presenceState: () => ({}),
    unsubscribe: async () => "ok",
  });
  return c;
};

export const supabase = {
  from: (table: string) => builder(table),
  rpc: (name: string) => {
    if (name === "listening_party_view") return ok(partyView(scenario));
    if (name === "get_conversations_with_details" || name.includes("conversation")) return ok(conversations);
    return ok(null);
  },
  functions: { invoke: async (name: string) => (name === "party-track-url" ? { data: { url: "https://example.invalid/song.mp3", expires_in: 600 }, error: null } : { data: null, error: null }) },
  storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: "https://example.invalid/x" }, error: null }), getPublicUrl: () => ({ data: { publicUrl: "https://example.invalid/x" } }), upload: async () => ({ data: null, error: null }), remove: async () => ({ data: null, error: null }) }) },
  channel,
  removeChannel: async () => "ok",
  getChannels: () => [],
  auth: {
    getSession: async () => ({ data: { session: null }, error: null }),
    getUser: async () => ({ data: { user: null }, error: null }),
    onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } }),
    signOut: async () => ({ error: null }),
  },
};
export default supabase;
export async function uploadWithProgress(): Promise<never> {
  throw new Error("Uploads are disabled in the screenshot harness");
}
