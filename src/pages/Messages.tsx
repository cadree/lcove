import { useConversations } from "@/hooks/useConversations";
import { toast } from "sonner";
import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useSearchParams } from 'react-router-dom';
import { motion } from 'framer-motion';
import { MessageCircle, ArrowLeft } from 'lucide-react';
import PageLayout from '@/components/layout/PageLayout';
import { isIosApp } from '@/lib/platform';
import ConversationList from '@/components/messages/ConversationList';
import { MessageRequests } from '@/components/messages/MessageRequests';
import ChatView from '@/components/messages/ChatView';
import NewChatDialog from '@/components/messages/NewChatDialog';
import { useAuth } from '@/contexts/AuthContext';
import { Button } from '@/components/ui/button';
import { Link } from 'react-router-dom';

const Messages = () => {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const chatParam = searchParams.get('chat') || searchParams.get('conversation');
  const actionParam = searchParams.get('action');
  const [selectedConversation, setSelectedConversation] = useState<string | null>(chatParam);
  const [showNewChat, setShowNewChat] = useState(false);

  const newUserId = searchParams.get('new');
  const { createDirectConversation: { mutateAsync: createDirect } } = useConversations();
  const pendingDirect = useRef<string | null>(null);
  useEffect(() => {
    if (!newUserId || !user || pendingDirect.current === newUserId) return;
    pendingDirect.current = newUserId;
    void createDirect(newUserId).then(conversation => {
      setSelectedConversation(conversation.id);
    }).catch(error => {
      toast.error(error instanceof Error ? error.message : 'Could not open conversation');
    }).finally(() => {
      setSearchParams(previous => { const next = new URLSearchParams(previous); if (next.get('new') === newUserId) next.delete('new'); return next; }, { replace: true });
      pendingDirect.current = null;
    });
  }, [newUserId, user, createDirect, setSearchParams]);

  // Handle chat query parameter to auto-select conversation
  useEffect(() => {
    if (chatParam) {
      setSelectedConversation(chatParam);
      // Clear the query param from URL to keep it clean
      setSearchParams({}, { replace: true });
    }
  }, [chatParam, setSearchParams]);

  // Handle action param from FAB
  useEffect(() => {
    if (actionParam === 'new' && user) {
      setShowNewChat(true);
      setSearchParams({}, { replace: true });
    }
  }, [actionParam, user, setSearchParams]);

  // Lock the document while a thread is open so the header cannot scroll
  // under the iOS status bar, and so only the message list scrolls.
  // useLayoutEffect applies this before paint, so a cold open from Messages
  // does not get one frame of Capacitor body-resize / page scroll.
  useLayoutEffect(() => {
    if (!selectedConversation) return;
    document.documentElement.classList.add('ether-thread-open');
    return () => document.documentElement.classList.remove('ether-thread-open');
  }, [selectedConversation]);

  useEffect(() => {
    if (!isIosApp()) return;
    document.documentElement.classList.add('ether-ios-native');
    return () => document.documentElement.classList.remove('ether-ios-native');
  }, []);

  if (!user) {
    return (
      <PageLayout>
        <div className="h-[calc(100vh-120px)] flex items-center justify-center px-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.5 }}
            className="text-center glass-strong rounded-2xl p-8 max-w-sm"
          >
            <div className="w-16 h-16 rounded-2xl bg-primary/10 flex items-center justify-center mx-auto mb-5">
              <MessageCircle className="w-8 h-8 text-primary" />
            </div>
            <h2 className="font-display text-2xl font-medium text-foreground mb-2">
              Sign in to message
            </h2>
            <p className="text-muted-foreground mb-6 text-sm">
              Connect with other creatives through direct messages
            </p>
            <Button asChild className="w-full">
              <Link to="/auth">Sign in</Link>
            </Button>
          </motion.div>
        </div>
      </PageLayout>
    );
  }

  return (
    <PageLayout
      hideNav={!!selectedConversation}
      showNotificationBell={false}
      className={selectedConversation ? 'h-full !p-0' : undefined}
    >
      <div
        className={
          selectedConversation
            ? 'flex h-full min-h-0 flex-col overflow-hidden md:flex-row'
            : 'flex h-[calc(100dvh-env(safe-area-inset-bottom,0px))] flex-col md:h-screen md:flex-row'
        }
      >
        {/* Conversation List */}
        <motion.div
          initial={{ opacity: 0, x: -20 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.4 }}
          className={`w-full md:w-80 lg:w-96 border-r border-border/30 bg-card/20 backdrop-blur-sm ${
            selectedConversation ? 'hidden md:block' : 'block'
          }`}
        >
          <ConversationList
            selectedId={selectedConversation}
            onSelect={setSelectedConversation}
            onNewChat={() => setShowNewChat(true)}
            onDeleteConversation={() => setSelectedConversation(null)}
            beforeChats={<MessageRequests onOpenChat={setSelectedConversation} />}
          />
        </motion.div>

        {/* Chat View */}
        <div className={`min-h-0 flex-1 ${!selectedConversation ? 'hidden md:flex' : 'flex'}`}>
          {selectedConversation ? (
            <ChatView
              conversationId={selectedConversation}
              onBack={() => setSelectedConversation(null)}
            />
          ) : (
            <div className="flex-1 flex items-center justify-center bg-background/50">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.4 }}
                className="text-center px-6"
              >
                <motion.div
                  initial={{ scale: 0.8, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ delay: 0.1 }}
                  className="w-20 h-20 rounded-2xl bg-gradient-to-br from-primary/20 to-primary/5 flex items-center justify-center mx-auto mb-6"
                >
                  <MessageCircle className="w-10 h-10 text-primary/60" />
                </motion.div>
                <h3 className="font-display text-xl font-medium text-foreground mb-2">Your inbox awaits</h3>
                <p className="text-muted-foreground text-sm max-w-xs mx-auto">
                  Start a conversation with someone who inspires you or continue where you left off.
                </p>
              </motion.div>
            </div>
          )}
        </div>

        {/* New Chat Dialog */}
        <NewChatDialog
          open={showNewChat}
          onOpenChange={setShowNewChat}
          onConversationCreated={(id) => {
            setSelectedConversation(id);
            setShowNewChat(false);
          }}
        />
      </div>
    </PageLayout>
  );
};

export default Messages;
