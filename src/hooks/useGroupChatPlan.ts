import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { callRpc } from "@/lib/rpc";
import { jpegStorageName } from "@/lib/heicImage";
import type {
  GroupBoardKind,
  GroupChatBoardItem,
  GroupChatDetails,
  GroupChatRoleRequest,
  GroupChatSubchat,
  GroupClaimStatus,
} from "@/lib/groupChatPlan";
import type { GroupChatRoleStyleRow, RoleStyle } from "@/lib/groupChatRoleStyles";

interface UntypedResult<T = unknown> {
  data: T | null;
  error: Error | null;
}

interface UntypedBuilder {
  select: (cols: string) => {
    eq: (col: string, val: string) => {
      maybeSingle: () => Promise<UntypedResult>;
      order: (col: string, opts?: { ascending?: boolean }) => Promise<UntypedResult>;
    };
  };
  upsert: (row: unknown, opts?: { onConflict?: string }) => Promise<UntypedResult>;
  insert: (row: unknown) => Promise<UntypedResult>;
  update: (row: unknown) => { eq: (col: string, val: string) => Promise<UntypedResult> };
  delete: () => { eq: (col: string, val: string) => Promise<UntypedResult> };
}

const db = supabase as unknown as { from: (table: string) => UntypedBuilder };

export function useGroupChatPlan(rootConversationId: string | null | undefined, enabled: boolean) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const active = Boolean(enabled && rootConversationId && user);

  const detailsKey = ["group-chat-details", rootConversationId];
  const boardKey = ["group-chat-board", rootConversationId];
  const rolesKey = ["group-chat-role-requests", rootConversationId];
  const subchatsKey = ["group-chat-subchats", rootConversationId];
  const stylesKey = ["group-chat-role-styles", rootConversationId];

  const detailsQuery = useQuery({
    queryKey: detailsKey,
    enabled: active,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db
        .from("group_chat_details")
        .select("*")
        .eq("conversation_id", rootConversationId!)
        .maybeSingle();
      if (error) throw error;
      return (data as unknown as GroupChatDetails | null) ?? null;
    },
  });

  const boardQuery = useQuery({
    queryKey: boardKey,
    enabled: active,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db
        .from("group_chat_board_items")
        .select("*")
        .eq("conversation_id", rootConversationId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data as unknown as GroupChatBoardItem[]) ?? [];
    },
  });

  const roleRequestsQuery = useQuery({
    queryKey: rolesKey,
    enabled: active,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db
        .from("group_chat_role_requests")
        .select("*")
        .eq("conversation_id", rootConversationId!)
        .order("created_at", { ascending: true });
      if (error) throw error;
      return (data as unknown as GroupChatRoleRequest[]) ?? [];
    },
  });

  const subchatsQuery = useQuery({
    queryKey: subchatsKey,
    enabled: active,
    retry: false,
    queryFn: async () => {
      const rows = await callRpc<GroupChatSubchat[]>("group_chat_subchats", {
        p_parent: rootConversationId!,
      });
      return rows ?? [];
    },
  });

  const stylesQuery = useQuery({
    queryKey: stylesKey,
    enabled: active,
    retry: false,
    queryFn: async () => {
      const { data, error } = await db
        .from("group_chat_role_styles")
        .select("conversation_id, role_key, style")
        .eq("conversation_id", rootConversationId!)
        .order("role_key", { ascending: true });
      if (error) throw error;
      return (data as unknown as GroupChatRoleStyleRow[]) ?? [];
    },
  });

  const setRoleStyle = useMutation({
    mutationFn: async ({ title, style }: { title: string; style: RoleStyle }) => {
      if (!rootConversationId) throw new Error("Missing group chat");
      return callRpc<string | null>("group_chat_set_role_style", {
        p_conversation: rootConversationId,
        p_title: title,
        p_style: style,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: stylesKey });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveDetails = useMutation({
    mutationFn: async (patch: { event_date?: string | null; event_time?: string | null; notes?: string | null }) => {
      if (!rootConversationId || !user) throw new Error("Sign in first");
      const { error } = await db.from("group_chat_details").upsert(
        {
          conversation_id: rootConversationId,
          event_date: patch.event_date || null,
          event_time: patch.event_time?.trim() || null,
          notes: patch.notes?.trim() || null,
          updated_by: user.id,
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

  const uploadMoodboardPhoto = useMutation({
    mutationFn: async ({ file, caption }: { file: File; caption?: string }) => {
      if (!user || !rootConversationId) throw new Error("Sign in first");
      const ext = file.name.split(".").pop() || "jpg";
      const path = jpegStorageName(
        `${user.id}/group-board/${rootConversationId}/${crypto.randomUUID()}.${ext}`,
        file.type,
      );
      const { error: uploadError } = await supabase.storage.from("media").upload(path, file);
      if (uploadError) throw uploadError;
      const url = supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
      const title = caption?.trim() || file.name.replace(/\.[^.]+$/, "").slice(0, 140) || "Moodboard image";
      const { error } = await db.from("group_chat_board_items").insert({
        conversation_id: rootConversationId,
        kind: "moodboard",
        title,
        image_url: url,
      } as never);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: boardKey });
      toast.success("Added to moodboard");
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
      const { error } = await db.from("group_chat_board_items").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: boardKey });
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
    roleRequests: roleRequestsQuery.data ?? [],
    subchats: subchatsQuery.data ?? [],
    roleStyles: stylesQuery.data ?? [],
    setRoleStyle,
    isLoading: detailsQuery.isLoading || boardQuery.isLoading,
    saveDetails,
    addBoardItem,
    uploadMoodboardPhoto,
    updateBoardItem,
    deleteBoardItem,
    requestRole,
    cancelRoleRequest,
    reviewRoleRequest,
    setCoOrganizer,
  };
}
