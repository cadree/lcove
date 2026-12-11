import { FeedVideo } from "@/components/media/FeedVideo";
import { useState } from "react";
import { queueMedia } from "@/lib/queuedMedia";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { motion } from "framer-motion";
import { Image, User, Loader2, Play, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import PageLayout from "@/components/layout/PageLayout";
import { PageHeader } from "@/components/layout/PageHeader";
import { Avatar, AvatarImage, AvatarFallback } from "@/components/ui/avatar";
import { EmptyState } from "@/components/ui/empty-state";
import { Button } from "@/components/ui/button";
import { CreatePostDialog } from "@/components/profile/CreatePostDialog";
import { useAuth } from "@/contexts/AuthContext";
import { useUserBlocks } from "@/hooks/useUserBlocks";
import { toast } from "sonner";
import { errorMessage } from "@/lib/errorMessage";
import { assertCleanText } from "@/lib/objectionableText";
import { embedColumnMissing, embedColumnsForInsert, embedFromPost, videoEmbedMigrationMessage } from "@/lib/videoEmbed";
import { EmbedThumbnail } from "@/components/feed/EmbedPlayer";
import type { ComposePostInput } from "@/types/post";
import { autoCover } from "@/lib/videoCover";
import { insertPostRow } from "@/lib/postRows";
import { CENTER, MAX_POST_MEDIA, draftUploadFiles, itemsFromUploads, mediaRowColumns, type MediaDraft } from "@/lib/postMedia";
import type { Json } from "@/integrations/supabase/types";

interface PortfolioPost {
  id: string;
  media_url: string | null;
  media_type: string;
  content: string | null;
  user_id: string;
  created_at: string;
  embed_provider?: string | null;
  embed_video_id?: string | null;
  embed_hash?: string | null;
  embed_thumbnail_url?: string | null;
  embed_title?: string | null;
  creator: {
    id: string;
    display_name: string | null;
    avatar_url: string | null;
    city: string | null;
  } | null;
}

const Portfolios = () => {
  const { user } = useAuth();
  const { blockedIds } = useUserBlocks();
  const queryClient = useQueryClient();
  const [showCreateDialog, setShowCreateDialog] = useState(false);

  const { data: posts, isLoading } = useQuery({
    queryKey: ["community-portfolio-posts"],
    queryFn: async () => {
      const withEmbeds = await supabase
        .from("posts")
        .select("id, media_url, media_type, content, user_id, created_at, embed_provider, embed_video_id, embed_hash, embed_thumbnail_url, embed_title")
        .eq("post_type", "portfolio")
        .order("created_at", { ascending: false })
        .limit(50);

      const legacy = withEmbeds.error && embedColumnMissing(withEmbeds.error)
        ? await supabase
          .from("posts")
          .select("id, media_url, media_type, content, user_id, created_at")
          .eq("post_type", "portfolio")
          .order("created_at", { ascending: false })
          .limit(50)
        : null;

      const portfolioPosts = legacy ? legacy.data : withEmbeds.data;
      const error = legacy ? legacy.error : withEmbeds.error;

      if (error) throw error;

      const userIds = [...new Set(portfolioPosts?.map((p) => p.user_id) || [])];
      if (userIds.length === 0) return [];

      // Use profiles_public view to protect sensitive fields (phone)
      const { data: profiles } = await supabase
        .from("profiles_public")
        .select("id, display_name, avatar_url, city")
        .in("id", userIds);

      const profileMap = new Map(profiles?.map((p) => [p.id, p]));

      return portfolioPosts?.map((post) => ({
        ...post,
        creator: profileMap.get(post.user_id) || null,
      })) as PortfolioPost[];
    },
  });

  const { data: profile } = useQuery({
    queryKey: ["current-user-profile", user?.id],
    queryFn: async () => {
      if (!user) return null;
      const { data } = await supabase
        .from("profiles")
        .select("display_name, avatar_url")
        .eq("user_id", user.id)
        .maybeSingle();
      return data;
    },
    enabled: !!user,
  });

  const createPortfolioPost = useMutation({
    mutationFn: async ({ 
      content, 
      file,
      files,
      mediaType,
      location,
      altText,
      commentsEnabled = true,
      embed,
      cover,
    }: ComposePostInput & { inlineError?: boolean }) => {
      if (!user) throw new Error('Must be logged in');
      assertCleanText(content);

      if (embed) {
        const columns = embedColumnsForInsert(embed);
        const { error: insertError } = await supabase
          .from('posts')
          .insert({
            user_id: user.id,
            content: content || null,
            post_type: 'portfolio',
            location: location || null,
            alt_text: altText || null,
            comments_enabled: commentsEnabled,
            ...columns,
          });
        if (insertError) throw insertError;
        return;
      }

      if (mediaType === 'collage' && files && files.length > 1) {
        // Every photo of the collage, in the order picked. Item 1 mirrors media_url.
        const drafts: MediaDraft<File>[] = files.slice(0, MAX_POST_MEDIA).map((photo) => ({
          file: photo, type: 'photo', focus_x: CENTER, focus_y: CENTER, fit: 'cover',
        }));
        queueMedia({
          queryClient,
          userId: user.id,
          kind: 'portfolio',
          label: `${drafts.length}-photo portfolio work`,
          files: draftUploadFiles(drafts),
          mediaType: 'photo',
          content: content || null,
          insert: async (urls) => {
            const items = itemsFromUploads(drafts, urls);
            const { media_items: list, ...lead } = mediaRowColumns(items);
            const { error: insertError } = await insertPostRow({
              user_id: user.id,
              content: content || null,
              ...lead,
              ...(list ? { media_items: list as unknown as Json } : {}),
              post_type: 'portfolio',
              location: location || null,
              alt_text: altText || null,
              comments_enabled: commentsEnabled,
            });
            if (insertError) throw insertError;
          },
          invalidate: [["community-portfolio-posts"], ['posts']],
          successMessage: 'Portfolio work shared!',
        });
        return { queued: true as const };
      }

      const upload = mediaType === 'collage' ? files?.[0] : mediaType !== 'text' ? file : undefined;
      if (upload) {
        const coverFile = mediaType === 'video' ? cover ?? await autoCover(upload, 4000) : null;
        queueMedia({
          queryClient,
          userId: user.id,
          kind: 'portfolio',
          label: mediaType === 'video' ? 'Portfolio video' : 'Portfolio work',
          files: coverFile ? [upload, coverFile] : [upload],
          mediaType: mediaType === 'video' ? 'video' : 'photo',
          content: content || null,
          insert: async ([mediaUrl, coverUrl]) => {
            const { error: insertError } = await supabase
              .from('posts')
              .insert({
                user_id: user.id,
                content: content || null,
                media_url: mediaUrl,
                media_type: mediaType === 'video' ? 'video' : 'photo',
                post_type: 'portfolio',
                location: location || null,
                alt_text: altText || null,
                comments_enabled: commentsEnabled,
                ...(coverUrl ? { thumbnail_url: coverUrl } : {}),
              });
            if (insertError) throw insertError;
          },
          invalidate: [["community-portfolio-posts"], ['posts']],
          successMessage: 'Portfolio work shared!',
        });
        return { queued: true as const };
      }
      const mediaUrl: string | null = null;

      const dbMediaType = mediaType === 'collage' ? 'photo' : (mediaType || 'text');

      const { error: insertError } = await supabase
        .from('posts')
        .insert({
          user_id: user.id,
          content: content || null,
          media_url: mediaUrl,
          media_type: dbMediaType,
          post_type: 'portfolio',
          location: location || null,
          alt_text: altText || null,
          comments_enabled: commentsEnabled,
        });

      if (insertError) throw insertError;
    },
    onSuccess: (result) => {
      setShowCreateDialog(false);
      if (result && 'queued' in result) return;
      queryClient.invalidateQueries({ queryKey: ["community-portfolio-posts"] });
      toast.success('Portfolio work shared!');
    },
    onError: (error, variables) => {
      if (variables.inlineError) return;
      toast.error(embedColumnMissing(error)
        ? videoEmbedMigrationMessage()
        : errorMessage(error, 'Failed to share work'));
      console.error(error);
    },
  });

  const handleCreatePost = async (data: ComposePostInput) => {
    await createPortfolioPost.mutateAsync({ ...data, inlineError: true });
  };

  const visiblePosts = (posts ?? []).filter((post) => !blockedIds.includes(post.user_id));

  return (
    <PageLayout>
      <PageHeader
        className="px-4 pt-6"
        title="Portfolios" 
        actions={
          user && (
            <Button size="sm" onClick={() => setShowCreateDialog(true)}>
              <Plus className="w-4 h-4 mr-1" />
              Share Work
            </Button>
          )
        }
      />
      <div className="space-y-6 px-4">
        <p className="text-muted-foreground text-sm px-1">
          Explore creative work from the community
        </p>

        {isLoading ? (
          <div className="flex justify-center py-12">
            <Loader2 className="w-6 h-6 animate-spin text-muted-foreground" />
          </div>
        ) : visiblePosts.length > 0 ? (
          <div className="grid grid-cols-2 gap-3">
            {visiblePosts.map((post, index) => (
              <motion.div
                key={post.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.03 }}
              >
                <Link to={`/profile/${post.user_id}`}>
                  <div className="glass rounded-2xl overflow-hidden hover:bg-accent/30 transition-colors group">
                    <div className="aspect-square relative bg-accent/20">
                      {embedFromPost(post) ? (
                        <>
                          <EmbedThumbnail
                            embed={embedFromPost(post)!}
                            thumbnailUrl={post.embed_thumbnail_url}
                            title={post.embed_title || post.content}
                          />
                          <div className="absolute inset-0 flex items-center justify-center">
                            <div className="w-10 h-10 rounded-full bg-black/50 flex items-center justify-center">
                              <Play className="w-5 h-5 text-white fill-white" />
                            </div>
                          </div>
                        </>
                      ) : post.media_url ? (
                        post.media_type === "video" ? (
                          <>
                            <FeedVideo loop={false}
                              src={post.media_url}
                              className="absolute inset-0 w-full h-full object-cover"
                            />
                            <div className="absolute inset-0 flex items-center justify-center">
                              <div className="w-10 h-10 rounded-full bg-black/50 flex items-center justify-center">
                                <Play className="w-5 h-5 text-white fill-white" />
                              </div>
                            </div>
                          </>
                        ) : (
                          <img
                            src={post.media_url}
                            alt="Portfolio work"
                            className="absolute inset-0 w-full h-full object-cover"
                          />
                        )
                      ) : (
                        <div className="absolute inset-0 flex items-center justify-center">
                          <Image className="w-10 h-10 text-muted-foreground/50" />
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity" />
                    </div>

                    <div className="p-3 flex items-center gap-2">
                      <Avatar className="w-7 h-7">
                        <AvatarImage src={post.creator?.avatar_url || undefined} />
                        <AvatarFallback>
                          <User className="w-3 h-3" />
                        </AvatarFallback>
                      </Avatar>
                      <div className="flex-1 min-w-0">
                        <p className="text-xs font-medium truncate">
                          {post.creator?.display_name || "Creator"}
                        </p>
                        {post.creator?.city && (
                          <p className="text-[10px] text-muted-foreground truncate">
                            {post.creator.city}
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </Link>
              </motion.div>
            ))}
          </div>
        ) : (
          <EmptyState
            icon={Image}
            title="No portfolio work yet"
            description="Be the first to share your creative work!"
          />
        )}
      </div>

      <CreatePostDialog 
        open={showCreateDialog} 
        onOpenChange={setShowCreateDialog}
        onCreatePost={handleCreatePost}
        userAvatar={profile?.avatar_url}
        userName={profile?.display_name}
      />
    </PageLayout>
  );
};

export default Portfolios;
