const PUBLIC_EXACT = new Set([
  "/",
  "/landing",
  "/auth",
  "/onboarding",
  "/locked",
  "/admin/onboarding",
  "/denied",
  "/admin",
  "/unsubscribe",
  "/privacy",
  "/terms",
  "/guidelines",
  "/community",
  "/nuance",
  "/waitlist",
]);

const APP_EXACT = new Set([
  "/pending",
  "/welcome",
  "/feed",
  "/explore",
  "/directory",
  "/projects",
  "/calendar",
  "/events",
  "/profile",
  "/id",
  "/blog",
  "/settings",
  "/messages",
  "/notifications",
  "/wallet",
  "/store",
  "/mall",
  "/membership",
  "/live",
  "/tickets",
  "/book",
  "/quests",
  "/cinema",
  "/partners",
  "/pipeline",
  "/today",
  "/boards",
  "/portfolios",
  "/brand-partners",
  "/partner-portal",
  "/collectives",
  "/dashboard",
  "/home",
]);

const PREFIXES = [
  "/vouch/",
  "/invite/",
  "/admin/",
  "/event/",
  "/e/",
  "/product/",
  "/live/",
  "/project/",
  "/book/",
  "/client/",
  "/sign-contract",
  "/profile/",
  "/party/",
  "/id/",
  "/blog/",
  "/cinema/",
  "/boards/",
  "/dashboard/",
  "/settings/",
];

export function isPublicPath(pathname: string): boolean {
  if (PUBLIC_EXACT.has(pathname)) return true;
  return (
    pathname.startsWith("/vouch/") ||
    pathname.startsWith("/invite/") ||
    pathname.startsWith("/admin/onboarding") ||
    pathname.startsWith("/event/") ||
    pathname.startsWith("/e/") ||
    pathname.startsWith("/product/") ||
    pathname.startsWith("/live/") ||
    pathname.startsWith("/book/") ||
    pathname.startsWith("/sign-contract") ||
    pathname.startsWith("/client/") ||
    pathname.startsWith("/id/v/")
  );
}

export function isKnownPath(pathname: string): boolean {
  if (PUBLIC_EXACT.has(pathname) || APP_EXACT.has(pathname)) return true;
  return PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export const SITEMAP_PATHS = [
  "/",
  "/waitlist",
  "/auth",
  "/nuance",
  "/community",
  "/guidelines",
  "/privacy",
  "/terms",
] as const;
