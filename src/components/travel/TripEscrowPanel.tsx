import { useEffect, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  FileCheck2,
  ShieldCheck,
  Star,
  Upload,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/contexts/AuthContext";
import {
  discovery,
  type OrganizerQualification,
  type Trip,
  type TripItem,
} from "@/lib/creativeDiscovery";
import { money, parseCents } from "@/lib/tripMoney";
import {
  callTravelEscrow,
  escrowStatusLabel,
  formatCountdown,
  pledgeStatusLabel,
  receiptStatusLabel,
} from "@/lib/travelEscrow";

export function OrganizerBadge({
  qualification,
  compact = false,
}: {
  qualification?: OrganizerQualification | null;
  compact?: boolean;
}) {
  if (!qualification?.qualified_for_margin) return null;
  return (
    <span
      className="inline-flex items-center gap-1 rounded-full border border-emerald-500/40 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300"
      title="Verified Trip Organizer: 3+ completed trips, 4.5+ rating, 0 disputes, verified Stripe Connect"
    >
      <ShieldCheck size={13} className="shrink-0" />
      <span>
        Verified Organizer
        {!compact &&
          ` · ${qualification.completed_trips_count} trips · ${Number(qualification.avg_rating).toFixed(1)} ★`}
      </span>
    </span>
  );
}

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read receipt file"));
    reader.readAsDataURL(file);
  });
}

export function TripEscrowPanel({ trip }: { trip: Trip }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 30000);
    return () => window.clearInterval(id);
  }, []);

  const organizer = trip.organizer_id === user?.id;
  const pledges = trip.pledges || [];
  const myPledge = pledges.find((p) => p.user_id === user?.id);
  const unpaidPledges = pledges.filter((p) => p.status === "payment_failed");
  const paidPledges = pledges.filter((p) => p.status === "paid" || p.status === "partially_refunded");

  const refresh = () => cache.invalidateQueries({ queryKey: ["trip", trip.id] });

  const fixCard = useMutation({
    mutationFn: async () => {
      const res = await callTravelEscrow<{ checkout_url?: string }>("create_setup_checkout", {
        trip_id: trip.id,
        return_url: window.location.origin,
      });
      if (!res.checkout_url) throw new Error("Could not start card update");
      window.location.href = res.checkout_url;
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setupConnect = useMutation({
    mutationFn: async () => {
      const res = await callTravelEscrow<{ connect_verified?: boolean; onboarding_url?: string | null }>(
        "setup_organizer_connect",
        { return_url: window.location.origin }
      );
      if (res.onboarding_url) {
        window.location.href = res.onboarding_url;
      } else {
        toast.success(res.connect_verified ? "Stripe Connect verified for payouts." : "Stripe Connect account created.");
        await refresh();
      }
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const activeDeadline =
    trip.escrow_status === "funding"
      ? trip.payment_due_at
      : trip.escrow_status === "booking_window" || trip.escrow_status === "signoff_window"
        ? trip.booking_deadline_at
        : null;
  const countdown = formatCountdown(activeDeadline, nowMs);

  const totalHeldCents = paidPledges.reduce(
    (sum, p) => sum + Number(p.amount_cents) - Number(p.refunded_cents || 0),
    0
  );
  const totalTransferredCents = (trip.items || []).reduce(
    (sum, i) => sum + Number(i.transferred_cents || 0),
    0
  );

  return (
    <div className="space-y-4">
      {/* Timer & Status Banner */}
      <section className="file-panel space-y-3 p-5" aria-label="Travel escrow status">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-muted-foreground">
              <ShieldCheck size={14} className="text-emerald-500" /> Escrow protection · Stripe Test Mode
            </p>
            <h3 className="ether-title text-xl">{escrowStatusLabel(trip.escrow_status)}</h3>
          </div>
          {countdown && (
            <div
              className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1.5 text-xs font-semibold"
              aria-label="Escrow countdown timer"
            >
              <Clock size={14} />
              <span>
                {trip.escrow_status === "funding" ? "Charges in " : "48h booking timer: "}
                {countdown}
              </span>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 text-sm">
          <div className="rounded-xl border border-border/70 p-3">
            <p className="text-xs text-muted-foreground">Per-traveler share</p>
            <p className="text-lg font-semibold">
              {money(Number(trip.seat_price_cents || 0))}
              {trip.organizer_margin_bps ? (
                <span className="block text-xs font-normal text-muted-foreground whitespace-nowrap">
                  +{trip.organizer_margin_bps / 100}% fee
                </span>
              ) : null}
            </p>
          </div>
          <div className="rounded-xl border border-border/70 p-3">
            <p className="text-xs text-muted-foreground">Held on platform</p>
            <p className="text-lg font-semibold">{money(Math.max(0, totalHeldCents - totalTransferredCents))}</p>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-xl border border-border/70 p-3">
            <p className="text-xs text-muted-foreground">Released to organizer</p>
            <p className="text-lg font-semibold">{money(totalTransferredCents)}</p>
          </div>
        </div>

        <p className="text-xs text-muted-foreground leading-relaxed">
          Cards are saved at pledge and charged at the due date. Receipts are locked with SHA-256 on upload,
          require 2/3 of paid travelers to sign off within 24h before funds transfer, and unapproved funds
          auto-refund pro rata when the 48h booking clock expires.
        </p>

        {/* Unpaid / Failed-Charge Grace Warning visible to everyone */}
        {unpaidPledges.length > 0 && (
          <div
            role="alert"
            className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-sm space-y-2"
          >
            <div className="flex items-center gap-2 font-medium text-amber-800 dark:text-amber-300">
              <AlertTriangle size={16} className="shrink-0" />
              <span>
                {unpaidPledges.length} traveler{unpaidPledges.length > 1 ? "s" : ""} unpaid — 48h grace window active
              </span>
            </div>
            <ul className="space-y-1 text-xs text-muted-foreground">
              {unpaidPledges.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>
                    <strong className="text-foreground">{p.display_name || "Traveler"}</strong> ·{" "}
                    {p.last_payment_error || "Card declined"}
                  </span>
                  <span className="font-medium">
                    Grace left: {formatCountdown(p.grace_deadline_at, nowMs) || "48h"}
                  </span>
                </li>
              ))}
            </ul>
            {myPledge?.status === "payment_failed" && (
              <Button
                size="sm"
                className="min-h-11 gap-2"
                disabled={fixCard.isPending}
                onClick={() => fixCard.mutate()}
              >
                <CreditCard size={15} />
                {fixCard.isPending ? "Opening Stripe…" : "Fix payment method to keep your spot"}
              </Button>
            )}
          </div>
        )}

        {/* Organizer Stripe Connect setup */}
        {organizer && !trip.organizer_qualification?.connect_verified && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/40 p-3 text-xs">
            <span>Connect Stripe to receive instant transfers when travelers sign off on receipts.</span>
            <Button size="sm" variant="outline" className="min-h-11" disabled={setupConnect.isPending} onClick={() => setupConnect.mutate()}>
              {setupConnect.isPending ? "Opening…" : "Set up Stripe Connect"}
            </Button>
          </div>
        )}

        {/* Pledges roster */}
        {pledges.length > 0 && (
          <div className="space-y-2 pt-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Traveler pledges ({pledges.length})
            </p>
            <ul className="space-y-2 text-sm">
              {pledges.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 pb-2">
                  <div className="min-w-0">
                    <span className="font-medium">{p.display_name || "Creative"}</span>
                    {p.card_last4 && (
                      <span className="ml-2 text-xs text-muted-foreground">
                        {p.card_brand || "Card"} •••• {p.card_last4}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="font-medium">{money(p.amount_cents)}</span>
                    <span
                      className={
                        p.status === "paid"
                          ? "rounded-full bg-emerald-500/15 px-2 py-0.5 text-emerald-700 dark:text-emerald-300"
                          : p.status === "payment_failed"
                            ? "rounded-full bg-amber-500/15 px-2 py-0.5 text-amber-800 dark:text-amber-300"
                            : "rounded-full bg-muted px-2 py-0.5 text-muted-foreground"
                      }
                    >
                      {pledgeStatusLabel(p.status)}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        )}
      </section>

      {/* Escrow Receipts & 2/3 Group Sign-Off */}
      {(trip.items || []).length > 0 && (
        <section className="space-y-3" aria-label="Escrow receipts and group sign-off">
          <h3 className="ether-title text-xl">Verified receipts & 2/3 sign-off</h3>
          {(trip.items || []).map((item) => (
            <EscrowReceiptCard
              key={item.id}
              trip={trip}
              item={item}
              organizer={organizer}
              isPaidVoter={Boolean(myPledge && (myPledge.status === "paid" || myPledge.status === "partially_refunded") && !organizer)}
              nowMs={nowMs}
              onChanged={refresh}
            />
          ))}
        </section>
      )}

      {/* Post-Trip Organizer Rating (completed trips, paid non-organizer travelers) */}
      {trip.status === "completed" && !organizer && myPledge && (myPledge.status === "paid" || myPledge.status === "partially_refunded") && (
        <TripRatingCard trip={trip} onRated={refresh} />
      )}
    </div>
  );
}

function EscrowReceiptCard({
  trip,
  item,
  organizer,
  isPaidVoter,
  nowMs,
  onChanged,
}: {
  trip: Trip;
  item: TripItem;
  organizer: boolean;
  isPaidVoter: boolean;
  nowMs: number;
  onChanged: () => void;
}) {
  const { user } = useAuth();
  const [vendor, setVendor] = useState("");
  const [refCode, setRefCode] = useState("");
  const [actualRaw, setActualRaw] = useState((item.estimate_cents / 100).toFixed(2));
  const [file, setFile] = useState<File | null>(null);
  const [flagging, setFlagging] = useState(false);
  const [reason, setReason] = useState("");

  const canUpload =
    organizer &&
    !item.receipt_sha256 &&
    (trip.escrow_status === "booking_window" || trip.escrow_status === "signoff_window");

  const upload = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error("Choose a PDF, PNG, or JPEG receipt file");
      const cents = parseCents(actualRaw);
      if (cents === null || cents <= 0) throw new Error("Enter a valid receipt amount");
      const b64 = await readFileAsBase64(file);
      return callTravelEscrow("upload_receipt", {
        trip_id: trip.id,
        item_id: item.id,
        file_base64: b64,
        content_type: file.type || "image/png",
        file_name: file.name,
        vendor_name: vendor,
        booking_reference: refCode,
        actual_cents: cents,
        booked_starts_on: trip.starts_on,
        booked_ends_on: trip.ends_on,
        is_refundable: false,
      });
    },
    onSuccess: () => {
      toast.success("Receipt uploaded and locked (SHA-256). 24h group sign-off started.");
      setFile(null);
      onChanged();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const vote = useMutation({
    mutationFn: (payload: { approved: boolean; dispute_reason?: string }) =>
      callTravelEscrow<{ receipt_status: string; stripe_transfer_id?: string }>("vote_receipt", {
        trip_id: trip.id,
        item_id: item.id,
        ...payload,
      }),
    onSuccess: (res) => {
      setFlagging(false);
      setReason("");
      if (res.receipt_status === "transferred") {
        toast.success("2/3 sign-off reached — funds transferred to organizer.");
      } else if (res.receipt_status === "disputed") {
        toast("Receipt flagged as disputed. Transfer frozen.");
      } else {
        toast.success("Vote recorded.");
      }
      onChanged();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const openReceipt = useMutation({
    mutationFn: async () => {
      const res = await callTravelEscrow<{ signed_url: string }>("get_receipt_url", {
        trip_id: trip.id,
        item_id: item.id,
      });
      window.open(res.signed_url, "_blank", "noopener,noreferrer");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const myVote = item.votes.find((v) => v.user_id === user?.id);
  const approveCount = item.votes.filter((v) => v.approved).length;
  const eligible = item.eligible_voter_count || 0;
  const signoffLeft = formatCountdown(item.signoff_deadline_at, nowMs);

  return (
    <article className="file-panel space-y-3 p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="font-medium">{item.label}</h4>
          <p className="text-xs text-muted-foreground">
            Estimate: {money(item.estimate_cents)}
            {item.actual_cents ? ` · Actual: ${money(item.actual_cents)}` : ""}
          </p>
        </div>
        <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium">
          {receiptStatusLabel(item.receipt_status)}
        </span>
      </div>

      {item.receipt_sha256 && (
        <div className="rounded-xl border border-border/70 bg-muted/30 p-3 text-xs space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-foreground">
              {item.vendor_name} · Ref {item.booking_reference}
            </span>
            <Button size="sm" variant="outline" className="h-8 text-xs" disabled={openReceipt.isPending} onClick={() => openReceipt.mutate()}>
              <FileCheck2 size={13} className="mr-1" /> View receipt
            </Button>
          </div>
          <p className="text-muted-foreground">
            Immutable SHA-256: <code>{item.receipt_sha256.slice(0, 16)}…</code>
            {item.receipt_status === "pending_signoff" && signoffLeft ? ` · Sign-off closes in ${signoffLeft}` : ""}
          </p>
          <p className="text-muted-foreground">
            Sign-offs: <strong>{approveCount}</strong> / {eligible} paid travelers (needs 2/3)
          </p>
          {item.stripe_transfer_id && (
            <p className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-medium">
              <CheckCircle2 size={13} /> Transferred {money(item.transferred_cents || item.actual_cents || 0)}
            </p>
          )}
        </div>
      )}

      {isPaidVoter && item.receipt_status === "pending_signoff" && !myVote && (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              className="min-h-11 gap-1.5"
              disabled={vote.isPending}
              onClick={() => vote.mutate({ approved: true })}
            >
              <CheckCircle2 size={15} /> Approve receipt
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="min-h-11 gap-1.5"
              disabled={vote.isPending}
              onClick={() => setFlagging((v) => !v)}
            >
              <XCircle size={15} /> Flag issue
            </Button>
          </div>
          {flagging && (
            <form
              className="space-y-2"
              onSubmit={(e) => {
                e.preventDefault();
                vote.mutate({ approved: false, dispute_reason: reason });
              }}
            >
              <Textarea
                rows={2}
                required
                maxLength={500}
                placeholder="Describe what's wrong with this receipt (wrong dates, overcharge, fake confirmation)…"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
              <Button size="sm" variant="destructive" className="min-h-11" disabled={vote.isPending}>
                Submit dispute flag
              </Button>
            </form>
          )}
        </div>
      )}

      {myVote && (
        <p className="text-xs text-muted-foreground">
          You voted: <strong>{myVote.approved ? "Approved" : "Flagged"}</strong>
        </p>
      )}

      {canUpload && (
        <form
          className="space-y-2.5 rounded-xl border border-dashed border-border p-3"
          onSubmit={(e) => {
            e.preventDefault();
            upload.mutate();
          }}
        >
          <p className="text-xs font-medium">Upload locked receipt (cannot be edited after upload)</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <Label htmlFor={`vendor-${item.id}`}>Vendor name</Label>
              <Input
                id={`vendor-${item.id}`}
                required
                maxLength={120}
                placeholder="e.g. Kyoto Heritage Ryokan"
                value={vendor}
                onChange={(e) => setVendor(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor={`ref-${item.id}`}>Booking reference</Label>
              <Input
                id={`ref-${item.id}`}
                required
                maxLength={120}
                placeholder="e.g. RYK-2027-001"
                value={refCode}
                onChange={(e) => setRefCode(e.target.value)}
              />
            </div>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <Label htmlFor={`actual-${item.id}`}>Actual paid (USD)</Label>
              <Input
                id={`actual-${item.id}`}
                required
                inputMode="decimal"
                value={actualRaw}
                onChange={(e) => setActualRaw(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor={`file-${item.id}`}>Receipt file (PDF/PNG/JPG)</Label>
              <Input
                id={`file-${item.id}`}
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                required
                onChange={(e) => setFile(e.target.files?.[0] || null)}
              />
            </div>
          </div>
          <Button size="sm" className="min-h-11 gap-1.5" disabled={upload.isPending}>
            <Upload size={15} />
            {upload.isPending ? "Uploading & hashing…" : "Upload & lock receipt"}
          </Button>
        </form>
      )}
    </article>
  );
}

function TripRatingCard({ trip, onRated }: { trip: Trip; onRated: () => void }) {
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");

  const submit = useMutation({
    mutationFn: () => discovery.tripRate(trip.id, rating, comment),
    onSuccess: () => {
      toast.success("Thanks for rating the organizer.");
      onRated();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (trip.my_rating) {
    return (
      <section className="file-panel space-y-2 p-4" aria-label="Your trip rating">
        <p className="text-xs uppercase tracking-widest text-muted-foreground">Post-trip rating</p>
        <p className="text-sm font-medium">
          You rated this organizer {trip.my_rating.rating} / 5 ★
        </p>
        {trip.my_rating.comment && (
          <p className="text-sm text-muted-foreground">“{trip.my_rating.comment}”</p>
        )}
      </section>
    );
  }

  return (
    <section className="file-panel space-y-3 p-4" aria-label="Rate the organizer">
      <div>
        <p className="text-xs uppercase tracking-widest text-muted-foreground">Trip completed</p>
        <h4 className="font-medium">Rate the organizer</h4>
        <p className="text-xs text-muted-foreground">
          Ratings from paid travelers determine Verified Organizer status (3+ trips, 4.5+ average).
        </p>
      </div>
      <div className="flex gap-1.5">
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`Rate ${n} stars`}
            onClick={() => setRating(n)}
            className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl border ${
              n <= rating ? "border-amber-500 bg-amber-500/15 text-amber-500" : "border-border text-muted-foreground"
            }`}
          >
            <Star size={18} fill={n <= rating ? "currentColor" : "none"} />
          </button>
        ))}
      </div>
      <Textarea
        rows={2}
        maxLength={1000}
        placeholder="How did the trip and receipts go? (optional)"
        value={comment}
        onChange={(e) => setComment(e.target.value)}
      />
      <Button className="min-h-11" disabled={submit.isPending} onClick={() => submit.mutate()}>
        {submit.isPending ? "Submitting…" : "Submit rating"}
      </Button>
    </section>
  );
}
