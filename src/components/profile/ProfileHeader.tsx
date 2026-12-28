import { useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { 
  Settings, MapPin, Camera, Loader2, Crown, Heart,
  MessageCircle, Shield, BadgeCheck, UserPlus, UserMinus, Flag, Ban, Share2,
  CreditCard, MoreHorizontal
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/errorMessage';
import { uploadAvatar } from '@/lib/avatarUpload';
import type { ProfileCustomization } from '@/hooks/useProfileCustomization';
import { useCreatorVerification } from '@/hooks/useCreatorVerification';
import { useFavorites } from '@/hooks/useFavorites';
import { useUserBlocks } from '@/hooks/useUserBlocks';
import { useAuth } from '@/contexts/AuthContext';
import { useMyXp } from '@/hooks/useXp';
import { useXpCelebrate } from '@/hooks/useXpCelebrate';
import { XpMeter } from '@/components/novi/XpMeter';
import { Link } from 'react-router-dom';
import { ReportDialog } from '@/components/safety/ReportDialog';
import { FriendsDrawer } from '@/components/friends/FriendsDrawer';
import { ShareSheet } from '@/components/share/ShareSheet';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { useOwnViewDashboard } from '@/hooks/usePostViews';
import { ProfileSocialLinks } from '@/components/profile/ProfileSocialLinks';

// Component to show verification badge inline
function ProfileVerificationBadge({ userId }: { userId: string }) {
  const { data: verification } = useCreatorVerification(userId);
  
  if (!verification || verification.status !== 'approved') {
    return null;
  }
  
  return (
    <BadgeCheck className="w-5 h-5 text-primary" />
  );
}

interface ProfileHeaderProps {
  displayName: string;
  avatarUrl: string | null;
  city: string;
  isOwnProfile: boolean;
  isProfileAdmin: boolean;
  customization: ProfileCustomization | null;
  onSettingsClick: () => void;
  onCustomizeClick: () => void;
  onEditProfileClick: () => void;
  onMessageClick: () => void;
  onAvatarUpdate: (url: string) => void;
  userId: string;
  memberTier: "community" | "elite" | null;
  roleLabel?: string;
  postCount?: number;
  founding?: boolean;
  socialLinks?: Record<string, string | undefined> | null;
  /** Own wallet balance for the stat row. Null hides it (other profiles, or Stats turned off). */
  creditBalance?: number | null;
}

const statCell = "flex min-h-11 min-w-0 flex-1 basis-0 flex-col items-center justify-center px-1 py-1.5 text-center";
const statValue = "block font-body text-[17px] font-extrabold leading-tight text-foreground tabular-nums";
const statLabel = "mono-label max-w-full text-[8px] text-muted-foreground max-[359px]:tracking-[0.04em]";

export function ProfileHeader({
  displayName,
  avatarUrl,
  city,
  isOwnProfile,
  isProfileAdmin,
  customization,
  onSettingsClick,
  onCustomizeClick,
  onEditProfileClick,
  onMessageClick,
  onAvatarUpdate,
  userId,
  memberTier,
  roleLabel = "Creator",
  postCount = 0,
  founding = false,
  socialLinks,
  creditBalance = null,
}: ProfileHeaderProps) {
  const { user } = useAuth();
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const { isBlocked, blockUser, unblockUser } = useUserBlocks();
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const { favorites, isFavorite, toggleFavorite } = useFavorites();
  const { data: myXp, isSuccess: xpReady } = useMyXp();
  const burst = useXpCelebrate(myXp?.total ?? 0, "", xpReady);
  // Owner-only: the RPC reads the signed-in user's own views.
  const { data: views } = useOwnViewDashboard(isOwnProfile);

  const isUserFavorite = isFavorite(userId);
  const ownFriends = favorites?.length || 0;
  const { data: otherFriends = 0 } = useQuery({
    queryKey: ["profile-friend-count", userId],
    enabled: !!userId && !isOwnProfile,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("favorite_friends")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId);
      if (error) return 0;
      return count ?? 0;
    },
  });
  const { data: projectCount = 0 } = useQuery({
    queryKey: ["profile-project-count", userId],
    enabled: !!userId,
    queryFn: async () => {
      const { count, error } = await supabase
        .from("projects")
        .select("id", { count: "exact", head: true })
        .eq("creator_id", userId);
      if (error) return 0;
      return count ?? 0;
    },
  });
  const friendsCount = isOwnProfile ? ownFriends : otherFriends;

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingAvatar(true);
    try {
      const publicUrl = await uploadAvatar(userId, file);
      onAvatarUpdate(publicUrl);
      toast.success('Profile picture updated!');
    } catch (error) {
      console.error('Avatar upload error:', error);
      toast.error(errorMessage(error, 'Failed to upload profile picture'));
    } finally {
      setUploadingAvatar(false);
    }
  };

  const coverImage = customization?.background_type === 'image' && customization.background_value
    ? {
        backgroundImage: `url(${customization.background_value})`,
        backgroundSize: 'cover',
        backgroundPosition: 'center',
        filter: customization.background_blur ? `blur(${customization.background_blur}px)` : undefined,
        opacity: customization.background_opacity ?? 1,
      }
    : null;

  return (
    <div className="px-4 pt-3">
      <div className="flex min-h-11 items-center justify-between">
        <p className="kicker">Familcy // Lcove</p>
        <div className="flex items-center">
          <Button variant="ghost" size="icon" onClick={() => setShareOpen(true)} aria-label="Share profile">
            <Share2 className="h-5 w-5" />
          </Button>
          {isOwnProfile && (
            <Button variant="ghost" size="icon" onClick={onSettingsClick} aria-label="Settings">
              <Settings className="h-5 w-5" />
            </Button>
          )}
          {!isOwnProfile && user && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="icon" aria-label="More options" data-testid="profile-more">
                  <MoreHorizontal className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  className="min-h-11"
                  onSelect={() => {
                    if (isBlocked(userId)) unblockUser.mutate(userId);
                    else blockUser.mutate(userId);
                  }}
                >
                  <Ban className="h-4 w-4" />
                  {isBlocked(userId) ? "Unblock" : "Block"}
                </DropdownMenuItem>
                <DropdownMenuItem className="min-h-11" onSelect={() => setReportOpen(true)}>
                  <Flag className="h-4 w-4" /> Report
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      <div className="holo-card relative mt-2 overflow-hidden">
        <div className="relative h-24">
          {coverImage ? (
            <div className="absolute inset-0" style={coverImage} />
          ) : (
            <div className="absolute inset-0 bg-[linear-gradient(115deg,#7d0610_0%,#c4142d_46%,#79c3cf_100%)]" />
          )}
          <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,hsl(var(--card))_0%,transparent_58%)]" />
        </div>
        <div className="relative z-[1] -mt-9 px-4 pb-4">
        <div className="flex items-end gap-3">
          <div className="group relative shrink-0">
            <Avatar className="h-20 w-20 rounded-full border-[3px] border-transparent bg-[conic-gradient(from_140deg,#FF9FC8,#C4142D,#79C3CF,#FF9FC8)] p-[3px] shadow-[0_0_24px_rgba(255,159,200,0.45)] ring-0 ring-offset-0">
              <AvatarImage src={avatarUrl || undefined} />
              <AvatarFallback className="rounded-full bg-muted font-body text-xl font-bold text-foreground">
                {displayName.charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            {isOwnProfile && (
              <>
                <button
                  type="button"
                  onClick={() => avatarInputRef.current?.click()}
                  disabled={uploadingAvatar}
                  className="absolute inset-0 flex items-center justify-center rounded-full bg-background/70 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                  aria-label="Update profile photo"
                >
                  {uploadingAvatar ? <Loader2 className="h-5 w-5 animate-spin" /> : <Camera className="h-5 w-5" />}
                </button>
                <input ref={avatarInputRef} type="file" accept="image/*" onChange={handleAvatarUpload} className="hidden" />
              </>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="ether-title min-w-0 max-w-full whitespace-normal break-words text-[24px] leading-tight">{displayName}</h1>
              <ProfileVerificationBadge userId={userId} />
              {memberTier === "elite" && (
                <Badge className="gap-1 border-0 bg-gradient-to-r from-amber-400 to-orange-500 text-[10px] text-white">
                  <Crown className="h-3 w-3" /> Elite
                </Badge>
              )}
              {memberTier === "community" && (
                <Badge className="gap-1 border-primary/30 bg-primary/20 text-[10px] text-primary">
                  <Heart className="h-3 w-3" /> Community
                </Badge>
              )}
              {isProfileAdmin && (
                <Badge className="gap-1 border-primary/30 bg-primary/20 text-[10px] text-primary">
                  <Shield className="h-3 w-3" /> Admin
                </Badge>
              )}
              {founding && (
                <Badge className="gap-1 border-primary/30 bg-primary/20 text-[10px] text-primary">
                  Founding
                </Badge>
              )}
            </div>
            <p className="lore text-[15px] leading-snug text-foreground">{roleLabel}</p>
            <p className="mono-label mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
              <MapPin className="h-3 w-3" /> {city}
            </p>
          </div>
        </div>
        <ProfileSocialLinks links={socialLinks} compact className="mt-2" />

        {isOwnProfile && (
          <Link to="/quests" className="mt-3 block">
            <XpMeter total={myXp?.total ?? 0} burstToken={burst} caption={roleLabel} dense />
          </Link>
        )}

        <div className="file-panel mt-3 flex items-stretch divide-x divide-border/50 rounded-[12px] px-1" data-testid="profile-stat-row">
          <div className={statCell}>
            <span className={statValue}>{postCount}</span>
            <span className={statLabel}>Posts</span>
          </div>
          {isOwnProfile ? (
            <FriendsDrawer>
              <button type="button" className={statCell}>
                <span className={statValue}>{friendsCount}</span>
                <span className={statLabel}>Friends</span>
              </button>
            </FriendsDrawer>
          ) : (
            <div className={statCell}>
              <span className={statValue}>{friendsCount}</span>
              <span className={statLabel}>Friends</span>
            </div>
          )}
          <div className={statCell}>
            <span className={statValue}>{projectCount}</span>
            <span className={statLabel}>Projects</span>
          </div>
          {isOwnProfile && creditBalance !== null && (
            <Link to="/wallet" className={statCell} aria-label={`${creditBalance} LC in your wallet`} data-testid="profile-stat-credits">
              <span className={statValue}>{creditBalance}</span>
              <span className={statLabel}>LC</span>
            </Link>
          )}
          {isOwnProfile && (
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className={statCell} aria-label="Your views, last 30 days. Only you see this." data-testid="profile-own-views">
                  <span className={`${statValue} text-muted-foreground`}>{views?.views_30d ?? 0}</span>
                  <span className={statLabel}>Views</span>
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-56 p-3">
                <p className="mono-label text-[9px] text-muted-foreground">Views · last 30 days · only you</p>
                <div className="mt-2 flex justify-between font-body text-sm"><span>Photos</span><span className="font-extrabold tabular-nums">{views?.photo_views_30d ?? 0}</span></div>
                <div className="mt-1 flex justify-between font-body text-sm"><span>Videos</span><span className="font-extrabold tabular-nums">{views?.video_views_30d ?? 0}</span></div>
              </PopoverContent>
            </Popover>
          )}
        </div>

        <div className="relative z-[1] mt-3 flex gap-2">
          {isOwnProfile ? (
            <>
              <Button className="h-11 min-w-0 flex-1 px-1.5 text-[11px] tracking-[0.04em] min-[360px]:px-2 min-[360px]:text-[12px] min-[360px]:tracking-[0.14em]" onClick={onEditProfileClick}>Edit profile</Button>
              <Button variant="outline" className="h-11 min-w-0 flex-1 px-1.5 text-[11px] tracking-[0.04em] min-[360px]:px-2 min-[360px]:text-[12px] min-[360px]:tracking-[0.14em]" onClick={onCustomizeClick}>Customize</Button>
              <Button asChild variant="outline" size="icon" className="h-11 w-11 shrink-0">
                <Link to="/id" aria-label="Show my ID" title="Show my ID" data-testid="profile-show-id">
                  <CreditCard className="h-4 w-4" />
                </Link>
              </Button>
            </>
          ) : (
            <>
              <Button className="h-11 flex-1" onClick={onMessageClick}>
                <MessageCircle className="h-4 w-4" /> Message
              </Button>
              <Button
                variant={isUserFavorite ? "outline" : "secondary"}
                className="h-11"
                onClick={() => toggleFavorite(userId)}
              >
                {isUserFavorite ? <UserMinus className="h-4 w-4" /> : <UserPlus className="h-4 w-4" />}
                {isUserFavorite ? "Remove" : "Add friend"}
              </Button>
            </>
          )}
        </div>
        </div>
      </div>
      {!isOwnProfile && user && (
        <ReportDialog open={reportOpen} onOpenChange={setReportOpen} targetType="profile" targetId={userId} />
      )}
      <ShareSheet
        open={shareOpen}
        onOpenChange={setShareOpen}
        target={{
          kind: 'profile',
          profile: { user_id: userId, display_name: displayName, avatar_url: avatarUrl },
        }}
      />
    </div>
  );
}
