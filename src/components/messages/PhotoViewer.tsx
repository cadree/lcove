import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog';

/** Full-screen view of a chat message's photos, opened from the bubble. */
export function PhotoViewer({
  photos,
  startIndex,
  onClose,
}: {
  photos: string[] | null;
  startIndex: number;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(startIndex);
  useEffect(() => setIndex(startIndex), [startIndex, photos]);
  const count = photos?.length ?? 0;
  const go = (step: number) => setIndex((current) => Math.min(Math.max(current + step, 0), count - 1));

  return (
    <Dialog open={!!photos} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent
        fullscreen
        hideClose
        className="bg-black"
        onKeyDown={(event) => {
          if (event.key === 'ArrowRight') go(1);
          if (event.key === 'ArrowLeft') go(-1);
        }}
      >
        <DialogTitle className="sr-only">Photo {index + 1} of {count}</DialogTitle>
        <div className="flex h-14 shrink-0 items-center justify-between px-2">
          <span className="mono-label px-2 text-[11px] text-white/70" data-testid="photo-viewer-count">
            {count > 1 ? `${index + 1} of ${count}` : ''}
          </span>
          <DialogClose className="flex h-11 w-11 items-center justify-center rounded-full text-white" aria-label="Close photo">
            <X className="h-5 w-5" />
          </DialogClose>
        </div>
        <div className="relative flex min-h-0 flex-1 items-center justify-center">
          {photos && <img src={photos[index]} alt={`Photo ${index + 1} of ${count}`} className="max-h-full max-w-full object-contain" />}
          {count > 1 && (
            <>
              <button
                type="button"
                aria-label="Previous photo"
                disabled={index === 0}
                onClick={() => go(-1)}
                className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white disabled:opacity-30"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label="Next photo"
                disabled={index === count - 1}
                onClick={() => go(1)}
                className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-white disabled:opacity-30"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
