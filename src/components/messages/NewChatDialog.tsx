import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { X, Search, Users, Check } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { useConversations } from '@/hooks/useConversations';
import { useUserBlocks } from '@/hooks/useUserBlocks';
import { usePresence } from '@/hooks/usePresence';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { OnlineIndicator } from '@/components/ui/online-indicator';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface NewChatDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConversationCreated: (id: string) => void;
}

const NewChatDialog = ({ open, onOpenChange, onConversationCreated }: NewChatDialogProps) => {
  const { user } = useAuth();
  const { createDirectConversation, createGroupConversation } = useConversations();
  const { blockedIds } = useUserBlocks();
  const { isOnline } = usePresence();
  const [search, setSearch] = useState('');
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);
  const [selectedProfiles, setSelectedProfiles] = useState<Record<string, {
    user_id: string;
    display_name: string | null;
    avatar_url: string | null;
  }>>({});
  const [groupName, setGroupName] = useState('');
  const [isGroup, setIsGroup] = useState(false);
  const [page, setPage] = useState(0);
  const [validation, setValidation] = useState('');

  const { data: users = [], isLoading, isError } = useQuery({
    queryKey: ['all-users', user?.id, search, page, blockedIds],
    queryFn: async () => {
      if (!user) return [];

      // Use profiles_public view to protect sensitive fields
      let query = supabase
        .from('profiles_public')
        .select('user_id, display_name, avatar_url')
        .neq('user_id', user.id)
        .order('display_name').order('user_id')
        .range(page * 50, page * 50 + 49);

      if (search) {
        query = query.ilike('display_name', `%${search}%`);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data || [];
    },
    enabled: open && !!user,
  });
  const visibleUsers = users.filter((person) => !blockedIds.includes(person.user_id));

  const toggleUser = (userId: string) => {
    setSelectedUsers(prev => 
      prev.includes(userId) 
        ? prev.filter(id => id !== userId)
        : [...prev, userId]
    );
  };

  const handleCreate = async () => {
    const missing = [];
    const required = isGroup ? 2 : 1;
    if (selectedUsers.length < required) missing.push(`Pick ${required - selectedUsers.length} more ${required - selectedUsers.length === 1 ? 'person' : 'people'}`);
    if (isGroup && !groupName.trim()) missing.push('Add a group name');
    if (missing.length) {
      setValidation(missing.join('. '));
      return;
    }
    setValidation('');

    try {
      if (selectedUsers.length === 1 && !isGroup) {
        const conv = await createDirectConversation.mutateAsync(selectedUsers[0]);
        onConversationCreated(conv.id);
      } else {
        const conv = await createGroupConversation.mutateAsync({
          name: groupName.trim() || 'New Group',
          participantIds: selectedUsers,
        });
        onConversationCreated(conv.id);
      }
      onOpenChange(false);
      setSelectedUsers([]);
      setSelectedProfiles({});
      setGroupName('');
      setIsGroup(false);
    } catch (error) {
      console.error('Failed to create conversation:', error);
      const message = error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' ? error.message : '';
      setValidation(message || 'Failed to start conversation. Please try again.');
    }
  };

  const [bodyEl, setBodyEl] = useState<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // When the keyboard shrinks the dialog, scroll the middle so the search field and
  // at least two people rows stay in view, letting the mode buttons scroll away.
  useEffect(() => {
    if (!open) return;
    const body = bodyEl;
    if (!body) return;
    const fit = () => {
      const search = searchRef.current;
      const list = listRef.current;
      if (!search || !list) return;
      // Keep the mode buttons intact on full-height screens; move them only for a short keyboard viewport.
      const visibleHeight = Math.min(window.innerHeight, window.visualViewport?.height ?? window.innerHeight);
      if (visibleHeight > 500 && !document.documentElement.hasAttribute("data-keyboard-open")) return;
      const bodyBox = body.getBoundingClientRect();
      const need = Math.min(list.getBoundingClientRect().height, 136);
      const listBottom = list.getBoundingClientRect().top + need;
      const overflow = listBottom - bodyBox.bottom;
      if (overflow <= 1) return;
      const room = search.getBoundingClientRect().top - bodyBox.top;
      body.scrollTop += Math.min(overflow, Math.max(0, room));
    };
    const raf = requestAnimationFrame(fit);
    const ro = new ResizeObserver(fit);
    ro.observe(body);
    window.visualViewport?.addEventListener("resize", fit);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.visualViewport?.removeEventListener("resize", fit);
    };
  }, [open, bodyEl, isGroup, selectedUsers.length]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md bg-card border-border flex flex-col overflow-hidden">
        <DialogHeader className="shrink-0">
          <DialogTitle className="font-display text-xl">
            {isGroup ? 'New Group Chat' : 'New Message'}
          </DialogTitle>
        </DialogHeader>

        <div ref={setBodyEl} className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto">
          {/* Keep both mode buttons fully visible; the results list takes the remaining space. */}
          <div className="flex shrink-0 flex-col gap-2">
            <div className="flex shrink-0 flex-row gap-2 max-[360px]:gap-1">
            <Button
              variant={!isGroup ? 'default' : 'outline'}
              size="sm"
              className="flex-1 !whitespace-nowrap px-2 max-[360px]:flex-auto max-[360px]:px-1 max-[360px]:tracking-normal"
              onClick={() => {
                setIsGroup(false);
                if (selectedUsers.length > 1) {
                  setSelectedUsers([]);
                }
              }}
            >
              Direct Message
            </Button>
            <Button
              variant={isGroup ? 'default' : 'outline'}
              size="sm"
              className="flex-1 gap-2 !whitespace-nowrap px-2 max-[360px]:flex-auto max-[360px]:gap-1 max-[360px]:px-1 max-[360px]:tracking-normal"
              onClick={() => setIsGroup(true)}
            >
              <Users className="w-4 h-4" />
              Group Chat
            </Button>
            </div>

          {/* Group Name Input */}
          {isGroup && (
            <Input
              placeholder="Group name (required)"
              value={groupName}
              onChange={(e) => setGroupName(e.target.value)}
              className="shrink-0 bg-muted/30 border-border/50"
            />
          )}
          </div>

          {/* Search */}
          <div ref={searchRef} className="relative shrink-0">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
            <Input
              placeholder="Search users..."
              value={search}
              onChange={(e) => { setSearch(e.target.value); setPage(0); }}
              className="pl-10 bg-muted/30 border-border/50"
            />
          </div>

          {/* Selected Users */}
          {selectedUsers.length > 0 && (
            <div className="flex max-h-20 shrink-0 flex-wrap gap-2 overflow-y-auto">
              {selectedUsers.map(userId => {
                const selectedUser = selectedProfiles[userId];
                return (
                  <motion.div
                    key={userId}
                    initial={{ scale: 0.8, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    className="flex items-center gap-1 px-2 py-1 rounded-full bg-primary/20 text-primary text-sm"
                  >
                    <span>{selectedUser?.display_name || 'User'}</span>
                    <button onClick={() => toggleUser(userId)}>
                      <X className="w-3 h-3" />
                    </button>
                  </motion.div>
                );
              })}
            </div>
          )}

          {/* Helper text for group */}
          {isGroup && selectedUsers.length < 2 && (
            <p className="new-chat-hint shrink-0 text-xs text-muted-foreground">
              Select at least 2 people to create a group chat
            </p>
          )}

          {/* User List: the only shrinking scroller so a short keyboard viewport still shows a tappable row. */}
          {/* Never shorter than two rows; when the keyboard leaves less room, the body above scrolls instead. */}
          <div ref={listRef} className="min-h-[8.5rem] flex-1 overflow-y-auto space-y-1">
            {isLoading ? (
              <div className="py-8 text-center text-muted-foreground">Loading...</div>
            ) : isError ? (
              <p role="alert">Could not load people. Please try again.</p>
            ) : visibleUsers.length === 0 ? (
              <div className="py-8 text-center text-muted-foreground">
                {search ? 'No users found' : 'No users available'}
              </div>
            ) : (
              visibleUsers.map(u => (
                <button
                  key={u.user_id}
                  onClick={() => {
                    setSelectedProfiles(prev => ({
                      ...prev,
                      [u.user_id]: { user_id: u.user_id, display_name: u.display_name, avatar_url: u.avatar_url },
                    }));
                    if (!isGroup && selectedUsers.length === 1 && !selectedUsers.includes(u.user_id)) {
                      // For DM, replace selection
                      setSelectedUsers([u.user_id]);
                    } else {
                      toggleUser(u.user_id);
                    }
                  }}
                  className={`w-full flex items-center gap-3 p-3 rounded-lg transition-colors ${
                    selectedUsers.includes(u.user_id)
                      ? 'bg-primary/10'
                      : 'hover:bg-accent/30'
                  }`}
                >
                  <div className="relative">
                    <Avatar className="w-10 h-10">
                      <AvatarImage src={u.avatar_url || undefined} />
                      <AvatarFallback className="bg-muted text-muted-foreground">
                        {u.display_name?.charAt(0).toUpperCase() || '?'}
                      </AvatarFallback>
                    </Avatar>
                    <OnlineIndicator 
                      isOnline={isOnline(u.user_id)} 
                      size="sm"
                      className="absolute bottom-0 right-0"
                    />
                  </div>
                  <div className="flex-1 text-left">
                    <span className="font-medium text-foreground">
                      {u.display_name || 'User'}
                    </span>
                    {isOnline(u.user_id) && (
                      <span className="text-xs text-emerald-500 block">Online</span>
                    )}
                  </div>
                  {selectedUsers.includes(u.user_id) && (
                    <Check className="w-5 h-5 text-primary" />
                  )}
                </button>
              ))
            )}
            <div className="flex justify-between">
              <Button variant="ghost" disabled={page === 0 || isLoading} onClick={() => setPage(p => p - 1)}>Previous</Button>
              <Button variant="ghost" disabled={users.length < 50 || isLoading} onClick={() => setPage(p => p + 1)}>More people</Button>
            </div>
          </div>
        </div>
          {validation && <p role="alert" className="shrink-0 text-sm text-destructive">{validation}</p>}
          {/* Actions */}
          <div className="shrink-0 flex gap-2 bg-card py-2 max-sm:gap-1">
            <Button
              variant="outline"
              className="flex-1 !whitespace-nowrap max-sm:px-3"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              className="flex-1 !whitespace-nowrap max-sm:px-3"
              onClick={handleCreate}
              disabled={
                createDirectConversation.isPending || 
                createGroupConversation.isPending
              }
            >
              {isGroup ? 'Create Group' : 'Start Chat'}
            </Button>
          </div>
      </DialogContent>
    </Dialog>
  );
};

export default NewChatDialog;
