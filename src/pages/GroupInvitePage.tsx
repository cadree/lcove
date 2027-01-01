import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useProfile } from "@/hooks/useProfile";
import { Button } from "@/components/ui/button";
import { callRpc } from "@/lib/rpc";
import { presetCss } from "@/lib/chatBackground";
import {
  groupInvitePath,
  inviteProblem,
  rememberGroupInvite,
  takeGroupInvite,
  type GroupInvitePreview,
} from "@/lib/groupChatInvites";

export default function GroupInvitePage() {
  const { token = "" } = useParams();
  const { user, loading } = useAuth();
  const { profile } = useProfile();
  const navigate = useNavigate();
  const [preview, setPreview] = useState<GroupInvitePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const path = groupInvitePath(token);

  useEffect(() => {
    if (path) rememberGroupInvite(path);
  }, [path]);

  useEffect(() => {
    if (user && path && profile?.onboarding_completed) takeGroupInvite();
  }, [user, path, profile?.onboarding_completed]);

  useEffect(() => {
    let cancelled = false;
    setPreview(null);
    setError(null);
    if (!path) {
      setPreview({ status: "invalid" });
      return;
    }
    callRpc<GroupInvitePreview>("group_chat_invite_preview", { p_token: token.toLowerCase() })
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch((err: Error) => {
        if (!cancelled) setError(err.message || "Could not open this invite.");
      });
    return () => {
      cancelled = true;
    };
  }, [path, token, user?.id]);

  const authHref = path ? `/auth?redirect=${encodeURIComponent(path)}` : "/auth";
  const joinHref = path ? `/auth?tab=join&redirect=${encodeURIComponent(path)}` : "/auth?tab=join";

  const redeem = async () => {
    if (!path) return;
    setBusy(true);
    setError(null);
    try {
      const result = await callRpc<{ status: string; conversation_id?: string }>("group_chat_invite_redeem", {
        p_token: token.toLowerCase(),
      });
      if (result.status === "joined" || result.status === "member") {
        navigate(`/messages?chat=${result.conversation_id}`);
        return;
      }
      setPreview((prev) => (prev ? { ...prev, viewer: "pending" } : prev));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not join.");
    } finally {
      setBusy(false);
    }
  };

  const ok = preview?.status === "ok";
  const preset = preview?.background_kind === "preset" ? presetCss(preview.background_preset) : null;
  const photo = preview?.background_kind === "photo";

  return (
    <main className="min-h-[100dvh] bg-background px-4 py-8 text-foreground" data-testid="group-invite-page">
      <div className="mx-auto flex w-full max-w-md flex-col gap-4">
        <p className="mono-label text-[10px] text-muted-foreground">ETHER group chat</p>
        {!preview && !error && <p className="text-sm text-muted-foreground">Opening invite…</p>}
        {error && <p className="text-sm text-destructive" role="alert">{error}</p>}
        {preview && !ok && (
          <section className="rounded-[24px] border border-border bg-card p-5">
            <h1 className="font-display text-2xl">Invite unavailable</h1>
            <p className="mt-2 text-sm text-muted-foreground">{inviteProblem(preview.status)}</p>
          </section>
        )}
        {preview && ok && (
          <section className="overflow-hidden rounded-[28px] border border-border bg-card">
            <div
              className="h-36 w-full"
              data-testid="group-invite-thumb"
              style={{
                background: preset
                  ?? (photo
                    ? "linear-gradient(145deg, #3a2a44 0%, #1a1424 55%, #0c0b10 100%)"
                    : "linear-gradient(160deg, hsl(var(--muted)) 0%, hsl(var(--background)) 100%)"),
              }}
            />
            <div className="flex flex-col gap-3 p-5">
              <h1 className="font-display text-2xl leading-tight">{preview.name}</h1>
              <p className="text-sm text-muted-foreground">
                Organized by {preview.organizer_name}
                {" · "}
                {preview.member_count} {preview.member_count === 1 ? "member" : "members"}
              </p>
              {photo && <p className="text-xs text-muted-foreground">This chat has a photo background.</p>}
              {preview.viewer === "removed" && (
                <p className="text-sm text-destructive">You were removed from this chat and cannot rejoin with an invite link.</p>
              )}
              {preview.viewer === "pending" && (
                <p className="text-sm">Request sent. An organizer will review it.</p>
              )}
              {preview.viewer === "member" && preview.conversation_id && (
                <Button className="min-h-11 rounded-full" onClick={() => navigate(`/messages?chat=${preview.conversation_id}`)}>
                  Open chat
                </Button>
              )}
              {!loading && !user && (
                <div className="flex flex-col gap-2">
                  <Button asChild className="min-h-11 rounded-full">
                    <Link to={authHref}>Sign in</Link>
                  </Button>
                  <Button asChild variant="outline" className="min-h-11 rounded-full">
                    <Link to={joinHref}>Sign up</Link>
                  </Button>
                </div>
              )}
              {user && preview.viewer === "none" && (
                <Button className="min-h-11 rounded-full" disabled={busy} onClick={() => void redeem()}>
                  {preview.requires_approval ? "Request to join" : "Join"}
                </Button>
              )}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
