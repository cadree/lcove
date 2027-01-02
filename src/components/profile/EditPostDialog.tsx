import { useEffect, useId, useState } from "react";
import { Loader2 } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { InlineError } from "@/components/ui/inline-error";
import { writeError } from "@/lib/writeError";
import { assertCleanText, OBJECTIONABLE_MESSAGE } from "@/lib/objectionableText";
import { VideoCoverPicker, type CoverChoice } from "@/components/media/VideoCoverPicker";
import { usePosts } from "@/hooks/usePosts";
import { MediaArrangeEditor, type ArrangeItem } from "@/components/media/MediaArrangeEditor";
import { postMediaItems, type PostMediaItem } from "@/lib/postMedia";
import { embedFromPost, type StoredEmbedFields } from "@/lib/videoEmbed";

export interface EditablePost extends StoredEmbedFields {
  id: string;
  content: string | null;
  media_url: string | null;
  media_type: string | null;
  thumbnail_url?: string | null;
  media_items?: unknown;
}

interface Props {
  post: EditablePost;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type EditItem = ArrangeItem & { item: PostMediaItem };

function editItems(post: EditablePost): EditItem[] {
  if (embedFromPost(post)) return [];
  return postMediaItems(post).map((item, index) => ({
    key: `${index}:${item.url}`,
    src: item.url,
    type: item.type,
    poster: item.thumbnail_url ?? null,
    focus_x: item.focus_x,
    focus_y: item.focus_y,
    fit: item.fit,
    item,
  }));
}

function layoutKey(items: EditItem[]): string {
  return items.map((entry) => `${entry.key}|${entry.focus_x}|${entry.focus_y}|${entry.fit}`).join(",");
}

/** Edit a post's caption, the cover of a video post, and the order and framing of its photos and videos. */
export function EditPostDialog({ post, open, onOpenChange }: Props) {
  const { updatePost } = usePosts();
  const [caption, setCaption] = useState(post.content ?? "");
  const [cover, setCover] = useState<CoverChoice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [media, setMedia] = useState<EditItem[]>(() => editItems(post));
  const [framing, setFraming] = useState<string | null>(null);
  const errorId = useId();
  const original = editItems(post);
  // The cover belongs to the first item, so it is offered while a video leads.
  const isVideo = media.length ? media[0].type === "video" : post.media_type === "video" && Boolean(post.media_url);
  const coverVideoUrl = media.length ? media[0].src : post.media_url;
  const coverExisting = media.length ? media[0].poster : post.thumbnail_url;

  useEffect(() => {
    if (!open) return;
    setCaption(post.content ?? "");
    setError(null);
    setMedia(editItems(post));
    setFraming(null);
    setCover((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, post.id, post.content, post.media_url, post.media_items]);

  const chooseCover = (next: CoverChoice | null) => {
    setCover((current) => {
      if (current) URL.revokeObjectURL(current.url);
      return next;
    });
  };

  const save = async () => {
    try {
      setError(null);
      assertCleanText(caption);
      const layoutChanged = layoutKey(media) !== layoutKey(original);
      await updatePost.mutateAsync({
        id: post.id,
        content: caption,
        cover: isVideo ? cover?.file ?? null : null,
        mediaItems: layoutChanged
          ? media.map((entry) => ({ ...entry.item, focus_x: entry.focus_x, focus_y: entry.focus_y, fit: entry.fit }))
          : undefined,
        inlineError: true,
      });
      chooseCover(null);
      onOpenChange(false);
    } catch (err) {
      setError(writeError(err, "Could not update the post"));
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md gap-0 rounded-[16px] border border-border bg-background p-0">
        <div className="border-b border-border px-5 pb-4 pt-5">
          <p className="eyebrow">Edit</p>
          <DialogTitle className="ether-title text-left text-3xl font-medium">Post</DialogTitle>
          <DialogDescription className="sr-only">
            {media.length > 1
              ? "Reorder and frame the photos and videos, and update the caption"
              : isVideo ? "Update the caption or the video cover" : "Update the caption"}
          </DialogDescription>
        </div>
        <div className="max-h-[calc(100dvh-9rem)] space-y-4 overflow-y-auto px-5 py-5">
          {media.length > 0 && (
            <MediaArrangeEditor
              items={media}
              onChange={(next) => {
                if (next[0]?.key !== media[0]?.key) chooseCover(null);
                setMedia(next);
              }}
              selectedKey={framing}
              onSelect={(key) => setFraming((current) => (current === key ? null : key))}
            />
          )}
          {isVideo && coverVideoUrl && (
            <VideoCoverPicker
              key={coverVideoUrl}
              videoUrl={coverVideoUrl}
              cover={cover}
              onChange={chooseCover}
              existingUrl={coverExisting}
            />
          )}
          <div className="space-y-2">
            <label className="text-sm text-muted-foreground" htmlFor={errorId + "-caption"}>Caption</label>
            <Textarea
              id={errorId + "-caption"}
              value={caption}
              onChange={(event) => { setCaption(event.target.value); setError(null); }}
              aria-invalid={error === OBJECTIONABLE_MESSAGE ? true : undefined}
              aria-describedby={error ? errorId : undefined}
              className="min-h-24"
              maxLength={2200}
            />
          </div>
          <InlineError id={errorId} message={error} />
          <div className="flex gap-2">
            <Button type="button" variant="outline" className="min-h-11 flex-1" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="button" className="min-h-11 flex-1" onClick={save} disabled={updatePost.isPending}>
              {updatePost.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
