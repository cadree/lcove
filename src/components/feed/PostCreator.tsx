import { useState, useRef, useId, useLayoutEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Image, Link2, Video, X, Loader2, Send } from 'lucide-react';
import { usePosts } from '@/hooks/usePosts';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { VideoLinkField } from '@/components/feed/VideoLinkField';
import { InlineError } from '@/components/ui/inline-error';
import { writeError } from '@/lib/writeError';
import { assertCleanText } from '@/lib/objectionableText';
import type { EmbedDraft } from '@/lib/videoEmbed';
import { openComposerLinkField } from '@/lib/composerLinkField';
import { scrollClearOfFixedBottom } from '@/lib/fixedBottomClearance';
import { VideoCoverPicker, type CoverChoice } from '@/components/media/VideoCoverPicker';
import { MediaArrangeEditor, type ArrangeItem } from '@/components/media/MediaArrangeEditor';
import { PostMediaCarousel } from '@/components/media/PostMediaCarousel';
import { appendDrafts, CENTER, mediaFitClass, mediaFitStyle, MAX_POST_MEDIA, TOO_MANY_MEDIA_MESSAGE, type PostMediaItem } from '@/lib/postMedia';
import { toast } from 'sonner';

interface ComposerItem extends ArrangeItem {
  file: File;
}

let composerKey = 0;
interface PostCreatorProps {
  avatarUrl?: string | null;
  displayName?: string | null;
}
const PostCreator = ({
  avatarUrl,
  displayName
}: PostCreatorProps) => {
  const {
    user
  } = useAuth();
  const {
    createPost
  } = usePosts();
  const [content, setContent] = useState('');
  const [media, setMedia] = useState<ComposerItem[]>([]);
  const [framing, setFraming] = useState<string | null>(null);
  const [isExpanded, setIsExpanded] = useState(false);
  const [linkUrl, setLinkUrl] = useState('');
  const [embed, setEmbed] = useState<EmbedDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cover, setCover] = useState<CoverChoice | null>(null);
  const chooseCover = (next: CoverChoice | null) => {
    if (cover) URL.revokeObjectURL(cover.url);
    setCover(next);
  };
  const errorId = useId();
  const photoInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const linkInputRef = useRef<HTMLInputElement>(null);
  const anyInputRef = useRef<HTMLInputElement>(null);
  const [linkFocusRequested, setLinkFocusRequested] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!linkFocusRequested) return;
    if (openComposerLinkField(linkInputRef.current)) setLinkFocusRequested(false);
  }, [linkFocusRequested, isExpanded, linkUrl, embed]);
  // Only when the user focuses or expands the composer — never on idle load,
  // so the feed header is not pushed off the top of every visit.
  useLayoutEffect(() => {
    if (!isExpanded && media.length === 0 && !embed && !linkUrl) return;
    scrollClearOfFixedBottom(actionsRef.current);
  }, [isExpanded, media, embed, linkUrl]);
  const openLinkField = () => {
    setIsExpanded(true);
    setLinkFocusRequested(true);
  };
  if (!user) return null;
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>, type: 'photo' | 'video') => {
    const files = Array.from(e.target.files ?? []);
    // Reset input value so the same file can be selected again
    e.target.value = '';
    if (!files.length) return;
    const picked: ComposerItem[] = files.map((file) => ({
      key: `m${++composerKey}`,
      file,
      src: URL.createObjectURL(file),
      type: file.type.startsWith('video/') ? 'video' : file.type.startsWith('image/') ? 'photo' : type,
      focus_x: CENTER,
      focus_y: CENTER,
      fit: 'cover',
    }));
    const { next, dropped } = appendDrafts(media, picked);
    picked.slice(picked.length - dropped).forEach((item) => URL.revokeObjectURL(item.src));
    if (dropped) toast.info(TOO_MANY_MEDIA_MESSAGE);
    if (next.length !== 1 || next[0].type !== 'video') chooseCover(null);
    setMedia(next);
    setLinkUrl('');
    setEmbed(null);
    setIsExpanded(true);
  };
  const removeMedia = (key: string) => {
    const gone = media.find((item) => item.key === key);
    if (gone) URL.revokeObjectURL(gone.src);
    const next = media.filter((item) => item.key !== key);
    if (next.length !== 1 || next[0].type !== 'video') chooseCover(null);
    setMedia(next);
    if (framing === key) setFraming(null);
  };
  const handleSubmit = async () => {
    if (!content.trim() && !media.length && !embed) return;
    setError(null);
    try {
      assertCleanText(content);
      const singleVideo = media.length === 1 && media[0].type === 'video';
      await createPost.mutateAsync({
        content: content.trim() || undefined,
        mediaType: embed ? 'video' : media.length ? media[0].type : 'text',
        embed: embed ?? undefined,
        media: embed ? undefined : media.map((item) => ({
          file: item.file,
          type: item.type,
          cover: singleVideo ? cover?.file ?? null : null,
          focus_x: item.focus_x,
          focus_y: item.focus_y,
          fit: item.fit,
        })),
        inlineError: true,
      });
    } catch (err) {
      setError(writeError(err, 'Failed to create post'));
      return;
    }

    setContent('');
    // The upload queue keeps its own preview; these local ones can go.
    media.forEach((item) => URL.revokeObjectURL(item.src));
    setMedia([]);
    setFraming(null);
    setLinkUrl('');
    setEmbed(null);
    setError(null);
    setIsExpanded(false);
    chooseCover(null);
  };
  const clearMedia = () => {
    media.forEach((item) => URL.revokeObjectURL(item.src));
    setMedia([]);
    setFraming(null);
    chooseCover(null);
  };
  const preview = media[0]?.src ?? null;
  const previewItems: PostMediaItem[] = media.map((item) => ({
    url: item.src, type: item.type, thumbnail_url: null, focus_x: item.focus_x, focus_y: item.focus_y, fit: item.fit,
  }));
  return <motion.div layout className="glass-strong p-4 mb-6 rounded-3xl scroll-mb-28">
      {/* Header */}
      <div className="flex items-start gap-3">
        <Avatar className="w-10 h-10 border-2 border-border">
          <AvatarImage src={avatarUrl || undefined} />
          <AvatarFallback className="bg-muted text-muted-foreground">
            {displayName?.charAt(0).toUpperCase() || '?'}
          </AvatarFallback>
        </Avatar>

        <div className="flex-1">
          <Textarea placeholder="What's on your mind?" value={content} onChange={e => {
          setContent(e.target.value);
          setError(null);
          if (e.target.value.length > 0) setIsExpanded(true);
        }} onFocus={() => setIsExpanded(true)} aria-invalid={error ? true : undefined} aria-describedby={error ? errorId : undefined} className="min-h-[60px] resize-none bg-transparent border-none text-foreground placeholder:text-muted-foreground focus-visible:ring-0 px-4 py-2" />
          <InlineError id={errorId} message={error} />
        </div>
      </div>

      {/* Media Preview: the feed's 4:5 frame, swipe through several. */}
      <AnimatePresence>
        {preview && <motion.div initial={{
        opacity: 0,
        height: 0
      }} animate={{
        opacity: 1,
        height: 'auto'
      }} exit={{
        opacity: 0,
        height: 0
      }} className="mt-4 space-y-3" data-testid="composer-media">
            <div className="relative mx-auto aspect-[4/5] h-[300px] max-w-full overflow-hidden rounded-xl bg-black">
              {previewItems.length > 1 ? (
                <PostMediaCarousel
                  items={previewItems}
                  className="h-full w-full"
                  dotsClassName="bottom-3"
                  renderSlide={(item) => item.type === 'video'
                    ? <video src={item.url} className={`absolute inset-0 h-full w-full ${mediaFitClass(item)}`} style={mediaFitStyle(item)} muted playsInline loop autoPlay />
                    : <img src={item.url} alt="" className={`absolute inset-0 h-full w-full ${mediaFitClass(item)}`} style={mediaFitStyle(item)} />}
                />
              ) : previewItems[0].type === 'video' ? (
                <video src={preview} className={`absolute inset-0 h-full w-full ${mediaFitClass(previewItems[0])}`} style={mediaFitStyle(previewItems[0])} autoPlay loop muted playsInline />
              ) : (
                <img src={preview} alt="Preview" className={`absolute inset-0 h-full w-full ${mediaFitClass(previewItems[0])}`} style={mediaFitStyle(previewItems[0])} />
              )}
              <Button variant="glass" size="icon" onClick={clearMedia} className="absolute right-2 top-2 z-[4]" aria-label="Remove all media">
                <X className="w-4 h-4" />
              </Button>
            </div>
            <MediaArrangeEditor
              items={media}
              onChange={setMedia}
              selectedKey={framing}
              onSelect={(key) => setFraming((current) => (current === key ? null : key))}
              onRemove={removeMedia}
              onAdd={() => anyInputRef.current?.click()}
              canAdd={media.length < MAX_POST_MEDIA}
            />
          </motion.div>}
      </AnimatePresence>
      {media.length === 1 && media[0].type === 'video' && preview && (
        <div className="mt-3">
          <VideoCoverPicker videoUrl={preview} cover={cover} onChange={chooseCover} />
        </div>
      )}

      {(isExpanded || linkUrl || embed) && (
        <div className="mt-4">
          <VideoLinkField
            ref={linkInputRef}
            url={linkUrl}
            onUrlChange={(value) => {
              setLinkUrl(value);
              if (value.trim()) {
                clearMedia();
                setIsExpanded(true);
              }
            }}
            onDraft={setEmbed}
          />
        </div>
      )}

      {/* Actions - Always visible. scroll-mb keeps the row above the tab bar when scrolled into view. */}
      <div ref={actionsRef} data-testid="composer-actions" className="flex items-center justify-between mt-4 pt-4 border-t border-border/50 scroll-mb-28">
        <div className="flex gap-2">
          <Button variant="ghost" size="sm" onClick={() => photoInputRef.current?.click()} className="text-muted-foreground hover:text-foreground gap-2 min-h-11">
            <Image className="w-4 h-4" />
            Photo
          </Button>
          <Button variant="ghost" size="sm" onClick={() => videoInputRef.current?.click()} className="text-muted-foreground hover:text-foreground gap-2 min-h-11">
            <Video className="w-4 h-4" />
            Video
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={openLinkField} className="text-muted-foreground hover:text-foreground gap-2 min-h-11">
            <Link2 className="w-4 h-4" />
            Link
          </Button>
        </div>

        <AnimatePresence>
          {(isExpanded || content.trim() || media.length > 0 || linkUrl || embed) && <motion.div initial={{
          opacity: 0,
          scale: 0.9
        }} animate={{
          opacity: 1,
          scale: 1
        }} exit={{
          opacity: 0,
          scale: 0.9
        }}>
              <Button onClick={handleSubmit} disabled={(!content.trim() && !media.length && !embed) || createPost.isPending} size="sm" className="gap-2">
                {createPost.isPending ? <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Posting...
                  </> : <>
                    <Send className="w-4 h-4" />
                    Post
                  </>}
              </Button>
            </motion.div>}
        </AnimatePresence>
      </div>

      {/* Separate file inputs for photo and video */}
      <input ref={photoInputRef} type="file" accept="image/*" multiple onChange={e => handleFileSelect(e, 'photo')} className="hidden" />
      <input ref={anyInputRef} type="file" accept="image/*,video/*" multiple onChange={e => handleFileSelect(e, 'photo')} className="hidden" data-testid="composer-add-input" />
      <input ref={videoInputRef} type="file" accept="video/*" multiple onChange={e => handleFileSelect(e, 'video')} className="hidden" />
    </motion.div>;
};
export default PostCreator;