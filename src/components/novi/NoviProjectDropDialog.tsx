import { useEffect, useId, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Film, Link2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { CreateProjectDialog, type CreateProjectInitialDraft } from "@/components/projects/CreateProjectDialog";
import { useProjects } from "@/hooks/useProjects";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { canCreateProject, createPayHint } from "@/lib/projectCreate";
import { roleCreditAmount } from "@/lib/projectCollaborations";
import { decideBySize, fileKind } from "@/lib/storageLimit";
import { errorMessage } from "@/lib/errorMessage";
import { reportClientError } from "@/lib/clientErrors";
import { cn } from "@/lib/utils";
import {
  BUDGET_RANGES, DELIVERABLE_TYPES, DROP_LIMITS, EXPECTED_OUTCOMES,
  budgetRangeFor, classifyProjectLink, dropInputError, extractProjectLinks,
  mergeProjectLinks, parseProjectDrop, reconcileDraftRoles, resolveDropClock, sanitizeProjectDraft,
  type NoviProjectDraft,
} from "@/lib/noviProjectDrop";

interface Media {
  id: string;
  file: File;
  name: string;
  type: "image" | "video";
  preview: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  navigateOnPosted?: boolean;
}

const selectClass = "flex h-11 w-full min-w-0 rounded-[14px] border border-border bg-input px-3 text-base text-foreground md:text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

async function imagePreview(media: Media): Promise<string | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const timer = window.setTimeout(() => resolve(null), 2000);
    img.onload = () => {
      window.clearTimeout(timer);
      try {
        const scale = Math.min(1, 1024 / Math.max(img.naturalWidth, img.naturalHeight));
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
        const ctx = canvas.getContext("2d");
        if (!ctx) { resolve(null); return; }
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL("image/jpeg", 0.7).split(",")[1];
        resolve(data && data.length <= 450000 ? data : null);
      } catch { resolve(null); }
    };
    img.onerror = () => { window.clearTimeout(timer); resolve(null); };
    img.src = media.preview;
  });
}

// Large photos (tens of MB, many megapixels) showed as a flat grey box on the
// review screen. Decode once and keep a small JPEG preview instead.
async function thumbnailPreview(file: File): Promise<string> {
  const original = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement | null>((resolve) => {
      const el = new Image();
      const timer = window.setTimeout(() => resolve(null), 15000);
      el.onload = () => { window.clearTimeout(timer); resolve(el); };
      el.onerror = () => { window.clearTimeout(timer); resolve(null); };
      el.src = original;
    });
    if (!img || !img.naturalWidth || !img.naturalHeight) return original;
    // Sample pixels instead of averaging them. Averaging (one big jump, stepped
    // shrinking, or the browser fitting a 30 MB original into a small box) turns
    // fine detail into a flat grey square. The preview is kept near its display
    // size times the screen density. Small thumbnails use pixelated scaling so
    // the browser does not average them back to grey; the larger cover does not.
    const ratio = Math.min(3, Math.max(1, window.devicePixelRatio || 1));
    const maxSide = Math.round(480 * ratio);
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return original;
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.82));
    if (!blob) return original;
    URL.revokeObjectURL(original);
    return URL.createObjectURL(blob);
  } catch {
    return original;
  }
}

export function NoviProjectDropDialog(props: Props) {
  if (!props.open) return null;
  return <ProjectDrop {...props} />;
}

function ProjectDrop({ open, onOpenChange, navigateOnPosted = false }: Props) {
  const id = useId();
  const fid = (name: string) => id + "-" + name;
  const { user } = useAuth();
  const { createProject } = useProjects();
  const navigate = useNavigate();
  const [rawText, setRawText] = useState("");
  const [linkInput, setLinkInput] = useState("");
  const [links, setLinks] = useState<string[]>([]);
  const [media, setMedia] = useState<Media[]>([]);
  const [draft, setDraft] = useState<NoviProjectDraft | null>(null);
  const [source, setSource] = useState<"ai" | "fallback">("fallback");
  const [isPrivate, setIsPrivate] = useState(false);
  const [busy, setBusy] = useState<"draft" | "post" | null>(null);
  const [error, setError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [fullForm, setFullForm] = useState<CreateProjectInitialDraft | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const urls = useRef(new Set<string>());
  const active = useRef(true);
  const lock = useRef(false);
  const uploaded = useRef(new Map<string, { file_url: string; file_name: string; file_type: string; file_size: number | null }>());

  useEffect(() => {
    active.current = true;
    const owned = urls.current;
    return () => {
      active.current = false;
      // Strict Mode replays effects; defer cleanup until the component is really gone.
      window.setTimeout(() => {
        if (!active.current) {
          owned.forEach((url) => URL.revokeObjectURL(url));
          owned.clear();
        }
      }, 0);
    };
  }, []);

  const step = draft ? 2 : 1;
  useEffect(() => { contentRef.current?.scrollTo({ top: 0 }); }, [step]);

  const close = () => {
    if (lock.current && busy === "post") return;
    active.current = false;
    onOpenChange(false);
  };

  const allLinks = mergeProjectLinks(links, extractProjectLinks(rawText));

  const addFiles = async (list: FileList | File[] | null) => {
    if (!list || lock.current) return;
    const next = [...media];
    const problems: string[] = [];
    for (const file of Array.from(list)) {
      const kind = fileKind(file.name, file.type);
      if (kind !== "image" && kind !== "video") {
        problems.push(file.name + ": choose a photo or video.");
        continue;
      }
      const size = decideBySize(file.size, kind);
      if (size.action === "reject") {
        problems.push(file.name + ": " + size.message);
        continue;
      }
      if (next.length >= DROP_LIMITS.attachments) {
        problems.push("Add up to 20 photos or videos.");
        break;
      }
      const preview = kind === "image" ? await thumbnailPreview(file) : URL.createObjectURL(file);
      urls.current.add(preview);
      next.push({ id: crypto.randomUUID(), file, name: file.name, type: kind, preview });
    }
    setMedia(next);
    setError([...new Set(problems)].join(" "));
  };

  const removeMedia = (mediaId: string) => {
    const item = media.find((m) => m.id === mediaId);
    if (item) {
      URL.revokeObjectURL(item.preview);
      urls.current.delete(item.preview);
    }
    setMedia((prev) => prev.filter((m) => m.id !== mediaId));
  };

  const addLink = () => {
    const link = classifyProjectLink(linkInput);
    if (!link) {
      setError("Enter a valid web link starting with https:// or http://.");
      return;
    }
    if (allLinks.length >= DROP_LIMITS.links && !allLinks.some((l) => l.url === link.url)) {
      setError("Add up to 20 links.");
      return;
    }
    setLinks((prev) => mergeProjectLinks(prev, [link]).map((l) => l.url));
    setLinkInput("");
    setError("");
  };

  const removeLink = (url: string) => {
    setLinks((prev) => prev.filter((l) => classifyProjectLink(l)?.url !== url));
    if (draft) setDraft({ ...draft, links: draft.links.filter((l) => l.url !== url) });
    else {
      setRawText((prev) => prev.replace(/(?:\b[a-z][a-z0-9+.-]*:\/\/|www\.)[^\s<>"']+/gi, (match) => {
        const cleaned = match.replace(/[.,;:!?\]})]+$/, "");
        return classifyProjectLink(match)?.url === url || classifyProjectLink(cleaned)?.url === url ? "" : match;
      }));
    }
  };

  const makeDraft = async () => {
    if (lock.current) return;
    let requestLinks = links;
    if (linkInput.trim()) {
      const pending = classifyProjectLink(linkInput);
      if (!pending) {
        setError("Enter a valid web link starting with https:// or http://.");
        return;
      }
      requestLinks = mergeProjectLinks(links, [pending]).map((l) => l.url);
    }
    const combined = mergeProjectLinks(requestLinks, extractProjectLinks(rawText));
    const localNow = new Date();
    const input = {
      rawText,
      links: combined.map((l) => l.url),
      attachmentNames: media.map((m) => m.name.slice(0, DROP_LIMITS.attachmentName)),
      today: [localNow.getFullYear(), String(localNow.getMonth() + 1).padStart(2, "0"), String(localNow.getDate()).padStart(2, "0")].join("-"),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York",
    };
    const invalid = dropInputError(input);
    if (invalid) { setError(invalid); return; }
    if (!user?.id) { setError("Sign in to share a project."); return; }

    lock.current = true;
    setBusy("draft");
    setError("");
    const clock = resolveDropClock(input);
    let result = parseProjectDrop(input, localNow, clock);
    let resultSource: "ai" | "fallback" = "fallback";
    let timer: number | undefined;
    try {
      if (navigator.onLine) {
        const images = (await Promise.all(media.filter((m) => m.type === "image").slice(0, 3).map(imagePreview)))
          .filter((v): v is string => Boolean(v));
        const response = await Promise.race([
          supabase.functions.invoke("novi-parse-project", { body: { ...input, ...(images.length ? { images } : {}) } }),
          new Promise<never>((_, reject) => { timer = window.setTimeout(() => reject(new Error("timeout")), 35000); }),
        ]);
        if (!response.error && response.data?.draft && typeof response.data.draft === "object") {
          result = sanitizeProjectDraft(response.data.draft, result);
          result = reconcileDraftRoles(result, parseProjectDrop(input, localNow, clock));
          result.links = combined;
          resultSource = response.data.source === "ai" ? "ai" : "fallback";
        }
      }
    } catch {
      // The local draft keeps the creative moving when the service is unavailable.
    } finally {
      window.clearTimeout(timer);
      lock.current = false;
      if (active.current) setBusy(null);
    }
    if (!active.current) return;
    setLinks(requestLinks);
    setLinkInput("");
    setDraft(result);
    setSource(resultSource);
  };

  const update = <K extends keyof NoviProjectDraft>(key: K, value: NoviProjectDraft[K]) => {
    setDraft((prev) => prev ? { ...prev, [key]: value } : prev);
  };

  const roleCredits = draft?.roles.reduce((sum, r) => sum + roleCreditAmount(r.credit_amount), 0) ?? 0;
  const payHint = draft ? createPayHint({
    projectType: draft.project_type,
    budget: draft.total_budget ?? 0,
    roleCredits,
  }) : null;
  const dateError = draft?.start_date && draft.end_date && draft.end_date < draft.start_date
    ? "The end date must be on or after the start date." : "";
  const canPost = Boolean(draft && user?.id && canCreateProject({
    title: draft.title, projectType: draft.project_type, budget: draft.total_budget ?? 0, roleCredits,
  }) && !dateError && (draft.total_budget === null || (Number.isFinite(draft.total_budget) && draft.total_budget >= 0)));

  const post = async () => {
    if (!draft || !user?.id || !canPost || lock.current) return;
    lock.current = true;
    setBusy("post");
    setError("");
    try {
      const d = sanitizeProjectDraft(draft);
      const attachments: { file_url: string; file_name: string; file_type: string; file_size: number | null }[] = [];
      let cover: string | undefined;
      for (const item of media) {
        let saved = uploaded.current.get(item.id);
        if (!saved) {
          const safeName = item.file.name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(-120) || "media";
          const path = user.id + "/project-attachments/" + Date.now() + "-" + item.id.slice(0, 8) + "-" + safeName;
          const { error: uploadError } = await supabase.storage.from("media").upload(path, item.file);
          if (uploadError) {
            setError(errorMessage(uploadError, "Couldn't upload " + item.name + ". Remove it or try again."));
            return;
          }
          const { data: { publicUrl } } = supabase.storage.from("media").getPublicUrl(path);
          saved = { file_url: publicUrl, file_name: item.name, file_type: item.type, file_size: item.file.size };
          uploaded.current.set(item.id, saved);
        }
        if (!cover && item.type === "image") cover = saved.file_url;
        attachments.push(saved);
      }
      for (const link of d.links) {
        attachments.push({ file_url: link.url, file_name: link.name, file_type: link.type, file_size: null });
      }

      // If saving roles fails after the project row exists, remove that half-posted
      // project so tapping Post again doesn't leave a duplicate behind.
      const attemptStart = new Date(Date.now() - 5_000).toISOString();
      const wantedRoles = d.roles.filter((r) => r.role_name.trim()).length;
      const discardHalfPosted = async () => {
        if (!wantedRoles) return;
        try {
          const { data: recent } = await supabase.from("projects").select("id")
            .eq("creator_id", user.id).eq("title", d.title).gte("created_at", attemptStart);
          for (const row of recent ?? []) {
            const { count } = await supabase.from("project_roles")
              .select("id", { count: "exact", head: true }).eq("project_id", row.id);
            if ((count ?? 0) < wantedRoles) {
              await supabase.from("projects").delete().eq("id", row.id).eq("creator_id", user.id);
            }
          }
        } catch {
          // Leave the error message to the caller; nothing else to recover here.
        }
      };

      let project: { id: string };
      try {
        project = await new Promise<{ id: string }>((resolve, reject) => {
        createProject({
          title: d.title,
          description: d.description,
          total_budget: d.project_type === "volunteer" ? 0 : (d.total_budget ?? 0),
          timeline_start: d.start_date ? d.start_date + "T00:00" : undefined,
          timeline_end: d.end_date ? d.end_date + "T23:59" : undefined,
          cover_image_url: cover,
          expected_outcome: isPrivate ? undefined : (d.expected_outcomes.join(", ") || undefined),
          budget_range: d.budget_range || undefined,
          equipment_needed: d.equipment_needed || undefined,
          location_secured: false,
          venue: d.venue || undefined,
          props_needed: d.props_needed || undefined,
          sponsorship_needed: false,
          vendors_needed: false,
          is_moodboard_public: false,
          deliverables: d.deliverables,
          allow_custom_roles: false,
          is_private: isPrivate,
          hide_from_calendar: false,
          listing_type: d.listing_type,
          roles: d.roles.map((r) => ({ ...r, credit_amount: roleCreditAmount(r.credit_amount) })),
          milestones: [
            { title: "Pre-production", phase: "pre_production" },
            { title: "Production", phase: "production" },
            { title: "Post-production", phase: "post_production" },
            { title: "Final Delivery", phase: "final_delivery" },
          ],
        }, { onSuccess: (p) => resolve(p), onError: (e) => reject(e) });
        });
      } catch (createError) {
        await discardHalfPosted();
        throw createError;
      }

      if (attachments.length) {
        try {
          const rows = attachments.map((a) => ({ project_id: project.id, uploaded_by: user.id, ...a }));
          let { error: attachmentError } = await supabase.from("project_attachments").insert(rows);
          if (attachmentError) ({ error: attachmentError } = await supabase.from("project_attachments").insert(rows));
          if (attachmentError) throw attachmentError;
        } catch {
          toast.error("Your project was posted, but its attachments couldn't be saved. Add them from the project page.");
        }
      }
      toast.success("Project posted");
      onOpenChange(false);
      if (navigateOnPosted) navigate("/projects?open=" + encodeURIComponent(project.id));
    } catch (e) {
      // Database errors can carry raw constraint or policy text. Keep that for
      // debugging and crash reports, and show the creative a plain message.
      console.error("Novi project post failed", e);
      reportClientError("error", e);
      setError("Couldn't post your project. Nothing was published, so you can try again.");
    } finally {
      lock.current = false;
      setBusy(null);
    }
  };

  if (fullForm) {
    return <CreateProjectDialog open={open} onOpenChange={onOpenChange} initialDraft={fullForm} />;
  }

  const cover = media.find((m) => m.type === "image");
  const removeButton = "inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground";

  const mediaList = (review: boolean) => (
    <div className="space-y-2">
      {review && cover && (
        <div className="relative overflow-hidden rounded-xl border border-border">
          <img src={cover.preview} alt={"Cover: " + cover.name} className="h-36 w-full object-cover" />
          <span className="absolute bottom-2 left-2 rounded-md bg-background/90 px-2 py-1 text-xs text-foreground">Cover</span>
          <button type="button" aria-label={"Remove " + cover.name} onClick={() => removeMedia(cover.id)}
            className={cn(removeButton, "absolute right-2 top-2 bg-background/90 text-foreground")}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}
      {media.filter((m) => !review || m.id !== cover?.id).map((m) => (
        <div key={m.id} className="flex min-w-0 items-center gap-2 rounded-xl border border-border p-2">
          {m.type === "image"
            ? <img src={m.preview} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover [image-rendering:pixelated]" />
            : <video src={m.preview} muted playsInline controls={review} preload="metadata" aria-label={m.name} className="h-12 w-16 shrink-0 rounded-lg bg-muted object-cover" />}
          <span className="min-w-0 flex-1 truncate text-sm text-foreground">{m.name}</span>
          {m.type === "video" && <Film aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />}
          <button type="button" className={removeButton} aria-label={"Remove " + m.name} onClick={() => removeMedia(m.id)}><X className="h-4 w-4" /></button>
        </div>
      ))}
    </div>
  );

  const linkList = (items: { url: string; name: string; type: string }[]) => items.length > 0 && (
    <ul className="space-y-1">
      {items.map((l) => (
        <li key={l.url} className="flex min-w-0 items-center gap-2 rounded-xl border border-border pl-3">
          <Link2 aria-hidden="true" className="h-4 w-4 shrink-0 text-muted-foreground" />
          <span className="min-w-0 flex-1 py-1">
            <span className="block truncate text-sm text-foreground">{l.name}</span>
            <span className="block truncate text-xs text-muted-foreground">{l.url}</span>
          </span>
          <button type="button" className={removeButton} aria-label={"Remove link " + l.name} onClick={() => removeLink(l.url)}><X className="h-4 w-4" /></button>
        </li>
      ))}
    </ul>
  );

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!next) close(); }}>
      <DialogContent ref={contentRef} className="max-h-[90dvh] gap-4 p-4 text-left" hideClose={busy === "post"}>
        <DialogHeader className="pr-10 text-left">
          <p className="mono-label text-[10px] text-[hsl(var(--brand))]">Novi // {draft ? "Review" : "Project drop"}</p>
          <DialogTitle className="ether-title text-2xl leading-tight">{draft ? "Review your project" : "Drop your project"}</DialogTitle>
          <DialogDescription>
            {draft
              ? (source === "ai" ? "Novi drafted this with AI. " : "Novi drafted this from your notes. ") + "Check the details before posting."
              : "Add what you already have. You'll review everything before it's posted."}
          </DialogDescription>
        </DialogHeader>

        <fieldset disabled={busy !== null} className="min-w-0 space-y-4 disabled:opacity-80">
          {!draft ? (
            <>
              <div className="space-y-2">
                <Label htmlFor={fid("notes")}>Your project</Label>
                <Textarea id={fid("notes")} rows={5} maxLength={DROP_LIMITS.rawText} value={rawText}
                  onChange={(e) => setRawText(e.target.value)}
                  placeholder="Tell Novi about your project — paste notes, captions, links, budget, dates, or roles you need"
                  className="min-h-32 resize-y placeholder:text-left" />
              </div>

              <div
                className={cn("file-panel border-dashed p-3 text-center", dragging && "border-primary bg-primary/10")}
                onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => { e.preventDefault(); setDragging(false); addFiles(e.dataTransfer.files); }}
              >
                <input ref={fileInput} id={fid("files")} type="file" multiple className="sr-only"
                  accept="image/*,video/*,.mp4,.mov,.heic,.heif"
                  onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
                <Button type="button" variant="outline" className="h-auto min-h-11 w-full whitespace-normal px-2 tracking-normal" onClick={() => fileInput.current?.click()}>
                  <Upload className="h-4 w-4" /> Add photos or videos
                </Button>
                <p className="mt-2 text-xs text-muted-foreground">Choose several, or drop them here. The first photo becomes the cover.</p>
              </div>
              {mediaList(false)}

              <div className="space-y-2">
                <Label htmlFor={fid("link")}>Links</Label>
                <div className="flex min-w-0 gap-2">
                  <Input id={fid("link")} type="url" inputMode="url" value={linkInput} maxLength={DROP_LIMITS.url}
                    placeholder="https://" autoCapitalize="none" autoCorrect="off"
                    onChange={(e) => setLinkInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addLink(); } }} />
                  <Button type="button" variant="outline" className="shrink-0 px-3" onClick={addLink}>Add</Button>
                </div>
                {linkList(allLinks)}
              </div>
              <p className="text-xs text-muted-foreground">Novi may use AI to read your notes and up to three photos to prepare this draft.</p>
            </>
          ) : (
            <>
              {mediaList(true)}
              {linkList(draft.links)}

              <div className="space-y-2">
                <Label htmlFor={fid("title")}>Title</Label>
                <Input id={fid("title")} value={draft.title} maxLength={120} onChange={(e) => update("title", e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label htmlFor={fid("description")}>Description</Label>
                <Textarea id={fid("description")} rows={4} maxLength={5000} value={draft.description} onChange={(e) => update("description", e.target.value)} />
              </div>

              <div className="space-y-2">
                <p className="text-sm font-medium" id={fid("pay")}>How it pays</p>
                <div role="group" aria-labelledby={fid("pay")} className="grid grid-cols-3 gap-1.5">
                  {(["volunteer", "paid", "hybrid"] as const).map((type) => (
                    <button key={type} type="button" aria-pressed={draft.project_type === type}
                      onClick={() => setDraft({
                        ...draft, project_type: type,
                        total_budget: type === "volunteer" ? 0 : draft.total_budget,
                        budget_range: budgetRangeFor(type === "volunteer" ? 0 : draft.total_budget, type),
                        roles: type === "volunteer" ? draft.roles.map((r) => ({ ...r, payout_amount: 0 })) : draft.roles,
                      })}
                      className={cn("min-h-11 rounded-xl border px-1 py-2 text-xs leading-tight",
                        draft.project_type === type ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground")}>
                      {type === "volunteer" ? "LC Credits Only" : type === "paid" ? "Paid" : "Hybrid"}
                    </button>
                  ))}
                </div>
              </div>

              {draft.project_type !== "volunteer" && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="min-w-0 space-y-2">
                    <Label htmlFor={fid("budget")}>Total budget (USD)</Label>
                    <Input id={fid("budget")} type="number" min={0} max={100000000} step="0.01" inputMode="decimal"
                      value={draft.total_budget ?? ""}
                      onChange={(e) => {
                        const value = e.target.value === "" ? null : Number(e.target.value);
                        setDraft({ ...draft, total_budget: value, budget_range: budgetRangeFor(value !== null && value >= 0 ? value : null, draft.project_type) });
                      }} />
                  </div>
                  <div className="min-w-0 space-y-2">
                    <Label htmlFor={fid("range")}>Budget range</Label>
                    <select id={fid("range")} className={selectClass} value={draft.budget_range} onChange={(e) => update("budget_range", e.target.value)}>
                      <option value="">Not set</option>
                      {BUDGET_RANGES.map((r) => <option key={r} value={r}>{r}</option>)}
                    </select>
                  </div>
                </div>
              )}

              {!isPrivate && (
                <div className="space-y-2">
                  <p className="text-sm font-medium">Expected outcome</p>
                  <div className="flex flex-wrap gap-2">
                    {EXPECTED_OUTCOMES.map((o) => {
                      const selected = draft.expected_outcomes.includes(o);
                      return <button key={o} type="button" aria-pressed={selected}
                        onClick={() => update("expected_outcomes", selected ? draft.expected_outcomes.filter((x) => x !== o) : [...draft.expected_outcomes, o])}
                        className={cn("min-h-11 rounded-full border px-3 py-1 text-xs",
                          selected ? "border-primary bg-primary/10 text-foreground" : "border-border text-muted-foreground")}>
                        {o}
                      </button>;
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-2 gap-2">
                <div className="min-w-0 space-y-2">
                  <Label htmlFor={fid("start")}>Start date</Label>
                  <Input id={fid("start")} type="date" className="px-2" value={draft.start_date} onChange={(e) => update("start_date", e.target.value)} />
                </div>
                <div className="min-w-0 space-y-2">
                  <Label htmlFor={fid("end")}>End date</Label>
                  <Input id={fid("end")} type="date" className="px-2" min={draft.start_date || undefined} value={draft.end_date} onChange={(e) => update("end_date", e.target.value)} />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor={fid("venue")}>Venue</Label>
                <Input id={fid("venue")} value={draft.venue} maxLength={200} onChange={(e) => update("venue", e.target.value)} />
              </div>

              <section className="space-y-2">
                <h3 className="text-sm font-medium">Roles</h3>
                {draft.roles.map((role, i) => {
                  const change = (patch: Partial<typeof role>) => update("roles", draft.roles.map((r, j) => j === i ? { ...r, ...patch } : r));
                  return (
                    <div key={i} className="file-panel space-y-2 p-3">
                      <div className="flex items-center gap-1">
                        <Input aria-label={"Role " + (i + 1) + " name"} placeholder="Role name" maxLength={100} value={role.role_name} onChange={(e) => change({ role_name: e.target.value })} />
                        <button type="button" className={removeButton} aria-label={"Remove role " + (i + 1)} onClick={() => update("roles", draft.roles.filter((_, j) => j !== i))}><X className="h-4 w-4" /></button>
                      </div>
                      <Input aria-label={"Role " + (i + 1) + " description"} placeholder="What they'll do (optional)" maxLength={1000} value={role.description} onChange={(e) => change({ description: e.target.value })} />
                      <div className="grid grid-cols-3 gap-1.5">
                        <label className="min-w-0 space-y-1 text-xs text-muted-foreground">Pay (USD)
                          <Input type="number" min={0} step="0.01" className="px-2" disabled={draft.project_type === "volunteer"} value={role.payout_amount} onChange={(e) => change({ payout_amount: Math.max(0, Number(e.target.value) || 0) })} />
                        </label>
                        <label className="min-w-0 space-y-1 text-xs text-muted-foreground">XP
                          <Input type="number" min={0} step={1} className="px-2" value={role.credit_amount} onChange={(e) => change({ credit_amount: Math.max(0, Number(e.target.value) || 0) })} />
                        </label>
                        <label className="min-w-0 space-y-1 text-xs text-muted-foreground">Slots
                          <Input type="number" min={1} max={100} step={1} className="px-2" value={role.slots_available} onChange={(e) => change({ slots_available: Math.max(1, Math.min(100, Math.floor(Number(e.target.value) || 1))) })} />
                        </label>
                      </div>
                    </div>
                  );
                })}
                {draft.roles.length < 20 && <Button type="button" variant="outline" className="w-full" onClick={() => update("roles", [...draft.roles, { role_name: "", description: "", payout_amount: 0, credit_amount: 0, slots_available: 1 }])}>Add role</Button>}
              </section>

              <section className="space-y-2">
                <h3 className="text-sm font-medium">Deliverables</h3>
                {draft.deliverables.map((d, i) => {
                  const change = (patch: Partial<typeof d>) => update("deliverables", draft.deliverables.map((x, j) => j === i ? { ...x, ...patch } : x));
                  return (
                    <div key={i} className="file-panel space-y-2 p-3">
                      <div className="flex items-center gap-1">
                        <select aria-label={"Deliverable " + (i + 1)} className={selectClass} value={d.type} onChange={(e) => change({ type: e.target.value })}>
                          <option value="">Choose deliverable</option>
                          {DELIVERABLE_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
                        </select>
                        <button type="button" className={removeButton} aria-label={"Remove deliverable " + (i + 1)} onClick={() => update("deliverables", draft.deliverables.filter((_, j) => j !== i))}><X className="h-4 w-4" /></button>
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        <label className="min-w-0 space-y-1 text-xs text-muted-foreground">Publish date
                          <Input type="date" className="px-2" value={d.publish_date} onChange={(e) => change({ publish_date: e.target.value })} />
                        </label>
                        <label className="min-w-0 space-y-1 text-xs text-muted-foreground">Where published
                          <Input className="px-2" maxLength={200} value={d.publish_location} onChange={(e) => change({ publish_location: e.target.value })} />
                        </label>
                      </div>
                    </div>
                  );
                })}
                {draft.deliverables.length < 20 && <Button type="button" variant="outline" className="w-full" onClick={() => update("deliverables", [...draft.deliverables, { type: "", publish_date: "", publish_location: "" }])}>Add deliverable</Button>}
              </section>

              <details className="file-panel p-3">
                <summary className="min-h-11 cursor-pointer content-center text-sm font-medium">More details</summary>
                <div className="mt-2 space-y-3">
                  <div className="space-y-2">
                    <Label htmlFor={fid("listing")}>Post as</Label>
                    <select id={fid("listing")} className={selectClass} value={draft.listing_type} onChange={(e) => update("listing_type", e.target.value === "gig" ? "gig" : "project")}>
                      <option value="project">Project</option><option value="gig">Gig</option>
                    </select>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={fid("equipment")}>Equipment needed</Label>
                    <Input id={fid("equipment")} maxLength={1000} value={draft.equipment_needed} onChange={(e) => update("equipment_needed", e.target.value)} />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor={fid("props")}>Props needed</Label>
                    <Input id={fid("props")} maxLength={1000} value={draft.props_needed} onChange={(e) => update("props_needed", e.target.value)} />
                  </div>
                  <label className="flex min-h-11 items-center gap-2 text-sm">
                    <input type="checkbox" checked={isPrivate} onChange={(e) => setIsPrivate(e.target.checked)} className="h-4 w-4 accent-primary" />
                    Keep this project private
                  </label>
                </div>
              </details>
            </>
          )}
        </fieldset>

        {(error || (draft && (dateError || (draft.title.trim() && payHint)))) && (
          <p role="alert" className="text-sm text-foreground">{error || dateError || payHint}</p>
        )}

        {!draft ? (
          <Button type="button" className="h-auto min-h-12 w-full whitespace-normal" disabled={busy !== null || (!rawText.trim() && !links.length && !media.length && !linkInput.trim())} onClick={() => void makeDraft()}>
            {busy === "draft" ? "Drafting..." : "Draft with Novi"}
          </Button>
        ) : (
          <div className="space-y-2">
            <Button type="button" className="h-auto min-h-12 w-full whitespace-normal" disabled={!canPost || busy !== null} onClick={() => void post()}>
              {busy === "post" ? "Posting..." : "Post project"}
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button type="button" variant="ghost" disabled={busy !== null} onClick={() => {
                // Keep review edits to links when returning to the input.
                if (draft) {
                  const kept = new Set(draft.links.map((l) => l.url));
                  setLinks(draft.links.map((l) => l.url));
                  setRawText((prev) => prev.replace(/(?:\b[a-z][a-z0-9+.-]*:\/\/|www\.)[^\s<>"']+/gi, (match) => {
                    const cleaned = match.replace(/[.,;:!?\]})]+$/, "");
                    const link = classifyProjectLink(match) || classifyProjectLink(cleaned);
                    return link && !kept.has(link.url) ? "" : match;
                  }));
                }
                setError("");
                setDraft(null);
              }}>Back</Button>
              <Button type="button" variant="outline" className="h-auto min-h-11 whitespace-normal px-2 tracking-normal" disabled={busy !== null}
                onClick={() => setFullForm({
                  draft: sanitizeProjectDraft(draft),
                  media: media.map((m) => ({ file: m.file, name: m.name, type: m.type })),
                  isPrivate,
                })}>
                Edit in full form
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
