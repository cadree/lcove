import { FeedVideo } from "@/components/media/FeedVideo";
import { useState, useRef } from 'react';
import { motion } from 'framer-motion';
import { ArrowLeft, Paintbrush, Plus, ImageIcon, Camera, Play, Check, Upload, Link, ExternalLink, Trash2, Crop, Flag } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { PortfolioFolder, useFolderPosts, usePortfolioFolders, useAddPortfolioItem, useDeletePortfolioItem, PortfolioItem } from '@/hooks/usePortfolioFolders';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { useProfilePosts } from '@/hooks/useProfilePosts';
import { ProfilePost } from '@/types/post';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import { errorMessage } from '@/lib/errorMessage';
import { useAuth } from '@/contexts/AuthContext';
import { embedFromPost } from '@/lib/videoEmbed';
import { EmbedThumbnail } from '@/components/feed/EmbedPlayer';
import { VideoTile } from '@/components/profile/ProfilePostsGrid';
import { CoverCropDialog } from '@/components/media/CoverCropDialog';
import { uploadFileName } from '@/lib/uploadFileName';
import { ReportDialog } from '@/components/safety/ReportDialog';

interface FolderDetailViewProps {
  folder: PortfolioFolder;
  userId: string;
  isOwner: boolean;
  onBack: () => void;
  onPostClick: (post: ProfilePost | PortfolioItem) => void;
}

export function FolderDetailView({ folder, userId, isOwner, onBack, onPostClick }: FolderDetailViewProps) {
  const { user } = useAuth();
  const { data: folderPosts, isLoading, refetch: refetchFolderPosts } = useFolderPosts(folder.id, userId);
  const { posts: allPosts, refetch: refetchAllPosts } = useProfilePosts(userId);
  const { updateFolder, assignPostToFolder } = usePortfolioFolders(userId);
  const addPortfolioItem = useAddPortfolioItem(userId);
  const deletePortfolioItem = useDeletePortfolioItem(userId);
  const [reportOpen, setReportOpen] = useState(false);
  const [itemToDelete, setItemToDelete] = useState<PortfolioItem | null>(null);
  const [showAddPostsDialog, setShowAddPostsDialog] = useState(false);
  const [showAddLinkDialog, setShowAddLinkDialog] = useState(false);
  const [selectedPosts, setSelectedPosts] = useState<string[]>([]);
  const [isUploadingCover, setIsUploadingCover] = useState(false);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [linkForm, setLinkForm] = useState({ title: '', url: '', thumbnailUrl: '' });
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const [cropSource, setCropSource] = useState<File | string | null>(null);
  // The folder prop is a snapshot from the profile; show a new cover right away.
  const [coverUrl, setCoverUrl] = useState<string | null>(folder.cover_image_url);
  const [uploadProgress, setUploadProgress] = useState<{ done: number; total: number } | null>(null);

  // Filter posts that aren't already in this folder
  const availablePosts = allPosts.filter(
    post => (post.media_url || embedFromPost(post)) && post.folder_id !== folder.id
  );

  const handleCoverPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) setCropSource(file);
  };

  const saveCroppedCover = async (cover: Blob) => {
    if (!user) return;
    setIsUploadingCover(true);
    try {
      const filePath = `${user.id}/folder-covers/${folder.id}/${Date.now()}.jpg`;

      const { error: uploadError } = await supabase.storage
        .from('media')
        .upload(filePath, cover, { contentType: 'image/jpeg' });

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('media')
        .getPublicUrl(filePath);

      await updateFolder.mutateAsync({ id: folder.id, cover_image_url: publicUrl });
      setCoverUrl(publicUrl);
      setCropSource(null);
    } catch (error) {
      console.error('Error uploading cover:', error);
      toast.error('Failed to update cover');
    } finally {
      setIsUploadingCover(false);
    }
  };

  const handleMediaUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0 || !user) return;

    setIsUploadingMedia(true);
    const picked = Array.from(files);
    setUploadProgress({ done: 0, total: picked.length });
    try {
      for (const [index, file] of picked.entries()) {
        const fileExt = file.name.split('.').pop()?.toLowerCase();
        const isVideo = file.type.startsWith('video/') || ['mp4', 'mov', 'm4v', 'webm', 'avi'].includes(fileExt || '');
        const mediaType = isVideo ? 'video' : 'photo';
        const filePath = `${user.id}/portfolio/${Date.now()}-${uploadFileName(file.name, isVideo ? 'video' : 'photo')}`;

        const { error: uploadError } = await supabase.storage
          .from('media')
          .upload(filePath, file);

        if (uploadError) throw uploadError;

        const { data: { publicUrl } } = supabase.storage
          .from('media')
          .getPublicUrl(filePath);

        // Create a portfolio item (separate from posts)
        const { error: itemError } = await supabase
          .from('portfolio_items')
          .insert({
            user_id: user.id,
            folder_id: folder.id,
            media_url: publicUrl,
            media_type: mediaType,
          });

        if (itemError) throw itemError;
        setUploadProgress({ done: index + 1, total: picked.length });
      }

      toast.success(`${files.length} item${files.length > 1 ? 's' : ''} added!`);
      refetchFolderPosts();
      refetchAllPosts();
    } catch (error) {
      console.error('Error uploading media:', error);
      toast.error(errorMessage(error, 'Failed to upload media'));
    } finally {
      setIsUploadingMedia(false);
      setUploadProgress(null);
      if (mediaInputRef.current) {
        mediaInputRef.current.value = '';
      }
    }
  };

  const togglePostSelection = (postId: string) => {
    setSelectedPosts(prev =>
      prev.includes(postId)
        ? prev.filter(id => id !== postId)
        : [...prev, postId]
    );
  };

  const handleAddSelectedPosts = async () => {
    for (const postId of selectedPosts) {
      await assignPostToFolder.mutateAsync({ postId, folderId: folder.id });
    }
    setSelectedPosts([]);
    setShowAddPostsDialog(false);
  };

  const handleRemoveFromFolder = async (postId: string) => {
    await assignPostToFolder.mutateAsync({ postId, folderId: null });
  };

  const handleAddLink = async () => {
    if (!linkForm.url.trim()) {
      toast.error('Please enter a URL');
      return;
    }

    await addPortfolioItem.mutateAsync({
      folder_id: folder.id,
      title: linkForm.title || 'External Work',
      external_url: linkForm.url,
      thumbnail_url: linkForm.thumbnailUrl || undefined,
      media_type: 'link',
    });

    setLinkForm({ title: '', url: '', thumbnailUrl: '' });
    setShowAddLinkDialog(false);
    refetchFolderPosts();
  };

  const handleItemClick = (item: PortfolioItem) => {
    if (item.external_url) {
      window.open(item.external_url, '_blank', 'noopener,noreferrer');
    } else {
      onPostClick(item);
    }
  };

  return (
    <div className="min-h-[400px]">
      {/* Header */}
      <div className="safe-header sticky top-0 z-10 bg-background/95 backdrop-blur-sm border-b border-border/50">
        <div className="flex items-center gap-3 px-5 py-4">
          <Button variant="ghost" size="icon" onClick={onBack}>
            <ArrowLeft className="w-5 h-5" />
          </Button>
          <div className="flex-1">
            <h2 className="font-display text-lg font-medium text-foreground">{folder.name}</h2>
            <p className="text-xs text-muted-foreground" aria-live="polite">
              {uploadProgress
                ? `Uploading ${Math.min(uploadProgress.done + 1, uploadProgress.total)} of ${uploadProgress.total}...`
                : `${folderPosts?.length || 0} ${folderPosts?.length === 1 ? 'item' : 'items'}`}
            </p>
          </div>
          {!isOwner && (
            <Button variant="ghost" size="icon" aria-label="Report" data-testid="folder-report" onClick={() => setReportOpen(true)}>
              <Flag className="w-5 h-5" />
            </Button>
          )}
          {isOwner && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" size="sm" disabled={isUploadingMedia}>
                  {isUploadingMedia ? (
                    <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin mr-1" />
                  ) : (
                    <Paintbrush className="w-4 h-4 mr-1" />
                  )}
                  Create
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => mediaInputRef.current?.click()}>
                  <Upload className="w-4 h-4 mr-2" />
                  Upload from phone
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShowAddLinkDialog(true)}>
                  <Link className="w-4 h-4 mr-2" />
                  Add Link
                </DropdownMenuItem>
                <DropdownMenuItem onClick={() => setShowAddPostsDialog(true)}>
                  <ImageIcon className="w-4 h-4 mr-2" />
                  From Posts
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
          {/* Hidden file input for direct upload */}
          <input
            ref={mediaInputRef}
            type="file"
            accept="image/*,video/*"
            multiple
            className="hidden"
            onChange={handleMediaUpload}
            disabled={isUploadingMedia}
          />
        </div>
      </div>

      {/* Cover Image Section (Owner only) */}
      {isOwner && (
        <div className="px-5 py-4 border-b border-border/30">
          <label className="block cursor-pointer">
            <div className={cn(
              "relative aspect-[3/1] rounded-xl overflow-hidden",
              "bg-gradient-to-br from-muted to-muted/50",
              "border border-dashed border-border hover:border-primary/50 transition-colors"
            )}>
              {coverUrl ? (
                <img
                  src={coverUrl}
                  alt={folder.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground">
                  <Camera className="w-8 h-8 mb-2" />
                  <span className="text-sm">Add cover image</span>
                </div>
              )}
              {coverUrl && (
                <div className="absolute inset-0 bg-black/40 flex items-center justify-center opacity-0 hover:opacity-100 transition-opacity">
                  <Camera className="w-6 h-6 text-white" />
                  <span className="text-white ml-2 text-sm">Change cover</span>
                </div>
              )}
              {isUploadingCover && (
                <div className="absolute inset-0 bg-background/80 flex items-center justify-center">
                  <div className="w-6 h-6 border-2 border-primary border-t-transparent rounded-full animate-spin" />
                </div>
              )}
            </div>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handleCoverPick}
              disabled={isUploadingCover}
            />
          </label>
          {coverUrl && (
            <Button type="button" variant="ghost" size="sm" className="mt-2 h-11" onClick={() => setCropSource(coverUrl)}>
              <Crop className="w-4 h-4 mr-2" />
              Adjust cover
            </Button>
          )}
        </div>
      )}

      {/* Folder Contents */}
      {isLoading ? (
        <div className="grid grid-cols-3 gap-1 p-1">
          {[1, 2, 3].map((i) => (
            <div key={i} className="aspect-square bg-muted animate-pulse" />
          ))}
        </div>
      ) : folderPosts?.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center px-5">
          <div className="w-20 h-20 rounded-full border-2 border-muted-foreground/30 flex items-center justify-center mb-4">
            <ImageIcon className="w-10 h-10 text-muted-foreground/50" />
          </div>
          <h3 className="text-lg font-medium text-foreground mb-2">No items yet</h3>
          <p className="text-muted-foreground text-sm max-w-[250px] mb-4">
            Add photos or videos to this folder to showcase your work
          </p>
          {isOwner && (
            <div className="flex flex-col items-stretch gap-2">
              <Button onClick={() => mediaInputRef.current?.click()} disabled={isUploadingMedia}>
                <Upload className="w-4 h-4 mr-2" />
                Upload from phone
              </Button>
              <Button variant="outline" onClick={() => setShowAddPostsDialog(true)}>
                <Plus className="w-4 h-4 mr-2" />
                Add from Posts
              </Button>
            </div>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-3 gap-0.5 sm:gap-1">
          {folderPosts?.map((item, index) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              transition={{ delay: index * 0.02 }}
              className="aspect-square relative group overflow-hidden bg-muted"
            >
              <button type="button" className="absolute inset-0" aria-label={item.title || item.content || "Open item"} onClick={() => handleItemClick(item)} />
              {/* External Link Item */}
              {item.external_url ? (
                <>
                  {item.thumbnail_url ? (
                    <img
                      src={item.thumbnail_url}
                      alt={item.title || 'External work'}
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-primary/20 to-primary/5">
                      <ExternalLink className="w-8 h-8 text-primary/60" />
                    </div>
                  )}
                  <div className="absolute top-2 right-2">
                    <ExternalLink className="w-4 h-4 text-white drop-shadow-lg" />
                  </div>
                  {item.title && (
                    <div className="absolute bottom-0 left-0 right-0 p-2 bg-gradient-to-t from-black/70 to-transparent">
                      <p className="text-white text-xs font-medium truncate">{item.title}</p>
                    </div>
                  )}
                </>
              ) : embedFromPost(item) ? (
                <>
                  <EmbedThumbnail
                    embed={embedFromPost(item)!}
                    thumbnailUrl={item.embed_thumbnail_url}
                    title={item.embed_title || item.content}
                  />
                  <div className="absolute top-2 right-2">
                    <Play className="w-4 h-4 text-white drop-shadow-lg" fill="white" />
                  </div>
                </>
              ) : item.media_type === 'video' ? (
                <>
                  {item.source === 'post' ? (
                    <VideoTile post={item as unknown as ProfilePost} ownerId={isOwner ? item.user_id : undefined} />
                  ) : item.thumbnail_url ? (
                    <img src={item.thumbnail_url} alt={item.title || 'Video'} className="w-full h-full object-cover" loading="lazy" />
                  ) : (
                    <FeedVideo loop={false} src={item.media_url || undefined} className="w-full h-full object-cover" frameAt={1} />
                  )}
                  <div className="absolute top-2 right-2">
                    <Play className="w-4 h-4 text-white drop-shadow-lg" fill="white" />
                  </div>
                </>
              ) : (
                <img
                  src={item.media_url || undefined}
                  alt={item.content || 'Post'}
                  className="w-full h-full object-cover"
                  loading="lazy"
                />
              )}

              {isOwner && item.source === 'portfolio_item' && (
                <button
                  type="button"
                  className="absolute left-1 top-1 z-[2] flex h-11 w-11 items-center justify-center rounded-full bg-background/85 text-destructive"
                  aria-label={`Delete ${item.title || "item"}`}
                  onClick={() => setItemToDelete(item)}
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              )}
            </motion.div>
          ))}
        </div>
      )}

      {/* Add Posts Dialog */}
      <Dialog open={showAddPostsDialog} onOpenChange={setShowAddPostsDialog}>
        <DialogContent className="sm:max-w-lg max-h-[80vh]">
          <DialogHeader>
            <DialogTitle className="font-display">Add to {folder.name}</DialogTitle>
          </DialogHeader>

          {availablePosts.length === 0 ? (
            <div className="py-8 text-center text-muted-foreground">
              <ImageIcon className="w-12 h-12 mx-auto mb-3 opacity-40" />
              <p className="text-sm">No more posts to add</p>
              <p className="text-xs mt-1">All your posts are already in this folder or have no media</p>
              <Button
                className="mt-4"
                onClick={() => { setShowAddPostsDialog(false); mediaInputRef.current?.click(); }}
                disabled={isUploadingMedia}
              >
                <Upload className="w-4 h-4 mr-2" />
                Upload from phone
              </Button>
            </div>
          ) : (
            <>
              <ScrollArea className="h-[400px] -mx-6 px-6">
                <div className="grid grid-cols-3 gap-2">
                  {availablePosts.map((post) => (
                    <button
                      key={post.id}
                      type="button"
                      aria-pressed={selectedPosts.includes(post.id)}
                      aria-label={post.content || 'Post'}
                      onClick={() => togglePostSelection(post.id)}
                      className={cn(
                        "aspect-square relative rounded-lg overflow-hidden bg-muted",
                        "ring-2 transition-all",
                        selectedPosts.includes(post.id)
                          ? "ring-primary"
                          : "ring-transparent hover:ring-primary/50"
                      )}
                    >
                      {embedFromPost(post) ? (
                        <EmbedThumbnail
                          embed={embedFromPost(post)!}
                          thumbnailUrl={post.embed_thumbnail_url}
                          title={post.embed_title || post.content}
                        />
                      ) : post.media_type === 'video' ? (
                        <>
                          <VideoTile post={post} ownerId={isOwner ? post.user_id : undefined} />
                          <div className="absolute top-1 right-1">
                            <Play className="w-3 h-3 text-white drop-shadow-lg" fill="white" />
                          </div>
                        </>
                      ) : (
                        <img
                          src={post.media_url || undefined}
                          alt=""
                          className="w-full h-full object-cover"
                        />
                      )}

                      {selectedPosts.includes(post.id) && (
                        <div className="absolute inset-0 bg-primary/30 flex items-center justify-center">
                          <div className="w-6 h-6 bg-primary rounded-full flex items-center justify-center">
                            <Check className="w-4 h-4 text-primary-foreground" />
                          </div>
                        </div>
                      )}
                    </button>
                  ))}
                </div>
              </ScrollArea>

              <div className="flex justify-between items-center pt-4 border-t">
                <span className="text-sm text-muted-foreground">
                  {selectedPosts.length} selected
                </span>
                <Button
                  onClick={handleAddSelectedPosts}
                  disabled={selectedPosts.length === 0 || assignPostToFolder.isPending}
                >
                  Add to Folder
                </Button>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Add Link Dialog */}
      <Dialog open={showAddLinkDialog} onOpenChange={setShowAddLinkDialog}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display">Add External Work Link</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label htmlFor="link-title">Title</Label>
              <Input
                id="link-title"
                placeholder="e.g., Featured on Vogue, Music Video, etc."
                value={linkForm.title}
                onChange={(e) => setLinkForm(prev => ({ ...prev, title: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="link-url">URL *</Label>
              <Input
                id="link-url"
                placeholder="https://..."
                type="url"
                value={linkForm.url}
                onChange={(e) => setLinkForm(prev => ({ ...prev, url: e.target.value }))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="link-thumbnail">Thumbnail URL (optional)</Label>
              <Input
                id="link-thumbnail"
                placeholder="https://... (image URL for preview)"
                type="url"
                value={linkForm.thumbnailUrl}
                onChange={(e) => setLinkForm(prev => ({ ...prev, thumbnailUrl: e.target.value }))}
              />
              <p className="text-xs text-muted-foreground">
                Add an image URL for a visual preview in your portfolio grid
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAddLinkDialog(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleAddLink}
              disabled={!linkForm.url.trim() || addPortfolioItem.isPending}
            >
              {addPortfolioItem.isPending ? 'Adding...' : 'Add Link'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <CoverCropDialog
        source={cropSource}
        busy={isUploadingCover}
        onCancel={() => setCropSource(null)}
        onDone={saveCroppedCover}
      />
      <AlertDialog open={!!itemToDelete} onOpenChange={(open) => { if (!open) setItemToDelete(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this item?</AlertDialogTitle>
            <AlertDialogDescription>This removes it from your portfolio. This cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={deletePortfolioItem.isPending}
              onClick={() => {
                if (!itemToDelete) return;
                deletePortfolioItem.mutate(
                  { id: itemToDelete.id, folderId: folder.id },
                  { onSettled: () => setItemToDelete(null) },
                );
              }}
            >
              {deletePortfolioItem.isPending ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ReportDialog
        open={reportOpen}
        onOpenChange={setReportOpen}
        targetType="profile"
        targetId={userId}
      />
    </div>
  );
}
