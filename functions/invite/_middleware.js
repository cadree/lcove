import { supabaseFromConfig } from "../_shared/eventShare.js";

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function upsertMeta(html, attr, key, content) {
  const tag = `<meta ${attr}="${key}" content="${escapeHtml(content)}" />`;
  const pattern = new RegExp(`<meta[^>]*${attr}=["']${key}["'][^>]*>`, "i");
  if (pattern.test(html)) return html.replace(pattern, tag);
  return html.replace("</head>", `    ${tag}\n  </head>`);
}

async function readConfig(context) {
  const assets = context.env?.ASSETS;
  if (!assets?.fetch) return null;
  const response = await assets.fetch(new Request(new URL("/event-share-config.json", context.request.url)));
  if (!response.ok) return null;
  return supabaseFromConfig(await response.json());
}

async function loadPreview(context, token) {
  const target = await readConfig(context);
  if (!target) return null;
  const response = await fetch(`${target.url}/rest/v1/rpc/group_chat_invite_preview`, {
    method: "POST",
    headers: {
      apikey: target.key,
      authorization: `Bearer ${target.key}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({ p_token: token }),
  });
  if (!response.ok) return null;
  return response.json();
}

export async function onRequest(context) {
  const url = new URL(context.request.url);
  const method = String(context.request.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") return context.next();
  const parts = url.pathname.split("/").filter(Boolean);
  if (parts[0] !== "invite" || parts.length !== 2 || !/^[0-9a-f]{64}$/.test(parts[1])) return context.next();
  try {
    const preview = await loadPreview(context, parts[1]);
    const asset = await context.env.ASSETS.fetch(new Request(new URL("/index.html", context.request.url)));
    let html = await asset.text();
    const ok = preview && preview.status === "ok";
    const title = ok ? `Join ${preview.name} on ETHER` : "Group chat invite · ETHER";
    const description = ok
      ? `${preview.organizer_name} invited you · ${preview.member_count} ${preview.member_count === 1 ? "member" : "members"}`
      : "This invite link is not available.";
    const canonical = `https://etherbylcove.com/invite/${parts[1]}`;
    const image = "https://etherbylcove.com/og.png";
    html = html.replace(/<title>[^<]*<\/title>/i, `<title>${escapeHtml(title)}</title>`);
    html = upsertMeta(html, "name", "description", description);
    html = upsertMeta(html, "property", "og:title", title);
    html = upsertMeta(html, "property", "og:description", description);
    html = upsertMeta(html, "property", "og:url", canonical);
    html = upsertMeta(html, "property", "og:image", image);
    html = upsertMeta(html, "name", "twitter:title", title);
    html = upsertMeta(html, "name", "twitter:description", description);
    html = upsertMeta(html, "name", "twitter:image", image);
    html = upsertMeta(html, "name", "robots", "noindex, nofollow");
    return new Response(html, {
      status: 200,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" },
    });
  } catch {
    return context.next();
  }
}
