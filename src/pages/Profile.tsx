import { useState, useCallback, useRef, useEffect, type CSSProperties, type ReactNode } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { motion } from "framer-motion";
import PageLayout from "@/components/layout/PageLayout";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2, Bookmark, ChevronRight, LayoutGrid, Users, LayoutDashboard, ShoppingBag, Calendar, PenLine, type LucideIcon } from "lucide-react";
import { BackButton } from "@/components/navigation/BackButton";
import { MusicProfileBlock } from "@/components/music/MusicProfileBlock";
import { ConnectMusicDialog } from "@/components/music/ConnectMusicDialog";
import { ProfileMusicPanel } from "@/components/music/ProfileMusicPanel";
import { useHasMusic } from "@/hooks/useHasMusic";
import { ProfileCustomizationDialog } from "@/components/profile/ProfileCustomizationDialog";
import { ProfileRecordPlayer } from "@/components/profile/ProfileRecordPlayer";
import { ProfilePostsGrid } from "@/components/profile/ProfilePostsGrid";
import { PostDetailModal } from "@/components/profile/PostDetailModal";
import { CreateBlogDialog } from "@/components/profile/CreateBlogDialog";
import { ProfileBlogsGrid } from "@/components/profile/ProfileBlogsGrid";
import { ProfileOpenTo } from "@/components/openTo/ProfileOpenTo";
import { ProfileVouches } from "@/components/vouches/ProfileVouches";
import { ProfileCredits } from "@/components/credits/ProfileCredits";
import { CreatorModuleTabs } from "@/components/profile/CreatorModuleTabs";
import { EditProfileDetailsDialog } from "@/components/profile/EditProfileDetailsDialog";
import { ProfileHeader } from "@/components/profile/ProfileHeader";
import { AddProfilePhotoPrompt } from "@/components/profile/AddProfilePhotoPrompt";
import { ProfileAboutSection } from "@/components/profile/ProfileAboutSection";
import { ProfileFolders } from "@/components/profile/ProfileFolders";
import { ProfileBookEntry, ProfileQuickLinks, ToolsEntry } from "@/components/profile/ProfileQuickLinks";
import { ProfileFilms } from "@/components/profile/ProfileFilms";
import { ProfileNovi } from "@/components/profile/ProfileNovi";
import { FolderDetailView } from "@/components/profile/FolderDetailView";
import { ProfileLayoutEditor } from "@/components/profile/ProfileLayoutEditor";
import { ProfileFriendsSection } from "@/components/profile/ProfileFriendsSection";
import { ProfileEventsDashboard } from "@/components/profile/ProfileEventsDashboard";
import { ProfileMyTickets } from "@/components/profile/ProfileMyTickets";
import { useProfile } from "@/hooks/useProfile";
import { useMembership } from "@/hooks/useMembership";
import { useConversations } from "@/hooks/useConversations";
import { useAuth } from "@/contexts/AuthContext";
import { useCredits } from "@/hooks/useCredits";
import { useProfileCustomization } from "@/hooks/useProfileCustomization";
import { useProfilePosts } from "@/hooks/useProfilePosts";
import { useProfileBlogs } from "@/hooks/useProfileBlogs";
import { useCreatorRoles } from "@/hooks/useCreatorModules";
import { useUserSkills, useUserPassions, useUserCreativeRoles } from "@/hooks/useUserDetails";
import { useUserIsAdmin } from "@/hooks/useUserIsAdmin";
import { usePortfolioFolders, PortfolioFolder } from "@/hooks/usePortfolioFolders";
import { useProfileLayout, ProfileSection } from "@/hooks/useProfileLayout";
import { toast } from "sonner";
import { ProfilePost } from "@/types/post";
import {
  PROFILE_GROUPS,
  applyProfileCustomization,
  groupProfileSections,
  hexToHslChannels,
  isMusicTabVisible,
  isProfileGroup,
  profileGroupForLink,
  sectionSpanClass,
  type ProfileGroup,
} from "@/lib/profileSections";
import { ProfileEffects } from "@/components/profile/ProfileEffects";
import { supabase } from "@/integrations/supabase/client";
import { postPreviewPath } from "@/lib/sharing";
import {
  mergeLinkedPost,
  profilePostFromRow,
  sameUserId,
  withProfilePostColumns,
  type ProfilePostRow,
} from "@/lib/profilePosts";
import { featureOn } from "@/config/features";

/** One quiet row that opens an owner tool page. Replaces four big cards. */
function ProfileNavRow({ icon: Icon, tone, title, subtitle, onClick }: {
  icon: LucideIcon;
  tone: string;
  title: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <div className="px-4 py-1">
      <button
        type="button"
        onClick={onClick}
        className="file-panel flex min-h-14 w-full items-center gap-3 px-3 py-2.5 text-left"
      >
        <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone}`}>
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-body text-[15px] font-semibold text-foreground">{title}</span>
          <span className="block truncate text-xs text-muted-foreground">{subtitle}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      </button>
    </div>
  );
}

const Profile = () => {
  const { userId: urlUserId } = useParams<{ userId?: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const navigate = useNavigate();
  
  const targetUserId = urlUserId || user?.id;
  const isOwnProfile = !urlUserId || urlUserId === user?.id;
  
  const { profile, loading, updateProfile } = useProfile(targetUserId);
  const { membership } = useMembership();
  const { credits } = useCredits();
  const { customization, isOwner, saveCustomization } = useProfileCustomization(targetUserId);
  const { posts, isLoading: postsLoading, deletePost } = useProfilePosts(targetUserId);
  const [linkedPost, setLinkedPost] = useState<ProfilePost | null>(null);
  const requestedPostId = searchParams.get("post");
  const displayPosts = mergeLinkedPost(
    posts,
    linkedPost?.id === requestedPostId ? linkedPost : null,
    targetUserId,
  );
  const { blogs, isLoading: blogsLoading, createBlog, deleteBlog } = useProfileBlogs(targetUserId);
  const { data: creatorRoles = [] } = useCreatorRoles(targetUserId);
  const { data: userSkills = [] } = useUserSkills(targetUserId);
  const { data: userPassions = [] } = useUserPassions(targetUserId);
  const { data: userCreativeRoles = [] } = useUserCreativeRoles(targetUserId);
  const { data: isProfileAdmin = false } = useUserIsAdmin(targetUserId);
  const { folders } = usePortfolioFolders(targetUserId);
  const { layout } = useProfileLayout(targetUserId);
  const { createDirectConversation } = useConversations();

  const { hasMusic } = useHasMusic(targetUserId);
  const [showMusicDialog, setShowMusicDialog] = useState(false);
  const [showCustomizationDialog, setShowCustomizationDialog] = useState(false);
  const [showCreateBlogDialog, setShowCreateBlogDialog] = useState(false);
  const [showEditDetailsDialog, setShowEditDetailsDialog] = useState(false);
  const [showLayoutEditor, setShowLayoutEditor] = useState(false);
  const [selectedPost, setSelectedPost] = useState<ProfilePost | null>(null);
  const [selectedFolder, setSelectedFolder] = useState<PortfolioFolder | null>(null);
  const volumeSaveTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  const hasCreatorRoles = creatorRoles.length > 0;
  const linkedTab = profileGroupForLink(searchParams.get("section"));
  const tabParam = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<ProfileGroup>(
    linkedTab ?? (isProfileGroup(tabParam) ? tabParam : "posts"),
  );
  useEffect(() => {
    if (linkedTab) setActiveTab(linkedTab);
  }, [linkedTab]);

  useEffect(() => {
    if (searchParams.get("action") === "create-blog" && isOwnProfile && featureOn("profileBlogs")) {
      setShowCreateBlogDialog(true);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, isOwnProfile, setSearchParams]);

  // Notices link to a section (?section=credits); it renders after its data loads.
  const linkedSection = searchParams.get("section");
  useEffect(() => {
    if (!linkedSection || !/^[a-z_]+$/.test(linkedSection)) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      const el = document.getElementById(`profile-section-${linkedSection}`);
      if (el || ++tries > 25) window.clearInterval(timer);
      el?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 200);
    return () => window.clearInterval(timer);
  }, [linkedSection]);

  useEffect(() => {
    const postId = searchParams.get("post");
    if (!postId) {
      setLinkedPost(null);
      return;
    }
    const match = posts.find((post) => post.id === postId);
    if (match) {
      setLinkedPost(null);
      setSelectedPost(match);
      return;
    }

    let cancel = false;
    void (async () => {
      const { data, error } = await withProfilePostColumns((columns) =>
        supabase.from("posts").select(columns).eq("id", postId).maybeSingle(),
      );
      if (cancel || error || !data) return;
      const row = data as unknown as ProfilePostRow;
      if (targetUserId && row.user_id && !sameUserId(row.user_id, targetUserId)) {
        navigate(postPreviewPath(row.user_id, row.id), { replace: true });
        return;
      }
      const author = sameUserId(profile?.user_id, row.user_id)
        ? { display_name: profile?.display_name ?? null, avatar_url: profile?.avatar_url ?? null }
        : { display_name: null, avatar_url: null };
      const linked = profilePostFromRow(row, author);
      setLinkedPost(linked);
      setSelectedPost(linked);
    })();

    return () => {
      cancel = true;
    };
  }, [
    searchParams,
    posts,
    targetUserId,
    navigate,
    profile?.user_id,
    profile?.display_name,
    profile?.avatar_url,
  ]);

  // Square portfolio grid sits above the rest of the module stack.
  const appliedLayout = applyProfileCustomization(layout, customization);
  const visibleSections = appliedLayout
    .filter(s => s.visible)
    .sort((a, b) => a.order - b.order);
  const sectionGroups = groupProfileSections(visibleSections);
  const musicTabVisible = isMusicTabVisible(appliedLayout, hasMusic);
  const statsVisible = visibleSections.some((section) => section.id === "stats");

  const handleVolumeChange = useCallback((volume: number) => {
    if (volumeSaveTimeoutRef.current) {
      clearTimeout(volumeSaveTimeoutRef.current);
    }
    volumeSaveTimeoutRef.current = setTimeout(() => {
      saveCustomization.mutate({ profile_music_volume: volume });
    }, 500);
  }, [saveCustomization]);

  const handleAvatarUpdate = async (url: string) => {
    await updateProfile({ avatar_url: url });
  };

  const handleMessageClick = async () => {
    if (!targetUserId) return;
    try {
      const conversation = await createDirectConversation.mutateAsync(targetUserId);
      navigate(`/messages?chat=${conversation.id}`);
    } catch (error) {
      console.error('Failed to create conversation:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to start conversation');
    }
  };

  if (loading) {
    return (
      <PageLayout>
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </PageLayout>
    );
  }

  if (!user && !urlUserId) {
    return (
      <PageLayout>
        <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6">
          <h2 className="font-display text-2xl text-foreground">Sign in to view your profile</h2>
          <p className="text-muted-foreground text-center">Create an account or sign in to customize your profile.</p>
          <Button asChild>
            <Link to="/auth">Sign in</Link>
          </Button>
        </div>
      </PageLayout>
    );
  }

  if (!loading && !profile && urlUserId) {
    return (
      <PageLayout>
        <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6">
          <h2 className="font-display text-2xl text-foreground">Private profile</h2>
          <p className="text-muted-foreground text-center">This profile is not available.</p>
          <BackButton showLabel label="Go Back" fallback="/directory" />
        </div>
      </PageLayout>
    );
  }

  const displayName = profile?.display_name || 'Creative';
  const bio = profile?.bio?.trim() || '';
  const city = profile?.city || 'Location not set';
  const avatarUrl = profile?.avatar_url;

  // Render a section based on its ID
  const renderSection = (section: ProfileSection) => {
    switch (section.id) {
      case 'friends':
        if (!isOwnProfile) return null;
        return <ProfileFriendsSection key="friends" />;
      case 'stats':
        // Shown as the LC cell of the header stat row.
        return null;
      case 'about':
        return (
          <ProfileAboutSection
            key="about"
            bio={bio}
            creativeRoles={userCreativeRoles}
            skills={userSkills}
            passions={userPassions}
            isOwner={isOwnProfile}
            onEditClick={() => setShowEditDetailsDialog(true)}
          />
        );
      case 'portfolio':
        if (selectedFolder) {
          return (
            <FolderDetailView
              key="portfolio"
              folder={selectedFolder}
              userId={targetUserId || ''}
              isOwner={isOwnProfile}
              onBack={() => setSelectedFolder(null)}
              onPostClick={(item) => {
                // Only open post modal for actual posts with media, not external links
                if ('source' in item && item.source === 'portfolio_item' && item.external_url) {
                  return; // External links are handled in FolderDetailView
                }
                if (item.media_url) {
                  setSelectedPost(item as ProfilePost);
                }
              }}
            />
          );
        }
        if (folders.length > 0 || isOwnProfile) {
          return (
            <ProfileFolders
              key="portfolio"
              userId={targetUserId || ''}
              isOwner={isOwnProfile}
              onFolderClick={(folder) => setSelectedFolder(folder)}
            />
          );
        }
        return null;
      case 'creator_modules':
        if (!targetUserId || !hasCreatorRoles) return null;
        return (
          <motion.div
            key="creator_modules"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.5 }}
            className="px-5 py-4"
          >
            <CreatorModuleTabs userId={targetUserId} isOwner={isOwnProfile} />
          </motion.div>
        );
      case 'music':
        return (
          <div key="music">
            {customization?.profile_music_enabled && (customization?.profile_music_url || customization?.profile_music_preview_url) && (
              <div className="px-5">
                <ProfileRecordPlayer
                  musicUrl={customization.profile_music_url}
                  previewUrl={customization.profile_music_preview_url}
                  title={customization.profile_music_title}
                  artist={customization.profile_music_artist}
                  albumArtUrl={customization.profile_music_album_art_url}
                  source={customization.profile_music_source as 'spotify' | 'apple_music' | 'upload' | null}
                  externalId={customization.profile_music_external_id}
                  defaultVolume={customization.profile_music_volume ?? 0.5}
                  isOwner={isOwner}
                  onVolumeChange={handleVolumeChange}
                />
              </div>
            )}
            <div className="px-5 py-4 empty:hidden [&:has(>div:empty)]:hidden">
              <MusicProfileBlock
                userId={targetUserId}
                onConnectClick={() => setShowMusicDialog(true)}
                emptyPromptOnly
              />
            </div>
          </div>
        );
      case 'posts_tabs':
        return (
          <motion.div
            key="posts_tabs"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.55 }}
            className="px-5 py-4"
          >
            {featureOn("profileBlogs") || featureOn("profileSavedTab") ? (
            <Tabs defaultValue="posts" className="w-full">
              <TabsList className="w-full justify-center border-b border-border rounded-none bg-transparent h-auto py-0 px-0">
                <TabsTrigger 
                  value="posts" 
                  className="min-h-11 flex-1 rounded-none border-b-2 border-transparent px-2 font-mono text-[10px] uppercase tracking-[0.14em] data-[state=active]:border-primary data-[state=active]:bg-transparent"
                >
                  Posts
                </TabsTrigger>
                {featureOn("profileBlogs") && <TabsTrigger 
                  value="blogs" 
                  className="min-h-11 flex-1 rounded-none border-b-2 border-transparent px-2 font-mono text-[10px] uppercase tracking-[0.14em] data-[state=active]:border-primary data-[state=active]:bg-transparent"
                >
                  Blogs
                </TabsTrigger>}
                {featureOn("profileSavedTab") && <TabsTrigger 
                  value="saved" 
                  className="min-h-11 flex-1 rounded-none border-b-2 border-transparent px-2 font-mono text-[10px] uppercase tracking-[0.14em] data-[state=active]:border-primary data-[state=active]:bg-transparent"
                >
                  Saved
                </TabsTrigger>}
              </TabsList>
              <TabsContent value="posts" className="mt-4">
                <ProfilePostsGrid 
                  posts={displayPosts}
                  onPostClick={(post) => setSelectedPost(post)}
                  isLoading={postsLoading && displayPosts.length === 0}
                  isOwner={isOwnProfile}
                />
              </TabsContent>
              {featureOn("profileBlogs") && <TabsContent value="blogs" className="mt-4">
                {isOwnProfile && (
                  <Button
                    variant="outline"
                    className="mb-4 min-h-11"
                    onClick={() => setShowCreateBlogDialog(true)}
                  >
                    <PenLine className="w-4 h-4 mr-2" />
                    Write a blog
                  </Button>
                )}
                <ProfileBlogsGrid 
                  blogs={blogs}
                  onBlogClick={(blog) => navigate(`/blog/${blog.id}`)}
                  isLoading={blogsLoading}
                  isOwner={isOwnProfile}
                />
              </TabsContent>}
              {featureOn("profileSavedTab") && <TabsContent value="saved" className="mt-4">
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <div className="w-16 h-16 rounded-full border-2 border-muted-foreground/20 flex items-center justify-center mb-4">
                    <Bookmark className="w-8 h-8 text-muted-foreground/40" />
                  </div>
                  <h3 className="text-lg font-medium text-foreground mb-2">Save</h3>
                  <p className="text-muted-foreground text-sm max-w-[220px]">
                    Save content you want to see again.
                  </p>
                </div>
              </TabsContent>}
            </Tabs>
            ) : (
              // One tab left: show the grid without a lone tab bar.
              <>
                  <ProfilePostsGrid 
                    posts={displayPosts}
                    onPostClick={(post) => setSelectedPost(post)}
                    isLoading={postsLoading && displayPosts.length === 0}
                    isOwner={isOwnProfile}
                  />
              </>
            )}
          </motion.div>
        );
      case 'credits':
        if (!targetUserId) return null;
        return <ProfileCredits key="credits" userId={targetUserId} isOwner={!!isOwnProfile} />;
      case 'vouches':
        if (!targetUserId) return null;
        return <ProfileVouches key="vouches" userId={targetUserId} viewerId={user?.id} isOwner={!!isOwnProfile} />;
      case 'quick_links':
        return <ProfileQuickLinks key="quick_links" isOwner={isOwnProfile} />;
      case 'pipeline':
        if (!isOwnProfile) return null;
        return (
          <ProfileNavRow key="pipeline" icon={Users} tone="bg-primary/10 text-primary" title="My Pipeline" subtitle="Manage your contacts and leads" onClick={() => navigate('/pipeline')} />
        );
      case 'boards':
        if (!isOwnProfile) return null;
        return (
          <ProfileNavRow key="boards" icon={LayoutDashboard} tone="bg-amber-500/10 text-amber-500" title="Boards" subtitle="Visual canvas workspaces" onClick={() => navigate('/boards')} />
        );
      case 'store':
        if (!isOwnProfile) return null;
        return (
          <ProfileNavRow key="store" icon={ShoppingBag} tone="bg-emerald-500/10 text-emerald-500" title="My Store" subtitle="Manage your products and sales" onClick={() => navigate('/store')} />
        );
      case 'calendar':
        if (!isOwnProfile) return null;
        return (
          <ProfileNavRow key="calendar" icon={Calendar} tone="bg-blue-500/10 text-blue-500" title="Calendar" subtitle="View your schedule" onClick={() => navigate('/calendar')} />
        );
      case 'events_dashboard':
        if (!isOwnProfile) return null;
        return <ProfileEventsDashboard key="events_dashboard" />;
      case 'my_tickets':
        if (!isOwnProfile) return null;
        return <ProfileMyTickets key="my_tickets" />;
      default:
        return null;
    }
  };

  const accentChannels = customization?.accent_color_override
    ? hexToHslChannels(customization.accent_color_override)
    : null;
  const profileFont = customization?.custom_font || undefined;
  const themeVars: Record<string, string> = {};
  if (profileFont) themeVars["--profile-font"] = profileFont;
  if (accentChannels) {
    themeVars["--primary"] = accentChannels;
    themeVars["--ring"] = accentChannels;
    themeVars["--accent"] = accentChannels;
    themeVars["--foreground"] = accentChannels;
  }
  const themeStyle = themeVars as CSSProperties;
  const showEffects = !!(
    customization?.effect_grain
    || customization?.effect_scanlines
    || customization?.effect_neon_glow
    || customization?.effect_holographic
    || customization?.effect_motion_gradient
  );

  return (
    // bleed + overflow-x-clip: a hidden-overflow wrapper would stop the tab bar from sticking.
    <PageLayout showNotificationBell={false} bleed>
      <div
        className={`relative -mt-[env(safe-area-inset-top,0px)] min-h-screen overflow-x-clip pb-20 pt-[env(safe-area-inset-top,0px)] ${profileFont ? "profile-theme" : ""}`}
        style={{ ...themeStyle, backgroundColor: "hsl(var(--background))" }}
      >
        {showEffects && (
          <ProfileEffects
            grain={customization?.effect_grain}
            scanlines={customization?.effect_scanlines}
            neonGlow={customization?.effect_neon_glow}
            holographic={customization?.effect_holographic}
            motionGradient={customization?.effect_motion_gradient}
          />
        )}
        <div className="relative z-10">
        {!isOwnProfile && (
          <div className="px-5 pt-4 pb-2">
            <BackButton showLabel label="Back" fallback="/directory" />
          </div>
        )}

        {/* Header Section - Always at top */}
        <ProfileHeader
          displayName={displayName}
          avatarUrl={avatarUrl}
          city={city}
          isOwnProfile={isOwnProfile}
          isProfileAdmin={isProfileAdmin}
          customization={customization}
          onSettingsClick={() => navigate('/settings')}
          onCustomizeClick={() => setShowCustomizationDialog(true)}
          onEditProfileClick={() => setShowEditDetailsDialog(true)}
          onMessageClick={handleMessageClick}
          onAvatarUpdate={handleAvatarUpdate}
          userId={targetUserId || ''}
          memberTier={isOwnProfile && membership?.subscribed ? membership.tier : null}
          roleLabel={userCreativeRoles[0]?.name || "Creator"}
          postCount={displayPosts.length}
          creditBalance={isOwnProfile && statsVisible ? credits?.balance ?? 0 : null}
          founding={profile?.founding}
          socialLinks={profile?.social_links}
        />
        {isOwnProfile && user && (
          <AddProfilePhotoPrompt profile={profile} userId={user.id} className="mx-4 mt-3" />
        )}

        {targetUserId && <ProfileOpenTo userId={targetUserId} isOwner={!!isOwnProfile} />}

        {(() => {
          const panels = PROFILE_GROUPS.map((group) => {
            const modules = sectionGroups[group.id]
              .map((section) => ({ section, node: renderSection(section) }))
              .filter((item) => item.node);
            const lead: ReactNode[] = [];
            if (group.id === "posts" && targetUserId) {
              lead.push(<ProfileFilms key="films" ownerId={targetUserId} isOwner={!!isOwnProfile} />);
            }
            if (group.id === "music" && targetUserId && musicTabVisible) {
              lead.push(<ProfileMusicPanel key="music-panel" userId={targetUserId} variant="tab" />);
            }
            if (group.id === "work" && isOwnProfile) {
              lead.push(<div key="novi" id="profile-section-novi" className="px-4 pt-1"><ProfileNovi /></div>);
              lead.push(<div key="studio" id="profile-section-studio"><ToolsEntry /></div>);
            }
            return { ...group, modules, lead };
          }).filter((group) => group.id === "posts" || group.modules.length > 0 || group.lead.length > 0);
          const current = panels.some((group) => group.id === activeTab) ? activeTab : "posts";
          return (
            <Tabs value={current} onValueChange={(value) => isProfileGroup(value) && setActiveTab(value)} className="mt-3">
              <div
                className="sticky z-30 bg-background/90 backdrop-blur-md"
                style={{ top: "env(safe-area-inset-top, 0px)" }}
              >
                <TabsList
                  className="h-auto w-full justify-stretch rounded-none border-0 border-b border-border bg-transparent p-0 px-4 backdrop-blur-none"
                  aria-label="Profile sections"
                >
                  {panels.map((group) => (
                    <TabsTrigger
                      key={group.id}
                      value={group.id}
                      data-testid={`profile-tab-${group.id}`}
                      className="min-h-11 flex-1 rounded-none border-0 border-b-2 border-transparent px-1 font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground shadow-none data-[state=active]:border-0 data-[state=active]:border-b-2 data-[state=active]:border-[hsl(var(--bubble))] data-[state=active]:bg-transparent data-[state=active]:text-foreground data-[state=active]:shadow-none"
                    >
                      {group.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </div>
              {panels.map((group) => (
                <TabsContent key={group.id} value={group.id} className="mt-2 animate-none" data-testid={`profile-panel-${group.id}`}>
                  {group.lead}
                  <div className="grid grid-cols-6 items-start">
                    {group.modules.map(({ section, node }) => (
                      <div key={section.id} data-profile-section={section.id} data-size={section.size} className={`min-w-0 ${sectionSpanClass(section.size)}`}>
                        {node}
                      </div>
                    ))}
                  </div>
                  {group.id === "posts" && group.modules.length === 0 && group.lead.length === 0 && (
                    <p className="px-5 py-8 text-center text-sm text-muted-foreground">Nothing here yet.</p>
                  )}
                </TabsContent>
              ))}
            </Tabs>
          );
        })()}

        {/* Edit Layout - owner only. Order inside each tab follows this layout. */}
        {isOwnProfile && (
          <div className="px-5 pt-4">
            <Button
              variant="ghost"
              className="min-h-11 w-full text-muted-foreground"
              onClick={() => setShowLayoutEditor(true)}
            >
              <LayoutGrid className="w-4 h-4 mr-2" />
              Edit Layout
            </Button>
          </div>
        )}

        <ProfileBookEntry />

        {/* Dialogs */}
        {isOwnProfile && (
          <>
            <ConnectMusicDialog open={showMusicDialog} onOpenChange={setShowMusicDialog} defaultName={profile?.display_name} />
            <ProfileCustomizationDialog open={showCustomizationDialog} onOpenChange={setShowCustomizationDialog} />
            <CreateBlogDialog
              open={showCreateBlogDialog}
              onOpenChange={setShowCreateBlogDialog}
              onCreateBlog={async (data) => { await createBlog.mutateAsync(data); }}
            />
            <EditProfileDetailsDialog
              open={showEditDetailsDialog}
              onOpenChange={setShowEditDetailsDialog}
              currentSkills={userSkills}
              currentPassions={userPassions}
              currentRoles={userCreativeRoles}
            />
            <ProfileLayoutEditor
              userId={targetUserId || ''}
              open={showLayoutEditor}
              onClose={() => setShowLayoutEditor(false)}
            />
          </>
        )}

        <PostDetailModal
          post={selectedPost}
          open={!!selectedPost}
          onOpenChange={(open) => {
            if (open) return;
            setSelectedPost(null);
            if (searchParams.get("post")) {
              const next = new URLSearchParams(searchParams);
              next.delete("post");
              setSearchParams(next, { replace: true });
            }
          }}
          isOwner={!!selectedPost && selectedPost.user_id === user?.id}
          onDelete={(postId) => {
            deletePost.mutate(postId);
            setSelectedPost(null);
          }}
        />
        </div>
      </div>
    </PageLayout>
  );
};

export default Profile;
