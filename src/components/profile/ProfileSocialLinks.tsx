import { Globe, Instagram, Linkedin, Twitter, Youtube } from "lucide-react";
import {
  listPublicSocialLinks,
  onExternalHttpUrlClick,
} from "@/lib/applicantLinks";

function TikTokIcon({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" />
    </svg>
  );
}

const ICONS: Record<string, typeof Instagram> = {
  instagram: Instagram,
  twitter: Twitter,
  youtube: Youtube,
  linkedin: Linkedin,
  website: Globe,
  social_profile: Globe,
};

export function ProfileSocialLinks({
  links,
  className = "",
  compact = false,
}: {
  links: Record<string, string | undefined> | null | undefined;
  className?: string;
  /** Icon-only round links, labeled for screen readers. */
  compact?: boolean;
}) {
  const items = listPublicSocialLinks(links);
  if (items.length === 0) return null;

  return (
    <ul
      className={`flex flex-wrap ${compact ? "gap-1.5" : "gap-2"} ${className}`.trim()}
      data-testid="profile-social-links"
    >
      {items.map((item) => {
        const Icon = item.key === "tiktok" ? TikTokIcon : (ICONS[item.key] ?? Globe);
        return (
          <li key={item.key}>
            <a
              href={item.href}
              target="_blank"
              rel="noopener noreferrer"
              data-testid={`profile-social-link-${item.key}`}
              aria-label={compact ? item.label : undefined}
              title={compact ? item.label : undefined}
              className={compact
                ? "inline-flex h-11 w-11 items-center justify-center rounded-full border border-border/60 text-foreground"
                : "inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border/60 px-3 text-sm text-foreground"}
              onClick={(event) => onExternalHttpUrlClick(item.href, event)}
            >
              <Icon className="h-4 w-4 shrink-0" />
              {!compact && <span>{item.label}</span>}
            </a>
          </li>
        );
      })}
    </ul>
  );
}
