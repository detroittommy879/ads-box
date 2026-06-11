// Shared HTML escaping helper used by every view. The store/admin pages
// are SSR'd from small data structures, so we escape user-supplied
// values to keep things safe.
export function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// HTML-attribute escape (a tiny subset, but used for href, src, etc.)
export function attr(s) {
  return esc(s);
}

// Format an ISO date as "Jun 9, 2026".
export function fmtDate(iso) {
  if (!iso) return "";
  try {
    const d = new Date(iso);
    return d.toLocaleString("en-US", {
      year: "numeric", month: "short", day: "numeric",
      hour: "numeric", minute: "2-digit",
    });
  } catch { return iso; }
}

// Render a relative time like "3 min ago".
export function relative(iso) {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (ms < 0) return fmtDate(iso);
  const s = Math.floor(ms / 1000);
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return fmtDate(iso);
}

export function pageShell({ title, body, css, head = "", bodyClass = "" }) {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${esc(title)}</title>
  ${head}
  ${css ? `<link rel="stylesheet" href="${attr(css)}">` : ""}
</head>
<body class="${attr(bodyClass)}">
${body}
</body>
</html>`;
}
