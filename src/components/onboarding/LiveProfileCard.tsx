import { motion, useReducedMotion } from "framer-motion";
import { MapPin, Sparkles, User } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";

interface LiveProfileCardProps {
  displayName?: string;
  email?: string;
  memberOf?: string;
  city?: string;
  passions?: string[];
  avatarPreview?: string | null;
  step: number;
  totalSteps: number;
  stepLabel: string;
  encouragement?: string;
  compact?: boolean;
  className?: string;
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Live preview of the creative's Ether pass that fills in as they type or speak.
 * Honors prefers-reduced-motion, works in dark and light mode, and fits cleanly at 320px.
 */
export function LiveProfileCard({
  displayName = "",
  email = "",
  memberOf = "",
  city = "",
  passions = [],
  avatarPreview = null,
  step,
  totalSteps,
  stepLabel,
  encouragement,
  compact = false,
  className,
}: LiveProfileCardProps) {
  const reduceMotion = useReducedMotion();
  const clampedStep = Math.max(1, Math.min(step, totalSteps));
  const pct = Math.round((clampedStep / totalSteps) * 100);
  const cleanName = displayName.trim();
  const initials = initialsOf(cleanName);

  return (
    <div
      aria-label="Live profile preview"
      className={cn(
        "relative overflow-hidden rounded-2xl border border-primary/25 bg-gradient-to-br from-card via-card to-primary/10 shadow-sm",
        compact ? "p-3.5" : "p-4",
        className,
      )}
    >
      {/* Subtle holographic scan accent */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-primary/70 to-transparent"
      />

      {/* Progress header */}
      <div className="mb-3 flex items-center justify-between gap-2 text-[11px]">
        <span className="mono-label tracking-[0.14em] text-primary">
          {stepLabel}
        </span>
        <span className="font-mono text-muted-foreground tabular-nums">
          {clampedStep}/{totalSteps}
        </span>
      </div>

      {/* Progress track */}
      <div className="mb-3.5 h-1.5 w-full overflow-hidden rounded-full bg-secondary/70">
        <motion.div
          className="h-full rounded-full bg-gradient-to-r from-primary/80 via-primary to-primary/90"
          initial={false}
          animate={{ width: pct + "%" }}
          transition={reduceMotion ? { duration: 0 } : { type: "spring", stiffness: 260, damping: 28 }}
        />
      </div>

      {/* Identity preview row */}
      <div className="flex items-center gap-3 min-w-0">
        <Avatar className="h-12 w-12 shrink-0 border border-primary/40 bg-secondary/60">
          {avatarPreview ? (
            <AvatarImage
              src={avatarPreview}
              alt={cleanName ? cleanName + " preview" : "Profile photo preview"}
            />
          ) : null}
          <AvatarFallback className="bg-secondary/60 text-primary">
            {initials ? (
              <span className="font-display text-sm font-semibold">{initials}</span>
            ) : (
              <User className="h-5 w-5 text-muted-foreground" />
            )}
          </AvatarFallback>
        </Avatar>

        <div className="min-w-0 flex-1 text-left">
          <div className="flex items-center gap-1.5 min-w-0">
            <p className="truncate font-display text-base font-medium text-foreground">
              {cleanName || "Your creative name"}
            </p>
            {cleanName ? (
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-primary" aria-hidden="true" />
            ) : null}
          </div>

          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
            {memberOf.trim() ? (
              <span className="truncate max-w-[160px] text-foreground/80">
                {memberOf.trim()}
              </span>
            ) : null}
            {city.trim() ? (
              <span className="inline-flex items-center gap-1 truncate">
                <MapPin className="h-3 w-3 shrink-0 text-primary" aria-hidden="true" />
                <span className="truncate">{city.trim()}</span>
              </span>
            ) : null}
            {!memberOf.trim() && !city.trim() && email.trim() ? (
              <span className="truncate max-w-[200px]">{email.trim()}</span>
            ) : null}
            {!memberOf.trim() && !city.trim() && !email.trim() ? (
              <span>Building your ETHER pass</span>
            ) : null}
          </div>
        </div>
      </div>

      {/* Live passions */}
      {passions.length > 0 ? (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {passions.slice(0, 4).map((passion) => (
            <span
              key={passion}
              className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[11px] font-medium text-foreground"
            >
              {passion}
            </span>
          ))}
          {passions.length > 4 ? (
            <span className="rounded-full border border-border px-2 py-0.5 text-[11px] text-muted-foreground">
              +{passions.length - 4}
            </span>
          ) : null}
        </div>
      ) : null}

      {encouragement ? (
        <p className="mt-2.5 text-xs text-muted-foreground">{encouragement}</p>
      ) : null}
    </div>
  );
}
