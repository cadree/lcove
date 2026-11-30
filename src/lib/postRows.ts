import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { toast } from "sonner";
import { MULTI_MEDIA_PENDING_MESSAGE, mediaItemsColumnMissing } from "@/lib/postMedia";

type PostInsert = Database["public"]["Tables"]["posts"]["Insert"];

/**
 * Inserts a post. If the database doesn't have the cover column yet (the app
 * shipped before 20261114150000 ran), the post still goes up without a cover.
 * If it doesn't have media_items yet (before 20261130140000), the post goes up
 * with its first photo or video, and the member is told the rest were left off.
 */
export async function insertPostRow(row: PostInsert) {
  let attempt = row;
  let result = await supabase.from("posts").insert(attempt);
  if (result.error && attempt.media_items !== undefined && mediaItemsColumnMissing(result.error)) {
    const { media_items: _items, ...rest } = attempt;
    attempt = rest;
    result = await supabase.from("posts").insert(attempt);
    if (!result.error && Array.isArray(row.media_items) && row.media_items.length > 1) {
      toast.warning(MULTI_MEDIA_PENDING_MESSAGE);
    }
  }
  if (result.error && attempt.thumbnail_url !== undefined && /thumbnail_url/.test(result.error.message ?? "")) {
    const { thumbnail_url: _cover, ...rest } = attempt;
    return supabase.from("posts").insert(rest);
  }
  return result;
}
