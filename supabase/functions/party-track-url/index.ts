import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "npm:@supabase/supabase-js@2.57.2";
import { partyUrlTtlSeconds, UUID_RE } from "../_shared/listening-party.mjs";

// A guest's way to play a listening-party song. The database decides access
// (party_track_path runs as the caller: invited, party open, not blocked);
// this function only signs a short-lived URL. It never offers a download.
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { headers, status });

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return reply({ error: "Method not allowed" }, 405);
  try {
    const authorization = req.headers.get("Authorization") || "";
    const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authorization } },
    });
    const { data: auth, error: authError } = await client.auth.getUser(authorization.replace(/^Bearer /i, ""));
    if (authError || !auth.user) return reply({ error: "Sign in to join the listening party" }, 401);
    const body = await req.json().catch(() => ({}));
    const partyId = body?.party_id;
    const trackId = body?.track_id;
    if (typeof partyId !== "string" || !UUID_RE.test(partyId) || typeof trackId !== "string" || !UUID_RE.test(trackId)) {
      return reply({ error: "Invalid party or song" }, 400);
    }
    const { data: path, error: pathError } = await client.rpc("party_track_path", { p_party: partyId, p_track: trackId });
    if (pathError) throw pathError;
    if (typeof path !== "string" || !path) {
      return reply({ error: "This listening party is closed, or you are not on the guest list." }, 403);
    }
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const [{ data: party }, { data: track }] = await Promise.all([
      admin.from("listening_parties").select("expires_at").eq("id", partyId).maybeSingle(),
      admin.from("exclusive_tracks").select("duration_seconds").eq("id", trackId).maybeSingle(),
    ]);
    const ttl = partyUrlTtlSeconds(track?.duration_seconds ?? null, party?.expires_at ?? "", Date.now());
    if (ttl <= 0) return reply({ error: "This listening party is closed." }, 403);
    const { data, error } = await admin.storage.from("music-private").createSignedUrl(path, ttl);
    if (error) throw error;
    return reply({ url: data.signedUrl, expires_in: ttl });
  } catch (error) {
    console.error("[PARTY-TRACK-URL] Failed", error instanceof Error ? error.message : "Unknown error");
    return reply({ error: "Could not load the song. Try again." }, 500);
  }
});
