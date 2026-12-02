import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import type { Json } from "@/integrations/supabase/types";
import { cleanCreditName } from "@/lib/musicView";

export interface PlatformLink {
  platform: string;
  url: string;
  label?: string;
}

export interface TrackInfo {
  name: string;
  album_name?: string;
  album_image?: string;
  preview_url?: string;
  spotify_url?: string;
  apple_music_url?: string;
}

export interface AlbumInfo {
  name: string;
  image_url?: string;
  release_date?: string;
  type?: string;
  spotify_url?: string;
  apple_music_url?: string;
}

export interface MusicProfile {
  id: string;
  user_id: string;
  spotify_artist_id?: string;
  spotify_artist_url?: string;
  apple_music_artist_id?: string;
  apple_music_artist_url?: string;
  display_name?: string;
  artist_image_url?: string;
  genres?: string[];
  top_tracks?: TrackInfo[];
  albums?: AlbumInfo[];
  latest_release?: Record<string, unknown>;
  platform_links?: PlatformLink[];
  created_at: string;
  updated_at: string;
}

export const useMusicProfile = (userId?: string) => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const targetUserId = userId || user?.id;

  const { data: musicProfile, isLoading } = useQuery({
    queryKey: ["music-profile", targetUserId],
    queryFn: async () => {
      if (!targetUserId) return null;

      const { data, error } = await supabase
        .from("music_profiles")
        .select("*")
        .eq("user_id", targetUserId)
        .maybeSingle();

      if (error) throw error;
      if (data) {
        return {
          id: data.id,
          user_id: data.user_id,
          spotify_artist_id: data.spotify_artist_id,
          spotify_artist_url: data.spotify_artist_url,
          apple_music_artist_id: data.apple_music_artist_id,
          apple_music_artist_url: data.apple_music_artist_url,
          display_name: data.display_name,
          artist_image_url: data.artist_image_url,
          genres: data.genres as string[] | undefined,
          top_tracks: (data.top_tracks as unknown as TrackInfo[]) || [],
          albums: (data.albums as unknown as AlbumInfo[]) || [],
          latest_release: data.latest_release as Record<string, unknown> | undefined,
          platform_links: (data.platform_links as unknown as PlatformLink[]) || [],
          created_at: data.created_at,
          updated_at: data.updated_at,
        } as MusicProfile;
      }
      return null;
    },
    enabled: !!targetUserId,
  });

  const saveMusicProfile = useMutation({
    mutationFn: async (profileData: Partial<MusicProfile>) => {
      if (!user) throw new Error("Not authenticated");

      // Guard: never persist a URL into display_name
      const safeName = profileData.display_name && /^https?:\/\//i.test(profileData.display_name)
        ? null
        : profileData.display_name;

      const dataToSave: Record<string, unknown> = {
        spotify_artist_id: profileData.spotify_artist_id,
        spotify_artist_url: profileData.spotify_artist_url,
        apple_music_artist_id: profileData.apple_music_artist_id,
        apple_music_artist_url: profileData.apple_music_artist_url,
        display_name: safeName,
        artist_image_url: profileData.artist_image_url,
        genres: profileData.genres,
        top_tracks: profileData.top_tracks as unknown as Json,
        albums: profileData.albums as unknown as Json,
        latest_release: profileData.latest_release as unknown as Json,
        platform_links: profileData.platform_links as unknown as Json,
      };

      // One upsert on the user_id unique key: no read-then-write race when Save is tapped
      // twice, and no insert that collides because the first read failed.
      const { error } = await supabase
        .from("music_profiles")
        .upsert({ user_id: user.id, ...dataToSave }, { onConflict: "user_id" });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["music-profile", user?.id] });
      toast.success("Music profile saved!");
    },
    onError: (error) => {
      const detail = error instanceof Error && error.message ? `: ${error.message}` : "";
      toast.error(`Couldn't save your music${detail}. Check your connection and try again.`);
      console.error(error);
    },
  });

  const updateDisplayName = useMutation({
    mutationFn: async (raw: string) => {
      if (!user) throw new Error("Not authenticated");
      const safeName = cleanCreditName(raw);
      if (!safeName) throw new Error("Use an artist or band name, not a link.");
      // Update only the name so a rename cannot clear links, photo, or catalog JSON.
      const { data: existing, error: readError } = await supabase
        .from("music_profiles")
        .select("id")
        .eq("user_id", user.id)
        .maybeSingle();
      if (readError) throw readError;
      if (existing) {
        const { error } = await supabase
          .from("music_profiles")
          .update({ display_name: safeName })
          .eq("user_id", user.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("music_profiles")
          .insert({ user_id: user.id, display_name: safeName });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["music-profile", user?.id] });
      toast.success("Name saved");
    },
    onError: (error) => {
      const detail = error instanceof Error && error.message ? `: ${error.message}` : "";
      toast.error(`Couldn't save the name${detail}.`);
    },
  });

  const deleteMusicProfile = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Not authenticated");
      const { error } = await supabase
        .from("music_profiles")
        .delete()
        .eq("user_id", user.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["music-profile", user?.id] });
      toast.success("Music profile removed");
    },
    onError: (error) => {
      toast.error("Failed to remove music profile");
      console.error(error);
    },
  });

  const isOwner = user?.id === targetUserId;

  return {
    musicProfile,
    isLoading,
    saveMusicProfile,
    updateDisplayName,
    deleteMusicProfile,
    isOwner,
  };
};
