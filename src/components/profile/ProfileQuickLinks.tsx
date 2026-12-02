import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { BookOpen, ChevronRight, Wrench } from 'lucide-react';
import { ToolsSheet } from '@/components/navigation/ToolsSheet';
import { studioShortcuts } from '@/components/navigation/studioTools';
import { SquircleIcon } from '@/components/world/SquircleIcon';

export function ProfileBookEntry() {
  // Quiet but findable: a thin outlined pill at readable size, instead of 50%-faded 8-11px text.
  return (
    <div className="px-5 pb-6 pt-6">
      <Link
        to="/book"
        className="mx-auto flex min-h-11 w-fit max-w-full items-center gap-2.5 rounded-full border border-border/70 px-4 text-muted-foreground transition-colors hover:border-border hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-muted-foreground/40"
        aria-label="The Book of LCOVE, file CX-01"
        data-testid="profile-book-entry"
      >
        <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span className="mono-label hidden shrink-0 text-[9px] text-muted-foreground/80 min-[360px]:inline">File CX-01</span>
        <span className="min-w-0 truncate font-body text-[13px] font-medium tracking-[0.02em] text-foreground/80">The Book of LCOVE</span>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" aria-hidden="true" />
      </Link>
    </div>
  );
}

export function ToolsEntry() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const shortcuts = studioShortcuts;
  return (
    <div className="px-4 pt-3">
      <div className="file-panel px-3 py-3">
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex min-h-11 w-full items-center gap-3 text-left"
        >
          <SquircleIcon icon={Wrench} fill="denim" size={34} glyph={17} />
          <span className="min-w-0 flex-1">
            <span className="mono-label block text-[8px] text-muted-foreground">Work · Money · Stage · Partners</span>
            <span className="font-body text-[15px] font-extrabold">Studio</span>
          </span>
          <ChevronRight className="h-5 w-5 shrink-0 text-muted-foreground" />
        </button>
        <div className="mt-2 flex gap-2 overflow-x-auto scrollbar-hide">
          {shortcuts.map((tool) => (
            <button
              key={tool.id}
              type="button"
              onClick={() => navigate(tool.path)}
              className="inline-flex h-11 shrink-0 items-center rounded-full border border-border px-3 font-body text-sm font-semibold"
            >
              {tool.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setOpen(true)}
            className="mono-label inline-flex h-11 shrink-0 items-center px-2 text-[10px] text-muted-foreground"
          >
            See all
          </button>
        </div>
      </div>
      <ToolsSheet open={open} onOpenChange={setOpen} />
    </div>
  );
}

interface ProfileQuickLinksProps {
  isOwner: boolean;
}

/** Former profile tiles now open from Tools, under the book card. */
export function ProfileQuickLinks({ isOwner }: ProfileQuickLinksProps) {
  if (!isOwner) return null;
  return null;
}
