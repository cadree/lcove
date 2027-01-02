import { useState, useRef, useEffect, useLayoutEffect, useMemo } from 'react';
import { toast } from 'sonner';
import { MAX_MESSAGE_PHOTOS, planAttachment, removePhoto, type Attachment } from '@/lib/messagePhotos';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, Image, Camera, Mic, X, Loader2, Smile, Paperclip, Reply, Play } from 'lucide-react';
import { useNativeKeyboardInset } from '@/hooks/useNativeKeyboardInset';
import { composerBottomPad, composerFieldHeight } from '@/lib/liveKeyboard';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

interface MessageComposerProps {
  /** Resolves with the photos that did not upload, which stay in the composer. */
  onSend: (
    content?: string,
    file?: File,
    mediaType?: 'image' | 'video' | 'audio',
    photos?: File[],
  ) => Promise<{ failedPhotos: File[] } | void>;
  onTyping: () => void;
  isSending: boolean;
  /** The message being replied to, shown in a bar above the field. */
  replyTo?: { id: string; author: string; text: string } | null;
  onCancelReply?: () => void;
}

const EMOJIS = ["😀", "😂", "😍", "🔥", "👏", "🎉", "❤️", "💯", "🙌", "✨", "😭", "🤔", "👀", "💪", "🎬", "🎵"];

const MessageComposer = ({ onSend, onTyping, isSending, replyTo = null, onCancelReply }: MessageComposerProps) => {
  const keyboardInset = useNativeKeyboardInset();
  const [content, setContent] = useState('');
  const [attachment, setAttachment] = useState<Attachment<File>>({ kind: 'none' });
  const selectedFile = attachment.kind === 'single' ? attachment.file : null;
  const mediaType = attachment.kind === 'single' ? attachment.mediaType : null;
  const photos = useMemo(() => (attachment.kind === 'photos' ? attachment.files : []), [attachment]);
  // A blob URL points at the file; a data URL would copy a whole video into memory.
  // Made in an effect, not during render: StrictMode runs an effect's cleanup once
  // right after mounting, which revoked a URL made during render, and the video
  // preview was left pointing at a dead URL.
  const [preview, setPreview] = useState<string | null>(null);
  useEffect(() => {
    if (!selectedFile) {
      setPreview(null);
      return;
    }
    if (mediaType === 'audio') {
      setPreview(selectedFile.name);
      return;
    }
    const url = URL.createObjectURL(selectedFile);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [selectedFile, mediaType]);
  const [photoPreviews, setPhotoPreviews] = useState<string[]>([]);
  useEffect(() => {
    const urls = photos.map((file) => URL.createObjectURL(file));
    setPhotoPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [photos]);
  const [videoPreviewFailed, setVideoPreviewFailed] = useState(false);
  useEffect(() => setVideoPreviewFailed(false), [preview]);
  const hasAttachment = attachment.kind !== 'none';
  const [isRecording, setIsRecording] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const photosInputRef = useRef<HTMLInputElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Choosing Reply puts the cursor in the field.
  useEffect(() => {
    if (replyTo) textareaRef.current?.focus();
  }, [replyTo]);

  // Grow with the draft up to five lines, then scroll inside the field.
  useLayoutEffect(() => {
    const field = textareaRef.current;
    if (!field) return;
    field.style.height = "0px";
    field.style.height = `${composerFieldHeight(field.scrollHeight)}px`;
  }, [content]);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = Array.from(e.target.files ?? []);
    // Let the same file be picked again after removing it.
    e.target.value = '';
    if (!picked.length) return;
    const { next, notice } = planAttachment(attachment, picked);
    setAttachment(next);
    if (notice) toast.message(notice);
  };

  const clearFile = () => {
    setAttachment({ kind: 'none' });
    if (photosInputRef.current) photosInputRef.current.value = '';
    if (mediaInputRef.current) mediaInputRef.current.value = '';
  };

  const handleSend = async () => {
    if (!content.trim() && !hasAttachment) return;

    let result: { failedPhotos: File[] } | void;
    try {
      result = await onSend(
        content.trim() || undefined,
        selectedFile || undefined,
        mediaType || undefined,
        photos.length ? photos : undefined,
      );
    } catch {
      // The hook already said what went wrong; keep the draft for another try.
      return;
    }

    setContent('');
    const failed = (result && result.failedPhotos) || [];
    setAttachment(failed.length ? { kind: 'photos', files: failed } : { kind: 'none' });
    textareaRef.current?.focus();
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setContent(e.target.value);
    onTyping();
  };

  const insertEmoji = (emoji: string) => {
    const field = textareaRef.current;
    const start = field?.selectionStart ?? content.length;
    const end = field?.selectionEnd ?? content.length;
    const next = `${content.slice(0, start)}${emoji}${content.slice(end)}`;
    setContent(next);
    onTyping();
    requestAnimationFrame(() => {
      field?.focus();
      const caret = start + emoji.length;
      field?.setSelectionRange(caret, caret);
    });
  };

  const canSend = Boolean(content.trim() || hasAttachment);

  // Separate inputs: iOS drops the pick when one input is `multiple` and
  // also accepts video, and React would reset a mutated `accept` when the
  // keyboard hides for the picker and this composer re-renders.
  const pickPhotos = () => {
    setAttachOpen(false);
    setEmojiOpen(false);
    photosInputRef.current?.click();
  };

  const pickClip = () => {
    setAttachOpen(false);
    setEmojiOpen(false);
    mediaInputRef.current?.click();
  };

  return (
    <div
      data-testid="message-composer"
      className="relative shrink-0 bg-background px-2 pt-0.5"
      style={{ paddingBottom: composerBottomPad(keyboardInset) }}
    >
      {replyTo && (
        <div data-testid="reply-bar" className="mb-3 flex items-center gap-3 rounded-[14px] border border-border bg-muted/30 py-1.5 pl-3 pr-1">
          <Reply className="h-4 w-4 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold text-foreground/80">Replying to {replyTo.author}</p>
            <p className="truncate text-[14px] text-muted-foreground">{replyTo.text}</p>
          </div>
          <Button type="button" variant="ghost" size="icon" className="h-10 w-10 shrink-0" aria-label="Cancel reply" onClick={onCancelReply}>
            <X className="h-4 w-4" />
          </Button>
        </div>
      )}

      {photos.length > 0 && (
        <div data-testid="composer-photo-strip" className="mb-3">
          <p className="mono-label mb-1.5 text-[10px] text-muted-foreground">
            {photos.length} of {MAX_MESSAGE_PHOTOS} photos
          </p>
          <div className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1 pt-2">
            {photoPreviews.map((url, index) => (
              <div key={url} className="relative shrink-0">
                <img src={url} alt={`Photo ${index + 1}`} className="h-16 w-16 rounded-lg bg-muted object-cover" />
                <button
                  type="button"
                  aria-label={`Remove photo ${index + 1}`}
                  onClick={() => setAttachment((current) => removePhoto(current, index))}
                  className="absolute -right-2 -top-2 flex h-8 w-8 touch-manipulation items-center justify-center"
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-full border border-border bg-secondary text-secondary-foreground">
                    <X className="h-3 w-3" />
                  </span>
                </button>
              </div>
            ))}
            {photos.length < MAX_MESSAGE_PHOTOS && (
              <button
                type="button"
                aria-label="Add more photos"
                onClick={pickPhotos}
                className="flex h-16 w-16 shrink-0 touch-manipulation items-center justify-center rounded-lg border border-dashed border-border text-muted-foreground"
              >
                <Image className="h-5 w-5" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* File Preview */}
      <AnimatePresence>
        {preview && (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            className="mb-3 relative inline-block"
          >
            {mediaType === 'video' && !videoPreviewFailed && (
              <video
                // #t=0.1 makes iPhone draw the first frame instead of a black box.
                src={`${preview}#t=0.1`}
                className="max-h-32 rounded-lg bg-muted"
                controls
                playsInline
                preload="metadata"
                onError={() => setVideoPreviewFailed(true)}
              />
            )}
            {mediaType === 'video' && videoPreviewFailed && (
              <div
                data-testid="composer-video-placeholder"
                className="flex h-32 w-24 flex-col items-center justify-center gap-2 rounded-lg bg-muted px-2 text-center"
              >
                <span className="flex h-9 w-9 items-center justify-center rounded-full bg-background/70 text-foreground"><Play className="h-4 w-4" /></span>
                <span className="w-full truncate text-[11px] text-muted-foreground">{selectedFile?.name}</span>
                <span className="text-[11px] text-foreground">Video attached</span>
              </div>
            )}
            {mediaType === 'audio' && (
              <div className="px-4 py-2 rounded-lg bg-muted flex items-center gap-2">
                <Mic className="w-4 h-4 text-primary" />
                <span className="text-sm text-foreground">{preview}</span>
              </div>
            )}
            <Button
              variant="secondary"
              size="icon"
              onClick={clearFile}
              aria-label="Remove attachment"
              className="absolute -top-2 -right-2 w-6 h-6 rounded-full"
            >
              <X className="w-3 h-3" />
            </Button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* One full-width pill: pink camera on the left, Message... left-aligned, attach and emoji on the right. Send replaces those right icons. */}
      <div className="relative flex items-end">
        <div className="flex min-h-9 min-w-0 flex-1 items-end rounded-[1.75rem] border-0 bg-muted py-0 pl-0.5 pr-0.5 shadow-none">
          <Button
            type="button"
            size="icon"
            aria-label="Send a photo"
            onClick={pickPhotos}
            className="m-0.5 h-9 w-9 shrink-0 rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
          >
            <Camera className="h-4 w-4" />
          </Button>
          <Textarea
            ref={textareaRef}
            placeholder="Message..."
            value={content}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            className="min-h-9 max-h-[132px] min-w-0 flex-1 resize-none overflow-x-hidden overflow-y-auto whitespace-pre-wrap break-words border-0 bg-transparent px-2 py-1.5 text-left shadow-none placeholder:text-left hover:border-transparent focus-visible:border-transparent focus-visible:ring-0"
            rows={1}
            wrap="soft"
          />
          {canSend ? (
            <Button
              type="button"
              onClick={handleSend}
              disabled={isSending}
              size="icon"
              aria-label="Send"
              className="m-0.5 h-9 w-9 shrink-0 rounded-full bg-primary text-primary-foreground hover:bg-primary/90"
            >
              {isSending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          ) : (
            <>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Attach a file"
                aria-expanded={attachOpen}
                onClick={() => {
                  setEmojiOpen(false);
                  setAttachOpen((open) => !open);
                }}
                className="h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
              >
                <Paperclip className="h-5 w-5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Insert emoji"
                aria-expanded={emojiOpen}
                onClick={() => {
                  setAttachOpen(false);
                  setEmojiOpen((open) => !open);
                }}
                className="h-9 w-9 shrink-0 text-muted-foreground hover:text-foreground"
              >
                <Smile className="h-5 w-5" />
              </Button>
            </>
          )}
        </div>
        {attachOpen && (
          <div
            data-testid="composer-attach-menu"
            className="absolute bottom-14 right-12 z-10 flex min-w-36 flex-col overflow-hidden rounded-[14px] border border-border bg-popover py-1 text-popover-foreground shadow-md"
          >
            <button
              type="button"
              className="px-3 py-2 text-left text-sm hover:bg-accent"
              onClick={pickPhotos}
            >
              Photos
            </button>
            <button
              type="button"
              className="px-3 py-2 text-left text-sm hover:bg-accent"
              onClick={pickClip}
            >
              Video or audio
            </button>
          </div>
        )}
        {emojiOpen && (
          <div className="absolute bottom-14 right-3 z-10 grid w-56 grid-cols-8 gap-1 rounded-[14px] border border-border bg-popover p-2 text-popover-foreground shadow-md">
            {EMOJIS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="flex h-8 w-8 items-center justify-center rounded-md text-base hover:bg-accent"
                onClick={() => insertEmoji(emoji)}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
      </div>

      <input
        ref={photosInputRef}
        data-testid="composer-photos-input"
        type="file"
        accept="image/*"
        multiple
        onChange={handleFileSelect}
        className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0"
        tabIndex={-1}
        aria-hidden
      />
      <input
        ref={mediaInputRef}
        data-testid="composer-media-input"
        type="file"
        accept="video/*,audio/*"
        onChange={handleFileSelect}
        className="pointer-events-none absolute h-px w-px overflow-hidden opacity-0"
        tabIndex={-1}
        aria-hidden
      />
    </div>
  );
};

export default MessageComposer;
