import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { clampView, drawRect, initialView, scaleToSlider, sliderToScale, zoomAt, type CropView } from "@/lib/coverCrop";

const OUTPUT_PX = 1080;

interface Props {
  /** A picked file, or the current cover URL to re-frame. null closes the dialog. */
  source: File | string | null;
  onCancel: () => void;
  onDone: (cover: Blob) => void | Promise<void>;
  busy?: boolean;
  /** Show a circular guide for avatars. */
  circular?: boolean;
}

/**
 * Frame a portfolio cover: drag to move, pinch or use the slider to zoom in
 * and out. Saves exactly the square the frame shows.
 */
export function CoverCropDialog({ source, onCancel, onDone, busy = false, circular = false }: Props) {
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
  const [frame, setFrame] = useState(0);
  const [view, setView] = useState<CropView | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const framedAt = useRef(0);
  const gesture = useRef<{ view: CropView; dist: number; cx: number; cy: number; x: number; y: number } | null>(null);

  useEffect(() => {
    setNatural(null);
    setView(null);
    framedAt.current = 0;
    if (!source) return setUrl(null);
    if (typeof source === "string") return setUrl(source);
    const objectUrl = URL.createObjectURL(source);
    setUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [source]);

  useEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    // offsetWidth ignores the dialog's opening zoom animation, which otherwise leaves gaps around the photo.
    const measure = () => setFrame(circular ? el.offsetWidth : el.getBoundingClientRect().width);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [url, circular]);

  useEffect(() => {
    if (!natural || !(frame > 0)) return;
    const k = framedAt.current > 0 ? frame / framedAt.current : 1;
    framedAt.current = frame;
    // The frame can still be growing while the dialog animates in: keep the same picture framed.
    setView((v) => (v ? clampView({ scale: v.scale * k, x: v.x * k, y: v.y * k }, frame, natural.w, natural.h) : initialView(frame, natural.w, natural.h)));
  }, [natural, frame]);

  const ready = Boolean(natural && view && frame > 0);

  const local = (clientX: number, clientY: number) => {
    const r = frameRef.current!.getBoundingClientRect();
    return { x: clientX - r.left - r.width / 2, y: clientY - r.top - r.height / 2 };
  };

  const startGesture = () => {
    if (!view) return;
    const pts = [...pointers.current.values()];
    if (pts.length === 1) {
      gesture.current = { view, dist: 0, cx: 0, cy: 0, x: pts[0].x, y: pts[0].y };
    } else if (pts.length >= 2) {
      const [a, b] = pts;
      const mid = local((a.x + b.x) / 2, (a.y + b.y) / 2);
      gesture.current = { view, dist: Math.hypot(a.x - b.x, a.y - b.y), cx: mid.x, cy: mid.y, x: 0, y: 0 };
    }
  };

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!ready) return;
    try {
      e.currentTarget.setPointerCapture?.(e.pointerId);
    } catch {
      // Capture is a nicety; the frame still gets moves while the finger is on it.
    }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    startGesture();
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current || !natural) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    const pts = [...pointers.current.values()];
    if (pts.length >= 2 && g.dist > 0) {
      const [a, b] = pts;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const mid = local((a.x + b.x) / 2, (a.y + b.y) / 2);
      const zoomed = zoomAt(g.view, g.view.scale * (dist / g.dist), g.cx, g.cy, frame, natural.w, natural.h);
      setView(clampView({ ...zoomed, x: zoomed.x + mid.x - g.cx, y: zoomed.y + mid.y - g.cy }, frame, natural.w, natural.h));
    } else if (pts.length === 1) {
      setView(clampView({ ...g.view, x: g.view.x + (pts[0].x - g.x), y: g.view.y + (pts[0].y - g.y) }, frame, natural.w, natural.h));
    }
  };
  const onPointerEnd = (e: ReactPointerEvent<HTMLDivElement>) => {
    pointers.current.delete(e.pointerId);
    gesture.current = null;
    startGesture();
  };

  const setScale = (scale: number) => {
    if (!view || !natural) return;
    setView(zoomAt(view, scale, 0, 0, frame, natural.w, natural.h));
  };
  const slider = view && natural ? scaleToSlider(view.scale, frame, natural.w, natural.h) : 0;
  const nudge = (delta: number) => natural && setScale(sliderToScale(slider + delta, frame, natural.w, natural.h));

  const save = async () => {
    const img = imgRef.current;
    if (!img || !view || !natural) return;
    const canvas = document.createElement("canvas");
    canvas.width = OUTPUT_PX;
    canvas.height = OUTPUT_PX;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#0b0b0d";
    ctx.fillRect(0, 0, OUTPUT_PX, OUTPUT_PX);
    const r = drawRect(view, frame, natural.w, natural.h, OUTPUT_PX);
    ctx.drawImage(img, r.dx, r.dy, r.dw, r.dh);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (blob) await onDone(blob);
  };

  const rect = view && natural ? drawRect(view, frame, natural.w, natural.h, frame) : null;

  return (
    <Dialog open={!!source} onOpenChange={(open) => { if (!open && !busy) onCancel(); }}>
      <DialogContent className={circular ? "w-[calc(100%-1.5rem)] sm:max-w-md" : "sm:max-w-md"}>
        <DialogHeader>
          <DialogTitle className="font-display">{circular ? "Group photo" : "Frame your cover"}</DialogTitle>
          <DialogDescription>Drag to move. Pinch or use the slider to zoom in or out.</DialogDescription>
        </DialogHeader>
        <div
          ref={frameRef}
          data-testid="cover-crop-frame"
          className="relative mx-auto aspect-square w-full max-w-[min(100%,60dvh)] touch-none select-none overflow-hidden rounded-xl bg-[#0b0b0d]"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerEnd}
          onPointerCancel={onPointerEnd}
        >
          {url && (
            <img
              ref={imgRef}
              src={url}
              alt=""
              crossOrigin={typeof source === "string" ? "anonymous" : undefined}
              draggable={false}
              onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
              className="pointer-events-none absolute left-0 top-0 origin-top-left"
              style={rect ? { width: rect.dw, height: rect.dh, maxWidth: "none", maxHeight: "none", transform: `translate3d(${rect.dx}px, ${rect.dy}px, 0)` } : { opacity: 0 }}
            />
          )}
          {circular ? <div className="pointer-events-none absolute inset-0 rounded-full" style={{ boxShadow: "0 0 0 999px rgba(0,0,0,0.55)", outline: "1px solid rgba(255,255,255,0.5)" }} /> : <div className="pointer-events-none absolute inset-0 rounded-xl ring-1 ring-inset ring-white/25" />}
        </div>
        <div className="flex items-center gap-3">
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Zoom out" disabled={!ready} onClick={() => nudge(-0.1)}>
            <Minus className="h-4 w-4" />
          </Button>
          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round(slider * 1000)}
            aria-label="Zoom"
            disabled={!ready}
            onChange={(e) => natural && setScale(sliderToScale(Number(e.target.value) / 1000, frame, natural.w, natural.h))}
            className="h-11 w-full accent-primary"
          />
          <Button type="button" variant="ghost" size="icon" className="h-11 w-11 shrink-0" aria-label="Zoom in" disabled={!ready} onClick={() => nudge(0.1)}>
            <Plus className="h-4 w-4" />
          </Button>
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>Cancel</Button>
          <Button type="button" onClick={save} disabled={!ready || busy}>{busy ? "Saving..." : circular ? "Save photo" : "Use cover"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
