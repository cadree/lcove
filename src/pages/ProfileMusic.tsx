import { useParams } from "react-router-dom";
import PageLayout from "@/components/layout/PageLayout";
import { ProfileMusicPanel } from "@/components/music/ProfileMusicPanel";

/** The full music page. The profile's Music tab shows the same panel. */
const ProfileMusic = () => {
  const { userId } = useParams<{ userId: string }>();
  return (
    <PageLayout showNotificationBell={false}>
      <ProfileMusicPanel userId={userId} variant="page" />
    </PageLayout>
  );
};

export default ProfileMusic;
