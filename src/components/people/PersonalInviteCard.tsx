import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { Clipboard } from "@capacitor/clipboard";
import { Share } from "@capacitor/share";
import { Check, Copy, MessageSquare, Share2, User } from "lucide-react";
import { LCIcon } from "@/components/brand/LCIcon";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/hooks/useProfile";
import { callRpc } from "@/lib/rpc";
import { memberInviteUrl } from "@/lib/memberReferrals";
import { buildPersonalInviteMessage, buildSmsHref } from "@/lib/contactMatch";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";

interface PersonalInviteCardProps {
  mode: "vouch" | "referral";
  className?: string;
}

/**
 * Fun, personal invite pass carrying the member's name, creative role, and
 * existing referral link. Reuses get_my_member_referral_code (no parallel links).
 */
export function PersonalInviteCard({ mode, className }: PersonalInviteCardProps) {
  const { user } = useAuth();
  const { profile } = useProfile();
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(true);
  const [primaryRole, setPrimaryRole] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!user?.id) return;
    let cancelled = false;
    setLoading(true);
    callRpc<string>("get_my_member_referral_code")
      .then((value) => {
        if (!cancelled) setCode(value);
      })
      .catch(() => {
        if (!cancelled) setCode("");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    // Fetch first passion for the personal role line (best-effort)
    supabase
      .from("user_passions")
      .select("custom_name, passions(name)")
      .eq("user_id", user.id)
      .limit(1)
      .then(({ data }) => {
        if (cancelled || !data || data.length === 0) return;
        const row = data[0] as { custom_name?: string | null; passions?: { name?: string | null } | null };
        const label = row.custom_name?.trim() || row.passions?.name?.trim() || null;
        if (label) setPrimaryRole(label);
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id]);

  const link = memberInviteUrl(code);
  const inviterName = profile?.display_name?.trim() || "An ETHER creative";
  const roleLabel = primaryRole || profile?.member_of?.trim() || "Creative";
  const cityLabel = profile?.city_display?.trim() || profile?.city?.trim() || "";
  const message = link
    ? buildPersonalInviteMessage({
        inviterName: profile?.display_name,
        role: roleLabel,
        mode,
        url: link,
      })
    : "";

  const handleCopy = async () => {
    if (!link) return;
    try {
      if (Capacitor.isNativePlatform()) {
        await Clipboard.write({ string: link });
      } else {
        await navigator.clipboard.writeText(link);
      }
      setCopied(true);
      toast.success("Personal invite link copied");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.info("Select and copy your invite link below.");
    }
  };

  const handleShare = async () => {
    if (!link) return;
    const title = mode === "vouch" ? "Join ETHER with " + inviterName : "Apply to ETHER with " + inviterName;
    try {
      if (Capacitor.isNativePlatform()) {
        await Share.share({
          title,
          text: message,
          url: link,
          dialogTitle: "Invite a creative to ETHER",
        });
        return;
      }
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title, text: message, url: link });
        return;
      }
      await handleCopy();
    } catch (err) {
      if (err instanceof Error && err.name !== "AbortError") {
        await handleCopy();
      }
    }
  };

  const handleSms = () => {
    if (!link) return;
    window.location.href = buildSmsHref(null, message);
  };

  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-2xl border border-primary/30 bg-gradient-to-br from-card via-card to-primary/10 p-4 text-left shadow-sm",
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-primary to-transparent"
      />

      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="mono-label inline-flex items-center gap-1.5 text-[10px] tracking-[0.16em] text-primary">
          <LCIcon className="h-3.5 w-3.5" aria-hidden="true" />
          {mode === "vouch" ? "CREATIVE INVITE PASS" : "BRING YOUR CIRCLE"}
        </span>
        <span className="mono-label text-[10px] text-muted-foreground">ETHER</span>
      </div>

      {/* Personal identity card */}
      <div className="flex items-center gap-3 rounded-xl border border-border/60 bg-background/60 p-3">
        <Avatar className="h-11 w-11 shrink-0 border border-primary/40 bg-secondary/60">
          {profile?.avatar_url ? <AvatarImage src={profile.avatar_url} alt={inviterName} /> : null}
          <AvatarFallback className="bg-secondary/60 text-primary font-display text-xs font-semibold">
            {profile?.display_name?.trim()
              ? profile.display_name.trim().split(/s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase()
              : <User className="h-5 w-5 text-muted-foreground" />}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-base font-medium text-foreground">
            {inviterName}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {roleLabel}
            {cityLabel ? " · " + cityLabel : ""}
          </p>
        </div>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-muted-foreground">
        {mode === "vouch"
          ? "Send your personal invite pass to creatives you trust. Every invitee still goes through human review."
          : "Share your personal pass with creative friends so they can apply alongside you."}
      </p>

      <div className="mt-3.5 grid grid-cols-3 gap-2">
        <Button
          type="button"
          size="sm"
          className="h-10 gap-1.5 px-2 text-xs"
          disabled={loading || !link}
          onClick={() => void handleShare()}
        >
          <Share2 className="h-3.5 w-3.5 shrink-0" />
          <span>Share</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-10 gap-1.5 px-2 text-xs"
          disabled={loading || !link}
          onClick={handleSms}
        >
          <MessageSquare className="h-3.5 w-3.5 shrink-0" />
          <span>Text</span>
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-10 gap-1.5 px-2 text-xs"
          disabled={loading || !link}
          onClick={() => void handleCopy()}
        >
          {copied ? (
            <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
          ) : (
            <Copy className="h-3.5 w-3.5 shrink-0" />
          )}
          <span>{copied ? "Copied" : "Copy"}</span>
        </Button>
      </div>
    </div>
  );
}
