import { useState, useEffect, useCallback, useRef } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { X, ChevronLeft, ChevronRight, Eye, Heart, Share2, Send, Trash2, Flag } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { useStories } from '@/hooks/useStories';
import { useAuth } from '@/contexts/AuthContext';
import { useSharingActions } from '@/hooks/useSharing';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDistanceToNow } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { notifyStoryLike } from '@/lib/notifications';
import { storyStartIndex } from '@/lib/likeNotice';
import { applyStoryVideoHold, storyAdvanceHeld, storyAuthorButtonLabel, storyAuthorProfilePath, storyMediaFit } from '@/lib/sharing';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { ShareSheet } from '@/components/share/ShareSheet';
import { ReportDialog } from '@/components/safety/ReportDialog';
import { toast } from 'sonner';
import { useNativeKeyboardInset } from '@/hooks/useNativeKeyboardInset';
import { isSwipeDownClose } from '@/lib/storyQueue';

interface Story {
  id: string;
  user_id: string;
  media_url: string;
  media_type: 'photo' | 'video';
  is_live: boolean;
  created_at: string;
  expires_at: string;
  profile?: {
    display_name: string | null;
    avatar_url: string | null;
  };
  view_count?: number;
  has_viewed?: boolean;
  source_post_id?: string | null;
  credit_user_id?: string | null;
  credit_profile?: {
    display_name: string | null;
    avatar_url: string | null;
  } | null;
}

interface StoryViewerProps {
  stories: Story[];
  onClose: () => void;
  onNextUser: () => void;
  /** Previous person in the Stories row. Tapping left on someone's first story goes there. */
  onPrevUser?: () => void;
  initialStoryId?: string;
}

const StoryViewer = ({ stories, onClose, onNextUser, onPrevUser, initialStoryId }: StoryViewerProps) => {
  const [currentIndex, setCurrentIndex] = useState(() => storyStartIndex(stories, initialStoryId));
  const [progress, setProgress] = useState(0);
  const keyboardInset = useNativeKeyboardInset();
  const [viewCount, setViewCount] = useState(0);
  const [paused, setPaused] = useState(false);
  const [reply, setReply] = useState('');
  const [hearted, setHearted] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const { recordView } = useStories();
  const { sendStoryReply } = useSharingActions();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletingStory, setDeletingStory] = useState(false);
  const recordedViewsRef = useRef<Set<string>>(new Set());
  const heldRef = useRef(false);
  const replyFocusedRef = useRef(false);
  const shareOpenRef = useRef(false);
  const reportOpenRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const replyRef = useRef('');
  // One step per story: a tap and the timer finishing together must not skip a story or a person.
  const steppedFromRef = useRef<string | null>(null);
  const progressRef = useRef(0);
  const swipeRef = useRef<{ id: number; x: number; y: number; t: number; dy: number; moved: boolean } | null>(null);
  const suppressTapRef = useRef(false);
  const [dragY, setDragY] = useState(0);

  const currentStory = stories[currentIndex];
  const isOwner = user?.id === currentStory?.user_id;

  const syncHold = () => {
    const held = storyAdvanceHeld({
      replyFocused: replyFocusedRef.current,
      shareOpen: shareOpenRef.current,
      reportOpen: reportOpenRef.current,
      sending: sendStoryReply.isPending,
      hasDraft: replyRef.current.trim().length > 0,
    });
    heldRef.current = held;
    setPaused(held);
  };
  const syncHoldRef = useRef(syncHold);
  syncHoldRef.current = syncHold;
  const storyId = currentStory?.id;
  const storyHasViewed = currentStory?.has_viewed;
  const storyMediaType = currentStory?.media_type;
  const recordStoryView = recordView.mutate;

  // Fetch and subscribe to real-time view count for owner
  useEffect(() => {
    if (!storyId || !isOwner) return;

    // Initial fetch
    const fetchViewCount = async () => {
      const { count } = await supabase
        .from('story_views')
        .select('*', { count: 'exact', head: true })
        .eq('story_id', storyId);
      setViewCount(count || 0);
    };

    fetchViewCount();

    // Subscribe to real-time updates
    const channel = supabase
      .channel(`story-views-${storyId}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'story_views',
          filter: `story_id=eq.${storyId}`,
        },
        () => {
          // Increment view count on new view
          setViewCount((prev) => prev + 1);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [storyId, isOwner]);

  // Record view when story opens (only once per story)
  useEffect(() => {
    if (!storyId || isOwner || !user) return;
    
    // Check if we already recorded this view in this session
    if (recordedViewsRef.current.has(storyId)) return;
    
    // Mark as recorded before making the call to prevent duplicates
    recordedViewsRef.current.add(storyId);
    
    // Only record if not already viewed
    if (!storyHasViewed) {
      recordStoryView(storyId);
    }
  }, [storyId, isOwner, user, storyHasViewed, recordStoryView]);

  useEffect(() => {
    steppedFromRef.current = null;
    progressRef.current = 0;
  }, [storyId]);

  const handleNext = useCallback(() => {
    if (shareOpenRef.current || reportOpenRef.current) return;
    const from = stories[currentIndex]?.id ?? null;
    if (steppedFromRef.current === from) return;
    steppedFromRef.current = from;
    if (currentIndex < stories.length - 1) {
      setCurrentIndex((prev) => prev + 1);
      setProgress(0);
    } else {
      onNextUser();
    }
  }, [currentIndex, stories, onNextUser]);

  // Auto-progress timer
  useEffect(() => {
    if (!storyId || isOwner || !user) return;
    let cancel = false;
    supabase
      .from('story_reactions')
      .select('emoji')
      .eq('story_id', storyId)
      .eq('user_id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        if (!cancel) setHearted(data?.emoji === '❤️');
      });
    replyRef.current = '';
    setReply('');
    syncHoldRef.current();
    return () => {
      cancel = true;
    };
  }, [storyId, isOwner, user]);

  useEffect(() => {
    syncHoldRef.current();
  }, [sendStoryReply.isPending]);

  useEffect(() => {
    applyStoryVideoHold(videoRef.current, paused);
  }, [paused, storyId, storyMediaType]);

  useEffect(() => {
    if (paused) return;
    const duration = storyMediaType === 'video' ? 15000 : 5000;
    const interval = 50;
    const increment = (interval / duration) * 100;

    const timer = setInterval(() => {
      if (heldRef.current || swipeRef.current) return;
      // Advance outside the state updater: React may run an updater twice,
      // which used to call handleNext twice and skip a person.
      if (progressRef.current >= 100) {
        handleNext();
        return;
      }
      progressRef.current = Math.min(100, progressRef.current + increment);
      setProgress(progressRef.current);
    }, interval);

    return () => clearInterval(timer);
  }, [storyMediaType, handleNext, paused]);

  const handlePrev = useCallback(() => {
    if (shareOpenRef.current || reportOpenRef.current) return;
    if (currentIndex > 0) {
      setCurrentIndex((prev) => prev - 1);
      setProgress(0);
    } else if (onPrevUser) {
      onPrevUser();
    } else {
      // First story with nobody before it: start it again.
      progressRef.current = 0;
      setProgress(0);
    }
  }, [currentIndex, onPrevUser]);

  const tapPrev = () => {
    if (suppressTapRef.current) return;
    handlePrev();
  };
  const tapNext = () => {
    if (suppressTapRef.current) return;
    handleNext();
  };

  // Swipe down on the story to close it. Taps still go to the tap zones.
  const onSwipeDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (shareOpenRef.current || reportOpenRef.current || swipeRef.current) return;
    const target = event.target as HTMLElement | null;
    if (target?.closest('form, input, textarea, [data-no-swipe]')) return;
    suppressTapRef.current = false;
    swipeRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, t: performance.now(), dy: 0, moved: false };
  };
  const onSwipeMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const swipe = swipeRef.current;
    if (!swipe || swipe.id !== event.pointerId) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    if (!swipe.moved && Math.hypot(dx, dy) > 10) {
      swipe.moved = true;
      suppressTapRef.current = true;
    }
    if (swipe.moved && dy > 0 && Math.abs(dy) > Math.abs(dx)) {
      swipe.dy = dy;
      setDragY(dy);
    }
  };
  const onSwipeEnd = (event: React.PointerEvent<HTMLDivElement>) => {
    const swipe = swipeRef.current;
    if (!swipe || swipe.id !== event.pointerId) return;
    swipeRef.current = null;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    if (swipe.moved && isSwipeDownClose(dx, dy, performance.now() - swipe.t)) {
      onClose();
      return;
    }
    setDragY(0);
    // The click that follows a drag must not count as a tap.
    if (swipe.moved) window.setTimeout(() => { suppressTapRef.current = false; }, 350);
  };

  const handleHeart = async () => {
    if (!user || !currentStory) return;
    const next = !hearted;
    setHearted(next);
    if (!next) {
      const { error } = await supabase
        .from('story_reactions')
        .delete()
        .eq('story_id', currentStory.id)
        .eq('user_id', user.id);
      if (error) setHearted(true);
      return;
    }
    const { error } = await supabase.from('story_reactions').upsert({
      story_id: currentStory.id,
      user_id: user.id,
      emoji: '❤️',
    }, { onConflict: 'story_id,user_id' });
    if (error) {
      setHearted(false);
      toast.error('Could not send');
      return;
    }
    const { data: profile } = await supabase
      .from('profiles_public')
      .select('display_name')
      .eq('user_id', user.id)
      .maybeSingle();
    try {
      await notifyStoryLike(currentStory.user_id, profile?.display_name || 'Someone', currentStory.id);
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
          ? error.message
          : 'Could not notify';
      toast.error(message);
    }
  };

  const handleReply = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!currentStory || !reply.trim()) return;
    try {
      await sendStoryReply.mutateAsync({
        storyId: currentStory.id,
        ownerId: currentStory.user_id,
        text: reply,
      });
      replyRef.current = '';
      setReply('');
      syncHold();
      toast.success('Sent');
    } catch {
      // The send action already reports the error.
    }
  };

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target;
      if (target instanceof HTMLElement && target.closest('input, textarea')) return;
      if (shareOpenRef.current || reportOpenRef.current) return;
      if (e.key === 'ArrowLeft') handlePrev();
      if (e.key === 'ArrowRight') handleNext();
      if (e.key === 'Escape') onClose();
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleNext, handlePrev, onClose]);

  const deleteStory = async () => {
    if (!currentStory || !user) return;
    setDeletingStory(true);
    const { error } = await supabase
      .from('stories')
      .delete()
      .eq('id', currentStory.id)
      .eq('user_id', user.id);
    setDeletingStory(false);
    if (error) {
      toast.error('Could not delete story');
      return;
    }
    toast.success('Story deleted');
    await queryClient.invalidateQueries({ queryKey: ['stories'] });
    setConfirmDelete(false);
    onClose();
  };

  if (!currentStory) return null;

  // Rendered on <body>: inside the page it shared z-50 with the bottom nav,
  // which comes later in the page and painted over the reply bar. On <body>
  // it covers the nav, and the share and delete dialogs (also z-50 on <body>,
  // added when opened) still open above it.
  return createPortal(
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-label="Story"
      className="fixed inset-0 z-50 overscroll-contain bg-background/95 backdrop-blur-xl"
    >
      <div
        className="absolute inset-0 flex items-center justify-center"
        // Sized from the visible screen, not vh: Safari's vh is the height with
        // its bars hidden, so a vh-tall story ran under the toolbar. The story
        // stays clear of the notch and home bar, and with the keyboard open it
        // shrinks into the space above it so the reply box stays visible.
        style={{
          paddingTop: 'env(safe-area-inset-top, 0px)',
          paddingBottom: shareOpen || keyboardInset ? 0 : 'env(safe-area-inset-bottom, 0px)',
          bottom: shareOpen ? 0 : keyboardInset || 0,
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Story Container */}
        <motion.div
          initial={{ scale: 0.9, opacity: 0 }}
          animate={{ scale: 1, opacity: 1, y: dragY }}
          exit={{ scale: 0.9, opacity: 0 }}
          // Follows the finger while dragging down; springs back if it does not close.
          transition={dragY ? { duration: 0 } : undefined}
          className="relative h-[calc(100%-1rem)] max-h-[900px] w-full max-w-md overflow-hidden rounded-3xl bg-card shadow-2xl md:h-[85%]"
          style={{ touchAction: 'none' }}
          onPointerDown={onSwipeDown}
          onPointerMove={onSwipeMove}
          onPointerUp={onSwipeEnd}
          onPointerCancel={onSwipeEnd}
        >
          {/* Progress Bars */}
          <div className="absolute top-4 left-4 right-4 z-20 flex gap-1">
            {stories.map((_, idx) => (
              <div
                key={idx}
                className="flex-1 h-0.5 bg-foreground/20 rounded-full overflow-hidden"
              >
                <motion.div
                  className="h-full bg-foreground"
                  initial={{ width: 0 }}
                  animate={{
                    width:
                      idx < currentIndex
                        ? '100%'
                        : idx === currentIndex
                        ? `${progress}%`
                        : '0%',
                  }}
                  transition={{ duration: 0.1 }}
                />
              </div>
            ))}
          </div>

          {/* Header */}
          <div className="absolute top-8 left-4 right-4 z-30 flex items-center justify-between gap-2">
            <button
              type="button"
              className="flex min-h-11 min-w-0 items-center gap-3 rounded-full border border-foreground/20 bg-background/80 py-1 pl-1 pr-3 text-left text-foreground"
              aria-label={storyAuthorButtonLabel(currentStory.profile?.display_name, isOwner)}
              onPointerDown={(event) => event.stopPropagation()}
              onClick={(event) => {
                event.stopPropagation();
                const path = storyAuthorProfilePath(currentStory.user_id);
                if (!path) return;
                onClose();
                navigate(path);
              }}
            >
              <div className="h-10 w-10 shrink-0 overflow-hidden rounded-full border-2 border-foreground/20 bg-muted">
                {currentStory.profile?.avatar_url ? (
                  <img
                    src={currentStory.profile.avatar_url}
                    alt=""
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-muted-foreground">
                    {currentStory.profile?.display_name?.charAt(0) || '?'}
                  </div>
                )}
              </div>
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium text-foreground">
                  {currentStory.profile?.display_name || 'User'}
                </span>
                <span className="block text-xs text-muted-foreground">
                  {formatDistanceToNow(new Date(currentStory.created_at), { addSuffix: true })}
                </span>
              </span>
            </button>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Close story"
              onClick={onClose}
              className="text-foreground hover:bg-foreground/10"
            >
              <X className="w-5 h-5" />
            </Button>
          </div>

          {/* Media Content */}
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStory.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              // A long press on the photo must not pop the iOS save-image callout or select it.
              className="absolute inset-0 select-none"
              style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}
              onContextMenu={(event) => event.preventDefault()}
            >
              {storyMediaFit(currentStory.source_post_id) === 'contain' ? (
                <div className="absolute inset-0 bg-[#111]">
                  {currentStory.media_type !== 'video' && (
                    <img
                      src={currentStory.media_url}
                      alt=""
                      aria-hidden
                      className="absolute inset-0 h-full w-full scale-110 object-cover opacity-70 blur-2xl"
                    />
                  )}
                  {currentStory.media_type === 'video' ? (
                    <video
                      ref={videoRef}
                      src={currentStory.media_url}
                      className="relative z-[1] h-full w-full object-contain"
                      autoPlay
                      muted
                      playsInline
                      onPlay={() => {
                        if (heldRef.current) videoRef.current?.pause();
                      }}
                    />
                  ) : (
                    <img
                      src={currentStory.media_url}
                      alt=""
                      className="relative z-[1] h-full w-full object-contain"
                    />
                  )}
                </div>
              ) : currentStory.media_type === 'video' ? (
                <video
                  ref={videoRef}
                  src={currentStory.media_url}
                  className="w-full h-full object-cover"
                  autoPlay
                  muted
                  playsInline
                  onPlay={() => {
                    if (heldRef.current) videoRef.current?.pause();
                  }}
                />
              ) : (
                <img
                  src={currentStory.media_url}
                  alt=""
                  className="w-full h-full object-cover"
                />
              )}
            </motion.div>
          </AnimatePresence>

          {/* Gradient Overlay */}
          <div className="absolute inset-0 bg-gradient-to-t from-background/80 via-transparent to-background/40 pointer-events-none" />

          {/* Navigation Areas: left third goes back, the rest goes forward (the middle used to do nothing). */}
          <button
            type="button"
            onClick={tapPrev}
            className="absolute left-0 top-0 bottom-28 w-1/3 z-10"
            aria-label="Previous"
          />
          <button
            type="button"
            onClick={tapNext}
            className="absolute right-0 top-0 bottom-28 w-2/3 z-10"
            aria-label="Next"
          />

          {/* Navigation Buttons */}
          {currentIndex > 0 && (
            <Button
              variant="glass"
              size="icon"
              onClick={tapPrev}
              aria-label="Previous story"
              className="absolute left-4 top-1/2 -translate-y-1/2 z-20"
            >
              <ChevronLeft className="w-5 h-5" />
            </Button>
          )}
          {currentIndex < stories.length - 1 && (
            <Button
              variant="glass"
              size="icon"
              onClick={tapNext}
              aria-label="Next story"
              className="absolute right-4 top-1/2 -translate-y-1/2 z-20"
            >
              <ChevronRight className="w-5 h-5" />
            </Button>
          )}

          {currentStory.credit_user_id && (
            <button
              type="button"
              className="absolute bottom-28 left-4 z-30 flex min-h-11 items-center gap-2 rounded-full bg-background/80 px-3 text-foreground"
              onClick={() => {
                onClose();
                navigate(`/profile/${currentStory.credit_user_id}`);
              }}
            >
              <span className="mono-label text-[9px] text-muted-foreground">Original</span>
              <span className="text-sm font-semibold">
                {currentStory.credit_profile?.display_name || 'Creator'}
              </span>
            </button>
          )}

          {/* Footer */}
          <div className="absolute bottom-4 left-4 right-4 z-30">
            {isOwner ? (
              <div className="flex items-center justify-between gap-2">
                <motion.div
                  key={viewCount}
                  initial={{ scale: 0.9 }}
                  animate={{ scale: 1 }}
                  className="flex items-center gap-2 text-foreground/80"
                >
                  <Eye className="w-5 h-5" />
                  <span className="text-sm font-medium">
                    {viewCount} {viewCount === 1 ? 'view' : 'views'}
                  </span>
                </motion.div>
                <div className="flex items-center gap-2">
                <Button
                  variant="glass"
                  size="icon"
                  aria-label="Delete story"
                  onClick={() => setConfirmDelete(true)}
                >
                  <Trash2 className="h-5 w-5" />
                </Button>
                <Button
                  variant="glass"
                  size="icon"
                  aria-label="Share"
                  onPointerDown={() => {
                    shareOpenRef.current = true;
                    syncHold();
                  }}
                  onClick={() => {
                    shareOpenRef.current = true;
                    setShareOpen(true);
                    syncHold();
                  }}
                >
                  <Share2 className="h-5 w-5" />
                </Button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleReply}
                onPointerDown={() => {
                  replyFocusedRef.current = true;
                  syncHold();
                }}
                className="flex items-center gap-2"
              >
                <Input
                  value={reply}
                  onChange={(event) => {
                    replyRef.current = event.target.value;
                    setReply(event.target.value);
                    syncHold();
                  }}
                  onFocus={() => {
                    replyFocusedRef.current = true;
                    syncHold();
                  }}
                  onBlur={() => {
                    replyFocusedRef.current = false;
                    syncHold();
                  }}
                  placeholder="Send message"
                  aria-label="Send message"
                  className="min-h-11 flex-1 bg-background/80"
                />
                {reply.trim() && (
                  <Button type="submit" variant="glass" size="icon" aria-label="Send" disabled={sendStoryReply.isPending}>
                    <Send className="h-5 w-5" />
                  </Button>
                )}
                <Button
                  type="button"
                  variant="glass"
                  size="icon"
                  aria-label={hearted ? 'Unlike' : 'Like'}
                  onClick={handleHeart}
                >
                  <Heart className={`h-5 w-5 ${hearted ? 'fill-primary text-primary' : ''}`} />
                </Button>
                <Button
                  type="button"
                  variant="glass"
                  size="icon"
                  aria-label="Report story"
                  data-testid="story-report"
                  onPointerDown={() => {
                    reportOpenRef.current = true;
                    syncHold();
                  }}
                  onPointerCancel={() => {
                    if (!reportOpenRef.current) return;
                    reportOpenRef.current = reportOpen;
                    syncHold();
                  }}
                  onClick={() => {
                    reportOpenRef.current = true;
                    setReportOpen(true);
                    syncHold();
                  }}
                >
                  <Flag className="h-5 w-5" />
                </Button>
                <Button
                  type="button"
                  variant="glass"
                  size="icon"
                  aria-label="Share"
                  onPointerDown={() => {
                    shareOpenRef.current = true;
                    syncHold();
                  }}
                  onPointerCancel={() => {
                    if (!shareOpenRef.current) return;
                    shareOpenRef.current = shareOpen;
                    syncHold();
                  }}
                  onClick={() => {
                    shareOpenRef.current = true;
                    setShareOpen(true);
                    syncHold();
                  }}
                >
                  <Share2 className="h-5 w-5" />
                </Button>
              </form>
            )}
          </div>
        </motion.div>
      </div>
      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this story?</AlertDialogTitle>
            <AlertDialogDescription>This removes it from your story. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={deleteStory} disabled={deletingStory}>
              {deletingStory ? 'Deleting...' : 'Delete'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      {currentStory && (
        <ReportDialog
          open={reportOpen}
          onOpenChange={(next) => {
            reportOpenRef.current = next;
            setReportOpen(next);
            syncHold();
          }}
          targetType="story"
          targetId={currentStory.id}
        />
      )}
      <ShareSheet
        open={shareOpen}
        onOpenChange={(next) => {
          shareOpenRef.current = next;
          setShareOpen(next);
          syncHold();
        }}
        target={{
          kind: 'story',
          story: {
            id: currentStory.id,
            user_id: currentStory.user_id,
            media_url: currentStory.media_url,
            media_type: currentStory.media_type,
            profile: currentStory.profile,
          },
        }}
      />
    </motion.div>,
    document.body,
  );
};

export default StoryViewer;
