import { useQuery } from "@tanstack/react-query";
import { discovery } from "@/lib/creativeDiscovery";

/** Sub chats of a trip: all of them for the organizer, mine for everyone else. Quiet before the migration. */
export function useTripSubchats(tripId: string | null | undefined) {
  return useQuery({
    queryKey: ["trip-subchats", tripId],
    queryFn: () => discovery.tripSubchats(tripId!),
    enabled: !!tripId,
    retry: false,
  });
}
