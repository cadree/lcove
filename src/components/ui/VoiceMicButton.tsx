import { Mic, Square } from "lucide-react";
import { useVoiceInput } from "@/lib/voiceInput";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface VoiceMicButtonProps {
  onTranscript: (text: string, isFinal: boolean) => void;
  ariaLabel?: string;
  className?: string;
  size?: "sm" | "md";
  label?: string;
}

/**
 * Voice dictation button backed by Web Speech API on web and
 * @capacitor-community/speech-recognition on iOS.
 * Renders nothing when speech recognition is not supported on the device.
 */
export function VoiceMicButton({
  onTranscript,
  ariaLabel = "Speak instead of typing",
  className,
  size = "sm",
  label,
}: VoiceMicButtonProps) {
  const { supported, listening, start } = useVoiceInput({
    onTranscript,
    onError: (msg) => toast.error(msg),
  });

  if (!supported) return null;

  return (
    <button
      type="button"
      onClick={() => void start()}
      aria-label={listening ? "Stop voice input" : ariaLabel}
      aria-pressed={listening}
      title={listening ? "Tap to stop listening" : ariaLabel}
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary",
        listening
          ? "bg-primary text-primary-foreground shadow-[0_0_16px_hsl(var(--primary)/0.45)] motion-safe:animate-pulse"
          : "text-muted-foreground hover:bg-primary/10 hover:text-primary",
        label
          ? "h-9 px-3 text-xs font-medium border border-border/70 bg-secondary/40"
          : size === "md"
            ? "h-9 w-9"
            : "h-8 w-8",
        className,
      )}
    >
      {listening ? (
        <Square className="h-3.5 w-3.5 fill-current" />
      ) : (
        <Mic className="h-4 w-4" />
      )}
      {label ? <span>{listening ? "Listening..." : label}</span> : null}
    </button>
  );
}
