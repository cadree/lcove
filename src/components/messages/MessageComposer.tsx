import { useState, useRef, useEffect, useMemo } from 'react';
import { toast } from 'sonner';
import { MAX_MESSAGE_PHOTOS, planAttachment, removePhoto, type Attachment } from '@/lib/messagePhotos';
import { motion, AnimatePresence } from 'framer-motion';
import { Send, Image, Video, Mic, X, Loader2, Smile, Paperclip, Reply } from 'lucide-react';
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
  const [content, setContent] = useState('');
  const [attachment, setAttachment] = useState<Attachment<File>>({ kind: 'none' });
  const selectedFile = attachment.kind === 'single' ? attachment.file : null;
  const mediaType = attachment.kind === 'single' ? attachment.mediaType : null;
  const photos = useMemo(() => (attachment.kind === 'photos' ? attachment.files : []), [attachment]);
  // A blob URL points at the file; a data URL would copy a whole video into memory.
  const preview = useMemo(
    () => (selectedFile ? (mediaType === 'audio' ? selectedFile.name : URL.createObjectURL(selectedFile)) : null),
    [selectedFile, mediaType],
  );
  const photoPreviews = useMemo(() => photos.map((file) => URL.createObjectURL(file)), [photos]);
  useEffect(() => () => { if (preview && mediaType !== 'audio') URL.revokeObjectURL(preview); }, [preview, mediaType]);
  useEffect(() => () => photoPreviews.forEach((url) => URL.revokeObjectURL(url)), [photoPreviews]);
  const hasAttachment = attachment.kind !== 'none';
  const [isRecording, setIsRecording] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Choosing Reply puts the cursor in the field.
  useEffect(() => {
    if (replyTo) textareaRef.current?.focus();
  }, [replyTo]);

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
    if (fileInputRef.current) fileInputRef.current.value = '';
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

  const pickMedia = (accept: string) => {
    fileInputRef.current?.setAttribute("accept", accept);
    fileInputRef.current?.click();
  };

  return (
    <div 
      className="shrink-0 border-t border-border bg-background p-4"
      style={{ paddingBottom: 'max(env(safe-area-inset-bottom, 16px), 16px)' }}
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
                onClick={() => pickMedia('image/*')}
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
            {mediaType === 'video' && (
              <video
                src={preview}
                className="max-h-32 rounded-lg"
                controls
              />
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

      {/* Input Row */}
      <div className="flex items-end gap-2">
        {/* Attachment Button */}
        <div className="flex gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Send a photo"
            onClick={() => pickMedia("image/*")}
            className="text-muted-foreground hover:text-foreground max-[359px]:hidden"
          >
            <Image className="w-5 h-5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Send a video"
            onClick={() => pickMedia("video/*")}
            className="text-muted-foreground hover:text-foreground max-[359px]:hidden"
          >
            <Video className="w-5 h-5" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Attach a file"
            onClick={() => pickMedia("image/*,video/*,audio/*")}
            className="text-muted-foreground hover:text-foreground"
          >
            <Paperclip className="w-5 h-5" />
          </Button>
        </div>

        {/* Text Input. On very narrow phones only the paperclip stays, so the box keeps room. */}
        <div className="relative min-w-0 flex-1">
          <Textarea
            ref={textareaRef}
            placeholder="Message..."
            value={content}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            className="min-h-[44px] max-h-32 resize-none rounded-[14px] border-border bg-input pr-12"
            rows={1}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Insert emoji"
            aria-expanded={emojiOpen}
            onClick={() => setEmojiOpen((open) => !open)}
            className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground w-8 h-8"
          >
            <Smile className="w-5 h-5" />
          </Button>
          {emojiOpen && (
            <div className="absolute bottom-12 right-0 z-10 grid w-56 grid-cols-8 gap-1 rounded-[14px] border border-border bg-popover p-2 text-popover-foreground shadow-md">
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

        {/* Send Button */}
        <Button
          onClick={handleSend}
          disabled={(!content.trim() && !hasAttachment) || isSending}
          size="icon"
          aria-label="Send"
          className="h-11 w-11 shrink-0 rounded-[14px]"
        >
          {isSending ? (
            <Loader2 className="w-5 h-5 animate-spin" />
          ) : (
            <Send className="w-5 h-5" />
          )}
        </Button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*,audio/*"
        multiple
        onChange={handleFileSelect}
        className="hidden"
      />
    </div>
  );
};

export default MessageComposer;
