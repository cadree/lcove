import { createClient } from "https://esm.sh/@supabase/supabase-js@2.88.0";
import { createProjectDropHandler } from "./handler.mjs";

Deno.serve(createProjectDropHandler({
  env: (name: string) => Deno.env.get(name),
  authenticate: async (token: string) => {
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    const { data: { user }, error } = await supabase.auth.getUser(token);
    return error || !user ? null : user.id;
  },
}));
