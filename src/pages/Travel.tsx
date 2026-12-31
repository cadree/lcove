import { ReportDialog } from "@/components/safety/ReportDialog";
import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Plane, Plus, MessageCircle, Lock } from "lucide-react";
import PageLayout from "@/components/layout/PageLayout";
import { CityInput } from "@/components/city/CityInput";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { discovery, type Trip, type TripItem, type TripVisibility } from "@/lib/creativeDiscovery";
import { money, parseCents, safeWebLink } from "@/lib/tripMoney";
import { resolveCity } from "@/lib/cities";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { readNumber } from "@/lib/numberField";
import { TripJoinButton } from "@/components/travel/TripJoinButton";
import { TripRequestsPanel } from "@/components/travel/TripRequestsPanel";
import { TripBoard } from "@/components/travel/TripBoard";
import { TripInviteAnswer } from "@/components/travel/TripInviteAnswer";
import { TripInvitesPanel } from "@/components/travel/TripInvitesPanel";
import { TripSubchatsPanel } from "@/components/travel/TripSubchatsPanel";
import { useTripSubchats } from "@/hooks/useTripSubchats";
import { VISIBILITY_COPY, rpcMissing } from "@/lib/tripJoin";
import { supabase } from "@/integrations/supabase/client";
import { canComplete, todayIso, tripDatesError, tripRange, tripStatus } from "@/lib/tripDates";
import { OrganizerBadge, TripEscrowPanel } from "@/components/travel/TripEscrowPanel";
import { TripPledgeGate } from "@/components/travel/TripPledgeGate";
import { callTravelEscrow, escrowStatusLabel } from "@/lib/travelEscrow";

export default function Travel() {
  const { user } = useAuth();
  const cache = useQueryClient();
  const [params, setParams] = useSearchParams();
  const selected = params.get("trip");
  const [reportOrganizer, setReportOrganizer] = useState<string | null>(null);
  const [city, setCity] = useState(params.get("city") || "");
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [create, setCreate] = useState(false);
  useEffect(() => {
    if (params.get("action") !== "create" || !user) return;
    setCreate(true);
    const next = new URLSearchParams(params);
    next.delete("action");
    setParams(next, { replace: true });
  }, [params, user, setParams]);
  const trips = useQuery({
    queryKey: ["trips", user?.id, city, start, end],
    queryFn: () =>
      discovery.trips(
        city.trim() ? resolveCity(city).city_key : null,
        start || null,
        end || null
      ),
    enabled: !!user,
  });
  const myInvites = useQuery({
    queryKey: ["my-trip-invites", user?.id],
    queryFn: () => discovery.tripInvites(null),
    enabled: !!user,
    retry: false,
  });
  const escrowFeature = useQuery({
    queryKey: ["travel-escrow-enabled", user?.id],
    queryFn: () => discovery.travelEscrowEnabled(),
    enabled: !!user,
    staleTime: 30_000,
    retry: false,
  });
  const escrowFeatureEnabled = Boolean(escrowFeature.data);
  const pendingInvite = (myInvites.data || []).find((i) => i.trip_id === selected);
  const escrowSession = params.get("escrow_session");
  useEffect(() => {
    if (!escrowFeatureEnabled || !selected || !escrowSession || !user) return;
    let active = true;
    callTravelEscrow("confirm_setup", { trip_id: selected, session_id: escrowSession })
      .then(async () => {
        if (!active) return;
        toast.success("Card saved — your spot is pledged and the group chat is unlocked.");
        const next = new URLSearchParams(params);
        next.delete("escrow_session");
        setParams(next, { replace: true });
        await Promise.all([
          cache.invalidateQueries({ queryKey: ["trip", selected] }),
          cache.invalidateQueries({ queryKey: ["trip-pledge-preview", selected] }),
          cache.invalidateQueries({ queryKey: ["trips"] }),
          cache.invalidateQueries({ queryKey: ["conversations"] }),
        ]);
      })
      .catch((e: Error) => {
        if (active) toast.error(e.message);
      });
    return () => {
      active = false;
    };
  }, [escrowFeatureEnabled, selected, escrowSession, user, params, setParams, cache]);

  const trip = useQuery({
    queryKey: ["trip", selected, user?.id],
    queryFn: () => discovery.trip(selected!),
    enabled: !!selected && !!user,
    refetchInterval: 15000,
    retry: false,
  });
  const pledgePreview = useQuery({
    queryKey: ["trip-pledge-preview", selected, user?.id],
    queryFn: () => discovery.tripPledgePreview(selected!),
    enabled: escrowFeatureEnabled && !!selected && !!user && trip.isError,
    retry: false,
  });
  return (
    <PageLayout>
      <div className="mx-auto max-w-3xl space-y-5 px-4 py-5">
        <header className="flex items-center justify-between">
          <div>
            <Link
              className="inline-flex min-h-11 items-center gap-2 text-sm text-muted-foreground"
              to="/explore?section=people"
            >
              <ArrowLeft size={16} /> Discover
            </Link>
            <h1 className="ether-title text-3xl">Let’s travel</h1>
          </div>
          <Button onClick={() => setCreate(true)} disabled={!user}>
            <Plus size={18} /> Plan a trip
          </Button>
        </header>
        <p className="rounded-2xl border border-border bg-muted/40 p-4 text-sm">
          {escrowFeatureEnabled
            ? "Meet creatives heading to the same city. Escrow-protected trips save your card at pledge (charged on the due date), give the organizer 48h to upload locked receipts, and require 2/3 group sign-off before funds release — or auto-refund."
            : "Meet creatives heading to the same city. Plan the budget together, coordinate in the trip chat, and track shared expenses."}
        </p>
        {selected ? (
          <>
            <Button variant="outline" onClick={() => setParams({})}>
              All trips
            </Button>
            {trip.isPending ? (
              <p role="status">Loading trip…</p>
            ) : escrowFeatureEnabled && trip.isError && pledgePreview.data?.escrow_enabled ? (
              <TripPledgeGate
                preview={pledgePreview.data}
                onUnlocked={() => {
                  trip.refetch();
                  pledgePreview.refetch();
                }}
              />
            ) : trip.isError && pendingInvite ? (
              <section className="file-panel space-y-3 p-5" aria-label="Trip invite">
                <p className="text-xs uppercase tracking-widest text-muted-foreground">Private trip · You're invited</p>
                <h2 className="ether-title text-2xl">{pendingInvite.trip_title}</h2>
                <p className="text-sm text-muted-foreground">
                  Accept to join the trip, its group chat and the shared budget. The travelers will see your profile.
                </p>
                <TripInviteAnswer tripId={pendingInvite.trip_id} onJoined={() => trip.refetch()} />
              </section>
            ) : trip.isError ? (
              <p role="alert">
                Unable to load this trip. You may need to join first.{" "}
                <button className="underline" onClick={() => trip.refetch()}>
                  Retry
                </button>
              </p>
            ) : (
              trip.data && (
                <TripDetail trip={trip.data} onLeave={() => setParams({})} />
              )
            )}
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              <div className="col-span-2 sm:col-span-1">
                <Label htmlFor="travel-city">Destination</Label>
                <CityInput
                  id="travel-city"
                  value={city}
                  onChange={setCity}
                  placeholder="Any city"
                />
              </div>
              <div>
                <Label htmlFor="travel-start">From</Label>
                <Input
                  id="travel-start"
                  type="date"
                  value={start}
                  onChange={(e) => setStart(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="travel-end">Through</Label>
                <Input
                  id="travel-end"
                  type="date"
                  value={end}
                  onChange={(e) => setEnd(e.target.value)}
                />
              </div>
            </div>
            {!user ? (
              <Link to="/auth" className="underline">
                Sign in to join or plan a trip
              </Link>
            ) : trips.isPending ? (
              <p role="status">Finding trips…</p>
            ) : trips.isError ? (
              <p role="alert">
                Travel planning is unavailable.{" "}
                <button className="underline" onClick={() => trips.refetch()}>
                  Retry
                </button>
              </p>
            ) : !trips.data?.length ? (
              <p className="py-8 text-center text-muted-foreground">
                No matching trips yet. Start one with a destination and dates.
              </p>
            ) : (
              trips.data.map((t) => (
                <article key={t.id} className="file-panel space-y-3 p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-widest text-muted-foreground">
                        {t.city_label}
                        {t.visibility === "private" ? " · Private" : ""}
                      </p>
                      <h2 className="ether-title text-xl">{t.title}</h2>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {t.escrow_enabled && t.seat_price_cents && (
                          <span className="rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-medium">
                            {money(t.seat_price_cents)}/seat · {escrowStatusLabel(t.escrow_status)}
                          </span>
                        )}
                        {t.organizer_qualified && (
                          <OrganizerBadge
                            qualification={{
                              user_id: t.organizer_id,
                              completed_trips_count: t.organizer_completed_trips || 3,
                              avg_rating: t.organizer_avg_rating || 4.5,
                              ratings_count: 3,
                              dispute_count: 0,
                              connect_verified: true,
                              qualified_for_margin: true,
                            }}
                          />
                        )}
                      </div>
                      {t.invited && !t.joined && (
                        <p className="text-sm">The organizer invited you.</p>
                      )}
                    </div>
                    <Plane size={20} />
                  </div>
                  <p className="text-sm">
                    {tripRange(t.starts_on, t.ends_on)} · {t.member_count}/{t.capacity}{" "}
                    travelers · {tripStatus(t.status)}
                  </p>
                  <p className="whitespace-pre-wrap text-sm text-muted-foreground">
                    {t.notes}
                  </p>
                  <p className="text-sm">
                    Travelers: {t.roster.map((m) => m.display_name).join(", ")}
                  </p>
                  {t.organizer_id !== user?.id && (
                    <button
                      className="min-h-11 text-sm underline"
                      onClick={() => setReportOrganizer(t.organizer_id)}
                    >
                      Report organizer
                    </button>
                  )}
                  <TripJoinButton trip={t} onOpen={() => setParams({ trip: t.id })} />
                </article>
              ))
            )}
          </>
        )}
        {reportOrganizer && (
          <ReportDialog
            open
            onOpenChange={(open) => {
              if (!open) setReportOrganizer(null);
            }}
            targetType="profile"
            targetId={reportOrganizer}
          />
        )}
        <CreateTrip
          escrowFeatureEnabled={escrowFeatureEnabled}
          initialCity={city}
          open={create}
          onOpenChange={setCreate}
          onCreated={(id) => setParams({ trip: id })}
        />
      </div>
    </PageLayout>
  );
}

function CreateTrip({
  initialCity,
  open,
  onOpenChange,
  onCreated,
  escrowFeatureEnabled,
}: {
  initialCity: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onCreated: (id: string) => void;
  escrowFeatureEnabled: boolean;
}) {
  const cache = useQueryClient();
  const [city, setCity] = useState(initialCity);
  const [start, setStart] = useState("");
  const [visibility, setVisibility] = useState<TripVisibility>("public");
  const [escrowEnabled, setEscrowEnabled] = useState(escrowFeatureEnabled);
  useEffect(() => {
    if (!escrowFeatureEnabled) setEscrowEnabled(false);
    else if (open) setEscrowEnabled(true);
  }, [escrowFeatureEnabled, open]);
  const [marginBps, setMarginBps] = useState(0);
  const myBadge = useQuery({
    queryKey: ["my-organizer-badge"],
    queryFn: () => discovery.organizerBadge(null),
    enabled: open,
    retry: false,
  });
  const requestId = useRef(crypto.randomUUID());
  useEffect(() => {
    if (open) setCity(initialCity);
  }, [open, initialCity]);
  const mutation = useMutation({
    mutationFn: async (data: Record<string, unknown>) => {
      const payload = { ...data, request_id: requestId.current };
      try {
        return await discovery.tripCreate({ ...payload, visibility });
      } catch (error) {
        // Web before the EE-48 migration: public trips still work the old way.
        if (!rpcMissing(error, "creative_trip_create") || visibility === "private") throw error;
        return discovery.tripAction("create", null, payload);
      }
    },
    onSuccess: async (t) => {
      await cache.invalidateQueries({ queryKey: ["trips"] });
      await cache.invalidateQueries({ queryKey: ["conversations"] });
      requestId.current = crypto.randomUUID();
      setVisibility("public");
      onOpenChange(false);
      onCreated(t.id);
    },
    onError: (e: Error) => toast.error(e.message),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Plan a creative trip</DialogTitle>
          <DialogDescription>
            A planning group, not a reservation. Include what you want to do,
            what’s shared and cancellation expectations.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const data = new FormData(e.currentTarget);
            const resolved = resolveCity(city);
            if (resolved.confidence !== "exact") {
              toast.error("Choose a destination from the city suggestions.");
              return;
            }
            const datesError = tripDatesError(String(data.get("start") ?? ""), String(data.get("end") ?? ""));
            if (datesError) {
              toast.error(datesError);
              return;
            }
            const capacity = readNumber(String(data.get("capacity") ?? ""), { label: "Maximum travelers", min: 2, max: 20, integer: true });
            if (capacity.error) {
              toast.error(capacity.error);
              return;
            }
            let seatCents: number | null = null;
            let minTravelers = 2;
            let dueIso: string | null = null;
            if (escrowEnabled) {
              seatCents = parseCents(String(data.get("seat_price") ?? ""));
              if (seatCents === null || seatCents < 100) {
                toast.error("Enter a per-traveler share of at least $1.00.");
                return;
              }
              const minT = readNumber(String(data.get("min_travelers") ?? "2"), {
                label: "Minimum travelers",
                min: 2,
                max: capacity.value,
                integer: true,
              });
              if (minT.error) {
                toast.error(minT.error);
                return;
              }
              minTravelers = minT.value;
              const dueRaw = String(data.get("payment_due") ?? "");
              if (!dueRaw) {
                toast.error("Choose a payment due date.");
                return;
              }
              dueIso = new Date(`${dueRaw}T23:59:00Z`).toISOString();
            }
            mutation.mutate({
              title: data.get("title"),
              city_key: resolved.city_key,
              city_label: resolved.city_display,
              starts_on: data.get("start"),
              ends_on: data.get("end"),
              capacity: capacity.value,
              notes: data.get("notes"),
              escrow_enabled: escrowEnabled,
              ...(escrowEnabled
                ? {
                    seat_price_cents: seatCents,
                    min_travelers: minTravelers,
                    payment_due_at: dueIso,
                    organizer_margin_bps: myBadge.data?.qualified_for_margin ? marginBps : 0,
                  }
                : {}),
            });
          }}
        >
          <div>
            <Label htmlFor="trip-title">Trip name</Label>
            <Input
              id="trip-title"
              name="title"
              required
              minLength={3}
              maxLength={100}
              placeholder="A creative weekend in Atlanta"
            />
          </div>
          <div>
            <Label htmlFor="trip-city">City</Label>
            <CityInput id="trip-city" value={city} onChange={setCity} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="trip-start">Arrival</Label>
              <Input id="trip-start" name="start" type="date" min={todayIso()} value={start} onChange={(e) => setStart(e.target.value)} required />
            </div>
            <div>
              <Label htmlFor="trip-end">Departure</Label>
              <Input id="trip-end" name="end" type="date" min={start || todayIso()} required />
            </div>
          </div>
          <div>
            <Label htmlFor="trip-capacity">
              Maximum travelers, including you
            </Label>
            <Input
              id="trip-capacity"
              name="capacity"
              type="number"
              min={2}
              max={20}
              step={1}
              defaultValue={4}
              required
            />
          </div>
          <fieldset>
            <legend className="text-sm font-medium leading-none">Who can join</legend>
            <div role="radiogroup" aria-label="Who can join" className="mt-2 grid grid-cols-2 gap-2">
              {(["public", "private"] as const).map((v) => (
                <button
                  key={v}
                  type="button"
                  role="radio"
                  aria-checked={visibility === v}
                  onClick={() => setVisibility(v)}
                  className={`min-h-11 rounded-2xl border p-3 text-left text-sm ${visibility === v ? "border-[#faf4ed] bg-[#faf4ed] text-[#1d1a22]" : "border-border bg-white/5"}`}
                >
                  <span className="flex items-center gap-1.5 font-medium">
                    {v === "private" && <Lock size={14} />}
                    {VISIBILITY_COPY[v].label}
                  </span>
                  <span className={`mt-1 block text-xs ${visibility === v ? "text-[#1d1a22]/70" : "text-muted-foreground"}`}>{VISIBILITY_COPY[v].detail}</span>
                </button>
              ))}
            </div>
          </fieldset>
          {escrowFeatureEnabled && (
          <div className="space-y-3 rounded-2xl border border-border bg-muted/30 p-3.5">
            <label className="flex items-center justify-between gap-2 text-sm font-medium cursor-pointer">
              <span>Escrow protection (save card at pledge, charge at due date)</span>
              <input
                type="checkbox"
                checked={escrowEnabled}
                onChange={(e) => setEscrowEnabled(e.target.checked)}
                className="h-4 w-4"
              />
            </label>
            {escrowEnabled && (
              <div className="space-y-3 pt-1">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="trip-seat-price">Share per traveler (USD)</Label>
                    <Input
                      id="trip-seat-price"
                      name="seat_price"
                      inputMode="decimal"
                      placeholder="250.00"
                      required
                    />
                  </div>
                  <div>
                    <Label htmlFor="trip-min-travelers">Min travelers</Label>
                    <Input
                      id="trip-min-travelers"
                      name="min_travelers"
                      type="number"
                      min={2}
                      max={20}
                      defaultValue={2}
                      required
                    />
                  </div>
                </div>
                <div>
                  <Label htmlFor="trip-due-date">Payment due date</Label>
                  <Input
                    id="trip-due-date"
                    name="payment_due"
                    type="date"
                    min={todayIso()}
                    required
                  />
                </div>
                {myBadge.data?.qualified_for_margin ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <Label htmlFor="trip-margin">Verified Organizer fee (10–15%)</Label>
                      <OrganizerBadge qualification={myBadge.data} compact />
                    </div>
                    <select
                      id="trip-margin"
                      value={marginBps}
                      onChange={(e) => setMarginBps(Number(e.target.value))}
                      className="flex h-11 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                    >
                      <option value={0}>0% (cost split only)</option>
                      <option value={1000}>10% organizer fee</option>
                      <option value={1200}>12% organizer fee</option>
                      <option value={1500}>15% organizer fee</option>
                    </select>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    Organizer profit margin (10–15%) unlocks after 3 completed trips with 3+ paid travelers each,
                    4.5+ rating, 0 disputes, and verified Stripe Connect ({myBadge.data?.completed_trips_count ?? 0}/3 trips).
                  </p>
                )}
              </div>
            )}
          </div>
          )}
          <div>
            <Label htmlFor="trip-notes">Plan & cancellation expectations</Label>
            <Textarea
              id="trip-notes"
              name="notes"
              maxLength={2000}
              required
              placeholder="Dates, room sharing, transport, and what happens if someone cancels. Don’t post addresses or booking codes here."
            />
          </div>
          <Button
            type="submit"
            disabled={mutation.isPending}
            className="w-full"
          >
            {mutation.isPending ? "Creating…" : "Create trip & group chat"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TripDetail({ trip, onLeave }: { trip: Trip; onLeave: () => void }) {
  const { user } = useAuth();
  const cache = useQueryClient();
  const me = trip.members.find((m) => m.user_id === user?.id);
  const organizer = trip.organizer_id === user?.id;
  const frozen = trip.items.some((i) => i.receipt_url);
  const closed = ["cancelled", "completed"].includes(trip.status);
  const isPrivate = trip.visibility === "private";
  const subchats = useTripSubchats(me ? trip.id : null);
  // Roles travelers set in the trip chat ("Chef"), shown when picking a sub chat crew.
  const roles = useQuery({
    queryKey: ["trip-chat-roles", trip.conversation_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("conversation_participants")
        .select("user_id, project_role_name")
        .eq("conversation_id", trip.conversation_id);
      if (error) throw error;
      return Object.fromEntries((data || []).map((r) => [r.user_id, r.project_role_name]));
    },
    enabled: !!me,
  });
  const people = Object.fromEntries(trip.members.map((m) => [m.user_id, m.display_name]));
  const travelers = trip.members.map((m) => ({ user_id: m.user_id, display_name: m.display_name, role: roles.data?.[m.user_id] ?? null }));
  const switchVisibility = useMutation({
    mutationFn: () => discovery.tripSetVisibility(trip.id, isPrivate ? "public" : "private"),
    onSuccess: async () => {
      await Promise.all(["trip", "trips"].map((key) => cache.invalidateQueries({ queryKey: [key] })));
      toast.success(isPrivate ? "Trip is public. People can ask to join." : "Trip is private. Only people you invite can join.");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const mutation = useMutation({
    mutationFn: ({
      action,
      data = {},
    }: {
      action: string;
      data?: Record<string, unknown>;
    }) => discovery.tripAction(action, trip.id, data),
    onSuccess: async (_, variables) => {
      await Promise.all([
        cache.invalidateQueries({ queryKey: ["trip", trip.id] }),
        cache.invalidateQueries({ queryKey: ["trips"] }),
        cache.invalidateQueries({ queryKey: ["conversations"] }),
      ]);
      if (variables.action === "leave") onLeave();
      else toast.success("Trip updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });
  const act = (action: string, data: Record<string, unknown> = {}) =>
    mutation.mutate({ action, data });
  const approved =
    trip.members.length >= 2 &&
    trip.total_cents > 0 &&
    trip.members.every((m) => m.approved_revision === trip.revision);
  const centsInput = (raw: FormDataEntryValue | null) => {
    const value = parseCents(String(raw));
    if (value === null)
      toast.error("Enter a valid amount with at most two decimal places.");
    return value;
  };
  return (
    <div className="space-y-5">
      <section className="file-panel space-y-3 p-5">
        <p className="text-xs uppercase tracking-widest text-muted-foreground">
          {trip.city_label} · {tripStatus(trip.status)}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="ether-title text-2xl">{trip.title}</h2>
          <OrganizerBadge qualification={trip.organizer_qualification} />
        </div>
        <p>
          {tripRange(trip.starts_on, trip.ends_on)}
        </p>
        <p className="whitespace-pre-wrap text-sm text-muted-foreground">
          {trip.notes}
        </p>
        {trip.visibility && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl bg-white/5 p-3 text-sm">
            <span className="flex min-w-0 flex-1 items-start gap-1.5">
              {isPrivate && <Lock size={14} className="mt-0.5 shrink-0" />}
              <span>
                <span className="font-medium">{VISIBILITY_COPY[trip.visibility].label}.</span>{" "}
                <span className="text-muted-foreground">{VISIBILITY_COPY[trip.visibility].detail}</span>
              </span>
            </span>
            {organizer && !closed && (
              <Button size="sm" variant="outline" className="min-h-11 rounded-full px-4" disabled={switchVisibility.isPending} onClick={() => switchVisibility.mutate()}>
                {isPrivate ? "Make public" : "Make private"}
              </Button>
            )}
          </div>
        )}
        <Link
          className="inline-flex min-h-11 items-center gap-2 underline"
          to={`/messages?conversation=${trip.conversation_id}`}
        >
          <MessageCircle size={18} /> Open group chat
        </Link>
      </section>
      {trip.escrow_enabled && <TripEscrowPanel trip={trip} />}
      {!closed && me && <TripRequestsPanel tripId={trip.id} organizer={organizer} />}
      {!closed && organizer && trip.visibility && (
        <TripInvitesPanel tripId={trip.id} memberIds={trip.members.map((m) => m.user_id)} isPrivate={isPrivate} />
      )}
      {me && <TripSubchatsPanel tripId={trip.id} organizer={organizer} closed={closed} travelers={travelers} />}
      {me && <TripBoard trip={trip} organizer={organizer} closed={closed} people={people} subchats={subchats.data || []} />}
      {!trip.escrow_enabled && (
      <section className="file-panel space-y-4 p-5">
        <div className="flex flex-wrap justify-between gap-3">
          <div>
            <p className="text-sm text-muted-foreground">
              Estimated group budget · USD · version {trip.revision}
            </p>
            <p className="text-3xl font-semibold">{money(trip.total_cents)}</p>
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Your equal share</p>
            <p className="text-2xl">{money(me?.share_cents || 0)}</p>
          </div>
        </div>
        <p className="text-sm">
          Pledged:{" "}
          {money(trip.members.reduce((sum, m) => sum + m.pledge_cents, 0))} ·
          Reported paid outside Ether:{" "}
          {money(
            trip.members.reduce((sum, m) => sum + m.reported_paid_cents, 0)
          )}
        </p>
        <p className="rounded-xl bg-muted p-3 text-sm">
          {approved
            ? "Everyone approved this budget. Arrange bookings and payment outside Ether, then record receipts below."
            : "Everyone must pledge their share and approve this version before an agreed booking can be recorded."}{" "}
          These are promises and self-reported records, not verified funds.
        </p>
        <ul className="space-y-3">
          {trip.members.map((m) => (
            <li key={m.user_id} className="border-b border-border pb-2 text-sm">
              <div className="flex justify-between gap-2">
                <Link
                  to={`/profile/${m.user_id}`}
                  className="font-medium underline"
                >
                  {m.display_name}
                  {m.user_id === user?.id ? " (you)" : ""}
                </Link>
                <span>{money(m.share_cents)}</span>
              </div>
              <p className="mt-1 text-muted-foreground">
                Pledged {money(m.pledge_cents)} · Reported paid{" "}
                {money(m.reported_paid_cents)} ·{" "}
                {m.approved_revision === trip.revision
                  ? "Budget approved"
                  : "Awaiting approval"}
              </p>
            </li>
          ))}
        </ul>
        {!closed && me && (
          <div className="space-y-3">
            {!frozen && (
              <>
                <Button
                  className="w-full"
                  disabled={mutation.isPending || !trip.total_cents}
                  onClick={() => act("pledge", { cents: me.share_cents })}
                >
                  Pledge my {money(me.share_cents)} share
                </Button>
                <Button
                  variant="outline"
                  disabled={mutation.isPending || !me.pledge_cents}
                  onClick={() => act("pledge", { cents: 0 })}
                >
                  Withdraw my pledge
                </Button>
              </>
            )}
            <Button
              className="w-full"
              disabled={
                mutation.isPending ||
                me.pledge_cents < me.share_cents ||
                approved ||
                !trip.total_cents
              }
              onClick={() => act("approve_budget", { revision: trip.revision })}
            >
              Approve this budget & my share
            </Button>
            <form
              className="grid items-end gap-2 sm:flex"
              onSubmit={(e) => {
                e.preventDefault();
                const cents = centsInput(
                  new FormData(e.currentTarget).get("paid")
                );
                if (cents !== null) act("report_paid", { cents });
              }}
            >
              <div className="min-w-0 flex-1">
                <Label htmlFor="paid-amount">
                  My total paid outside Ether (USD)
                </Label>
                <Input
                  id="paid-amount"
                  name="paid"
                  inputMode="decimal"
                  placeholder="0.00"
                  required
                />
              </div>
              <Button variant="outline" disabled={mutation.isPending}>
                Record my payment
              </Button>
            </form>
            <p className="text-xs text-muted-foreground">
              Only you can change your payment report. Keep proof in the group.
              This does not transfer money or verify a payment.
            </p>
          </div>
        )}
      </section>
      )}
      <section className="space-y-3">
        {!trip.escrow_enabled && (
          <>
            <h3 className="ether-title text-xl">Quotes & receipts</h3>
            <p className="text-sm text-muted-foreground">
              Include taxes and fees in each estimate. Approve quotes before
              purchasing; confirm receipts after purchasing. Use private, redacted
              receipt links that your group can access.
            </p>
          </>
        )}
        {!trip.escrow_enabled && trip.items.map((item) => (
          <Expense
            key={item.id}
            item={item}
            trip={trip}
            pending={mutation.isPending}
            onAction={act}
            canRemove={organizer && !frozen && !closed}
            canRecord={approved && !closed}
            closed={closed}
          />
        ))}
        {organizer && !frozen && !closed && (
          <form
            className="file-panel space-y-3 p-4"
            onSubmit={(e) => {
              e.preventDefault();
              const form = e.currentTarget;
              const data = new FormData(form);
              const cents = centsInput(data.get("amount"));
              if (cents !== null && cents > 0)
                mutation.mutate(
                  {
                    action: "add_item",
                    data: {
                      label: data.get("label"),
                      estimate_cents: cents,
                      quote_url: data.get("url"),
                    },
                  },
                  { onSuccess: () => form.reset() }
                );
            }}
          >
            <h4 className="font-medium">Add a budget item</h4>
            <Label htmlFor="expense-label">What are you sharing?</Label>
            <Input
              id="expense-label"
              name="label"
              maxLength={120}
              required
              placeholder="Lodging, including cleaning and taxes"
            />
            <Label htmlFor="expense-amount">Full estimated cost (USD)</Label>
            <Input
              id="expense-amount"
              name="amount"
              required
              inputMode="decimal"
              placeholder="1500.00"
            />
            <Label htmlFor="expense-quote">
              Quote or listing link (optional)
            </Label>
            <Input
              id="expense-quote"
              name="url"
              type="url"
              placeholder="https://…"
            />
            <Button disabled={mutation.isPending}>Add budget item</Button>
          </form>
        )}
        {frozen && (
          <p className="text-sm text-muted-foreground">
            A booking has been recorded. The roster, pledges and budget are
            locked to preserve everyone’s agreement. Discuss corrections or
            cancellation in the group.
          </p>
        )}
      </section>
      {!closed && (
        <div className="flex flex-wrap gap-3">
          {organizer ? (
            <>
              <Button
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      "Cancel this trip? Records remain, but Ether cannot refund payments made elsewhere. Agree any reimbursements with the group."
                    )
                  )
                    act("cancel");
                }}
              >
                Cancel trip
              </Button>
              {trip.status === "booked" &&
                (canComplete(trip) ? (
                  <Button
                    disabled={mutation.isPending}
                    onClick={() => act("complete")}
                  >
                    Mark trip completed
                  </Button>
                ) : (
                  <p className="self-center text-sm text-muted-foreground">
                    You can mark it completed from {tripRange(trip.ends_on, trip.ends_on)}.
                  </p>
                ))}
            </>
          ) : (
            !frozen && (
              <Button
                variant="outline"
                disabled={mutation.isPending}
                onClick={() => {
                  if (
                    window.confirm(
                      "Leave this trip? Everyone’s pledges and approvals will reset to reflect the new shares."
                    )
                  )
                    act("leave");
                }}
              >
                Leave trip
              </Button>
            )
          )}
        </div>
      )}
      {closed && me && (
        <div className="flex flex-wrap gap-3">
          <Button
            variant="outline"
            disabled={mutation.isPending}
            onClick={() => {
              if (
                window.confirm(
                  "Leave this trip’s group chat? The trip record stays for the other travelers."
                )
              )
                act("leave");
            }}
          >
            Leave trip chat
          </Button>
        </div>
      )}
      <details className="file-panel p-4">
        <summary className="min-h-11 cursor-pointer">Activity history</summary>
        <ul className="space-y-2 text-sm text-muted-foreground">
          {trip.audit.map((a) => (
            <li key={a.id}>
              {new Date(a.created_at).toLocaleString()} ·{" "}
              {trip.members.find((m) => m.user_id === a.actor_id)
                ?.display_name || "Former traveler"}{" "}
              · {a.action.replace(/_/g, " ")}
              {a.details?.cents !== undefined
                ? `: ${money(a.details.cents)}`
                : ""}
              {a.details?.actual_cents !== undefined
                ? `: ${money(a.details.actual_cents)}`
                : ""}{" "}
              · v{a.revision}
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

function Expense({
  item,
  trip,
  pending,
  onAction,
  canRemove,
  canRecord,
  closed,
}: {
  item: TripItem;
  trip: Trip;
  pending: boolean;
  onAction: (action: string, data?: Record<string, unknown>) => void;
  canRemove: boolean;
  canRecord: boolean;
  closed: boolean;
}) {
  const confirmations = item.votes.filter((v) => v.approved).length;
  const disputed = item.votes.some((v) => !v.approved);
  return (
    <article className="file-panel space-y-3 p-4">
      <div className="flex justify-between gap-3">
        <h4 className="font-medium">{item.label}</h4>
        <span>{money(item.estimate_cents)}</span>
      </div>
      {safeWebLink(item.quote_url) && (
        <a
          className="inline-flex min-h-11 items-center text-sm underline"
          href={safeWebLink(item.quote_url)}
          target="_blank"
          rel="noopener noreferrer"
        >
          Review quote / listing
        </a>
      )}
      {canRemove && (
        <Button
          variant="ghost"
          disabled={pending}
          onClick={() => onAction("remove_item", { item_id: item.id })}
        >
          Remove item
        </Button>
      )}
      {item.receipt_url ? (
        <>
          <p className="text-sm">
            Actual cost: {money(item.actual_cents || 0)} ·{" "}
            {disputed
              ? "Needs discussion"
              : confirmations === trip.members.length
              ? "Receipt confirmed by everyone"
              : `${confirmations}/${trip.members.length} confirmed`}
          </p>
          <p className="text-xs text-muted-foreground">
            Recorded by{" "}
            {trip.members.find((m) => m.user_id === item.purchased_by)
              ?.display_name || "Traveler"}
            . {money(item.estimate_cents - (item.actual_cents || 0))} below
            estimate; reconcile unused contributions outside Ether.
          </p>
          <a
            className="inline-flex min-h-11 items-center underline"
            href={safeWebLink(item.receipt_url)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Review receipt
          </a>
          {!closed && (
            <div className="flex flex-wrap gap-2">
              <Button
                disabled={pending}
                onClick={() =>
                  onAction("confirm_receipt", {
                    item_id: item.id,
                    approved: true,
                  })
                }
              >
                Confirm receipt
              </Button>
              <Button
                variant="outline"
                disabled={pending}
                onClick={() =>
                  onAction("confirm_receipt", {
                    item_id: item.id,
                    approved: false,
                  })
                }
              >
                Needs discussion
              </Button>
            </div>
          )}
        </>
      ) : (
        canRecord && (
          <form
            className="space-y-3 border-t border-border pt-3"
            onSubmit={(e) => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const cents = parseCents(String(data.get("actual")));
              if (cents === null || cents <= 0) {
                toast.error("Enter a valid actual cost.");
                return;
              }
              onAction("record_receipt", {
                item_id: item.id,
                revision: trip.revision,
                actual_cents: cents,
                receipt_url: data.get("receipt"),
              });
            }}
          >
            <Label htmlFor={`actual-${item.id}`}>
              Amount you paid to the supplier (USD)
            </Label>
            <Input
              id={`actual-${item.id}`}
              name="actual"
              inputMode="decimal"
              required
            />
            <Label htmlFor={`receipt-${item.id}`}>Private receipt link</Label>
            <Input
              id={`receipt-${item.id}`}
              name="receipt"
              type="url"
              required
              placeholder="https://…"
            />
            <Button disabled={pending}>Record my booking receipt</Button>
          </form>
        )
      )}
    </article>
  );
}
