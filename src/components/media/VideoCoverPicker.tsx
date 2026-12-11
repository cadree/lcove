import { useEffect, useRef, useState } from "react";
import { ImagePlus, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { captureFrame, primeVideo } from "@/lib/videoCover";

export interface CoverChoice {
  file: File;
  url: string;
  source: "frame" | "upload";
}

interface Props {
  videoUrl: string;
  cover: CoverChoice | null;
  onChange: (cover: CoverChoice | null) => void;
  /** Already-saved cover, shown until a new frame or image is chosen. */
  existingUrl?: string | null;
}

/**
 * Scrub to a frame and keep it as the cover, or upload an image. With neither,
 * posting uses a frame from about one second in. The parent owns (and revokes) cover.url.
 * On iOS the <video> often stays black until it has played, so the preview is a
 * captured JPEG of the current time, not the raw video element.
 */
export function VideoCoverPicker({ videoUrl, cover, onChange, existingUrl }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const uploadRef = useRef<HTMLInputElement>(null);
  const previewUrl = useRef<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [time, setTime] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [frameUrl, setFrameUrl] = useState<string | null>(null);
  const remote = videoUrl.startsWith("http://") || videoUrl.startsWith("https://");
  const still = cover?.url ?? (!picking ? existingUrl : null) ?? frameUrl;

  useEffect(() => () => { if (previewUrl.current) URL.revokeObjectURL(previewUrl.current); }, []);

  const showFrame = (file: File | null) => {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current);
    previewUrl.current = file ? URL.createObjectURL(file) : null;
    setFrameUrl(previewUrl.current);
  };

  const snap = async () => {
    const video = videoRef.current;
    if (!video) return null;
    await primeVideo(video);
    const file = await captureFrame(video);
    if (file) showFrame(file);
    return file;
  };

  const replace = (next: CoverChoice | null) => {
    setError(null);
    setPicking(false);
    onChange(next);
  };

  const useFrame = async () => {
    setBusy(true);
    const file = await snap();
    setBusy(false);
    if (!file) { setError("That frame couldn't be read. Try another or upload an image."); return; }
    const url = URL.createObjectURL(file);
    replace({ file, url, source: "frame" });
  };

  return (
    <section aria-label="Video cover" className="file-panel space-y-3 p-3" data-testid="video-cover-picker">
      <div className="flex items-center justify-between gap-3">
        <p className="mono-label text-[10px] text-muted-foreground">Cover</p>
        {(cover || picking) && (
          <button
            type="button"
            className="mono-label min-h-11 px-2 text-[10px] text-muted-foreground"
            onClick={() => {
              setPicking(false);
              replace(null);
            }}
          >
            {existingUrl && !cover ? "Keep current" : "Use automatic"}
          </button>
        )}
      </div>
      <div className="flex gap-3">
        <div className="relative aspect-[4/5] w-24 shrink-0 overflow-hidden rounded-[12px] border border-border bg-black">
          {still ? (
            <img src={still} alt="Chosen cover" className="h-full w-full object-cover" />
          ) : (
            <div className="h-full w-full bg-muted" aria-hidden />
          )}
          <video
            ref={videoRef}
            src={videoUrl}
            muted
            playsInline
            preload="auto"
            crossOrigin={remote ? "anonymous" : undefined}
            className="pointer-events-none absolute h-0 w-0 opacity-0"
            onLoadedMetadata={(event) => {
              const length = event.currentTarget.duration;
              setDuration(Number.isFinite(length) ? length : 0);
              const start = Number.isFinite(length) && length > 1 ? 1 : 0;
              event.currentTarget.currentTime = start;
              setTime(start);
            }}
            onSeeked={() => { void snap(); }}
            aria-hidden
          />
        </div>
        <div className="min-w-0 flex-1 space-y-2">
          {cover || (existingUrl && !picking) ? (
            <>
              <p className="text-xs text-muted-foreground">
                {cover?.source === "upload"
                  ? "Your image is the cover."
                  : cover?.source === "frame"
                    ? "This frame is the cover."
                    : "This is the current cover."}
              </p>
              <Button type="button" size="sm" variant="outline" className="min-h-11 w-full" onClick={() => { setPicking(true); onChange(null); }}>
                Pick a frame
              </Button>
            </>
          ) : (
            <>
              <label className="block text-xs text-muted-foreground">
                Pick a frame
                <input
                  type="range"
                  min={0}
                  max={Math.max(duration, 0.1)}
                  step={0.05}
                  value={time}
                  disabled={!duration}
                  onChange={(event) => {
                    const next = Number(event.target.value);
                    setTime(next);
                    if (videoRef.current) videoRef.current.currentTime = next;
                  }}
                  className="mt-1 block min-h-11 w-full accent-[hsl(var(--brand))]"
                  aria-label="Cover frame time"
                />
              </label>
              <Button type="button" size="sm" className="min-h-11 w-full" onClick={useFrame} disabled={busy || !duration}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : "Use this frame"}
              </Button>
            </>
          )}
          <Button type="button" size="sm" variant="outline" className="min-h-11 w-full" onClick={() => uploadRef.current?.click()}>
            <ImagePlus className="mr-1.5 h-4 w-4" /> Upload cover
          </Button>
          {!cover && !existingUrl && <p className="text-[11px] leading-snug text-muted-foreground">Skip this and a frame from 1s in becomes the cover.</p>}
          {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
        </div>
      </div>
      <input
        ref={uploadRef}
        type="file"
        accept="image/*"
        className="hidden"
        data-testid="video-cover-upload"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (!file) return;
          if (!file.type.startsWith("image/")) { setError("Choose an image for the cover."); return; }
          replace({ file, url: URL.createObjectURL(file), source: "upload" });
        }}
      />
    </section>
  );
}
