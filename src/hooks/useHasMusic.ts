import { useMusicProfile } from "@/hooks/useMusicProfile";
import { useExclusiveTracks } from "@/hooks/useExclusiveMusic";

/** True once a person has linked music or posted a track. Same rule the profile music card used. */
export const useHasMusic = (userId?: string) => {
  const { musicProfile, isLoading } = useMusicProfile(userId);
  const { tracks, isLoading: tracksLoading } = useExclusiveTracks(userId || musicProfile?.user_id);
  return { hasMusic: !!musicProfile || tracks.length > 0, isLoading: isLoading || tracksLoading };
};
