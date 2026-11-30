import { useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { ArrowLeft, ArrowRight, Crosshair, Maximize, Minimize, Plus, X } from "lucide-react";
import { CENTER, focusFromPoint, indexAtPoint, mediaFitClass, mediaFitStyle, moveItem, objectPosition, type Box, type MediaFit, type PostMediaType } from "@/lib/postMedia";
import { cn } from "@/lib/utils";

export interface ArrangeItem {
  key: string;
  src: string;
  type: PostMediaType;
  poster?: string | null;
  focus_x: number;
  focus_y: number;
  fit: MediaFit;
}

interface Props<T extends ArrangeItem> {
  items: T[];
  onChange: (items: T[]) => void;
  /** The item being framed. null shows only the order grid. */
  selectedKey: string | null;
  onSelect: (key: string) => void;
  onRemove?: (key: string) => void;
  onAdd?: () => void;
  canAdd?: boolean;
}

const DRAG_SLOP_PX = 6;

function Thumb({ item }: { item: ArrangeItem }) {
  // Grid tiles always fill, like the profile grid, so they show the focus point.
  const style = { objectPosition: objectPosition(item) };
  return item.type === "video" ? (
    <video
      src={item.poster ? undefined : `${item.src}#t=0.1`}
      poster={item.poster ?? undefined}
      muted
      playsInline
      preload="metadata"
      className="pointer-events-none h-full w-full object-cover"
      style={style}
    />
  ) : (
    <img src={item.src} alt="" draggable={false} className="pointer-events-none h-full w-full select-none object-cover" style={style} />
  );
}

/**
 * Order, focus and fit for a post's photos and videos. Drag a thumbnail to
 * move it. Tap one to frame it: drag on the whole picture to choose the part
 * the feed keeps, or switch to showing the whole picture.
 */
export function MediaArrangeEditor<T extends ArrangeItem>({ items, onChange, selectedKey, onSelect, onRemove, onAdd, canAdd = false }: Props<T>) {
  const thumbs = useRef<(HTMLDivElement | null)[]>([]);
  const drag = useRef<{ from: number; x: number; y: number; boxes: Box[]; moved: boolean; key: string; to: number } | null>(null);
  const [preview, setPreview] = useState<{ from: number; to: number } | null>(null);
  const shown = preview ? moveItem(items, preview.from, preview.to) : items;
  const selectedIndex = items.findIndex((item) => item.key === selectedKey);
  const selected = selectedIndex >= 0 ? items[selectedIndex] : undefined;

  const update = (key: string, patch: Partial<ArrangeItem>) => {
    onChange(items.map((item) => (item.key === key ? { ...item, ...patch } : item)));
  };

  const onThumbDown = (event: ReactPointerEvent<HTMLDivElement>, index: number) => {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture?.(event.pointerId);
    drag.current = {
      from: index,
      x: event.clientX,
      y: event.clientY,
      moved: false,
      to: index,
      key: items[index].key,
      boxes: thumbs.current.slice(0, items.length).map((element) => {
        const rect = element?.getBoundingClientRect();
        return rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : { left: 0, top: 0, width: 0, height: 0 };
      }),
    };
  };
  const onThumbMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const state = drag.current;
    if (!state) return;
    if (!state.moved && Math.hypot(event.clientX - state.x, event.clientY - state.y) < DRAG_SLOP_PX) return;
    state.moved = true;
    const to = indexAtPoint(state.boxes, event.clientX, event.clientY);
    if (to < 0 || to === state.to) return;
    state.to = to;
    setPreview({ from: state.from, to });
  };
  const onThumbUp = () => {
    const state = drag.current;
    drag.current = null;
    if (!state) return;
    if (state.moved && state.to !== state.from) onChange(moveItem(items, state.from, state.to));
    else if (!state.moved) onSelect(state.key);
    setPreview(null);
  };
  const onThumbCancel = () => {
    drag.current = null;
    setPreview(null);
  };

  return (
    <div className="select-none space-y-3 [-webkit-touch-callout:none]" data-testid="media-arrange">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[12px] text-muted-foreground">
          {items.length > 1 ? "Drag to reorder. Tap one to frame it." : "Tap the photo to frame it."}
        </p>
        <span className="text-[12px] tabular-nums text-muted-foreground">{items.length}/10</span>
      </div>
      <div className="grid grid-cols-5 gap-2" role="list" aria-label="Order">
        {shown.map((item, index) => {
          const dragging = preview && item.key === drag.current?.key;
          return (
            <div
              key={item.key}
              ref={(element) => { thumbs.current[index] = element; }}
              role="listitem"
              data-testid="media-thumb"
              data-key={item.key}
              className={cn(
                "relative aspect-square touch-none select-none overflow-hidden rounded-[10px] bg-muted outline-none transition-transform",
                item.key === selected?.key ? "ring-2 ring-primary ring-offset-2 ring-offset-background" : "",
                dragging ? "z-10 scale-105 opacity-80 shadow-lg" : "",
              )}
              onPointerDown={(event) => onThumbDown(event, items.findIndex((entry) => entry.key === item.key))}
              onPointerMove={onThumbMove}
              onPointerUp={onThumbUp}
              onPointerCancel={onThumbCancel}
              onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  onSelect(item.key);
                }
              }}
              tabIndex={0}
              aria-label={`${item.type === "video" ? "Video" : "Photo"} ${index + 1}`}
              aria-current={item.key === selected?.key ? true : undefined}
            >
              <Thumb item={item} />
              <span className="pointer-events-none absolute bottom-0.5 left-0.5 rounded-full bg-black/60 px-1.5 text-[10px] font-semibold leading-4 text-white">
                {index + 1}
              </span>
              {onRemove && (
                <button
                  type="button"
                  aria-label={`Remove ${item.type} ${index + 1}`}
                  className="absolute right-0 top-0 flex h-6 w-6 items-center justify-center rounded-bl-[8px] bg-black/60 text-white"
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={(event) => {
                    event.stopPropagation();
                    onRemove(item.key);
                  }}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          );
        })}
        {onAdd && canAdd && (
          <button
            type="button"
            onClick={onAdd}
            aria-label="Add photos or videos"
            className="flex aspect-square items-center justify-center rounded-[10px] border border-dashed border-border text-muted-foreground hover:text-foreground"
          >
            <Plus className="h-5 w-5" />
          </button>
        )}
      </div>

      {selected && (
        <FocusEditor
          item={selected}
          index={selectedIndex}
          count={items.length}
          onMove={(to) => onChange(moveItem(items, selectedIndex, to))}
          onChange={(patch) => update(selected.key, patch)}
        />
      )}
    </div>
  );
}

function FocusEditor({
  item,
  index,
  count,
  onChange,
  onMove,
}: {
  item: ArrangeItem;
  index: number;
  count: number;
  onChange: (patch: Partial<ArrangeItem>) => void;
  onMove: (to: number) => void;
}) {
  const picture = useRef<HTMLImageElement & HTMLVideoElement>(null);
  const active = useRef(false);
  const kind = item.type === "video" ? "video" : "photo";

  const setFrom = (event: ReactPointerEvent) => {
    const rect = picture.current?.getBoundingClientRect();
    if (!rect) return;
    onChange(focusFromPoint({ left: rect.left, top: rect.top, width: rect.width, height: rect.height }, event.clientX, event.clientY));
  };

  const pictureProps = {
    ref: picture,
    className: "block max-h-[240px] max-w-full select-none",
    draggable: false,
  };

  return (
    <div className="space-y-3 rounded-[14px] border border-border bg-background/40 p-3" data-testid="focus-editor">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-foreground">Frame {kind} {index + 1}</p>
        {count > 1 && (
          <div className="flex gap-1">
            <button
              type="button"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted-foreground disabled:opacity-40"
              onClick={() => onMove(index - 1)}
              disabled={index === 0}
              aria-label="Move earlier"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              className="flex h-9 w-9 items-center justify-center rounded-full border border-border text-muted-foreground disabled:opacity-40"
              onClick={() => onMove(index + 1)}
              disabled={index === count - 1}
              aria-label="Move later"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Fill the frame or show the whole picture">
        <button
          type="button"
          aria-pressed={item.fit === "cover"}
          onClick={() => onChange({ fit: "cover" })}
          className={cn(
            "flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-[13px]",
            item.fit === "cover" ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground",
          )}
        >
          <Maximize className="h-4 w-4 shrink-0" />
          Fill
        </button>
        <button
          type="button"
          aria-pressed={item.fit === "contain"}
          onClick={() => onChange({ fit: "contain" })}
          className={cn(
            "flex min-h-11 items-center justify-center gap-1.5 whitespace-nowrap rounded-full border px-2 text-[13px]",
            item.fit === "contain" ? "border-primary bg-primary/15 text-foreground" : "border-border text-muted-foreground",
          )}
        >
          <Minimize className="h-4 w-4 shrink-0" />
          Show all
        </button>
      </div>

      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div
            className={cn("relative mx-auto w-fit max-w-full overflow-hidden rounded-[10px] bg-black", item.fit === "cover" ? "cursor-crosshair touch-none" : "")}
            data-testid="focus-surface"
            onPointerDown={(event) => {
              if (item.fit !== "cover") return;
              active.current = true;
              event.currentTarget.setPointerCapture?.(event.pointerId);
              setFrom(event);
            }}
            onPointerMove={(event) => { if (active.current) setFrom(event); }}
            onPointerUp={() => { active.current = false; }}
            onPointerCancel={() => { active.current = false; }}
          >
            {item.type === "video" ? (
              <video {...pictureProps} src={item.src} poster={item.poster ?? undefined} muted playsInline preload="metadata" />
            ) : (
              <img {...pictureProps} src={item.src} alt="" />
            )}
            {item.fit === "cover" && (
              <span
                className="pointer-events-none absolute flex h-8 w-8 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white bg-black/30 shadow-[0_0_0_1px_rgba(0,0,0,.4)]"
                style={{ left: `${item.focus_x}%`, top: `${item.focus_y}%` }}
                data-testid="focus-dot"
              >
                <Crosshair className="h-4 w-4 text-white" />
              </span>
            )}
          </div>
        </div>
        <div className="w-[76px] shrink-0 space-y-1">
          <div className="relative aspect-[4/5] w-full overflow-hidden rounded-[8px] bg-black" data-testid="focus-preview">
            {item.type === "video" ? (
              <video src={item.poster ? undefined : `${item.src}#t=0.1`} poster={item.poster ?? undefined} muted playsInline preload="metadata" className={cn("absolute inset-0 h-full w-full", mediaFitClass(item))} style={mediaFitStyle(item)} />
            ) : (
              <img src={item.src} alt="" className={cn("absolute inset-0 h-full w-full", mediaFitClass(item))} style={mediaFitStyle(item)} />
            )}
          </div>
          <p className="text-center text-[10px] text-muted-foreground">In the feed</p>
        </div>
      </div>
      {item.fit === "cover" ? (
        <div className="flex items-center justify-between gap-2">
          <p className="text-[12px] text-muted-foreground">Drag on the {kind} to pick what stays in frame.</p>
          {(item.focus_x !== CENTER || item.focus_y !== CENTER) && (
            <button type="button" className="min-h-9 shrink-0 text-[12px] text-primary" onClick={() => onChange({ focus_x: CENTER, focus_y: CENTER })}>
              Center
            </button>
          )}
        </div>
      ) : (
        <p className="text-[12px] text-muted-foreground">The whole {kind} shows, with bars where it does not fill the frame.</p>
      )}
    </div>
  );
}
