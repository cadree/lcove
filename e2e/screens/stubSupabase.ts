// Fixture-backed stand-in for the Supabase client. Reads return fixture rows;
// writes succeed and do nothing. Nothing leaves the browser.
import { conversations, partyView, tables } from "./fixtures";

const scenario = new URLSearchParams(location.search).get("s") ?? "";
const data = tables(scenario);
const ok = <T,>(value: T) => Promise.resolve({ data: value, error: null, count: Array.isArray(value) ? value.length : null });

function builder(table: string) {
  const rows = (data[table] ?? []) as unknown[];
  let single = false;
  const chain: Record<string, unknown> = {};
  const self = new Proxy(chain, {
    get(_t, prop: string) {
      if (prop === "then") return (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => ok(single ? rows[0] ?? null : rows).then(res, rej);
      if (prop === "single" || prop === "maybeSingle") return () => { single = true; return self; };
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
  storage: { from: () => ({ createSignedUrl: async () => ({ data: { signedUrl: "https://example.invalid/x" }, error: null }), getPublicUrl: () => ({ data: { publicUrl: "https://example.invalid/x" } }), upload: async () => ({ data: null, error: null }) }) },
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
