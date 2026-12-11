import { DiscoveryPreferences } from '@/components/discovery/DiscoveryPreferences';
import { MemberInviteCard } from "@/components/membership/MemberInviteCard";
import { useState, useEffect } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { motion } from "framer-motion";
import PageLayout from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { CityInput } from "@/components/city/CityInput";
import { resolveCity } from "@/lib/cities";
import { Separator } from "@/components/ui/separator";
import {
  User,
  Bell,
  Save,
  Loader2,
  Lock,
  LogOut,
  Trash2,
  FileText,
  Scale,
  Archive,
  Activity,
  BarChart3,
  Heart,
  MessageSquare,
  Eye,
  Users,
  Ban,
  Shield,
  Settings as SettingsIcon,
  ArrowRight,
  Phone,
  Globe,
  Instagram,
  Twitter,
  Youtube,
  Linkedin,
} from "lucide-react";
import { useProfile } from "@/hooks/useProfile";
import { useAuth } from "@/contexts/AuthContext";
import { useIsAdmin } from "@/hooks/useAdmin";
import { useNotificationPreferences } from "@/hooks/useNotifications";
import { usePushNotifications } from "@/hooks/usePushNotifications";
import { isIosApp } from "@/lib/platform";
import { IosPushInstallSteps } from "@/components/settings/IosPushInstallSteps";
import { useUserBlocks } from "@/hooks/useUserBlocks";
import { assertCleanText, OBJECTIONABLE_MESSAGE } from "@/lib/objectionableText";
import { MEMBER_OF_HINT, MEMBER_OF_LIMIT, memberOfError, normalizeMemberOf } from "@/lib/etherId";
import { displayNameError } from "@/lib/displayName";
import { applicantLinksError, applicantSocialUrl, storedApplicantLink } from "@/lib/applicantLinks";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import { supabase } from "@/integrations/supabase/client";
import { SquircleIcon } from "@/components/world/SquircleIcon";
import { useThemeMode } from "@/components/theme/ThemeProvider";
import type { ThemeChoice } from "@/lib/themeMode";
import { useQuery } from "@tanstack/react-query";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";

const appearanceChoices: { id: ThemeChoice; label: string }[] = [
  { id: "system", label: "System" },
  { id: "dark", label: "Dark" },
  { id: "light", label: "Light" },
];

const Settings = () => {
  const { choice, setChoice } = useThemeMode();
  const { user, updatePassword, signOut } = useAuth();
  const { isAdmin } = useIsAdmin();
  const navigate = useNavigate();
  const { profile, loading, updateProfile } = useProfile();
  const { hash } = useLocation();
  useEffect(() => {
    if (loading || hash !== "#profile") return;
    const go = () => document.getElementById("profile")?.scrollIntoView({ block: "start" });
    go();
    // Cards above (invite, appearance) can grow as they load; land again once settled.
    const timer = window.setTimeout(go, 600);
    return () => window.clearTimeout(timer);
  }, [loading, hash]);
  const { preferences, isLoading: prefsLoading, updatePreferences, updatePreferencesAsync } = useNotificationPreferences();
  const { isSupported: pushSupported, isSubscribed: pushSubscribed, permission: pushPermission, requestPermission, unsubscribe: unsubscribePush, status: pushStatus, error: pushError, isLoading: pushLoading } = usePushNotifications();
  const { blockedUsers, unblockUser, isLoading: blocksLoading } = useUserBlocks();

  const [displayName, setDisplayName] = useState("");
  const [memberOf, setMemberOf] = useState("");
  const [bio, setBio] = useState("");
  const [city, setCity] = useState("");
  const [phone, setPhone] = useState("");
  const [showOnlyToPassed, setShowOnlyToPassed] = useState(false);
  const [socialLinks, setSocialLinks] = useState({
    instagram: "",
    twitter: "",
    tiktok: "",
    youtube: "",
    linkedin: "",
    website: "",
  });
  const [saving, setSaving] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [deletingAccount, setDeletingAccount] = useState(false);
  
  // Password change state
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  // Fetch user activity stats
  const { data: activityStats } = useQuery({
    queryKey: ['user-activity-stats', user?.id],
    queryFn: async () => {
      if (!user) return null;

      const [likesResult, commentsResult, postsResult] = await Promise.all([
        supabase.from('post_likes').select('id', { count: 'exact' }).eq('user_id', user.id),
        supabase.from('post_comments').select('id', { count: 'exact' }).eq('user_id', user.id),
        supabase.from('posts').select('id', { count: 'exact' }).eq('user_id', user.id),
      ]);

      return {
        likesGiven: likesResult.count || 0,
        commentsGiven: commentsResult.count || 0,
        postsCreated: postsResult.count || 0,
      };
    },
    enabled: !!user,
  });

  // Fetch insights data
  const { data: insightsData } = useQuery({
    queryKey: ['user-insights', user?.id],
    queryFn: async () => {
      if (!user) return null;

      const [likesReceived, commentsReceived, followersResult] = await Promise.all([
        supabase.from('post_likes').select('posts!inner(user_id)', { count: 'exact' }).eq('posts.user_id', user.id),
        supabase.from('post_comments').select('posts!inner(user_id)', { count: 'exact' }).eq('posts.user_id', user.id),
        supabase.from('favorite_friends').select('id', { count: 'exact' }).eq('friend_user_id', user.id),
      ]);

      return {
        likesReceived: likesReceived.count || 0,
        commentsReceived: commentsReceived.count || 0,
        followers: followersResult.count || 0,
      };
    },
    enabled: !!user,
  });

  const handleDeleteAccount = async () => {
    setDeletingAccount(true);
    try {
      const { data, error } = await supabase.functions.invoke("delete-account", { body: {} });
      if (error) {
        let message = error.message || "Could not delete the account";
        const context = (error as { context?: Response }).context;
        if (context && typeof context.json === "function") {
          try {
            const body = await context.json();
            if (body?.error) message = body.error;
          } catch {
            // The function error text is already in message.
          }
        }
        toast.error(message);
        return;
      }
      if (data?.error) {
        toast.error(data.error);
        return;
      }
      await signOut();
      toast.success("Account deleted");
      navigate("/");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not delete the account");
    } finally {
      setDeletingAccount(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await signOut();
      toast.success("Logged out successfully");
      navigate("/");
    } catch (error) {
      toast.error("Failed to log out");
    } finally {
      setLoggingOut(false);
    }
  };

  // Initialize form with profile data
  useEffect(() => {
    if (profile) {
      setDisplayName(profile.display_name || "");
      setMemberOf(profile.member_of || "");
      setBio(profile.bio || "");
      setCity(profile.city || "");
      setPhone(profile.phone || "");
      setShowOnlyToPassed(profile.show_only_to_passed_exam);
      setSocialLinks({
        instagram: profile.social_links?.instagram || "",
        twitter: profile.social_links?.twitter || "",
        tiktok: profile.social_links?.tiktok || "",
        youtube: profile.social_links?.youtube || "",
        linkedin: profile.social_links?.linkedin || "",
        website: profile.social_links?.website || "",
      });
    }
  }, [profile]);

  const handleSaveProfile = async () => {
    setSaving(true);
    try {
      // Build social_links object, filtering out empty strings
      // Keep the original creator-review URL when editing public profile links.
      // It is stored as social_profile by the application intake form.
      const cleanedSocialLinks: Record<string, string> = profile?.social_links?.social_profile
        ? { social_profile: profile.social_links.social_profile }
        : {};
      Object.entries(socialLinks).forEach(([key, value]) => {
        if (value.trim()) {
          cleanedSocialLinks[key] = value.trim();
        }
      });

      assertCleanText(displayName);
      assertCleanText(bio);
      assertCleanText(memberOf);
      const nameError = displayNameError(displayName);
      if (nameError) {
        toast.error(nameError);
        return;
      }
      const memberError = memberOfError(memberOf);
      if (memberError) {
        toast.error(memberError);
        return;
      }
      for (const [key, value] of Object.entries(cleanedSocialLinks)) {
        if (value && applicantSocialUrl(key, value) === null) {
          toast.error(key === "website"
            ? "Enter a valid website or portfolio URL."
            : "Enter an Instagram handle or a public social URL, such as @yourname or instagram.com/yourname.");
          return;
        }
        cleanedSocialLinks[key] = storedApplicantLink(key, value);
      }
      if (profile?.access_status === "pending") {
        const reviewError = applicantLinksError(
          cleanedSocialLinks.social_profile || cleanedSocialLinks.instagram || cleanedSocialLinks.twitter || cleanedSocialLinks.tiktok || cleanedSocialLinks.youtube || cleanedSocialLinks.linkedin || "",
          cleanedSocialLinks.website || "",
        );
        if (reviewError) {
          toast.error(reviewError);
          return;
        }
      }
      const resolvedCity = resolveCity(city);
      const { error } = await updateProfile({
        display_name: displayName.trim(),
        member_of: normalizeMemberOf(memberOf),
        bio: bio || null,
        city: city || null,
        city_display: city ? resolvedCity.city_display : null,
        city_key: city ? resolvedCity.city_key : null,
        phone: phone || null,
        social_links: Object.keys(cleanedSocialLinks).length > 0 ? cleanedSocialLinks : null,
      });
      
      if (error) throw error;
      toast.success("Profile updated successfully!");
    } catch (error) {
      console.error("Error updating profile:", error);
      toast.error(error instanceof Error && error.message === OBJECTIONABLE_MESSAGE ? error.message : "Failed to update profile");
    } finally {
      setSaving(false);
    }
  };

  const handleExamVisibility = async (checked: boolean) => {
    if (!profile?.passed_exam) return;
    setShowOnlyToPassed(checked);
    const { error } = await updateProfile({ show_only_to_passed_exam: checked });
    if (error) {
      setShowOnlyToPassed(!checked);
      toast.error("Failed to update profile visibility");
      return;
    }
    toast.success("Profile visibility updated");
  };

  const handleNotificationToggle = (key: string, value: boolean) => {
    updatePreferences({ [key]: value });
    toast.success("Preferences updated");
  };

  const handleChangePassword = async () => {
    if (newPassword.length < 6) {
      toast.error("Password must be at least 6 characters");
      return;
    }
    if (newPassword !== confirmPassword) {
      toast.error("Passwords do not match");
      return;
    }
    
    setChangingPassword(true);
    try {
      const { error } = await updatePassword(newPassword);
      if (error) throw error;
      toast.success("Password updated successfully!");
      setNewPassword("");
      setConfirmPassword("");
    } catch (error: unknown) {
      console.error("Error updating password:", error);
      toast.error(errorMessage(error, "Failed to update password"));
    } finally {
      setChangingPassword(false);
    }
  };

  if (!user) {
    return (
      <PageLayout>
        <div className="min-h-screen flex flex-col items-center justify-center gap-4 px-6">
          <h2 className="font-display text-2xl text-foreground">Sign in to access settings</h2>
          <Button asChild>
            <Link to="/auth">Sign in</Link>
          </Button>
        </div>
      </PageLayout>
    );
  }

  if (loading || prefsLoading) {
    return (
      <PageLayout>
        <div className="min-h-screen flex items-center justify-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout>
      <div className="px-4 sm:px-6 py-6 pb-32 max-w-2xl mx-auto">
        {/* Header */}
        <PageHeader
          title="Settings"
          icon={<SettingsIcon className="w-5 h-5" />}
          tile="bone"
          className="mb-8"
        />

        <section className="file-panel mb-6 p-5" aria-labelledby="appearance-heading">
          <h2 id="appearance-heading" className="ether-title text-lg">Appearance</h2>
          <p className="mb-4 text-sm text-muted-foreground">Follows your system unless you choose dark or light.</p>
          <div className="grid grid-cols-3 gap-2">
            {appearanceChoices.map((option) => {
              const active = choice === option.id;
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setChoice(option.id)}
                  className={`mono-label min-h-11 rounded-[14px] border px-2 text-[11px] ${
                    active
                      ? "border-[hsl(var(--scan))] bg-card text-foreground"
                      : "border-border text-muted-foreground"
                  }`}
                  aria-pressed={active}
                >
                  {option.label}
                </button>
              );
            })}
          </div>
        </section>

        {profile?.onboarding_completed && profile.access_status === "active" && (
          <div className="mb-6"><MemberInviteCard mode="vouch" /></div>
        )}

        {/* Profile Section */}
        <motion.section
          id="profile"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.1 }}
          className="file-panel p-6 mb-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <SquircleIcon icon={User} fill="pink" size={40} />
            <div>
              <h2 className="ether-title text-lg text-foreground">Profile</h2>
              <p className="text-sm text-muted-foreground">Customize how others see you</p>
            </div>
          </div>

          <div className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="displayName">Display Name</Label>
              <Input
                id="displayName"
                placeholder="Your name or alias"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                className="bg-background/50"
                aria-invalid={displayName.trim() && displayNameError(displayName) ? true : undefined}
                aria-describedby={displayName.trim() && displayNameError(displayName) ? "settings-name-error" : undefined}
              />
              {displayName.trim() && displayNameError(displayName) && (
                <p id="settings-name-error" role="alert" className="text-sm text-destructive">{displayNameError(displayName)}</p>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="memberOf">Member of</Label>
              <Input
                id="memberOf"
                placeholder="LCOVE"
                value={memberOf}
                maxLength={MEMBER_OF_LIMIT}
                onChange={(e) => setMemberOf(e.target.value)}
                className="bg-background/50"
              />
              <p className="text-xs text-muted-foreground">{MEMBER_OF_HINT}</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="city">City</Label>
              <CityInput
                id="city"
                placeholder="Where are you based?"
                value={city}
                onChange={setCity}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="bio">Bio</Label>
              <Textarea
                id="bio"
                placeholder="Tell us about yourself and your creative journey..."
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="bg-background/50 min-h-[100px] resize-none text-left placeholder:text-left"
              />
            </div>

            {profile?.passed_exam && (
              <div className="flex items-center justify-between gap-4 py-2">
                <div>
                  <Label htmlFor="exam-visibility">Only show my profile to members who passed the exam</Label>
                  <p className="text-sm text-muted-foreground">Off by default.</p>
                </div>
                <Switch
                  id="exam-visibility"
                  checked={showOnlyToPassed}
                  onCheckedChange={handleExamVisibility}
                />
              </div>
            )}

            <Button 
              onClick={handleSaveProfile} 
              disabled={saving}
              className="w-full sm:w-auto"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 mr-2" />
                  Save Changes
                </>
              )}
            </Button>
          </div>
        </motion.section>

        {/* Contact Info Section */}
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.12 }}
          className="file-panel p-6 mb-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <SquircleIcon icon={Phone} fill="cyan" size={40} />
            <div>
              <h2 className="ether-title text-lg text-foreground">Contact Info</h2>
              <p className="text-sm text-muted-foreground">Add your phone and social media</p>
            </div>
          </div>

          <div className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="phone" className="flex items-center gap-2">
                <Phone className="w-4 h-4" /> Phone Number
              </Label>
              <Input
                id="phone"
                type="tel"
                placeholder="+1 (555) 123-4567"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="bg-background/50"
              />
              <p className="text-xs text-muted-foreground">Optional contact number</p>
            </div>

            <Separator className="bg-border/50" />

            <div className="space-y-4">
              <Label className="text-foreground font-medium">Social Media Links</Label>
              
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="instagram" className="flex items-center gap-2 text-sm">
                    <Instagram className="w-4 h-4" /> Instagram
                  </Label>
                  <Input
                    id="instagram"
                    placeholder="@username or URL"
                    value={socialLinks.instagram}
                    onChange={(e) => setSocialLinks({ ...socialLinks, instagram: e.target.value })}
                    className="bg-background/50"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="twitter" className="flex items-center gap-2 text-sm">
                    <Twitter className="w-4 h-4" /> Twitter / X
                  </Label>
                  <Input
                    id="twitter"
                    placeholder="@username or URL"
                    value={socialLinks.twitter}
                    onChange={(e) => setSocialLinks({ ...socialLinks, twitter: e.target.value })}
                    className="bg-background/50"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="tiktok" className="flex items-center gap-2 text-sm">
                    <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z"/>
                    </svg>
                    TikTok
                  </Label>
                  <Input
                    id="tiktok"
                    placeholder="@username or URL"
                    value={socialLinks.tiktok}
                    onChange={(e) => setSocialLinks({ ...socialLinks, tiktok: e.target.value })}
                    className="bg-background/50"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="youtube" className="flex items-center gap-2 text-sm">
                    <Youtube className="w-4 h-4" /> YouTube
                  </Label>
                  <Input
                    id="youtube"
                    placeholder="Channel URL"
                    value={socialLinks.youtube}
                    onChange={(e) => setSocialLinks({ ...socialLinks, youtube: e.target.value })}
                    className="bg-background/50"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="linkedin" className="flex items-center gap-2 text-sm">
                    <Linkedin className="w-4 h-4" /> LinkedIn
                  </Label>
                  <Input
                    id="linkedin"
                    placeholder="Profile URL"
                    value={socialLinks.linkedin}
                    onChange={(e) => setSocialLinks({ ...socialLinks, linkedin: e.target.value })}
                    className="bg-background/50"
                  />
                </div>

                <div className="space-y-2">
                  <Label htmlFor="website" className="flex items-center gap-2 text-sm">
                    <Globe className="w-4 h-4" /> Website
                  </Label>
                  <Input
                    id="website"
                    placeholder="https://yoursite.com"
                    value={socialLinks.website}
                    onChange={(e) => setSocialLinks({ ...socialLinks, website: e.target.value })}
                    className="bg-background/50"
                  />
                </div>
              </div>
            </div>

            <Button 
              onClick={handleSaveProfile} 
              disabled={saving}
              className="w-full sm:w-auto"
            >
              {saving ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4 mr-2" />
                  Save Contact Info
                </>
              )}
            </Button>
          </div>
        </motion.section>

        {/* Security Section */}
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.15 }}
          className="file-panel p-6 mb-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <SquircleIcon icon={Lock} fill="ink" size={40} />
            <div>
              <h2 className="ether-title text-lg text-foreground">Security</h2>
              <p className="text-sm text-muted-foreground">Update your password</p>
            </div>
          </div>

          <div className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="newPassword">New Password</Label>
              <Input
                id="newPassword"
                type="password"
                placeholder="Enter new password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="bg-background/50"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="confirmPassword">Confirm Password</Label>
              <Input
                id="confirmPassword"
                type="password"
                placeholder="Confirm new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="bg-background/50"
              />
            </div>

            <Button 
              onClick={handleChangePassword} 
              disabled={changingPassword || !newPassword || !confirmPassword}
              className="w-full sm:w-auto"
            >
              {changingPassword ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Updating...
                </>
              ) : (
                <>
                  <Lock className="w-4 h-4 mr-2" />
                  Update Password
                </>
              )}
            </Button>
          </div>
        </motion.section>

        {/* Notification Preferences */}
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
          className="file-panel p-6 mb-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <SquircleIcon icon={Bell} fill="rose" size={40} />
            <div>
              <h2 className="ether-title text-lg text-foreground">Notifications</h2>
              <p className="text-sm text-muted-foreground">Choose what updates you receive</p>
            </div>
          </div>

          <div className="space-y-4">
            <div className="flex items-center justify-between py-2">
              <div>
                <Label className="text-foreground">Messages</Label>
                <p className="text-sm text-muted-foreground">New direct messages</p>
              </div>
              <Switch
                checked={preferences?.messages_enabled ?? true}
                onCheckedChange={(checked) => handleNotificationToggle('messages_enabled', checked)}
              />
            </div>

            <Separator className="bg-border/50" />

            <div className="flex items-center justify-between py-2">
              <div>
                <Label className="text-foreground">Comments</Label>
                <p className="text-sm text-muted-foreground">Comments on your posts</p>
              </div>
              <Switch
                checked={preferences?.comments_enabled ?? true}
                onCheckedChange={(checked) => handleNotificationToggle('comments_enabled', checked)}
              />
            </div>

            <Separator className="bg-border/50" />

            <div className="flex items-center justify-between py-2">
              <div>
                <Label className="text-foreground">Likes</Label>
                <p className="text-sm text-muted-foreground">Likes on your posts</p>
              </div>
              <Switch
                checked={preferences?.likes_enabled ?? true}
                onCheckedChange={(checked) => handleNotificationToggle('likes_enabled', checked)}
              />
            </div>

            <Separator className="bg-border/50" />

            <div className="flex items-center justify-between py-2">
              <div>
                <Label className="text-foreground">Follows</Label>
                <p className="text-sm text-muted-foreground">When someone adds you to favorites</p>
              </div>
              <Switch
                checked={preferences?.follows_enabled ?? true}
                onCheckedChange={(checked) => handleNotificationToggle('follows_enabled', checked)}
              />
            </div>

            <Separator className="bg-border/50" />

            <div className="flex items-center justify-between py-2">
              <div>
                <Label className="text-foreground">Project Invites</Label>
                <p className="text-sm text-muted-foreground">Collaboration requests</p>
              </div>
              <Switch
                checked={preferences?.project_invites_enabled ?? true}
                onCheckedChange={(checked) => handleNotificationToggle('project_invites_enabled', checked)}
              />
            </div>

            <Separator className="bg-border/50" />

            <div className="flex items-center justify-between py-2">
              <div>
                <Label className="text-foreground">New Projects</Label>
                <p className="text-sm text-muted-foreground">When a new project idea is posted. Turn this off to stop those alerts.</p>
              </div>
              <Switch
                checked={preferences?.new_projects_enabled ?? true}
                onCheckedChange={(checked) => handleNotificationToggle('new_projects_enabled', checked)}
              />
            </div>

            <Separator className="bg-border/50" />

            <div className="flex items-center justify-between py-2">
              <div>
                <Label className="text-foreground">New Gigs</Label>
                <p className="text-sm text-muted-foreground">When a new gig is posted. Turn this off to stop those alerts.</p>
              </div>
              <Switch
                checked={preferences?.new_gigs_enabled ?? true}
                onCheckedChange={(checked) => handleNotificationToggle('new_gigs_enabled', checked)}
              />
            </div>

            <Separator className="bg-border/50" />

            <div className="flex items-center justify-between py-2">
              <div>
                <Label className="text-foreground">Event Reminders</Label>
                <p className="text-sm text-muted-foreground">Upcoming event notifications</p>
              </div>
              <Switch
                checked={preferences?.event_reminders_enabled ?? true}
                onCheckedChange={(checked) => handleNotificationToggle('event_reminders_enabled', checked)}
              />
            </div>

            <Separator className="bg-border/50" />

            <div className="flex items-center justify-between py-2">
              <div>
                <Label className="text-foreground">Live Streams</Label>
                <p className="text-sm text-muted-foreground">When creators you follow go live</p>
              </div>
              <Switch
                checked={preferences?.live_streams_enabled ?? true}
                onCheckedChange={(checked) => handleNotificationToggle('live_streams_enabled', checked)}
              />
            </div>

            <Separator className="bg-border/50" />

            <div className="flex items-center justify-between py-2">
              <div>
                <Label className="text-foreground">Admin & System</Label>
                <p className="text-sm text-muted-foreground">Important platform updates</p>
              </div>
              <Switch
                checked={preferences?.admin_enabled ?? true}
                onCheckedChange={(checked) => handleNotificationToggle('admin_enabled', checked)}
              />
            </div>

            <Separator className="bg-border/50 my-4" />
            <p className="text-sm font-medium text-muted-foreground mb-4">Delivery Methods</p>

            {isAdmin && (
              <div className="flex items-center justify-between gap-4 py-3">
                <div>
                  <Label className="text-foreground">New member applications</Label>
                  <p className="text-sm text-muted-foreground">
                    Push alerts when a new creator requests membership review. Off by default.
                    Turning this off does not affect the central review email.
                  </p>
                  {!preferences?.push_enabled && (
                    <p className="text-xs text-muted-foreground">Enable Push Notifications below to receive these alerts.</p>
                  )}
                </div>
                <Switch
                  aria-label="New member application push notifications"
                  checked={preferences?.new_member_applications_push_enabled ?? false}
                  onCheckedChange={async (checked) => {
                    try {
                      await updatePreferencesAsync({ new_member_applications_push_enabled: checked });
                      toast.success(checked ? "Application push alerts enabled" : "Application push alerts disabled");
                    } catch {
                      toast.error("Could not update application push alerts");
                    }
                  }}
                  disabled={prefsLoading || !preferences}
                />
              </div>
            )}
            <div className="flex items-center justify-between py-2">
              <div>
                <Label className="text-foreground">Email Notifications</Label>
                <p className="text-sm text-muted-foreground">Receive notifications via email</p>
              </div>
              <Switch
                checked={preferences?.email_enabled ?? true}
                onCheckedChange={(checked) => handleNotificationToggle('email_enabled', checked)}
              />
            </div>

            <Separator className="bg-border/50" />

            <div className="flex items-center justify-between py-2">
              <div className="flex-1">
                <Label className="text-foreground">Push Notifications</Label>
                {pushStatus === 'needs_home_screen' ? (
                  <IosPushInstallSteps />
                ) : pushStatus === 'permission_denied' && isIosApp() ? (
                  <p className="text-sm text-muted-foreground" data-ios-push-off>
                    Notifications are off: turn on in iPhone Settings
                  </p>
                ) : (
                  <p className="text-sm text-muted-foreground">
                    {pushStatus === 'checking'
                      ? "Checking status..."
                      : pushStatus === 'not_supported'
                        ? "Not supported in this browser"
                        : pushStatus === 'permission_denied'
                          ? "Blocked in browser settings"
                          : pushStatus === 'subscribed'
                            ? "Enabled - receiving notifications"
                            : pushStatus === 'error'
                              ? pushError || "Configuration error"
                              : "Turn on push notifications"}
                  </p>
                )}
                {pushError && pushStatus !== 'permission_denied' && pushStatus !== 'error' && pushStatus !== 'needs_home_screen' && pushStatus !== 'not_supported' && (
                  <p className="text-xs text-destructive mt-1">{pushError}</p>
                )}
              </div>
              <Switch
                checked={pushSubscribed}
                onCheckedChange={async (checked) => {
                  if (checked) {
                    const granted = await requestPermission();
                    if (granted) {
                      handleNotificationToggle('push_enabled', true);
                    }
                  } else {
                    const success = await unsubscribePush();
                    if (success) {
                      handleNotificationToggle('push_enabled', false);
                    }
                  }
                }}
                disabled={!pushSupported || pushStatus === 'not_supported' || pushStatus === 'needs_home_screen' || pushLoading || pushStatus === 'checking' || (pushStatus === 'permission_denied' && isIosApp())}
              />
            </div>

          </div>
        </motion.section>

        {/* Your Activity Section */}
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.25 }}
          className="file-panel p-6 mb-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <SquircleIcon icon={Activity} fill="gold" size={40} />
            <div>
              <h2 className="ether-title text-lg text-foreground">Your Activity</h2>
              <p className="text-sm text-muted-foreground">See what you've been up to</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="bg-background/50 rounded-xl p-4 text-center">
              <SquircleIcon icon={Heart} fill="pink" size={40} className="mx-auto mb-2" />
              <p className="text-2xl font-bold text-foreground">{activityStats?.likesGiven || 0}</p>
              <p className="text-xs text-muted-foreground">Likes Given</p>
            </div>
            <div className="bg-background/50 rounded-xl p-4 text-center">
              <SquircleIcon icon={MessageSquare} fill="violet" size={40} className="mx-auto mb-2" />
              <p className="text-2xl font-bold text-foreground">{activityStats?.commentsGiven || 0}</p>
              <p className="text-xs text-muted-foreground">Comments</p>
            </div>
            <div className="bg-background/50 rounded-xl p-4 text-center">
              <SquircleIcon icon={Archive} fill="green" size={40} className="mx-auto mb-2" />
              <p className="text-2xl font-bold text-foreground">{activityStats?.postsCreated || 0}</p>
              <p className="text-xs text-muted-foreground">Posts</p>
            </div>
          </div>
        </motion.section>

        {/* Insights Section */}
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.3 }}
          className="file-panel p-6 mb-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <SquircleIcon icon={BarChart3} fill="cyan" size={40} />
            <div>
              <h2 className="ether-title text-lg text-foreground">Insights</h2>
              <p className="text-sm text-muted-foreground">Your profile engagement</p>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div className="bg-background/50 rounded-xl p-4 text-center">
              <SquircleIcon icon={Heart} fill="pink" size={40} className="mx-auto mb-2" />
              <p className="text-2xl font-bold text-foreground">{insightsData?.likesReceived || 0}</p>
              <p className="text-xs text-muted-foreground">Likes Received</p>
            </div>
            <div className="bg-background/50 rounded-xl p-4 text-center">
              <SquircleIcon icon={MessageSquare} fill="violet" size={40} className="mx-auto mb-2" />
              <p className="text-2xl font-bold text-foreground">{insightsData?.commentsReceived || 0}</p>
              <p className="text-xs text-muted-foreground">Comments</p>
            </div>
            <div className="bg-background/50 rounded-xl p-4 text-center">
              <SquircleIcon icon={Users} fill="denim" size={40} className="mx-auto mb-2" />
              <p className="text-2xl font-bold text-foreground">{insightsData?.followers || 0}</p>
              <p className="text-xs text-muted-foreground">Saved as favorite</p>
            </div>
          </div>
        </motion.section>

        <section className="file-panel mb-6 space-y-4 p-5" aria-labelledby="discovery-settings-title"><h2 id="discovery-settings-title" className="ether-title text-xl">Discovery, live city & DMs</h2><DiscoveryPreferences /></section>

        {/* Blocked Users Section */}
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.35 }}
          className="file-panel p-6 mb-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-destructive/10 flex items-center justify-center">
              <Ban className="w-5 h-5 text-destructive" />
            </div>
            <div>
              <h2 className="ether-title text-lg text-foreground">Blocked Users</h2>
              <p className="text-sm text-muted-foreground">Manage blocked accounts</p>
            </div>
          </div>

          {blocksLoading ? (
            <div className="flex justify-center py-4">
              <Loader2 className="w-5 h-5 animate-spin text-muted-foreground" />
            </div>
          ) : blockedUsers.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">No blocked users</p>
          ) : (
            <div className="space-y-3">
              {blockedUsers.map((blocked) => (
                <div key={blocked.user_id} className="flex items-center justify-between bg-background/50 rounded-xl p-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center overflow-hidden">
                      {blocked.avatar_url ? (
                        <img src={blocked.avatar_url} alt="" className="w-full h-full object-cover" />
                      ) : (
                        <User className="w-5 h-5 text-muted-foreground" />
                      )}
                    </div>
                    <span className="font-medium text-foreground">{blocked.display_name || 'Unknown User'}</span>
                  </div>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => unblockUser.mutate(blocked.user_id)}
                    disabled={unblockUser.isPending}
                  >
                    Unblock
                  </Button>
                </div>
              ))}
            </div>
          )}
        </motion.section>

        {/* Booking Page Section */}
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.36 }}
          className="file-panel p-6 mb-6"
        >
          <Link to="/settings/booking" className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <SquircleIcon icon={SettingsIcon} fill="bone" size={40} />
              <div>
                <h2 className="ether-title text-lg text-foreground">Booking Pages</h2>
                <p className="text-sm text-muted-foreground">Let others book time with you</p>
              </div>
            </div>
            <ArrowRight className="w-5 h-5 text-muted-foreground" />
          </Link>
        </motion.section>

        {/* Admin Section - Only visible to admins */}
        {isAdmin && (
          <motion.section
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 0.35 }}
            className="file-panel p-6 mb-6"
          >
            <Link to="/admin" className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <SquircleIcon icon={Shield} fill="denim" size={40} />
                <div>
                  <h2 className="ether-title text-lg text-foreground">Admin Dashboard</h2>
                  <p className="text-sm text-muted-foreground">Manage users, credits, and announcements</p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-muted-foreground" />
            </Link>
          </motion.section>
        )}

        {/* Legal Section */}
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.38 }}
          className="file-panel p-6 mb-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <SquircleIcon icon={Scale} fill="bone" size={40} />
            <div>
              <h2 className="ether-title text-lg text-foreground">Legal</h2>
              <p className="text-sm text-muted-foreground">Privacy policy and terms of service</p>
            </div>
          </div>

          <div className="space-y-3">
            <Link 
              to="/privacy" 
              className="flex items-center justify-between p-4 rounded-xl bg-background/50 hover:bg-background/80 transition-colors"
            >
              <div className="flex items-center gap-3">
                <FileText className="w-5 h-5 text-muted-foreground" />
                <div>
                  <p className="font-medium text-foreground">Privacy Policy</p>
                  <p className="text-sm text-muted-foreground">How we handle your data</p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-muted-foreground" />
            </Link>

            <Link 
              to="/terms" 
              className="flex items-center justify-between p-4 rounded-xl bg-background/50 hover:bg-background/80 transition-colors"
            >
              <div className="flex items-center gap-3">
                <Scale className="w-5 h-5 text-muted-foreground" />
                <div>
                  <p className="font-medium text-foreground">Terms of Service</p>
                  <p className="text-sm text-muted-foreground">Rules and guidelines</p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-muted-foreground" />
            </Link>

            <Link 
              to="/guidelines" 
              className="flex items-center justify-between p-4 rounded-xl bg-background/50 hover:bg-background/80 transition-colors"
            >
              <div className="flex items-center gap-3">
                <Scale className="w-5 h-5 text-muted-foreground" />
                <div>
                  <p className="font-medium text-foreground">Community Guidelines</p>
                  <p className="text-sm text-muted-foreground">Reporting, blocking, and AI</p>
                </div>
              </div>
              <ArrowRight className="w-5 h-5 text-muted-foreground" />
            </Link>
          </div>
        </motion.section>

        {/* Log Out Section */}
        <motion.section
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.42 }}
          className="file-panel p-6"
        >
          <div className="flex items-center gap-3 mb-6">
            <div className="w-10 h-10 rounded-xl bg-destructive/10 flex items-center justify-center">
              <LogOut className="w-5 h-5 text-destructive" />
            </div>
            <div>
              <h2 className="ether-title text-lg text-foreground">Account</h2>
              <p className="text-sm text-muted-foreground">Sign out or delete your account</p>
            </div>
          </div>

          <Button 
            variant="destructive" 
            onClick={handleLogout}
            disabled={loggingOut}
            className="w-full"
          >
            {loggingOut ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Logging out...
              </>
            ) : (
              <>
                <LogOut className="w-4 h-4 mr-2" />
                Log Out
              </>
            )}
          </Button>

          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button variant="outline" className="w-full mt-3" disabled={deletingAccount}>
                <Trash2 className="w-4 h-4 mr-2" />
                Delete my account
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Delete my account</AlertDialogTitle>
                <AlertDialogDescription>
                  This deletes your login, cancels Stripe subscriptions, and removes or anonymizes your profile, posts, comments, and messages.
                  If a payout or other payment is still pending, deletion is refused until that money is settled.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={deletingAccount}>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={(event) => {
                    event.preventDefault();
                    handleDeleteAccount();
                  }}
                  disabled={deletingAccount}
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                >
                  {deletingAccount ? "Deleting..." : "Delete my account"}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </motion.section>
      </div>
    </PageLayout>
  );
};

export default Settings;
