import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.2";
import { handleResendWebhook } from "../_shared/resend-webhook.mjs";

Deno.serve((req) =>
  handleResendWebhook(req, {
    secret: Deno.env.get("RESEND_WEBHOOK_SECRET"),
    admin: () =>
      createClient(
        Deno.env.get("SUPABASE_URL") ?? "",
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "",
      ),
  }),
);
