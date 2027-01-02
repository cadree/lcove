import { useState, type ReactNode } from 'react';
import { ExternalLink, FileText, Play, Trash2 } from 'lucide-react';
import { formatFileSize, getYouTubeId, hostnameFromUrl } from '@/lib/groupChatPlan';

export function CommandCenterSection({
  icon,
  title,
  children,
  action,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center gap-2 mb-2">
        {icon}
        <h4 className="text-xs font-semibold uppercase tracking-wider text-foreground flex-1 min-w-0 truncate">{title}</h4>
        {action}
      </div>
      {children}
    </div>
  );
}

export function CommandCenterInfoRow({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2 text-sm">
      <span className="text-muted-foreground mt-0.5 shrink-0">{icon}</span>
      <span className="text-muted-foreground shrink-0">{label}:</span>
      <span className="text-foreground min-w-0 break-words">{value}</span>
    </div>
  );
}

export interface MoodboardTileData {
  id: string;
  title: string;
  kind: 'image' | 'pdf' | 'doc' | 'file' | 'video' | 'link';
  url: string | null;
  fileName?: string | null;
  fileSize?: number | null;
  /** When true, file is in a private bucket and uses a signed URL (do not send to external Google Docs viewer). */
  isPrivate?: boolean;
}

export function MoodboardTile({
  item,
  canDelete,
  onDelete,
}: {
  item: MoodboardTileData;
  canDelete?: boolean;
  onDelete?: () => void;
}) {
  const [showEmbed, setShowEmbed] = useState(false);
  const ytId = item.url ? getYouTubeId(item.url) : null;

  const deleteBtn = canDelete && onDelete ? (
    <button
      type="button"
      aria-label={`Remove ${item.title}`}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onDelete();
      }}
      className="gc-press absolute right-1 top-1 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-background/85 text-muted-foreground hover:text-destructive border border-border/60"
    >
      <Trash2 className="h-3 w-3" />
    </button>
  ) : null;

  if (ytId) {
    return (
      <div className="relative aspect-square rounded-lg overflow-hidden bg-muted border border-border/40">
        {deleteBtn}
        {showEmbed ? (
          <iframe
            src={`https://www.youtube.com/embed/${ytId}?autoplay=1`}
            className="w-full h-full"
            allowFullScreen
            allow="autoplay; encrypted-media"
            title={item.title}
          />
        ) : (
          <button type="button" onClick={() => setShowEmbed(true)} className="block w-full h-full group relative">
            <img
              src={`https://img.youtube.com/vi/${ytId}/mqdefault.jpg`}
              alt={item.title}
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 flex items-center justify-center bg-black/35 group-hover:bg-black/45 transition-colors">
              <Play className="w-7 h-7 text-white fill-white/80" />
            </div>
            <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/75 to-transparent px-1.5 py-1">
              <span className="text-[9px] text-white truncate block">{item.title}</span>
            </div>
          </button>
        )}
      </div>
    );
  }

  if (item.kind === 'image' && item.url) {
    return (
      <div className="relative aspect-square rounded-lg overflow-hidden bg-muted border border-border/40 group">
        {deleteBtn}
        <a href={item.url} target="_blank" rel="noopener noreferrer" className="block w-full h-full">
          <img
            src={item.url}
            alt={item.title}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
          />
          <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent px-1.5 py-1">
            <span className="text-[9px] text-white truncate block">{item.title}</span>
          </div>
        </a>
      </div>
    );
  }

  if (item.kind === 'video' && item.url) {
    return (
      <div className="relative aspect-square rounded-lg overflow-hidden bg-muted border border-border/40">
        {deleteBtn}
        <video preload="metadata" src={item.url} controls className="w-full h-full object-cover" />
      </div>
    );
  }

  if ((item.kind === 'pdf' || item.kind === 'doc') && item.url && !item.isPrivate) {
    const viewerUrl = `https://docs.google.com/gview?embedded=true&url=${encodeURIComponent(item.url)}`;
    return (
      <div className="relative aspect-square rounded-lg overflow-hidden bg-muted/50 border border-border/50 group">
        {deleteBtn}
        <iframe src={viewerUrl} className="w-full h-full border-0 pointer-events-none" title={item.title} />
        <div
          className="absolute inset-0 z-10 flex flex-col items-end justify-end p-1.5 cursor-pointer bg-gradient-to-t from-black/50 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity"
          onClick={() => window.open(viewerUrl, '_blank', 'noopener,noreferrer')}
        >
          <span className="text-[10px] text-white font-medium bg-primary/90 px-2 py-1 rounded-md flex items-center gap-1">
            <ExternalLink className="w-3 h-3" /> Open
          </span>
        </div>
        <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/60 to-transparent px-1.5 py-1 group-hover:opacity-0 transition-opacity">
          <span className="text-[9px] text-white truncate block">{item.fileName || item.title}</span>
        </div>
      </div>
    );
  }

  if (item.kind === 'file' || item.kind === 'pdf' || item.kind === 'doc') {
    const ext = (item.fileName || item.title).split('.').pop()?.toUpperCase().slice(0, 6) || 'FILE';
    const sizeLabel = formatFileSize(item.fileSize);
    return (
      <div className="relative aspect-square rounded-lg overflow-hidden bg-muted/50 border border-border/50 hover:bg-muted transition-colors">
        {deleteBtn}
        <a
          href={item.url || '#'}
          target="_blank"
          rel="noopener noreferrer"
          aria-disabled={!item.url}
          onClick={(e) => { if (!item.url) e.preventDefault(); }}
          className="flex flex-col items-center justify-center w-full h-full p-2 text-center"
        >
          <FileText className="w-5 h-5 text-primary mb-1 shrink-0" />
          <span className="text-[9px] font-semibold uppercase tracking-wider text-primary/90">{ext}</span>
          <span className="text-[10px] text-foreground truncate w-full mt-0.5">{item.title}</span>
          {sizeLabel && <span className="text-[9px] text-muted-foreground">{sizeLabel}</span>}
        </a>
      </div>
    );
  }

  // Link tile
  const host = hostnameFromUrl(item.url);
  return (
    <div className="relative aspect-square rounded-lg overflow-hidden bg-muted/50 border border-border/50 hover:bg-muted transition-colors">
      {deleteBtn}
      <a
        href={item.url || '#'}
        target="_blank"
        rel="noopener noreferrer"
        className="flex flex-col items-center justify-center w-full h-full p-2 text-center"
      >
        <ExternalLink className="w-5 h-5 text-primary mb-1 shrink-0" />
        <span className="text-[10px] font-medium text-foreground line-clamp-2 w-full leading-tight">{item.title}</span>
        {host && <span className="text-[9px] text-muted-foreground truncate w-full mt-0.5">{host}</span>}
      </a>
    </div>
  );
}
