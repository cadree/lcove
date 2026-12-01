import { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Plus, Star, Filter, AlertCircle, RefreshCw } from 'lucide-react';
import { useStories } from '@/hooks/useStories';
import { useFavorites } from '@/hooks/useFavorites';
import { useAuth } from '@/contexts/AuthContext';
import StoryAvatar from './StoryAvatar';
import StoryViewer from './StoryViewer';
import StoryUpload from './StoryUpload';
import { Button } from '@/components/ui/button';
import { storyPeopleOrder, storyPersonStep } from '@/lib/storyQueue';
import { DropdownMenu, DropdownMenuContent, DropdownMenuCheckboxItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';

interface StoriesRowProps {
  /** Narrows other members' stories, for example to the Home feed's Location. */
  showUser?: (userId: string) => boolean;
}

const StoriesRow = ({ showUser }: StoriesRowProps = {}) => {
  const {
    user
  } = useAuth();
  const {
    groupedStories,
    isLoading,
    error: storiesError,
    refetch
  } = useStories();
  const {
    favorites,
    isFavorite,
    toggleFavorite
  } = useFavorites();
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  // Set when stepping back to someone: open on their last story, so the order reads straight back.
  const [startStoryId, setStartStoryId] = useState<string | undefined>(undefined);
  const [showUpload, setShowUpload] = useState(false);
  const [showFavoritesOnly, setShowFavoritesOnly] = useState(false);
  const userStories = groupedStories[user?.id || ''] || [];

  // Filter other users' stories based on favorites filter
  const otherUsersWithStories = Object.entries(groupedStories).filter(([userId]) => userId !== user?.id).filter(([userId]) => !showFavoritesOnly || isFavorite(userId)).filter(([userId]) => !showUser || showUser(userId));
  const peopleOrder = storyPeopleOrder(user?.id, userStories.length > 0, otherUsersWithStories.map(([userId]) => userId));
  const handleOpenStory = (userId: string) => {
    setStartStoryId(undefined);
    setSelectedUserId(userId);
  };
  const handleCloseStory = () => {
    setSelectedUserId(null);
    setStartStoryId(undefined);
  };
  // Walk the people in the order the row shows them, not the raw story map.
  const handleNextUser = () => {
    setStartStoryId(undefined);
    setSelectedUserId(storyPersonStep(peopleOrder, selectedUserId, 1));
  };
  const handlePrevUser = () => {
    const prev = storyPersonStep(peopleOrder, selectedUserId, -1);
    if (!prev) return;
    const prevStories = groupedStories[prev] || [];
    setStartStoryId(prevStories[prevStories.length - 1]?.id);
    setSelectedUserId(prev);
  };

  const handleRetry = async () => {
    await refetch();
  };

  if (storiesError) {
    console.error('[StoriesRow] Error loading stories:', storiesError);
  }

  return <>
      <div className="flex items-center justify-between gap-2 px-1 pt-2">
        <p className="kicker">Stories</p>
        {user && favorites.length > 0 && <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="sm" className={`h-8 gap-1.5 text-xs ${showFavoritesOnly ? 'text-primary' : 'text-muted-foreground'}`}>
                <Filter className="w-3.5 h-3.5" />
                {showFavoritesOnly ? 'Favorites' : 'All'}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-40">
              <DropdownMenuCheckboxItem checked={!showFavoritesOnly} onCheckedChange={() => setShowFavoritesOnly(false)}>
                Show All
              </DropdownMenuCheckboxItem>
              <DropdownMenuCheckboxItem checked={showFavoritesOnly} onCheckedChange={() => setShowFavoritesOnly(true)}>
                <Star className="w-3.5 h-3.5 mr-1.5 fill-primary text-primary" />
                Favorites Only
              </DropdownMenuCheckboxItem>
            </DropdownMenuContent>
          </DropdownMenu>}
      </div>

      {storiesError && (
        <div className="flex items-center gap-2 px-1 pb-1">
          <AlertCircle className="h-4 w-4 text-destructive" />
          <span className="text-sm text-muted-foreground">Stories did not load</span>
          <Button variant="ghost" size="sm" onClick={handleRetry} className="h-7 px-2">
            <RefreshCw className="mr-1 h-3.5 w-3.5" />
            Retry
          </Button>
        </div>
      )}

      <motion.div initial={{
      opacity: 0,
      y: -10
    }} animate={{
      opacity: 1,
      y: 0
    }} className="flex gap-3 overflow-x-auto py-4 px-1 scrollbar-hide">
        {/* Add Story Button / Your Story */}
        {user && <motion.div role="button" tabIndex={0} whileTap={{
        scale: 0.95
      }} onClick={() => userStories.length > 0 ? handleOpenStory(user.id) : setShowUpload(true)} onKeyDown={(event) => {
        if (event.key !== "Enter") return;
        if (userStories.length > 0) handleOpenStory(user.id);
        else setShowUpload(true);
      }} className="relative shrink-0 group">
            <div className="relative h-[92px] w-[76px]">
              {userStories.length > 0 && userStories[0].media_url ? (
                <div className="absolute inset-0 rounded-[26px] bg-[linear-gradient(160deg,#ffc6de,#ff9fc8_45%,#c4142d)] p-[2.5px]">
                  <div className="h-full w-full rounded-[24px] bg-card p-[2px]">
                    <img src={userStories[0].media_url} alt="Your story" className="h-full w-full rounded-[22px] object-cover" />
                  </div>
                </div>
              ) : (
                <div className="absolute inset-0 flex items-center justify-center rounded-[26px] border border-border bg-muted/70 shadow-[inset_0_1px_0_rgba(255,255,255,.25)] backdrop-blur">
                  <Plus className="h-6 w-6 text-muted-foreground transition-colors group-hover:text-foreground" />
                </div>
              )}
              {userStories.length > 0 && (
                <span
                  role="button"
                  tabIndex={0}
                  aria-label="Add another story"
                  onClick={(event) => {
                    event.stopPropagation();
                    setShowUpload(true);
                  }}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.stopPropagation();
                      setShowUpload(true);
                    }
                  }}
                  className="absolute bottom-0 right-0 z-[1] flex h-6 w-6 items-center justify-center rounded-full border border-border bg-background text-foreground"
                >
                  <Plus className="h-3.5 w-3.5" />
                </span>
              )}
            </div>
            <span className="mt-1.5 block w-[76px] truncate text-center font-body text-[11px] font-semibold text-foreground">
              {userStories.length > 0 ? "Your story" : "Add story"}
            </span>
          </motion.div>}

        {isLoading && [0, 1, 2, 3].map((slot) => (
          <div key={slot} className="h-[92px] w-[76px] shrink-0 animate-pulse rounded-[26px] bg-muted" />
        ))}

        {/* Other Users' Stories */}
        <AnimatePresence mode="popLayout">
          {otherUsersWithStories.length === 0 && showFavoritesOnly ? <motion.div initial={{
          opacity: 0
        }} animate={{
          opacity: 1
        }} className="flex items-center justify-center px-4 text-sm text-muted-foreground">
              No stories from favorites
            </motion.div> : otherUsersWithStories.map(([userId, userStoryList], index) => {
          const latestStory = userStoryList[0];
          const hasUnviewed = userStoryList.some((s) => !s.has_viewed);
          const isFav = isFavorite(userId);
          return <StoryAvatar key={userId} userId={userId} displayName={latestStory.profile?.display_name || 'User'} avatarUrl={latestStory.profile?.avatar_url} isLive={latestStory.is_live} hasUnviewed={hasUnviewed} isFavorite={isFav} onToggleFavorite={() => toggleFavorite(userId)} onClick={() => handleOpenStory(userId)} index={index} />;
        })}
        </AnimatePresence>
      </motion.div>

      {/* Story Viewer Modal */}
      <AnimatePresence>
        {selectedUserId && groupedStories[selectedUserId] && <StoryViewer key={selectedUserId} stories={groupedStories[selectedUserId]} initialStoryId={startStoryId} onClose={handleCloseStory} onNextUser={handleNextUser} onPrevUser={storyPersonStep(peopleOrder, selectedUserId, -1) ? handlePrevUser : undefined} />}
      </AnimatePresence>

      {/* Upload Dialog */}
      <StoryUpload open={showUpload} onOpenChange={setShowUpload} />
    </>;
};
export default StoriesRow;