import { useEffect, useRef, useState } from 'react';
import { ImagePlus, Loader2 } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import { toast } from 'sonner';
import {
  CHAT_BACKGROUND_PRESETS,
  DEFAULT_DIM,
  MAX_DIM,
  presetCss,
  type ChatBackgroundPreset,
} from '@/lib/chatBackground';
import type { useChatBackground } from '@/hooks/useChatBackground';
import './chatBackground.css';

type BackgroundApi = ReturnType<typeof useChatBackground>;

interface ChatBackgroundDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  api: BackgroundApi;
  isGroup: boolean;
}

/** Pick a preset or a photo, tune the dim and blur, or remove the background. */
export function ChatBackgroundDialog({ open, onOpenChange, api, isGroup }: ChatBackgroundDialogProps) {
  const current = api.background;
  const [dim, setDim] = useState(DEFAULT_DIM);
  const [blur, setBlur] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    setDim(current && current.kind !== 'none' ? current.dim : DEFAULT_DIM);
    setBlur(current && current.kind !== 'none' ? current.blur : false);
  }, [open, current]);

  const busy = api.setPreset.isPending || api.setPhoto.isPending || api.updateLook.isPending || api.reset.isPending;
  const hasBackground = !!current && current.kind !== 'none';
  const lookChanged = hasBackground && (Math.abs((current?.dim ?? DEFAULT_DIM) - dim) > 0.001 || (current?.blur ?? false) !== blur);

  const fail = (e: unknown) => toast.error(e instanceof Error ? e.message : 'Could not change the background');

  const pickPreset = async (preset: ChatBackgroundPreset) => {
    try {
      await api.setPreset.mutateAsync({ preset, dim, blur });
      toast.success('Chat background updated');
    } catch (e) {
      fail(e);
    }
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      await api.setPhoto.mutateAsync({ file, dim, blur });
      toast.success('Chat background updated');
    } catch (e) {
      fail(e);
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const saveLook = async () => {
    try {
      await api.updateLook.mutateAsync({ dim, blur });
      toast.success('Chat background updated');
    } catch (e) {
      fail(e);
    }
  };

  const reset = async (plain: boolean) => {
    try {
      await api.reset.mutateAsync({ plain });
      toast.success(plain ? 'Chat background removed' : 'Back to the main chat background');
    } catch (e) {
      fail(e);
    }
  };

  const setByLine = (() => {
    if (!current || current.kind === 'none' || !current.set_at) return null;
    const when = new Date(current.set_at).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const who = current.set_by_name || 'Someone';
    return `${current.inherited ? 'From the main chat, set' : 'Set'} by ${who} on ${when}`;
  })();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[88vh] max-w-md overflow-y-auto" data-testid="chat-background-dialog">
        <DialogHeader>
          <DialogTitle>Chat background</DialogTitle>
          <DialogDescription>
            {isGroup
              ? 'Everyone in this chat sees the background. Organizers and co-organizers can change it.'
              : 'You and the other person both see this background.'}
          </DialogDescription>
        </DialogHeader>

        <div
          data-testid="chat-background-preview"
          className="relative h-28 overflow-hidden rounded-[16px] border border-border"
          aria-hidden="true"
        >
          {hasBackground ? (
            <>
              <div
                className="chat-bg-image"
                data-blur={blur ? 'true' : undefined}
                style={
                  current?.kind === 'photo' && current.imageUrl
                    ? { backgroundImage: `url("${current.imageUrl}")` }
                    : { background: presetCss(current?.preset) ?? undefined }
                }
              />
              <div
                className="chat-bg-scrim"
                style={{ '--chat-bg-dim': String(dim) } as React.CSSProperties}
              />
            </>
          ) : (
            <div className="absolute inset-0 bg-background" />
          )}
          <div className="absolute bottom-3 left-3 rounded-[14px] rounded-bl-[4px] bg-[hsl(var(--panel))] px-3 py-1.5 text-[13px] text-foreground file-panel">
            Looks good
          </div>
          <div className="absolute right-3 top-3 rounded-[14px] rounded-br-[4px] bg-gradient-to-br from-[#FFD6E8] to-[#FF9FC8] px-3 py-1.5 text-[13px] text-[#0A0A0A]">
            See you there
          </div>
        </div>
        {setByLine && <p className="text-xs text-muted-foreground" data-testid="chat-background-set-by">{setByLine}</p>}

        <div>
          <p className="mono-label mb-2 text-[10px] text-muted-foreground">Presets</p>
          <div role="radiogroup" aria-label="Background presets" className="grid grid-cols-3 gap-2">
            {CHAT_BACKGROUND_PRESETS.map((preset) => {
              const selected = hasBackground && current?.kind === 'preset' && current.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  aria-label={preset.label}
                  disabled={busy}
                  data-testid={`chat-background-preset-${preset.id}`}
                  onClick={() => pickPreset(preset.id)}
                  className="gc-press chat-bg-swatch"
                  style={{ background: preset.css }}
                >
                  <span className="absolute inset-x-0 bottom-0 bg-black/45 py-1 text-center text-[11px] font-medium text-white">
                    {preset.label}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*,.heic,.heif"
          className="sr-only"
          data-testid="chat-background-file"
          onChange={(e) => pickPhoto(e.target.files?.[0])}
        />
        <Button
          type="button"
          variant="outline"
          className="gc-press min-h-11 w-full gap-2 rounded-[14px]"
          disabled={busy}
          data-testid="chat-background-import"
          onClick={() => fileRef.current?.click()}
        >
          {api.setPhoto.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <ImagePlus className="h-4 w-4" />}
          Choose from your photos
        </Button>

        <div className="space-y-3 rounded-[14px] border border-border p-3">
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="chat-bg-dim" className="text-sm text-foreground">Dim</label>
            <span className="mono-label text-[10px] text-muted-foreground">{Math.round((dim / MAX_DIM) * 100)}%</span>
          </div>
          <Slider
            id="chat-bg-dim"
            aria-label="Dim background"
            min={0}
            max={MAX_DIM}
            step={0.05}
            value={[dim]}
            onValueChange={(v) => setDim(v[0] ?? DEFAULT_DIM)}
            disabled={busy}
          />
          <div className="flex items-center justify-between gap-3">
            <label htmlFor="chat-bg-blur" className="text-sm text-foreground">Blur</label>
            <Switch id="chat-bg-blur" checked={blur} onCheckedChange={setBlur} disabled={busy} aria-label="Blur background" />
          </div>
          {lookChanged && (
            <Button type="button" size="sm" className="gc-press min-h-10 w-full rounded-[12px]" disabled={busy} onClick={saveLook} data-testid="chat-background-save-look">
              Save dim and blur
            </Button>
          )}
        </div>

        {hasBackground && (
          <div className="flex flex-col gap-2">
            {current?.is_subchat && current.has_own && (
              <Button type="button" variant="outline" className="gc-press min-h-11 rounded-[14px]" disabled={busy} onClick={() => reset(false)} data-testid="chat-background-inherit">
                Use main chat background
              </Button>
            )}
            <Button type="button" variant="ghost" className="gc-press min-h-11 rounded-[14px] text-destructive" disabled={busy} onClick={() => reset(true)} data-testid="chat-background-remove">
              Remove background
            </Button>
          </div>
        )}
        {!hasBackground && current?.is_subchat && current.has_own && (
          <Button type="button" variant="outline" className="gc-press min-h-11 rounded-[14px]" disabled={busy} onClick={() => reset(false)} data-testid="chat-background-inherit">
            Use main chat background
          </Button>
        )}
      </DialogContent>
    </Dialog>
  );
}
