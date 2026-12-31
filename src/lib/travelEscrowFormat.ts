export function computePledgeBreakdown(seatPriceCents: number, marginBps = 0) {
  const base = Math.max(0, Math.round(seatPriceCents));
  const margin = Math.round((base * Math.max(0, marginBps)) / 10000);
  return { base, margin, total: base + margin };
}

export function formatCountdown(deadlineIso: string | null | undefined, nowMs = Date.now()): string {
  if (!deadlineIso) return "";
  const diffMs = new Date(deadlineIso).getTime() - nowMs;
  if (Number.isNaN(diffMs)) return "";
  if (diffMs <= 0) return "Expired";
  const totalMinutes = Math.floor(diffMs / 60000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
}

export function escrowStatusLabel(status: string | undefined): string {
  switch (status) {
    case "funding":
      return "Cards saved · awaiting due date";
    case "charging":
      return "Charging saved cards";
    case "booking_window":
      return "48h booking & receipt window";
    case "signoff_window":
      return "24h group sign-off";
    case "booked":
      return "Receipts approved & transferred";
    case "disputed":
      return "Disputed · transfers frozen";
    case "refunding":
      return "Auto-refunding";
    case "refunded":
      return "Auto-refunded";
    case "cancelled_unfunded":
      return "Cancelled (quorum not met)";
    case "completed":
      return "Completed";
    case "cancelled":
      return "Cancelled";
    default:
      return "Draft";
  }
}

export function pledgeStatusLabel(status: string): string {
  switch (status) {
    case "pending":
      return "Card setup pending";
    case "card_saved":
      return "Card saved";
    case "charging":
      return "Charging";
    case "paid":
      return "Paid";
    case "payment_failed":
      return "Payment failed · 48h grace";
    case "forfeited":
      return "Spot forfeited";
    case "partially_refunded":
      return "Partially refunded";
    case "refunded":
      return "Refunded";
    case "disputed":
      return "Disputed";
    case "cancelled":
      return "Cancelled";
    default:
      return status;
  }
}

export function receiptStatusLabel(status: string | undefined): string {
  switch (status) {
    case "pending_signoff":
      return "Awaiting 2/3 sign-off";
    case "approved":
      return "Approved · transfer pending";
    case "transferred":
      return "Approved & transferred";
    case "disputed":
      return "Disputed · frozen";
    case "expired_refunded":
      return "Unapproved · auto-refunded";
    default:
      return "No receipt yet";
  }
}
