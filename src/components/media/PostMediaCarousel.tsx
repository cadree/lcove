import { useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { PostMediaItem } from "@/lib/postMedia";
import { cn } from "@/lib/utils";

interface Props {
  items: PostMediaItem[];
  /** Draw one slide. The slide box is relative and fills the carousel height. */
  renderSlide: (item: PostMediaItem, index: number, active: boolean) => ReactNode;
  className?: string;
  slideClassName?: string;
  startIndex?: number;
  onIndexChange?: (index: number) => void;
  /** Room for overlays: dots sit this far above the bottom edge. */
  dotsClassName?: string;
  label?: string;
}

/**
 * Swipe through a post's photos and videos. Native scroll snap, so a finger
 * drags it on iPhone and the page still scrolls vertically.
 */
export function PostMediaCarousel({
  items,
  renderSlide,
  className,
  slideClassName,
  startIndex = 0,
  onIndexChange,
  dotsClassName,
  label = "Post photos and videos",
}: Props) {
  const track = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState(startIndex);
  const started = useRef(false);

  const go = (next: number) => {
    const element = track.current;
    if (!element) return;
    const clamped = Math.max(0, Math.min(items.length - 1, next));
    element.scrollTo({ left: clamped * element.clientWidth, behavior: "smooth" });
  };

  return (
    <div className={cn("relative", className)} role="region" aria-roledescription="carousel" aria-label={label}>
      <div
        ref={(element) => {
          track.current = element;
          if (element && !started.current && startIndex > 0) {
            started.current = true;
            element.scrollLeft = startIndex * element.clientWidth;
          }
        }}
        data-testid="post-media-track"
        className="scrollbar-hide flex h-full w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain"
        onScroll={(event) => {
          const element = event.currentTarget;
          if (!element.clientWidth) return;
          const next = Math.round(element.scrollLeft / element.clientWidth);
          if (next !== index) {
            setIndex(next);
            onIndexChange?.(next);
          }
        }}
      >
        {items.map((item, i) => (
          <div
            key={`${item.url}-${i}`}
            className={cn("relative h-full w-full shrink-0 snap-center snap-always", slideClassName)}
            role="group"
            aria-roledescription="slide"
            aria-label={`${i + 1} of ${items.length}`}
          >
            {renderSlide(item, i, i === index)}
          </div>
        ))}
      </div>
      <div
        className={cn("pointer-events-none absolute inset-x-0 bottom-16 z-[3] flex justify-center", dotsClassName)}
        data-testid="post-media-count"
      >
        <span className="flex items-center gap-1.5 rounded-full bg-black/45 px-2.5 py-1 backdrop-blur-md">
          {items.map((item, i) => (
            <span key={`${item.url}-dot-${i}`} aria-hidden className={cn("h-1.5 rounded-full transition-all", i === index ? "w-4 bg-white" : "w-1.5 bg-white/50")} />
          ))}
          <span className="ml-1 text-[11px] font-semibold tabular-nums text-white">{index + 1}/{items.length}</span>
        </span>
      </div>
      {index > 0 && (
        <button
          type="button"
          onClick={() => go(index - 1)}
          aria-label="Previous"
          className="absolute left-2 top-1/2 z-[3] hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md sm:flex"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}
      {index < items.length - 1 && (
        <button
          type="button"
          onClick={() => go(index + 1)}
          aria-label="Next"
          className="absolute right-2 top-1/2 z-[3] hidden h-9 w-9 -translate-y-1/2 items-center justify-center rounded-full bg-black/45 text-white backdrop-blur-md sm:flex"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      )}
    </div>
  );
}
