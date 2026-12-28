import { lazy, Suspense, useState } from "react";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const NoviProjectDropDialog = lazy(() =>
  import("./NoviProjectDropDialog").then((m) => ({ default: m.NoviProjectDropDialog })),
);

export function NoviProjectDropEntry({ variant }: { variant: "onboarding" | "novi" | "projects" }) {
  const [open, setOpen] = useState(false);
  const dialog = open ? (
    <Suspense fallback={null}>
      <NoviProjectDropDialog open={open} onOpenChange={setOpen} navigateOnPosted={variant === "onboarding"} />
    </Suspense>
  ) : null;

  if (variant === "projects") {
    return (
      <>
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          <Upload className="h-4 w-4" />
          Drop with Novi
        </Button>
        {dialog}
      </>
    );
  }

  return (
    <>
      <div className={cn("file-panel w-full p-3 text-left", variant === "novi" ? "mt-4" : "mb-4")}>
        <p className="mono-label text-[10px] text-[hsl(var(--brand))]">Novi // Projects</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Share work you've already started. Novi turns your notes, photos, and links into a draft.
        </p>
        <Button type="button" variant="outline" className="mt-3 h-auto min-h-11 w-full whitespace-normal px-3 py-2 tracking-normal" onClick={() => setOpen(true)}>
          {variant === "novi" ? "Drop a project" : "Drop an existing project with Novi"}
        </Button>
      </div>
      {dialog}
    </>
  );
}
