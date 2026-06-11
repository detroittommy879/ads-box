import toml from "@iarna/toml";

// Parse a numbered filename like "007-anti-evil.md" into { number, slug }.
// Files that don't start with a number are rejected.
export function parseFilename(name) {
  const m = name.match(/^(\d+)[-_](.+)\.md$/i);
  if (!m) return null;
  return { number: Number.parseInt(m[1], 10), slug: m[2] };
}

// Split an ad file into optional TOML front-matter + a Markdown body.
// Front-matter is delimited by --- on its own lines. If the file
// doesn't start with a front-matter block, the whole file is the body.
//
// Returns { meta: { enabled, order, title, ... }, body: "..." }.
export function splitFrontMatter(text) {
  const lines = text.split(/\r?\n/);
  if (lines[0]?.trim() !== "---") {
    return { meta: {}, body: text.trim() };
  }
  let end = -1;
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === "---") {
      end = i;
      break;
    }
  }
  if (end === -1) {
    return { meta: {}, body: text.trim() };
  }
  const tomlText = lines.slice(1, end).join("\n");
  const body = lines.slice(end + 1).join("\n").trim();
  let meta = {};
  try {
    meta = toml.parse(tomlText);
  } catch (err) {
    meta = { __error: `Invalid TOML front-matter: ${err.message}` };
  }
  return { meta, body };
}

// Extract a title from the Markdown body — first H1 or H2, falling back
// to the first non-empty line.
export function titleFromBody(body, fallback) {
  const heading = body.match(/^#{1,3}\s+(.+?)\s*$/m);
  if (heading) return heading[1].trim();
  const firstLine = body.split(/\r?\n/).find((l) => l.trim().length > 0);
  return firstLine ? firstLine.trim().slice(0, 80) : fallback;
}

// Merge filename-derived defaults with front-matter overrides.
export function buildAdMeta({ filename, meta, body }) {
  const parsed = parseFilename(filename);
  if (!parsed) return null;
  const enabled = meta?.enabled === false ? false : true;
  const order = Number.isFinite(meta?.order) ? meta.order : parsed.number;
  const title = typeof meta?.title === "string" && meta.title.trim()
    ? meta.title.trim()
    : titleFromBody(body, parsed.slug);
  return {
    id: `${String(parsed.number).padStart(3, "0")}-${parsed.slug}`,
    number: parsed.number,
    slug: parsed.slug,
    filename,
    order,
    enabled,
    title,
  };
}

// Build a TOML front-matter block from a meta object, normalized to a
// stable shape. Order is the canonical insertion order used in the
// admin editor and the order-creation flow.
export function serializeFrontMatter(meta) {
  const order = [
    "enabled",
    "order",
    "title",
    "sponsor",
    "starts_at",
    "ends_at",
  ];
  const lines = ["---"];
  for (const key of order) {
    if (meta[key] === undefined || meta[key] === null || meta[key] === "") {
      continue;
    }
    if (typeof meta[key] === "string") {
      lines.push(`${key} = ${JSON.stringify(meta[key])}`);
    } else {
      lines.push(`${key} = ${meta[key]}`);
    }
  }
  lines.push("---", "");
  return lines.join("\n");
}
