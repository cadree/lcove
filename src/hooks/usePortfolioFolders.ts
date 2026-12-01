import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert } from '@/integrations/supabase/types';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';

export interface PortfolioFolder {
  id: string;
  user_id: string;
  name: string;
  description: string | null;
  cover_image_url: string | null;
  display_order: number;
  is_featured: boolean;
  created_at: string;
  updated_at: string;
  post_count?: number;
}

export interface CreateFolderInput {
  name: string;
  description?: string;
  cover_image_url?: string;
  is_featured?: boolean;
}

export function usePortfolioFolders(userId?: string) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const targetUserId = userId || user?.id;

  const foldersQuery = useQuery({
    queryKey: ['portfolio-folders', targetUserId],
    queryFn: async () => {
      if (!targetUserId) return [];

      const { data: folders, error } = await supabase
        .from('portfolio_folders')
        .select('*')
        .eq('user_id', targetUserId)
        .order('display_order', { ascending: true });

      if (error) throw error;

      // Get item counts for each folder (from both posts and portfolio_items)
      const folderIds = folders.map(f => f.id);
      if (folderIds.length > 0) {
        // Count posts assigned to folders
        const { data: posts } = await supabase
          .from('posts')
          .select('folder_id')
          .in('folder_id', folderIds);

        // Count portfolio_items (direct uploads + external links)
        const { data: portfolioItems } = await supabase
          .from('portfolio_items')
          .select('folder_id')
          .in('folder_id', folderIds);

        const counts: Record<string, number> = {};
        
        // Count posts
        posts?.forEach(p => {
          if (p.folder_id) {
            counts[p.folder_id] = (counts[p.folder_id] || 0) + 1;
          }
        });
        
        // Count portfolio items
        portfolioItems?.forEach(p => {
          if (p.folder_id) {
            counts[p.folder_id] = (counts[p.folder_id] || 0) + 1;
          }
        });

        return folders.map(f => ({
          ...f,
          post_count: counts[f.id] || 0
        })) as PortfolioFolder[];
      }

      return folders.map(f => ({ ...f, post_count: 0 })) as PortfolioFolder[];
    },
    enabled: !!targetUserId,
  });

  const createFolder = useMutation({
    mutationFn: async (input: CreateFolderInput) => {
      if (!user) throw new Error('Not authenticated');

      const { data, error } = await supabase
        .from('portfolio_folders')
        .insert({
          user_id: user.id,
          name: input.name,
          description: input.description || null,
          cover_image_url: input.cover_image_url || null,
          is_featured: input.is_featured || false,
        })
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portfolio-folders', user?.id] });
      toast.success('Folder created!');
    },
    onError: (error) => {
      console.error('Error creating folder:', error);
      toast.error('Failed to create folder');
    },
  });

  const updateFolder = useMutation({
    mutationFn: async ({ id, ...updates }: Partial<PortfolioFolder> & { id: string }) => {
      if (!user) throw new Error('Not authenticated');

      const { error } = await supabase
        .from('portfolio_folders')
        .update(updates)
        .eq('id', id)
        .eq('user_id', user.id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portfolio-folders', user?.id] });
      toast.success('Folder updated!');
    },
    onError: (error) => {
      console.error('Error updating folder:', error);
      toast.error('Failed to update folder');
    },
  });

  const deleteFolder = useMutation({
    mutationFn: async (folderId: string) => {
      if (!user) throw new Error('Not authenticated');

      // First, unassign posts from this folder
      await supabase
        .from('posts')
        .update({ folder_id: null })
        .eq('folder_id', folderId);

      const { error } = await supabase
        .from('portfolio_folders')
        .delete()
        .eq('id', folderId)
        .eq('user_id', user.id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portfolio-folders', user?.id] });
      toast.success('Folder deleted!');
    },
    onError: (error) => {
      console.error('Error deleting folder:', error);
      toast.error('Failed to delete folder');
    },
  });

  const assignPostToFolder = useMutation({
    mutationFn: async ({ postId, folderId }: { postId: string; folderId: string | null }) => {
      if (!user) throw new Error('Not authenticated');

      const { error } = await supabase
        .from('posts')
        .update({ folder_id: folderId })
        .eq('id', postId)
        .eq('user_id', user.id);

      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['portfolio-folders', user?.id] });
      queryClient.invalidateQueries({ queryKey: ['profile-posts'] });
      // The open folder lists its posts from this cache; without this it kept showing "0 items".
      queryClient.invalidateQueries({ queryKey: ['folder-posts'] });
      toast.success('Post moved!');
    },
    onError: (error) => {
      console.error('Error moving post:', error);
      toast.error('Failed to move post');
    },
  });

  return {
    folders: foldersQuery.data || [],
    isLoading: foldersQuery.isLoading,
    createFolder,
    updateFolder,
    deleteFolder,
    assignPostToFolder,
  };
}

export interface PortfolioItem {
  id: string;
  user_id: string;
  media_url: string | null;
  media_type: string;
  content: string;
  created_at: string;
  folder_id: string;
  external_url?: string | null;
  thumbnail_url?: string | null;
  title?: string;
  embed_provider?: string | null;
  embed_video_id?: string | null;
  embed_hash?: string | null;
  embed_thumbnail_url?: string | null;
  embed_title?: string | null;
  source: 'post' | 'portfolio_item';
}

export function useFolderPosts(folderId: string | null, userId?: string) {
  return useQuery({
    queryKey: ['folder-posts', folderId, userId],
    queryFn: async () => {
      if (!folderId || !userId) return [];

      // Fetch posts assigned to this folder
      const { data: posts, error: postsError } = await supabase
        .from('posts')
        .select('*')
        .eq('folder_id', folderId)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (postsError) throw postsError;

      // Fetch portfolio items (direct uploads + external links) for this folder
      const { data: items, error: itemsError } = await supabase
        .from('portfolio_items')
        .select('*')
        .eq('folder_id', folderId)
        .eq('user_id', userId)
        .order('created_at', { ascending: false });

      if (itemsError) throw itemsError;

      // Combine and sort by created_at
      const combined: PortfolioItem[] = [
        ...(posts || []).map(p => ({ 
          ...p, 
          source: 'post' as const 
        })),
        ...(items || []).map(i => ({ 
          id: i.id,
          user_id: i.user_id,
          media_url: i.media_url,
          media_type: i.media_type || 'link',
          content: i.description || i.title || '',
          title: i.title,
          created_at: i.created_at,
          folder_id: folderId,
          external_url: i.external_url,
          thumbnail_url: i.thumbnail_url,
          source: 'portfolio_item' as const
        })),
      ].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());

      return combined;
    },
    enabled: !!folderId && !!userId,
  });
}

export function useAddPortfolioItem(userId?: string) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const targetUserId = userId || user?.id;

  return useMutation({
    mutationFn: async (input: {
      folder_id: string;
      title?: string;
      description?: string;
      media_url?: string;
      media_type?: string;
      external_url?: string;
      thumbnail_url?: string;
    }) => {
      if (!user) throw new Error('Not authenticated');

      const { data, error } = await supabase
        .from('portfolio_items')
        .insert({
          user_id: user.id,
          folder_id: input.folder_id,
          title: input.title || null,
          description: input.description || null,
          media_url: input.media_url || null,
          media_type: input.media_type || 'link',
          external_url: input.external_url || null,
          thumbnail_url: input.thumbnail_url || null,
        } as unknown as TablesInsert<'portfolio_items'>)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ['folder-posts', variables.folder_id, targetUserId] });
      queryClient.invalidateQueries({ queryKey: ['portfolio-folders', targetUserId] });
      toast.success('Item added to portfolio!');
    },
    onError: (error) => {
      console.error('Error adding portfolio item:', error);
      toast.error('Failed to add item');
    },
  });
}

export function useDeletePortfolioItem(userId?: string) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const targetUserId = userId || user?.id;

  return useMutation({
    mutationFn: async ({ id, folderId }: { id: string; folderId: string }) => {
      if (!user) throw new Error('Not authenticated');
      const { error } = await supabase
        .from('portfolio_items')
        .delete()
        .eq('id', id)
        .eq('user_id', user.id);
      if (error) throw error;
      return folderId;
    },
    onSuccess: (folderId) => {
      queryClient.invalidateQueries({ queryKey: ['folder-posts', folderId, targetUserId] });
      queryClient.invalidateQueries({ queryKey: ['portfolio-folders', targetUserId] });
      toast.success('Item deleted');
    },
    onError: () => {
      toast.error('Could not delete that item');
    },
  });
}
