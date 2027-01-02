import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { callRpc } from "@/lib/rpc";
import { jpegStorageName } from "@/lib/heicImage";
import { safeWebLink } from "@/lib/tripMoney";
import type {
  GroupBoardKind,
  GroupChatBoardItem,
  GroupChatDetails,
  GroupChatRole,
  GroupChatRoleRequest,
  GroupChatSubchat,
  GroupClaimStatus,
} from "@/lib/groupChatPlan";
import { isImageFile } from "@/lib/groupChatPlan";
import type { GroupChatRoleStyleRow, RoleStyle } from "@/lib/groupChatRoleStyles";

// Untyped table accessor for newly added group chat tables until generated DB types refresh.
interface UntypedQuery {
  select: (cols: string) => UntypedQuery;
  eq: (col: string, val: unknown) => UntypedQuery;
  order: (col: string, opts?: { ascending?: boolean }) => Promise<{ data: unknown; error: Error | null }>;
  maybeSingle: () => Promise<{ data: unknown; error: Error | null }>;
  upsert: (row: unknown, opts?: { onConflict?: string }) => Promise<{ error: Error | null }>;
  insert: (row: unknown) => Promise<{ error: Error | null }>;
  update: (patch: unknown) => { eq: (col: string, val: unknown) => Promise<{ error: Error | null }> };
  delete: () => { eq: (col: string, val: unknown) => Promise<{ error: Error | null }> };
  then: Promise<{ data: unknown; error: Error | null }>["then"];
}
const db = supabase as unknown as {
  from: (table: string) => UntypedQuery;
};

const MAX_MOODBOARD_FILE_BYTES = 50 * 1024 * 1024; // 50 MB

function safeFileExt(name: string, fallback = "bin"): string {
  const raw = name.split(".").pop()?.toLowerCase() || "";
  const clean = raw.replace(/[^a-z0-9]/g, "").slice(0, 10);
  return clean || fallback;
}

export function useGroupChatPlan(rootConversationId: string | null | undefined, enabled: boolean) {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const detailsKey = ["group-chat-details", rootConversationId];
  const boardKey = ["group-chat-board", rootConversationId];
  const rolesKey = ["group-chat-role-requests", rootConversationId];
  const openRolesKey = ["group-chat-roles", rootConversationId];
  const subchatsKey = ["group-chat-subchats", rootConversationId];
  const stylesKey = ["group-chat-role-styles", rootConversationId];

  const detailsQuery = useQuery({
    queryKey: detailsKey,
    enabled: enabled && !!rootConversationId,
    queryFn: async () => {
      if (!rootConversationId) return null;
      const { data, error } = await db
        .from("group_chat_details")
        .select("*")
        .eq("conversation_id", rootConversationId)
        .maybeSingle();
      if (error) throw error;
      return (data as unknown as GroupChatDetails | null) ?? null;
    },
  });

  const boardQuery = useQuery({
    queryKey: boardKey,
    enabled: enabled && !!rootConversationId,
    queryFn: async () => {
      if (!rootConversationId) return [] as GroupChatBoardItem[];
      const { data, error } = await db
        .from("group_chat_board_items")
        .select("*")
        .eq("conversation_id", rootConversationId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data as unknown as GroupChatBoardItem[]) ?? [];
    },
  });

  // Resolve private signed URLs for moodboard items stored in the private 'avatars' bucket.
  const privatePaths = (boardQuery.data ?? [])
    .filter((i) => i.kind === "moodboard" && !!i.file_path)
    .map((i) => i.file_path as string);

  const signedUrlsQuery = useQuery({
    queryKey: ["group-chat-board-signed-urls", rootConversationId, privatePaths.join("|")],
    enabled: enabled && !!rootConversationId && privatePaths.length > 0,
    staleTime: 45 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.storage
        .from("avatars")
        .createSignedUrls(privatePaths, 3600);
      if (error) throw error;
      const map: Record<string, string> = {};
      for (const row of data ?? []) {
        if (row.path && row.signedUrl) map[row.path] = row.signedUrl;
      }
      return map;
    },
  });

  const openRolesQuery = useQuery({
    queryKey: openRolesKey,
    enabled: enabled && !!rootConversationId,
    queryFn: async () => {
      if (!rootConversationId) return [] as GroupChatRole[];
      const { data, error } = await db
        .from("group_chat_roles")
        .select("*")
        .eq("conversation_id", rootConversationId)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data as unknown as GroupChatRole[]) ?? [];
    },
  });

  const roleRequestsQuery = useQuery({
    queryKey: rolesKey,
    enabled: enabled && !!rootConversationId,
    queryFn: async () => {
      if (!rootConversationId) return [] as GroupChatRoleRequest[];
      const { data, error } = await db
        .from("group_chat_role_requests")
        .select("*")
        .eq("conversation_id", rootConversationId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data as unknown as GroupChatRoleRequest[]) ?? [];
    },
  });

  const subchatsQuery = useQuery({
    queryKey: subchatsKey,
    enabled: enabled && !!rootConversationId && !!user,
    queryFn: async () => {
      if (!rootConversationId) return [] as GroupChatSubchat[];
      return (await callRpc<GroupChatSubchat[]>("group_chat_subchats", { p_parent: rootConversationId })) ?? [];
    },
  });

  const stylesQuery = useQuery({
    queryKey: stylesKey,
    enabled: enabled && !!rootConversationId,
    queryFn: async () => {
      if (!rootConversationId) return [] as GroupChatRoleStyleRow[];
      const { data, error } = await db
        .from("group_chat_role_styles")
        .select("role_key, style")
        .eq("conversation_id", rootConversationId);
      if (error) throw error;
      return (data as unknown as GroupChatRoleStyleRow[]) ?? [];
    },
  });

  const setRoleStyle = useMutation({
    mutationFn: async ({ title, style }: { title: string; style: RoleStyle }) => {
      if (!rootConversationId) throw new Error("Missing group chat");
      return callRpc<string>("group_chat_set_role_style", {
        p_conversation: rootConversationId,
        p_title: title,
        p_style: style,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: stylesKey });
      toast.success("Role style updated");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveDetails = useMutation({
    mutationFn: async (patch: { event_date?: string | null; event_time?: string | null; notes?: string | null }) => {
      if (!rootConversationId) throw new Error("Missing group chat");
      const { error } = await db.from("group_chat_details").upsert(
        {
          conversation_id: rootConversationId,
          event_date: patch.event_date || null,
          event_time: patch.event_time?.trim() || null,
          notes: patch.notes?.trim() || null,
          updated_by: user?.id ?? null,
          updated_at: new Date().toISOString(),
        } as never,
        { onConflict: "conversation_id" },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: detailsKey });
      toast.success("Details saved");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const addBoardItem = useMutation({
    mutationFn: async (row: {
      kind: GroupBoardKind;
      title: string;
      detail?: string | null;
      image_url?: string | null;
      map_url?: string | null;
    }) => {
      if (!rootConversationId) throw new Error("Missing group chat");
      const { error } = await db.from("group_chat_board_items").insert({
        conversation_id: rootConversationId,
        kind: row.kind,
        title: row.title,
        detail: row.detail?.trim() || null,
        image_url: row.image_url || null,
        map_url: row.map_url?.trim() || null,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: boardKey });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Upload any moodboard image or document into the private 'avatars' bucket under {uid}/group-board/{conv}/.
  const uploadMoodboardAsset = useMutation({
    mutationFn: async ({ file, caption, forceType }: { file: File; caption?: string; forceType?: "image" | "file" }) => {
      if (!user || !rootConversationId) throw new Error("Sign in first");
      if (file.size > MAX_MOODBOARD_FILE_BYTES) {
        throw new Error("Files must be 50 MB or smaller");
      }
      const asImage = forceType === "image" || (forceType !== "file" && isImageFile(file.name, file.type));
      const ext = safeFileExt(file.name, asImage ? "jpg" : "bin");
      const rawPath = `${user.id}/group-board/${rootConversationId}/${crypto.randomUUID()}.${ext}`;
      const path = asImage ? jpegStorageName(rawPath, file.type) : rawPath;
      const { error: uploadError } = await supabase.storage.from("avatars").upload(path, file, {
        contentType: file.type || "application/octet-stream",
      });
      if (uploadError) throw uploadError;
      const title = caption?.trim() || file.name.replace(/\.[^.]+$/, "").slice(0, 140) || (asImage ? "Moodboard image" : file.name.slice(0, 140));
      const { error } = await db.from("group_chat_board_items").insert({
        conversation_id: rootConversationId,
        kind: "moodboard",
        item_type: asImage ? "image" : "file",
        title,
        file_path: path,
        file_name: file.name.slice(0, 200),
        file_mime: (file.type || "application/octet-stream").slice(0, 120),
        file_size: file.size,
      } as never);
      if (error) {
        void supabase.storage.from("avatars").remove([path]);
        throw error;
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: boardKey });
      toast.success("Added to moodboard");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const addMoodboardLink = useMutation({
    mutationFn: async ({ url, title }: { url: string; title?: string }) => {
      if (!rootConversationId) throw new Error("Missing group chat");
      const safe = safeWebLink(url.trim());
      if (!safe) throw new Error("Enter a valid http:// or https:// link");
      let fallbackTitle = safe;
      try {
        fallbackTitle = new URL(safe).hostname.replace(/^www\./i, "");
      } catch {
        // keep safe url
      }
      const { error } = await db.from("group_chat_board_items").insert({
        conversation_id: rootConversationId,
        kind: "moodboard",
        item_type: "link",
        title: (title?.trim() || fallbackTitle).slice(0, 160),
        link_url: safe,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: boardKey });
      toast.success("Link added to moodboard");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const updateBoardItem = useMutation({
    mutationFn: async ({
      id,
      patch,
    }: {
      id: string;
      patch: Partial<{
        done: boolean;
        title: string;
        detail: string | null;
        claimed_by: string | null;
        claim_status: GroupClaimStatus;
      }>;
    }) => {
      const { error } = await db.from("group_chat_board_items").update(patch as never).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: boardKey });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteBoardItem = useMutation({
    mutationFn: async (id: string) => {
      const target = (boardQuery.data ?? []).find((i) => i.id === id);
      const { error } = await db.from("group_chat_board_items").delete().eq("id", id);
      if (error) throw error;
      if (target?.file_path) {
        void supabase.storage.from("avatars").remove([target.file_path]);
      }
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: boardKey });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  // Organizer-defined open roles
  const createRole = useMutation({
    mutationFn: async (input: { role_name: string; description?: string | null; slots_available?: number; style?: RoleStyle }) => {
      if (!rootConversationId || !user) throw new Error("Missing group chat");
      const { error } = await db.from("group_chat_roles").insert({
        conversation_id: rootConversationId,
        role_name: input.role_name.trim(),
        description: input.description?.trim() || null,
        slots_available: Math.max(1, Math.min(50, Math.floor(input.slots_available ?? 1))),
        style: input.style ?? "purple",
        created_by: user.id,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: openRolesKey }),
        queryClient.invalidateQueries({ queryKey: stylesKey }),
      ]);
      toast.success("Role added");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteRole = useMutation({
    mutationFn: async (roleId: string) => {
      const { error } = await db.from("group_chat_roles").delete().eq("id", roleId);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: openRolesKey });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const applyForRole = useMutation({
    mutationFn: async (roleId: string) => callRpc<string>("group_chat_apply_for_role", { p_role_id: roleId }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: rolesKey });
      toast.success("Applied — waiting on organizer approval");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const requestRole = useMutation({
    mutationFn: async (title: string) => {
      if (!rootConversationId) throw new Error("Missing group chat");
      return callRpc<string>("group_chat_request_role", {
        p_conversation: rootConversationId,
        p_title: title,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: rolesKey });
      toast.success("Role requested — waiting on organizer approval");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const cancelRoleRequest = useMutation({
    mutationFn: async (requestId: string) => {
      const { error } = await db.from("group_chat_role_requests").delete().eq("id", requestId);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: rolesKey });
      toast.success("Role request canceled");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const reviewRoleRequest = useMutation({
    mutationFn: async ({ requestId, approve, style }: { requestId: string; approve: boolean; style?: RoleStyle | null }) =>
      callRpc<string>("group_chat_review_role_request", {
        p_request_id: requestId,
        p_approve: approve,
        ...(style ? { p_style: style } : {}),
      }),
    onSuccess: async (_, vars) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: rolesKey }),
        queryClient.invalidateQueries({ queryKey: openRolesKey }),
        queryClient.invalidateQueries({ queryKey: stylesKey }),
        queryClient.invalidateQueries({ queryKey: ["conversations"] }),
      ]);
      toast.success(vars.approve ? "Role approved" : "Role request declined");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const setCoOrganizer = useMutation({
    mutationFn: async ({ userId, promote }: { userId: string; promote: boolean }) => {
      if (!rootConversationId) throw new Error("Missing group chat");
      return callRpc<string>("group_chat_set_organizer", {
        p_conversation: rootConversationId,
        p_user: userId,
        p_promote: promote,
      });
    },
    onSuccess: async (_, vars) => {
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
      toast.success(vars.promote ? "Promoted to co-organizer" : "Removed co-organizer");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return {
    details: detailsQuery.data ?? null,
    items: boardQuery.data ?? [],
    signedUrls: signedUrlsQuery.data ?? {},
    openRoles: openRolesQuery.data ?? [],
    roleRequests: roleRequestsQuery.data ?? [],
    subchats: subchatsQuery.data ?? [],
    roleStyles: stylesQuery.data ?? [],
    setRoleStyle,
    isLoading: detailsQuery.isLoading || boardQuery.isLoading,
    saveDetails,
    addBoardItem,
    uploadMoodboardPhoto: uploadMoodboardAsset,
    uploadMoodboardAsset,
    addMoodboardLink,
    updateBoardItem,
    deleteBoardItem,
    createRole,
    deleteRole,
    applyForRole,
    requestRole,
    cancelRoleRequest,
    reviewRoleRequest,
    setCoOrganizer,
  };
}
