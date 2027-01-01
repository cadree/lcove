import { FeedVideo } from "@/components/media/FeedVideo";
import React from 'react';
import { useNavigate } from 'react-router-dom';
import { formatDistanceToNow } from 'date-fns';
import { MessageSquare, Heart, MessageCircle, Users, Calendar, Radio, Handshake, Send, X, Award, HandHeart, ListChecks, AtSign, ShieldCheck, Plane, Bell, type LucideIcon } from 'lucide-react';
import { LCIcon } from '@/components/brand/LCIcon';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import { Notification, NotificationType } from '@/hooks/useNotifications';
import { SquircleIcon, type IconFill } from '@/components/world/SquircleIcon';
import { respondCollabInvite } from '@/lib/collabInvite';
import { itemInviteNotice, joinLabel } from '@/lib/itemInvite';
import { respondItemInvite } from '@/lib/itemInviteApi';
import { useQueryClient } from '@tanstack/react-query';
import { notificationDisplay, type PostLikePreview } from '@/lib/likeNotice';
import { noticePath } from '@/lib/noticePath';
import { connectedPath } from '@/lib/connectMoment';

interface NotificationItemProps {
  notification: Notification;
  onRead: (id: string) => void;
  onDelete: (id: string) => void;
  onProjectInviteTap?: (notification: Notification) => void;
  onActivate?: (notification: Notification) => void;
  preview?: PostLikePreview | null;
}

const notificationMark: Record<NotificationType, { icon: LucideIcon; fill: IconFill }> = {
  message: { icon: MessageSquare, fill: 'violet' },
  like: { icon: Heart, fill: 'pink' },
  comment: { icon: MessageCircle, fill: 'bone' },
  project_invite: { icon: Users, fill: 'cyan' },
  project_client_invite: { icon: Users, fill: 'denim' },
  event_reminder: { icon: Calendar, fill: 'gold' },
  live_stream: { icon: Radio, fill: 'red' },
  collab_invite: { icon: Handshake, fill: 'denim' },
  match: { icon: LCIcon, fill: 'pink' },
  item_invite: { icon: Send, fill: 'cyan' },
  credit: { icon: Award, fill: 'gold' },
  vouch: { icon: HandHeart, fill: 'gold' },
  member_application: { icon: Users, fill: 'pink' },
  membership_accepted: { icon: LCIcon, fill: 'pink' },
  referral_accepted: { icon: HandHeart, fill: 'gold' },
  follow: { icon: Users, fill: 'pink' },
  mention: { icon: AtSign, fill: 'violet' },
  trip_task: { icon: ListChecks, fill: 'cyan' },
  trip_invite: { icon: Plane, fill: 'cyan' },
  trip_invite_accepted: { icon: Plane, fill: 'gold' },
  trip_join_request: { icon: Plane, fill: 'cyan' },
  trip_escrow: { icon: ShieldCheck, fill: 'gold' },
  role_request: { icon: ShieldCheck, fill: 'gold' },
  role_approved: { icon: ShieldCheck, fill: 'cyan' },
  role_rejected: { icon: ShieldCheck, fill: 'bone' },
  task_claim: { icon: ListChecks, fill: 'gold' },
  task_claim_reviewed: { icon: ListChecks, fill: 'cyan' },
  subchat_created: { icon: MessageSquare, fill: 'violet' },
  group_chat_invite_request: { icon: Users, fill: 'cyan' },
  group_chat_invite_approved: { icon: ShieldCheck, fill: 'gold' },
};

export const NotificationItem: React.FC<NotificationItemProps> = ({
  notification,
  onRead,
  onDelete,
  onProjectInviteTap,
  onActivate,
  preview,
}) => {
  const isUnread = !notification.read_at;
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const inviteId = typeof notification.data?.invite_id === "string" ? notification.data.invite_id : "";
  const answered = notification.data != null && Object.prototype.hasOwnProperty.call(notification.data, "accepted");
  const pendingInvite = notification.type === "collab_invite" && inviteId && !answered && notification.title === "Collab invite";
  const display = notificationDisplay(notification, preview);
  const itemInvite = itemInviteNotice(notification);
  const [answering, setAnswering] = React.useState(false);

  const answerItemInvite = async (accept: boolean) => {
    if (!itemInvite || answering) return;
    setAnswering(true);
    try {
      const result = await respondItemInvite(itemInvite.inviteId, accept);
      if (isUnread) onRead(notification.id);
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
      if (accept) navigate(result.path ?? itemInvite.path);
      else toast.success("Invite declined");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not answer that invite");
    } finally {
      setAnswering(false);
    }
  };

  const respond = async (accept: boolean) => {
    try {
      const result = await respondCollabInvite(inviteId, accept);
      if (isUnread) onRead(notification.id);
      await queryClient.invalidateQueries({ queryKey: ["notifications"] });
      if (accept && result?.conversation_id) {
        toast.success("Chat opened");
        navigate(`/messages?chat=${result.conversation_id}`);
      } else {
        toast.success(accept ? "Invite accepted" : "Invite declined");
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not answer that invite");
    }
  };

  const handleClick = () => {
    if (isUnread) {
      onRead(notification.id);
    }
    const path = itemInvite?.path || noticePath(notification);
    if (path) {
      navigate(path);
      return;
    }
    if (notification.type === 'project_invite' && onProjectInviteTap) {
      onProjectInviteTap(notification);
      return;
    }
    if (notification.type === 'match') {
      // Open the match intro (who they are, what you share, start a chat or a project).
      const other = notification.data?.user_id;
      if (typeof other === 'string' && /^[0-9a-f-]{36}$/i.test(other)) {
        navigate(connectedPath(other));
        return;
      }
      const chat = notification.data?.conversation_id;
      if (typeof chat === 'string' && /^[0-9a-f-]{36}$/i.test(chat)) {
        navigate(`/messages?chat=${chat}`);
        return;
      }
    }
    if (notification.type === 'trip_task') {
      // A trip task or supply someone finished: open the chat it belongs to.
      const chat = notification.data?.conversation_id;
      if (typeof chat === 'string' && /^[0-9a-f-]{36}$/i.test(chat)) {
        navigate(`/messages?chat=${chat}`);
        return;
      }
    }
    if (notification.type === 'event_reminder') {
      const path = notification.data?.path;
      if (typeof path === 'string' && path.startsWith('/event/')) {
        navigate(path);
        return;
      }
    }
    onActivate?.(notification);
  };

  return (
    <div
      onClick={handleClick}
      className={cn(
        "file-panel relative mb-2 flex cursor-pointer items-start gap-3 p-4 transition-colors group",
        isUnread ? "border-[hsl(var(--scan))]" : "",
      )}
    >
      {/* Unread indicator */}
      {isUnread && (
        <div className="absolute left-1 top-1/2 -translate-y-1/2 w-2 h-2 rounded-full bg-primary" />
      )}

      {/* Icon */}
      <SquircleIcon
        icon={notificationMark[notification.type]?.icon ?? MessageSquare}
        fill={notificationMark[notification.type]?.fill ?? 'bone'}
        size={40}
      />

      {/* Content */}
      <div className="flex-1 min-w-0">
        <p className={cn(
          "font-body text-sm",
          isUnread ? "font-bold text-foreground" : "text-muted-foreground"
        )}>
          {display.title}
        </p>
        {display.detail && (
          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">
            {display.detail}
          </p>
        )}
        <p className="mono-label mt-1 text-[9px] text-muted-foreground">
          {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true })}
        </p>
        {itemInvite?.answerable && (
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              disabled={answering}
              className="inline-flex h-11 items-center rounded-full bg-foreground px-4 font-body text-xs font-bold text-background disabled:opacity-60"
              onClick={(event) => {
                event.stopPropagation();
                void answerItemInvite(true);
              }}
            >
              {joinLabel(itemInvite.kind)}
            </button>
            <button
              type="button"
              disabled={answering}
              className="inline-flex h-11 items-center rounded-full border border-border px-4 font-body text-xs font-bold disabled:opacity-60"
              onClick={(event) => {
                event.stopPropagation();
                void answerItemInvite(false);
              }}
            >
              Not now
            </button>
          </div>
        )}
        {itemInvite && itemInvite.accepted !== null && notification.data?.answer !== true && (
          <p className="mono-label mt-1 text-[9px] text-muted-foreground">{itemInvite.accepted ? "Accepted" : "Declined"}</p>
        )}
        {pendingInvite && (
          <div className="mt-2 flex gap-2">
            <button
              type="button"
              className="inline-flex h-11 items-center rounded-full bg-foreground px-3 font-body text-xs font-bold text-background"
              onClick={(event) => {
                event.stopPropagation();
                void respond(true);
              }}
            >
              Accept
            </button>
            <button
              type="button"
              className="inline-flex h-11 items-center rounded-full border border-border px-3 font-body text-xs font-bold"
              onClick={(event) => {
                event.stopPropagation();
                void respond(false);
              }}
            >
              Decline
            </button>
          </div>
        )}
      </div>

      {display.thumbUrl && (
        display.thumbIsVideo ? (
          <FeedVideo loop={false}
            src={display.thumbUrl}
            preload="metadata"
            aria-hidden
            className="h-11 w-11 shrink-0 rounded-[2px] object-cover"
          />
        ) : (
          <img
            src={display.thumbUrl}
            alt=""
            className="h-11 w-11 shrink-0 rounded-[2px] object-cover"
          />
        )
      )}

      {/* Delete button */}
      <button
        onClick={(e) => {
          e.stopPropagation();
          onDelete(notification.id);
        }}
        className="opacity-0 group-hover:opacity-100 transition-opacity p-1 hover:bg-muted rounded"
      >
        <X className="h-4 w-4 text-muted-foreground" />
      </button>
    </div>
  );
};
