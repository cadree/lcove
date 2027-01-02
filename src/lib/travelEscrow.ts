import { supabase } from "@/integrations/supabase/client";
export {
  computePledgeBreakdown,
  formatCountdown,
  escrowStatusLabel,
  pledgeStatusLabel,
  receiptStatusLabel,
} from "./travelEscrowFormat";

export async function callTravelEscrow<T = Record<string, unknown>>(
  action: string,
  payload: Record<string, unknown> = {}
): Promise<T> {
  const { data, error } = await supabase.functions.invoke("travel-escrow", {
    body: { action, ...payload },
  });
  if (error) throw new Error(error.message || "Escrow request failed");
  if (data && typeof data === "object" && "error" in data && data.error) {
    throw new Error(String((data as { error: unknown }).error));
  }
  return data as T;
}
