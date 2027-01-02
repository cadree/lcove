import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import { callRpc } from '@/lib/rpc';
import { openNativeShare } from '@/lib/shareLink';
import { inviteUrl, type GroupInviteLink, type InviteExpiry } from '@/lib/groupChatInvites';

interface GroupInviteSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
  chatName: string;
}

function linkLabel(link: GroupInviteLink): string {
  if (link.state === 'revoked') return 'Revoked';
  if (link.state === 'expired') return 'Expired';
  if (link.state === 'exhausted') return 'Used up';
  return 'Active';
}

export function GroupInviteSheet({ open, onOpenChange, conversationId, chatName }: GroupInviteSheetProps) {
  const queryClient = useQueryClient();
  const [expiry, setExpiry] = useState<InviteExpiry>('7d');
  const [maxUses, setMaxUses] = useState('');
  const [approval, setApproval] = useState(true);

  const links = useQuery({
    queryKey: ['group-invite-links', conversationId],
    enabled: open,
    queryFn: () => callRpc<GroupInviteLink[]>('group_chat_invite_list', { p_conversation: conversationId }),
  });

  useEffect(() => {
    if (!open) return;
    setExpiry('7d');
    setMaxUses('');
    setApproval(true);
  }, [open]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['group-invite-links', conversationId] });

  const create = useMutation({
    mutationFn: () => {
      const parsed = maxUses.trim() === '' ? null : Number(maxUses);
      if (parsed !== null && (!Number.isInteger(parsed) || parsed < 1)) {
        throw new Error('Max uses must be a whole number.');
      }
      return callRpc<GroupInviteLink>('group_chat_invite_create', {
        p_conversation: conversationId,
        p_expires_in: expiry,
        p_max_uses: parsed,
        p_requires_approval: approval,
      });
    },
    onSuccess: async (link) => {
      await refresh();
      try {
        await navigator.clipboard.writeText(inviteUrl(link.token));
        toast.success('Invite link created and copied');
      } catch {
        // The invite link remains visible for manual copying.
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const revoke = useMutation({
    mutationFn: (id: string) => callRpc('group_chat_invite_revoke', { p_link: id }),
    onSuccess: () => refresh(),
    onError: (err: Error) => toast.error(err.message),
  });

  const regenerate = useMutation({
    mutationFn: (id: string) => callRpc<GroupInviteLink>('group_chat_invite_regenerate', { p_link: id }),
    onSuccess: async (link) => {
      await refresh();
      try {
        await navigator.clipboard.writeText(inviteUrl(link.token));
        toast.success('New invite link copied');
      } catch {
        // The invite link remains visible for manual copying.
      }
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const copy = async (token: string) => {
    const url = inviteUrl(token);
    try {
      await navigator.clipboard.writeText(url);
      toast.success('Invite link copied');
    } catch {
      toast.info(url);
    }
  };

  const share = async (token: string) => {
    const url = inviteUrl(token);
    const result = await openNativeShare({
      title: chatName,
      text: `Join ${chatName} on ETHER`,
      url,
    });
    if (result === 'unavailable') await copy(token);
  };

  const active = (links.data ?? []).filter((link) => link.state === 'ok');
  const inactive = (links.data ?? []).filter((link) => link.state !== 'ok');

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-md overflow-y-auto" data-testid="group-invite-sheet">
        <DialogHeader>
          <DialogTitle className="font-display">Invite link</DialogTitle>
          <DialogDescription>
            Share a link outside ETHER. People who open it see the chat name, not the messages.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          <div>
            <p className="mono-label mb-2 text-[10px] text-muted-foreground">Expires</p>
            <div className="grid grid-cols-3 gap-2">
              {(['24h', '7d', 'never'] as InviteExpiry[]).map((value) => (
                <Button
                  key={value}
                  type="button"
                  variant={expiry === value ? 'default' : 'outline'}
                  className="min-h-11 rounded-full px-2"
                  onClick={() => setExpiry(value)}
                >
                  {value === '24h' ? '24 hours' : value === '7d' ? '7 days' : 'Never'}
                </Button>
              ))}
            </div>
          </div>
          <label className="flex flex-col gap-1 text-sm">
            Max uses
            <Input
              inputMode="numeric"
              placeholder="No limit"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              className="min-h-11"
            />
          </label>
          <label className="flex min-h-11 items-center justify-between gap-3 text-sm">
            Organizer approval required
            <Switch checked={approval} onCheckedChange={setApproval} aria-label="Organizer approval required" />
          </label>
          <Button type="button" className="min-h-11 rounded-full" disabled={create.isPending} onClick={() => create.mutate()}>
            Create invite link
          </Button>
        </div>

        <div className="mt-2 flex flex-col gap-3">
          <p className="mono-label text-[10px] text-muted-foreground">Active links</p>
          {links.isLoading && <p className="text-sm text-muted-foreground">Loading links…</p>}
          {!links.isLoading && active.length === 0 && <p className="text-sm text-muted-foreground">No active links.</p>}
          {active.map((link) => (
            <div key={link.id} className="rounded-2xl border border-border p-3" data-testid="group-invite-link">
              <p className="break-all text-xs text-muted-foreground">{inviteUrl(link.token)}</p>
              <p className="mt-1 text-sm">
                {link.use_count} {link.use_count === 1 ? 'use' : 'uses'}
                {link.max_uses ? ` of ${link.max_uses}` : ''}
                {' · '}
                {link.requires_approval ? 'Approval on' : 'Approval off'}
                {' · '}
                {link.expires_at ? `Expires ${new Date(link.expires_at).toLocaleDateString()}` : 'No expiry'}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => void copy(link.token)}>Copy</Button>
                <Button type="button" variant="outline" className="min-h-11 rounded-full" onClick={() => void share(link.token)}>Share</Button>
                <Button type="button" variant="outline" className="min-h-11 rounded-full" disabled={regenerate.isPending} onClick={() => regenerate.mutate(link.id)}>Regenerate</Button>
                <Button type="button" variant="ghost" className="min-h-11 rounded-full" disabled={revoke.isPending} onClick={() => revoke.mutate(link.id)}>Revoke</Button>
              </div>
            </div>
          ))}
          {inactive.length > 0 && (
            <div className="flex flex-col gap-2">
              <p className="mono-label text-[10px] text-muted-foreground">Earlier links</p>
              {inactive.map((link) => (
                <p key={link.id} className="text-xs text-muted-foreground">
                  {linkLabel(link)} · {link.use_count} {link.use_count === 1 ? 'use' : 'uses'}
                </p>
              ))}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
