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
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [mediaType, setMediaType] = useState<'photo' | 'video' | 'text'>('text');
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
  const [linkFocusRequested, setLinkFocusRequested] = useState(false);
  const actionsRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (!linkFocusRequested) return;
    if (openComposerLinkField(linkInputRef.current)) setLinkFocusRequested(false);
  }, [linkFocusRequested, isExpanded, linkUrl, embed]);
  useLayoutEffect(() => {
    let raf = 0;
    const started = performance.now();
    const run = () => {
      scrollClearOfFixedBottom(actionsRef.current);
      if (performance.now() - started < 700) raf = requestAnimationFrame(run);
    };
    run();
    const main = document.querySelector("main");
    const ro = new ResizeObserver(() => scrollClearOfFixedBottom(actionsRef.current));
    if (main) ro.observe(main);
    window.addEventListener("resize", run);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener("resize", run);
    };
  }, [isExpanded, preview, embed, linkUrl]);
  const openLinkField = () => {
    setIsExpanded(true);
    setLinkFocusRequested(true);
  };
  if (!user) return null;
  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>, type: 'photo' | 'video') => {
    const file = e.target.files?.[0];
    if (!file) return;
    setMediaType(type);
    setSelectedFile(file);
    setLinkUrl('');
    setEmbed(null);
    setIsExpanded(true);
    setPreview(URL.createObjectURL(file));

    // Reset input value so the same file can be selected again
    e.target.value = '';
  };
  const handleSubmit = async () => {
    if (!content.trim() && !selectedFile && !embed) return;
    setError(null);
    try {
      assertCleanText(content);
      await createPost.mutateAsync({
        content: content.trim() || undefined,
        file: embed ? undefined : selectedFile || undefined,
        mediaType: embed ? 'video' : mediaType,
        embed: embed ?? undefined,
        cover: mediaType === 'video' && !embed ? cover?.file ?? null : null,
        inlineError: true,
      });
    } catch (err) {
      setError(writeError(err, 'Failed to create post'));
      return;
    }

    setContent('');
    setSelectedFile(null);
    setPreview(null);
    setMediaType('text');
    setLinkUrl('');
    setEmbed(null);
    setError(null);
    setIsExpanded(false);
    chooseCover(null);
  };
  const clearMedia = () => {
    setSelectedFile(null);
    setPreview(null);
    setMediaType('text');
    chooseCover(null);
  };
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

      {/* Media Preview */}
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
      }} className="mt-4 relative rounded-xl overflow-hidden">
            {mediaType === 'video' ? <video src={preview} className="w-full max-h-[300px] object-cover rounded-xl" autoPlay loop muted playsInline /> : <img src={preview} alt="Preview" className="w-full max-h-[300px] object-cover rounded-xl" />}
            <Button variant="glass" size="icon" onClick={clearMedia} className="absolute top-2 right-2">
              <X className="w-4 h-4" />
            </Button>
          </motion.div>}
      </AnimatePresence>
      {mediaType === 'video' && preview && (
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
                setSelectedFile(null);
                setPreview(null);
                setMediaType('video');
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
          {(isExpanded || content.trim() || selectedFile || linkUrl || embed) && <motion.div initial={{
          opacity: 0,
          scale: 0.9
        }} animate={{
          opacity: 1,
          scale: 1
        }} exit={{
          opacity: 0,
          scale: 0.9
        }}>
              <Button onClick={handleSubmit} disabled={(!content.trim() && !selectedFile && !embed) || createPost.isPending} size="sm" className="gap-2">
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
      <input ref={photoInputRef} type="file" accept="image/*" onChange={e => handleFileSelect(e, 'photo')} className="hidden" />
      <input ref={videoInputRef} type="file" accept="video/*" onChange={e => handleFileSelect(e, 'video')} className="hidden" />
    </motion.div>;
};
export default PostCreator;