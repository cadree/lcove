import { useEffect, useState } from "react";
import {
  Calendar,
  Check,
  CheckSquare,
  ExternalLink,
  ImagePlus,
  MapPin,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { PhotoViewer } from "@/components/messages/PhotoViewer";
import "@/components/messages/groupChatMotion.css";
import {
  buildLocationMapUrl,
  type GroupChatBoardItem,
  type GroupChatDetails,
  type GroupClaimStatus,
} from "@/lib/groupChatPlan";

type PlanTab = "moodboard" | "checklist" | "locations" | "details";

const TABS: { id: PlanTab; label: string }[] = [
  { id: "moodboard", label: "Moodboard" },
  { id: "checklist", label: "Checklist" },
  { id: "locations", label: "Locations" },
  { id: "details", label: "Details" },
];

interface GroupChatPlanPanelProps {
  me: string | undefined;
  isOrganizer: boolean;
  canEdit: boolean;
  people: Record<string, string>;
  details: GroupChatDetails | null;
  items: GroupChatBoardItem[];
  pendingRoleCount: number;
  onOpenRoles: () => void;
  onSaveDetails: (patch: { event_date?: string | null; event_time?: string | null; notes?: string | null }) => void;
  savingDetails: boolean;
  onAddBoardItem: (row: {
    kind: "moodboard" | "checklist" | "location";
    title: string;
    detail?: string | null;
    map_url?: string | null;
  }) => void;
  onUploadMoodboard: (file: File, caption?: string) => void;
  uploadingPhoto: boolean;
  onUpdateItem: (
    id: string,
    patch: Partial<{ done: boolean; claimed_by: string | null; claim_status: GroupClaimStatus }>,
  ) => void;
  onDeleteItem: (id: string) => void;
  busy: boolean;
  onClose: () => void;
}

export function GroupChatPlanPanel({
  me,
  isOrganizer,
  canEdit,
  people,
  details,
  items,
  pendingRoleCount,
  onOpenRoles,
  onSaveDetails,
  savingDetails,
  onAddBoardItem,
  onUploadMoodboard,
  uploadingPhoto,
  onUpdateItem,
  onDeleteItem,
  busy,
  onClose,
}: GroupChatPlanPanelProps) {
  const [tab, setTab] = useState<PlanTab>("moodboard");
  const [viewer, setViewer] = useState<{ photos: string[]; index: number } | null>(null);

  // Moodboard form
  const [photoCaption, setPhotoCaption] = useState("");

  // Checklist form
  const [taskTitle, setTaskTitle] = useState("");

  // Location form
  const [addingLocation, setAddingLocation] = useState(false);
  const [locTitle, setLocTitle] = useState("");
  const [locAddress, setLocAddress] = useState("");
  const [locMapUrl, setLocMapUrl] = useState("");

  // Details form
  const [eventDate, setEventDate] = useState(details?.event_date || "");
  const [eventTime, setEventTime] = useState(details?.event_time || "");
  const [notes, setNotes] = useState(details?.notes || "");
  useEffect(() => {
    setEventDate(details?.event_date || "");
    setEventTime(details?.event_time || "");
    setNotes(details?.notes || "");
  }, [details?.event_date, details?.event_time, details?.notes]);

  const moodboardItems = items.filter((i) => i.kind === "moodboard" && i.image_url);
  const checklistItems = items.filter((i) => i.kind === "checklist");
  const locationItems = items.filter((i) => i.kind === "location");

  const counts: Record<PlanTab, number> = {
    moodboard: moodboardItems.length,
    checklist: checklistItems.length,
    locations: locationItems.length,
    details: details?.event_date || details?.event_time || details?.notes ? 1 : 0,
  };

  const canDelete = (item: GroupChatBoardItem) => isOrganizer || (!!me && item.created_by === me);

  return (
    <section
      data-testid="group-plan-panel"
      aria-label="Group plan"
      className="max-h-[58vh] overflow-y-auto overscroll-contain border-b border-border bg-card/85 backdrop-blur-md"
    >
      <div className="flex items-center justify-between gap-2 px-3 pt-3 pb-2">
        <div className="min-w-0">
          <p className="mono-label text-[10px] text-muted-foreground">Group plan</p>
        </div>
        <div className="flex items-center gap-1.5">
          {isOrganizer && pendingRoleCount > 0 && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              className="gc-press h-7 rounded-full px-2.5 text-[11px]"
              onClick={onOpenRoles}
            >
              {pendingRoleCount} role {pendingRoleCount === 1 ? "request" : "requests"}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="gc-press h-8 w-8 text-muted-foreground"
            aria-label="Close group plan"
            onClick={onClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex gap-1.5 overflow-x-auto px-3 pb-2.5">
        {TABS.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              data-testid={`plan-tab-${t.id}`}
              onClick={() => setTab(t.id)}
              className={`gc-press shrink-0 touch-manipulation rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${active ? "gc-pop-on " : ""}${
                active
                  ? "bg-primary text-primary-foreground"
                  : "border border-border bg-background/60 text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
              {counts[t.id] > 0 && t.id !== "details" ? (
                <span className="ml-1.5 opacity-80">{counts[t.id]}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="px-3 pb-3">
        {/* MOODBOARD */}
        {tab === "moodboard" && (
          <div className="space-y-3" data-testid="plan-moodboard">
            {moodboardItems.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No reference images yet. Add lookbook frames, lighting refs, or styling ideas.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-2">
                {moodboardItems.map((item, idx) => (
                  <div
                    key={item.id}
                    className="group relative overflow-hidden rounded-xl border border-border bg-muted/40"
                  >
                    <button
                      type="button"
                      className="block w-full touch-manipulation text-left"
                      onClick={() =>
                        setViewer({
                          photos: moodboardItems.map((m) => m.image_url!).filter(Boolean),
                          index: idx,
                        })
                      }
                    >
                      <img
                        src={item.image_url!}
                        alt={item.title}
                        className="aspect-[4/3] w-full object-cover"
                      />
                    </button>
                    <div className="flex items-center justify-between gap-1 px-2 py-1.5">
                      <span className="min-w-0 truncate text-[11px] text-foreground">{item.title}</span>
                      {canDelete(item) && (
                        <button
                          type="button"
                          aria-label={`Remove ${item.title}`}
                          onClick={() => onDeleteItem(item.id)}
                          className="shrink-0 p-1 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {canEdit && (
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  value={photoCaption}
                  onChange={(e) => setPhotoCaption(e.target.value)}
                  placeholder="Optional caption"
                  maxLength={140}
                  className="h-10 min-w-0 flex-1 text-sm"
                />
                <label className="gc-press inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-[12px] border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted">
                  <ImagePlus className="h-4 w-4" />
                  <span>{uploadingPhoto ? "Adding..." : "Add image"}</span>
                  <input
                    type="file"
                    accept="image/*"
                    disabled={uploadingPhoto}
                    data-testid="moodboard-file-input"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      e.target.value = "";
                      if (file) {
                        onUploadMoodboard(file, photoCaption);
                        setPhotoCaption("");
                      }
                    }}
                  />
                </label>
              </div>
            )}
          </div>
        )}

        {/* CHECKLIST */}
        {tab === "checklist" && (
          <div className="space-y-2.5" data-testid="plan-checklist">
            {checklistItems.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No checklist items yet. Add tasks members can request to own.
              </p>
            ) : (
              <ul className="divide-y divide-border/50 rounded-xl border border-border bg-background/50">
                {checklistItems.map((item) => {
                  const claimerName = item.claimed_by ? people[item.claimed_by] || "Member" : null;
                  const mine = !!me && item.claimed_by === me;
                  return (
                    <li key={item.id} className="space-y-1.5 p-2.5">
                      <div className="flex items-start gap-2.5">
                        <button
                          type="button"
                          disabled={!canEdit || busy}
                          aria-label={item.done ? `Mark ${item.title} not done` : `Mark ${item.title} done`}
                          onClick={() => onUpdateItem(item.id, { done: !item.done })}
                          className={`gc-press mt-0.5 flex h-5 w-5 shrink-0 touch-manipulation items-center justify-center rounded border ${item.done ? "gc-pop-on " : ""}${
                            item.done
                              ? "border-primary bg-primary text-primary-foreground"
                              : "border-muted-foreground/50 bg-background"
                          }`}
                        >
                          {item.done && <Check className="h-3.5 w-3.5" />}
                        </button>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`break-words text-sm leading-snug ${
                              item.done ? "text-muted-foreground line-through" : "text-foreground"
                            }`}
                          >
                            {item.title}
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-1.5">
                            {item.claim_status === "approved" && claimerName && (
                              <Badge variant="outline" className="mono-label h-5 border-border py-0 text-[9px]">
                                Assigned: {claimerName}
                              </Badge>
                            )}
                            {item.claim_status === "pending" && claimerName && (
                              <Badge variant="secondary" className="mono-label h-5 py-0 text-[9px]">
                                Requested: {claimerName}
                              </Badge>
                            )}
                            {canEdit && !item.claimed_by && !item.done && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                className="gc-press h-6 px-2 text-[11px] text-muted-foreground hover:text-foreground"
                                onClick={() =>
                                  onUpdateItem(item.id, {
                                    claimed_by: me || null,
                                    claim_status: isOrganizer ? "approved" : "pending",
                                  })
                                }
                              >
                                {isOrganizer ? "Claim task" : "Request task"}
                              </Button>
                            )}
                            {canEdit && item.claim_status === "pending" && isOrganizer && (
                              <>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="default"
                                  disabled={busy}
                                  className="gc-press h-6 px-2 text-[11px]"
                                  onClick={() =>
                                    onUpdateItem(item.id, {
                                      claimed_by: item.claimed_by,
                                      claim_status: "approved",
                                    })
                                  }
                                >
                                  Approve
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  disabled={busy}
                                  className="gc-press h-6 px-2 text-[11px]"
                                  onClick={() =>
                                    onUpdateItem(item.id, {
                                      claimed_by: null,
                                      claim_status: "none",
                                    })
                                  }
                                >
                                  Decline
                                </Button>
                              </>
                            )}
                            {canEdit && item.claimed_by && (mine || isOrganizer) && item.claim_status !== "pending" && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                className="gc-press h-6 px-2 text-[11px] text-muted-foreground"
                                onClick={() =>
                                  onUpdateItem(item.id, { claimed_by: null, claim_status: "none" })
                                }
                              >
                                Unassign
                              </Button>
                            )}
                            {canEdit && item.claim_status === "pending" && mine && !isOrganizer && (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={busy}
                                className="gc-press h-6 px-2 text-[11px] text-muted-foreground"
                                onClick={() =>
                                  onUpdateItem(item.id, { claimed_by: null, claim_status: "none" })
                                }
                              >
                                Cancel
                              </Button>
                            )}
                          </div>
                        </div>
                        {canDelete(item) && (
                          <button
                            type="button"
                            aria-label={`Delete ${item.title}`}
                            onClick={() => onDeleteItem(item.id)}
                            className="shrink-0 p-1 text-muted-foreground hover:text-destructive"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}

            {canEdit && (
              <form
                className="flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  const clean = taskTitle.trim();
                  if (!clean) return;
                  onAddBoardItem({ kind: "checklist", title: clean });
                  setTaskTitle("");
                }}
              >
                <Input
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="Add a checklist item"
                  maxLength={160}
                  data-testid="checklist-add-input"
                  className="h-10 min-w-0 flex-1 text-sm"
                />
                <Button
                  type="submit"
                  size="sm"
                  disabled={busy || !taskTitle.trim()}
                  data-testid="checklist-add-btn"
                  className="gc-press h-10 shrink-0 rounded-[12px] px-3"
                >
                  <Plus className="mr-1 h-4 w-4" />
                  Add
                </Button>
              </form>
            )}
          </div>
        )}

        {/* LOCATIONS */}
        {tab === "locations" && (
          <div className="space-y-2.5" data-testid="plan-locations">
            {locationItems.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                No locations added yet. Drop addresses, parking notes, or map pins.
              </p>
            ) : (
              <ul className="space-y-2">
                {locationItems.map((item) => {
                  const mapHref = buildLocationMapUrl(item.title, item.detail, item.map_url);
                  return (
                    <li
                      key={item.id}
                      className="flex items-start justify-between gap-2 rounded-xl border border-border bg-background/50 p-2.5"
                    >
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center gap-1.5">
                          <MapPin className="h-3.5 w-3.5 shrink-0 text-primary" />
                          <p className="break-words text-sm font-medium text-foreground">{item.title}</p>
                        </div>
                        {item.detail && (
                          <p className="break-words text-xs text-muted-foreground">{item.detail}</p>
                        )}
                        {mapHref && (
                          <a
                            href={mapHref}
                            target="_blank"
                            rel="noreferrer noopener"
                            className="inline-flex items-center gap-1 pt-1 text-xs font-medium text-primary hover:underline"
                          >
                            Open in Maps
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        )}
                      </div>
                      {canDelete(item) && (
                        <button
                          type="button"
                          aria-label={`Delete ${item.title}`}
                          onClick={() => onDeleteItem(item.id)}
                          className="shrink-0 p-1 text-muted-foreground hover:text-destructive"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {canEdit && !addingLocation && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="location-open-form-btn"
                className="gc-press h-9 rounded-[12px]"
                onClick={() => setAddingLocation(true)}
              >
                <Plus className="mr-1.5 h-4 w-4" />
                Add location
              </Button>
            )}

            {canEdit && addingLocation && (
              <form
                className="space-y-2 rounded-xl border border-border bg-background/60 p-2.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!locTitle.trim()) return;
                  onAddBoardItem({
                    kind: "location",
                    title: locTitle.trim(),
                    detail: locAddress.trim() || null,
                    map_url: locMapUrl.trim() || null,
                  });
                  setLocTitle("");
                  setLocAddress("");
                  setLocMapUrl("");
                  setAddingLocation(false);
                }}
              >
                <Input
                  value={locTitle}
                  onChange={(e) => setLocTitle(e.target.value)}
                  placeholder="Place name (e.g. Camp North End)"
                  maxLength={160}
                  data-testid="location-title-input"
                  className="h-9 text-sm"
                />
                <Input
                  value={locAddress}
                  onChange={(e) => setLocAddress(e.target.value)}
                  placeholder="Address or parking notes"
                  maxLength={300}
                  data-testid="location-address-input"
                  className="h-9 text-sm"
                />
                <Input
                  value={locMapUrl}
                  onChange={(e) => setLocMapUrl(e.target.value)}
                  placeholder="Map link (optional)"
                  maxLength={300}
                  className="h-9 text-sm"
                />
                <div className="flex gap-2">
                  <Button
                    type="submit"
                    size="sm"
                    disabled={busy || !locTitle.trim()}
                    data-testid="location-save-btn"
                    className="gc-press h-9 rounded-[12px]"
                  >
                    Save location
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="h-9"
                    onClick={() => setAddingLocation(false)}
                  >
                    Cancel
                  </Button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* DETAILS (DATE / TIME / NOTES) */}
        {tab === "details" && (
          <form
            data-testid="plan-details"
            className="space-y-2.5"
            onSubmit={(e) => {
              e.preventDefault();
              onSaveDetails({
                event_date: eventDate || null,
                event_time: eventTime || null,
                notes: notes || null,
              });
            }}
          >
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="mono-label flex items-center gap-1 text-[10px] text-muted-foreground" htmlFor="group-plan-date">
                  <Calendar className="h-3 w-3" />
                  Date
                </label>
                <Input
                  id="group-plan-date"
                  type="date"
                  disabled={!canEdit}
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                  className="h-9 text-sm"
                />
              </div>
              <div className="space-y-1">
                <label className="mono-label text-[10px] text-muted-foreground" htmlFor="group-plan-time">
                  Time
                </label>
                <Input
                  id="group-plan-time"
                  type="text"
                  disabled={!canEdit}
                  value={eventTime}
                  onChange={(e) => setEventTime(e.target.value)}
                  placeholder="e.g. 2:00 PM"
                  maxLength={40}
                  className="h-9 text-sm"
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="mono-label text-[10px] text-muted-foreground" htmlFor="group-plan-notes">
                Notes
              </label>
              <Textarea
                id="group-plan-notes"
                disabled={!canEdit}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Call time, dress code, gear notes, links..."
                rows={3}
                maxLength={1500}
                className="text-sm"
              />
            </div>
            {canEdit && (
              <Button
                type="submit"
                size="sm"
                disabled={savingDetails}
                data-testid="details-save-btn"
                className="gc-press h-9 rounded-[12px]"
              >
                <CheckSquare className="mr-1.5 h-4 w-4" />
                {savingDetails ? "Saving..." : "Save details"}
              </Button>
            )}
          </form>
        )}
      </div>

      <PhotoViewer
        photos={viewer?.photos ?? null}
        startIndex={viewer?.index ?? 0}
        onClose={() => setViewer(null)}
      />
    </section>
  );
}
