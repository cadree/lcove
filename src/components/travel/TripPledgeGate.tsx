import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { Lock, ShieldCheck, CreditCard, ExternalLink, Clock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { TripPledgePreview } from "@/lib/creativeDiscovery";
import { money, safeWebLink } from "@/lib/tripMoney";
import { tripRange } from "@/lib/tripDates";
import { callTravelEscrow, formatCountdown } from "@/lib/travelEscrow";
import { OrganizerBadge } from "@/components/travel/TripEscrowPanel";

export function TripPledgeGate({
  preview,
  onUnlocked,
}: {
  preview: TripPledgePreview;
  onUnlocked: () => void;
}) {
  const [starting, setStarting] = useState(false);

  const startSetup = useMutation({
    mutationFn: async () => {
      setStarting(true);
      const res = await callTravelEscrow<{ checkout_url?: string }>("create_setup_checkout", {
        trip_id: preview.id,
        return_url: window.location.origin,
      });
      if (!res.checkout_url) throw new Error("Could not open Stripe card setup");
      window.location.href = res.checkout_url;
    },
    onError: (e: Error) => {
      setStarting(false);
      toast.error(e.message);
    },
  });

  const dueCountdown = formatCountdown(preview.payment_due_at);
  const dueDateLabel = preview.payment_due_at
    ? new Date(preview.payment_due_at).toLocaleString(undefined, {
        month: "short",
        day: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : "Due date";

  return (
    <div className="space-y-4">
      <section className="file-panel space-y-4 p-5" aria-label="Pledge required to enter group chat">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs uppercase tracking-widest text-muted-foreground">
              <Lock size={13} /> Escrow-protected trip · Pledge required
            </p>
            <h2 className="ether-title text-2xl">{preview.title}</h2>
            <p className="text-sm text-muted-foreground">
              {preview.city_label} · {tripRange(preview.starts_on, preview.ends_on)}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span>Organized by <strong className="font-medium">{preview.organizer_name}</strong></span>
          <OrganizerBadge qualification={preview.organizer_qualification} />
        </div>

        {preview.notes && (
          <p className="whitespace-pre-wrap text-sm text-muted-foreground">{preview.notes}</p>
        )}

        <div className="rounded-2xl border border-border bg-muted/40 p-4 space-y-2.5 text-sm">
          <div className="flex items-center gap-2 font-medium">
            <ShieldCheck size={16} className="shrink-0 text-emerald-500" />
            <span>Save your card now — $0 charged today</span>
          </div>
          <p className="text-muted-foreground text-xs leading-relaxed">
            Entering the group chat requires pledging your share. Your card is saved via Stripe and
            charged only on <strong>{dueDateLabel}</strong> ({dueCountdown ? `in ${dueCountdown}` : "at due date"})
            if at least {preview.min_travelers} travelers join. At the due date, the organizer has 48 hours
            to upload receipts; funds release per receipt only after 2/3 of paid travelers sign off within 24h,
            and anything unapproved auto-refunds.
          </p>
        </div>

        <div className="rounded-2xl border border-border p-4 space-y-2 text-sm" aria-label="Itemized pledge breakdown">
          <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
            Your pledge breakdown
          </p>
          <div className="flex justify-between gap-2">
            <span>Trip share</span>
            <span className="font-medium">{money(preview.seat_price_cents || 0)}</span>
          </div>
          {preview.organizer_margin_bps > 0 && (
            <div className="flex justify-between gap-2 text-muted-foreground">
              <span>Verified Organizer Fee ({(preview.organizer_margin_bps / 100).toFixed(0)}%)</span>
              <span>{money(preview.organizer_margin_cents)}</span>
            </div>
          )}
          <div className="flex justify-between gap-2 border-t border-border pt-2 text-base font-semibold">
            <span>Total charged on due date</span>
            <span>{money(preview.total_pledge_cents)}</span>
          </div>
        </div>

        {preview.items.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">
              Itemized quotes ({preview.items.length})
            </p>
            <ul className="space-y-2 text-sm">
              {preview.items.map((item) => {
                const link = safeWebLink(item.quote_url);
                return (
                  <li key={item.id} className="flex items-center justify-between gap-2 rounded-xl border border-border/60 px-3 py-2">
                    <span className="min-w-0 truncate">
                      {item.label}
                      {link && (
                        <a href={link} target="_blank" rel="noreferrer" className="ml-2 inline-flex items-center gap-0.5 text-xs underline text-muted-foreground">
                          Quote <ExternalLink size={11} />
                        </a>
                      )}
                    </span>
                    <span className="shrink-0 font-medium">{money(item.estimate_cents)}</span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {preview.payment_due_at && (
          <p className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
            <Clock size={13} /> Payment due: {dueDateLabel}
          </p>
        )}

        {preview.can_pledge ? (
          <Button
            className="h-auto min-h-11 w-full whitespace-normal py-3 text-center gap-2"
            disabled={starting || startSetup.isPending}
            onClick={() => startSetup.mutate()}
          >
            <CreditCard size={16} className="shrink-0" />
            <span>
              {starting || startSetup.isPending
                ? "Opening Stripe…"
                : `Save card & pledge ${money(preview.total_pledge_cents)}`}
            </span>
          </Button>
        ) : (
          <p className="rounded-xl bg-muted p-3 text-sm text-muted-foreground">
            {preview.is_member
              ? "Your pledge is saved."
              : "Ask the organizer to invite you or approve your join request first, then pledge your share to unlock the group chat."}
          </p>
        )}
        {preview.is_member && (
          <Button variant="outline" className="w-full min-h-11" onClick={onUnlocked}>
            Open trip
          </Button>
        )}
      </section>
    </div>
  );
}
