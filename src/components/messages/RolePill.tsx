import { cn } from "@/lib/utils";
import { roleLookClass, type RoleLook, type RoleStyle, ROLE_STYLES, ROLE_STYLE_LABEL } from "@/lib/groupChatRoleStyles";
import "./groupChatMotion.css";

/** A role label with its look. Organizer and co-organizer use their fixed looks. */
export function RolePill({ look, children, className }: { look: RoleLook; children: React.ReactNode; className?: string }) {
  return (
    <span data-role-look={look} className={cn(roleLookClass(look), "min-h-4 py-0.5 leading-tight", className)}>
      {children}
    </span>
  );
}

/** Organizer's style choice: five swatches, the current one ringed. */
export function RoleStylePicker({
  value,
  onChange,
  label = "Role style",
  idPrefix,
}: {
  value: RoleStyle;
  onChange: (style: RoleStyle) => void;
  label?: string;
  idPrefix: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap items-center gap-1.5" data-testid={`style-picker-${idPrefix}`}>
      {ROLE_STYLES.map((style) => {
        const selected = style === value;
        return (
          <button
            key={style}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={ROLE_STYLE_LABEL[style]}
            data-testid={`style-${idPrefix}-${style}`}
            onClick={() => onChange(style)}
            className={cn(
              "gc-press flex h-9 min-w-9 items-center justify-center rounded-full px-1",
              selected ? "ring-2 ring-foreground/70 ring-offset-1 ring-offset-background" : "opacity-80",
            )}
          >
            <RolePill look={style}>{ROLE_STYLE_LABEL[style]}</RolePill>
          </button>
        );
      })}
    </div>
  );
}
