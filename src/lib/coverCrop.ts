/**
 * Square cover framing: pan and zoom an image inside a square frame, then
 * draw exactly what the frame shows. Zoom goes out to the whole picture
 * (with bars on two sides) and in to 4x past filling the frame.
 */
export interface CropView {
  /** Displayed scale: CSS px per image px. */
  scale: number;
  /** Image center offset from the frame center, in CSS px. */
  x: number;
  y: number;
}

export const MAX_ZOOM = 4;

export function coverScale(frame: number, w: number, h: number): number {
  return frame / Math.min(w, h);
}

export function containScale(frame: number, w: number, h: number): number {
  return frame / Math.max(w, h);
}

export function clampView(view: CropView, frame: number, w: number, h: number): CropView {
  const min = containScale(frame, w, h);
  const max = coverScale(frame, w, h) * MAX_ZOOM;
  const scale = Math.min(max, Math.max(min, view.scale));
  const limitX = Math.abs(w * scale - frame) / 2;
  const limitY = Math.abs(h * scale - frame) / 2;
  return {
    scale,
    x: Math.min(limitX, Math.max(-limitX, view.x)),
    y: Math.min(limitY, Math.max(-limitY, view.y)),
  };
}

export function initialView(frame: number, w: number, h: number): CropView {
  return { scale: coverScale(frame, w, h), x: 0, y: 0 };
}

/** Zoom around a point (frame coords from the center) so that point stays put. */
export function zoomAt(view: CropView, nextScale: number, px: number, py: number, frame: number, w: number, h: number): CropView {
  const ratio = nextScale / view.scale;
  return clampView({ scale: nextScale, x: px - (px - view.x) * ratio, y: py - (py - view.y) * ratio }, frame, w, h);
}

/** Where the image lands on an output square of `out` px. */
export function drawRect(view: CropView, frame: number, w: number, h: number, out: number) {
  const k = out / frame;
  const dw = w * view.scale;
  const dh = h * view.scale;
  return {
    dx: (frame / 2 + view.x - dw / 2) * k,
    dy: (frame / 2 + view.y - dh / 2) * k,
    dw: dw * k,
    dh: dh * k,
  };
}

/** 0..1 slider position <-> scale, on a log curve so zoom feels even. */
export function sliderToScale(t: number, frame: number, w: number, h: number): number {
  const min = containScale(frame, w, h);
  const max = coverScale(frame, w, h) * MAX_ZOOM;
  return min * Math.pow(max / min, Math.min(1, Math.max(0, t)));
}

export function scaleToSlider(scale: number, frame: number, w: number, h: number): number {
  const min = containScale(frame, w, h);
  const max = coverScale(frame, w, h) * MAX_ZOOM;
  if (max <= min) return 0;
  return Math.log(scale / min) / Math.log(max / min);
}
