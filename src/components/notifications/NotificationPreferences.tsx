import React from 'react';
import { MessageSquare, Heart, MessageCircle, Users, Calendar, Radio, Bell, Mail, FolderKanban, CalendarPlus, CheckCircle, Briefcase, AtSign, ShieldCheck, Plane } from 'lucide-react';
import { IosPushInstallSteps } from '@/components/settings/IosPushInstallSteps';
import { useNotificationPreferences } from '@/hooks/useNotifications';
import { usePushNotifications } from '@/hooks/usePushNotifications';
import { isIosApp } from '@/lib/platform';
import { useIsAdmin } from '@/hooks/useAdmin';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Separator } from '@/components/ui/separator';
import { iconFills } from '@/components/world/SquircleIcon';

interface PreferenceItemProps {
  icon: React.ReactNode;
  label: string;
  description: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
}

const PreferenceItem: React.FC<PreferenceItemProps> = ({
  icon,
  label,
  description,
  checked,
  onCheckedChange,
  disabled = false,
}) => (
  <div className="flex items-center justify-between py-3">
    <div className="flex items-center gap-3">
      <div
        className="squircle-icon shrink-0 text-[#0A0A0A] [&_svg]:!h-4 [&_svg]:!w-4 [&_svg]:!text-current"
        style={{ width: 36, height: 36, backgroundImage: iconFills.bone }}
      >
        {icon}
      </div>
      <div>
        <Label className="text-sm font-medium">{label}</Label>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
    </div>
    <Switch checked={checked} onCheckedChange={onCheckedChange} disabled={disabled} />
  </div>
);

export const NotificationPreferences: React.FC = () => {
  const { preferences, isLoading, updatePreferences } = useNotificationPreferences();
  const { isAdmin } = useIsAdmin();
  const { isSupported, permission, requestPermission, status } = usePushNotifications();

  const handlePushToggle = async (checked: boolean) => {
    if (checked && permission !== 'granted') {
      const granted = await requestPermission();
      if (granted) {
        updatePreferences({ push_enabled: true });
      }
    } else {
      updatePreferences({ push_enabled: checked });
    }
  };

  if (isLoading || !preferences) {
    return (
      <div className="p-4 space-y-4">
        {[...Array(6)].map((_, i) => (
          <div key={i} className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Skeleton className="h-9 w-9 rounded-full" />
              <div className="space-y-1">
                <Skeleton className="h-4 w-24" />
                <Skeleton className="h-3 w-32" />
              </div>
            </div>
            <Skeleton className="h-6 w-10 rounded-full" />
          </div>
        ))}
      </div>
    );
  }

  const needsHomeScreen = status === 'needs_home_screen';
  const iosPushOff = status === 'permission_denied' && isIosApp();
  const pushDescription = needsHomeScreen
    ? 'Add Ether to your Home Screen, then turn push on'
    : iosPushOff
    ? 'Notifications are off: turn on in iPhone Settings'
    : !isSupported
    ? 'Not supported in this browser'
    : permission === 'denied'
    ? 'Permission denied - enable in browser settings'
    : 'Receive notifications on your device';

  return (
    <div className="p-4 pb-24 sm:pb-8">
      <h3 className="text-lg font-semibold mb-1 pr-12">Notification Preferences</h3>
      <p className="text-sm text-muted-foreground mb-4">
        Choose what you want to be notified about
      </p>

      <div className="space-y-1">
        <PreferenceItem
          icon={<MessageSquare className="h-4 w-4" />}
          label="Messages"
          description="New direct messages, group chats and sub-chats"
          checked={preferences.messages_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ messages_enabled: checked })}
        />

        <PreferenceItem
          icon={<AtSign className="h-4 w-4" />}
          label="Mentions"
          description="When someone @mentions you in a chat"
          checked={preferences.mentions_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ mentions_enabled: checked })}
        />

        <PreferenceItem
          icon={<ShieldCheck className="h-4 w-4" />}
          label="Group Roles & Tasks"
          description="Role requests, approvals and task claims"
          checked={preferences.group_roles_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ group_roles_enabled: checked })}
        />

        <PreferenceItem
          icon={<Plane className="h-4 w-4" />}
          label="Travel & Escrow"
          description="Trip invites, pledges, payment alerts, receipts and refunds"
          checked={preferences.travel_escrow_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ travel_escrow_enabled: checked })}
        />

        <PreferenceItem
          icon={<Heart className="h-4 w-4 text-pink-500" />}
          label="Likes"
          description="When someone likes your posts"
          checked={preferences.likes_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ likes_enabled: checked })}
        />

        <PreferenceItem
          icon={<Users className="h-4 w-4" />}
          label="Follows"
          description="When someone adds you to favorites"
          checked={preferences.follows_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ follows_enabled: checked })}
        />

        <PreferenceItem
          icon={<MessageCircle className="h-4 w-4" />}
          label="Comments"
          description="New comments on your posts"
          checked={preferences.comments_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ comments_enabled: checked })}
        />

        <PreferenceItem
          icon={<Users className="h-4 w-4 text-blue-500" />}
          label="Project Invites"
          description="Invitations to collaborate on projects"
          checked={preferences.project_invites_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ project_invites_enabled: checked })}
        />

        <PreferenceItem
          icon={<Calendar className="h-4 w-4 text-amber-500" />}
          label="Event Reminders"
          description="Upcoming events you're attending"
          checked={preferences.event_reminders_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ event_reminders_enabled: checked })}
        />

        <PreferenceItem
          icon={<Radio className="h-4 w-4 text-red-500" />}
          label="Live Streams"
          description="When someone you follow goes live"
          checked={preferences.live_streams_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ live_streams_enabled: checked })}
        />

        <PreferenceItem
          icon={<CheckCircle className="h-4 w-4 text-green-500" />}
          label="Application Updates"
          description="When your project applications are accepted"
          checked={preferences.application_updates_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ application_updates_enabled: checked })}
        />
      </div>

      <Separator className="my-6" />

      <h4 className="text-sm font-semibold mb-3">Community Updates</h4>
      <p className="text-xs text-muted-foreground mb-3">
        Get notified when new content is posted
      </p>
      <div className="space-y-1 pb-4">
        <PreferenceItem
          icon={<FolderKanban className="h-4 w-4 text-primary" />}
          label="New Projects"
          description="When a new project idea is posted. Turn this off to stop those alerts."
          checked={preferences.new_projects_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ new_projects_enabled: checked })}
        />

        <PreferenceItem
          icon={<Briefcase className="h-4 w-4 text-primary" />}
          label="New Gigs"
          description="When a new gig is posted. Turn this off to stop those alerts."
          checked={preferences.new_gigs_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ new_gigs_enabled: checked })}
        />

        <PreferenceItem
          icon={<CalendarPlus className="h-4 w-4 text-amber-500" />}
          label="New Events"
          description="When new community events are posted"
          checked={preferences.new_events_enabled ?? false}
          onCheckedChange={(checked) => updatePreferences({ new_events_enabled: checked })}
        />
      </div>

      {isAdmin && (
        <>
          <Separator className="my-6" />
          <h4 className="text-sm font-semibold mb-3">Admin Review Alerts</h4>
          <PreferenceItem
            icon={<Bell className="h-4 w-4" />}
            label="New member applications"
            description="Push alerts for new creator applications. Off by default; the review Gmail remains enabled."
            checked={preferences.new_member_applications_push_enabled ?? false}
            onCheckedChange={(checked) => updatePreferences({ new_member_applications_push_enabled: checked })}
          />
        </>
      )}

      <Separator className="my-6" />

      <h4 className="text-sm font-semibold mb-3">Delivery Methods</h4>
      <div className="space-y-1 pb-4">
        <PreferenceItem
          icon={<Bell className="h-4 w-4" />}
          label="Push Notifications"
          description={pushDescription}
          checked={(preferences.push_enabled ?? false) && (isIosApp() ? status === 'subscribed' : permission === 'granted')}
          onCheckedChange={handlePushToggle}
          disabled={!isSupported || permission === 'denied' || needsHomeScreen || iosPushOff}
        />
        {needsHomeScreen && <IosPushInstallSteps />}

        <PreferenceItem
          icon={<Mail className="h-4 w-4" />}
          label="Email Fallback"
          description="Email when push is off or unavailable (batched every 15 min)"
          checked={preferences.email_enabled ?? true}
          onCheckedChange={(checked) => updatePreferences({ email_enabled: checked })}
        />

      </div>
    </div>
  );
};
