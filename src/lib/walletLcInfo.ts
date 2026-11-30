/**
 * Wallet copy for what LC is, and for the Genesis / Earned info sheets.
 * Spend claims stay limited to paths that actually accept LC today.
 * Cashing out is off; this copy must not call LC cash or cash-outable.
 */

export const WALLET_LC_TITLE = "What is LC?";

export const WALLET_LC_PARAGRAPHS = [
  "LC is a barter exchange credit. If you help someone without being paid in money, they can pay you in LC. You can spend that credit with someone else.",
  "Send it to another person, or use it on event tickets and on products or services in the store and mall when those are priced in LC.",
  "Cashing out is turned off. Your credits stay in your wallet to spend in the app. LC is not cash.",
] as const;

export const WALLET_LC_BODY = WALLET_LC_PARAGRAPHS.join("\n\n");

export const GENESIS_CREDIT_INFO_TITLE = "Genesis Credit";
export const GENESIS_CREDIT_INFO_KICKER = "// Starter";
export const GENESIS_CREDIT_INFO_BODY =
  "Starter credit given to new members to kickstart collaboration. It is spent first. When you send it, it is burned and the other person receives Earned Credit. It cannot be cashed out.";

export const EARNED_CREDIT_INFO_TITLE = "Earned Credit";
export const EARNED_CREDIT_INFO_KICKER = "// Contribution-backed";
export const EARNED_CREDIT_INFO_BODY =
  "Contribution-backed credit from verified contributions, and from LC other people send you. You can send it and spend it in the app. Cashing out is turned off.";

export type LcSpendAvailability = "yes" | "no" | "web-android";

export type LcSpendPlace = {
  id: string;
  label: string;
  available: LcSpendAvailability;
  notes: string;
};

/** What can actually take LC today. User-facing wallet copy only names "yes" places. */
export const LC_SPEND_PLACES: readonly LcSpendPlace[] = [
  {
    id: "transfer",
    label: "Send LC to another person",
    available: "yes",
    notes: "Wallet Send LC. Genesis is burned; the recipient receives Earned Credit.",
  },
  {
    id: "event-tickets",
    label: "Event tickets priced in LC",
    available: "yes",
    notes: "purchase-event-with-credits, when the host lists a credits or hybrid ticket.",
  },
  {
    id: "store-mall",
    label: "Store and mall products or services priced in LC",
    available: "yes",
    notes: "purchase-store-item, when the item has a credits price. Mall is the store directory.",
  },
  {
    id: "studio",
    label: "Studio bookings priced in LC",
    available: "yes",
    notes: "purchase-studio-booking, when the booking is priced in credits. Listed under Store / Mall studios.",
  },
  {
    id: "stream-tips",
    label: "Live stream tips",
    available: "web-android",
    notes: "Hidden in the iOS app (App Store digital-goods rule). Available on web and Android.",
  },
  {
    id: "projects",
    label: "Help on projects",
    available: "no",
    notes: "Project role credit_amount is XP, not LC. create-project-payment is Stripe card pay only.",
  },
  {
    id: "cash-out",
    label: "Cash out to money",
    available: "no",
    notes: "CREDIT_CASH_OUT_ENABLED is false. Credits stay in the wallet to spend in the app.",
  },
];

export function lcSpendPlacesNamedInCopy(): LcSpendPlace[] {
  return LC_SPEND_PLACES.filter((place) => place.available === "yes" && place.id !== "studio");
}
