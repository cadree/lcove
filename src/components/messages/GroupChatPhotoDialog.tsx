import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CoverCropDialog } from "@/components/media/CoverCropDialog";
import { supabase } from "@/integrations/supabase/client";
import { errorMessage } from "@/lib/errorMessage";
import { groupPhotoPath, newGroupPhotoPath } from "@/lib/groupChatPhoto";
import { heicToJpeg, isHeicImage } from "@/lib/heicImage";
import { callRpc } from "@/lib/rpc";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId: string;
  name: string;
  photoUrl: string | null;
}

export function GroupChatPhotoDialog({ open, onOpenChange, conversationId, name, photoUrl }: Props) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [cropSource, setCropSource] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    if (busy) return;
    setCropSource(null);
    setError(null);
    onOpenChange(false);
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    const heic = isHeicImage(file.name, file.type);
    if (!heic && !file.type.startsWith("image/")) {
      setError("Choose a photo in JPEG, PNG or another image format.");
      return;
    }
    if (file.size > 25 * 1024 * 1024) {
      setError("Choose a photo smaller than 25 MB.");
      return;
    }
    setBusy(true);
    try {
      setCropSource(heic ? await heicToJpeg(file, file.name) : file);
    } catch (e) {
      setError(errorMessage(e, "Could not open that photo."));
    } finally {
      setBusy(false);
    }
  };

  const save = async (blob: Blob | null) => {
    setBusy(true);
    setError(null);
    const path = blob ? newGroupPhotoPath(conversationId) : null;
    let uploaded = false;
    try {
      let url: string | null = null;
      if (blob && path) {
        const { error: uploadError } = await supabase.storage.from("media").upload(path, blob, {
          contentType: "image/jpeg",
          upsert: false,
        });
        if (uploadError) throw uploadError;
        uploaded = true;
        url = supabase.storage.from("media").getPublicUrl(path).data.publicUrl;
      }
      const result = await callRpc<{ avatar_url: string | null; previous_url: string | null }>(
        "group_chat_set_photo",
        { p_conversation: conversationId, p_path: path, p_url: url },
      );
      queryClient.setQueriesData<unknown>({ queryKey: ["conversations"] }, (old: unknown) =>
        Array.isArray(old)
          ? old.map((c: { id?: string }) =>
              c && c.id === conversationId ? { ...c, avatar_url: result.avatar_url } : c,
            )
          : old,
      );
      await queryClient.invalidateQueries({ queryKey: ["conversations"] });
      const previous = groupPhotoPath(result.previous_url, conversationId);
      if (previous && previous !== path) {
        void supabase.storage.from("media").remove([previous]);
      }
      setCropSource(null);
      onOpenChange(false);
    } catch (e) {
      if (uploaded && path) void supabase.storage.from("media").remove([path]);
      const message = errorMessage(e, "Could not change the group photo.");
      setError(message);
      if (blob) toast.error(message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/*,.heic,.heif"
        className="hidden"
        data-testid="group-photo-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          void pick(file);
        }}
      />
      <Dialog open={open && !cropSource} onOpenChange={(next) => { if (!next) close(); }}>
        <DialogContent data-testid="group-photo-dialog" className="w-[calc(100%-1.5rem)] sm:max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-display">Group photo</DialogTitle>
            <DialogDescription>Everyone in this group sees this photo in their Messages list and at the top of the chat.</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center gap-4">
            <Avatar className="h-28 w-28">
              <AvatarImage src={photoUrl || undefined} alt={name} />
              <AvatarFallback className="bg-muted text-2xl text-muted-foreground">
                {name.charAt(0).toUpperCase()}
              </AvatarFallback>
            </Avatar>
            {error && <p role="alert" className="text-center text-sm text-destructive">{error}</p>}
            <div className="flex w-full flex-col gap-2">
              <Button type="button" disabled={busy} onClick={() => inputRef.current?.click()} data-testid="group-photo-choose">
                {busy && !photoUrl ? "Opening photo…" : photoUrl ? "Change photo" : "Choose photo"}
              </Button>
              {photoUrl && (
                <Button type="button" variant="outline" disabled={busy} onClick={() => void save(null)} data-testid="group-photo-remove">
                  Remove photo
                </Button>
              )}
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <CoverCropDialog
        circular
        source={open ? cropSource : null}
        busy={busy}
        onCancel={close}
        onDone={(blob) => save(blob)}
      />
    </>
  );
}
