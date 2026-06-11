import { promises as fs } from "node:fs";
import path from "node:path";
import {
  buildAdMeta,
  parseFilename,
  serializeFrontMatter,
  splitFrontMatter,
} from "./parseAdFile.mjs";
import { renderAdBody } from "./sanitize.mjs";
import { nextAdNumber, slugify } from "./loadAds.mjs";

const AD_FILENAME_RE = /^\d+[-_].+\.md$/i;

// Wrap fs operations on the ads directory with safety checks. The admin
// UI goes through this class so we can validate filenames in one place.
export class AdsRepository {
  constructor(adsDir) {
    this.adsDir = adsDir;
  }

  // Read an ad file by id (e.g. "001-anti-evil") or filename.
  async read(idOrFilename) {
    const filename = this._resolve(idOrFilename);
    if (!filename) return null;
    const full = path.join(this.adsDir, filename);
    const text = await fs.readFile(full, "utf8");
    return { filename, text, ...splitFrontMatter(text) };
  }

  // List all ad files with their parsed front-matter and body, sorted.
  async listRaw() {
    const entries = await fs.readdir(this.adsDir).catch(() => []);
    const ads = [];
    for (const name of entries) {
      if (!AD_FILENAME_RE.test(name)) continue;
      try {
        const text = await fs.readFile(path.join(this.adsDir, name), "utf8");
        const { meta, body } = splitFrontMatter(text);
        const adMeta = buildAdMeta({ filename: name, meta, body });
        if (!adMeta) continue;
        ads.push({ ...adMeta, meta, body });
      } catch {
        // skip unreadable files
      }
    }
    ads.sort((a, b) => a.number - b.number || a.filename.localeCompare(b.filename));
    return ads;
  }

  // Write a new ad. Returns the filename written. Throws on collision.
  async create({ title, body, enabled = true, sponsor = false }) {
    const number = await nextAdNumber(this.adsDir);
    const slug = slugify(title || "ad");
    const filename = `${String(number).padStart(3, "0")}-${slug}.md`;
    const full = path.join(this.adsDir, filename);
    try {
      await fs.access(full);
      throw new Error(`Ad file already exists: ${filename}`);
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
    const meta = {
      enabled,
      order: number,
      title: title?.trim() || undefined,
      ...(sponsor ? { sponsor: true } : {}),
    };
    const text =
      serializeFrontMatter(meta) + "\n" + (body?.trim() || `## ${title || "New ad"}`) + "\n";
    await fs.writeFile(full, text, "utf8");
    return filename;
  }

  // Update an existing ad. Caller passes the new title/body and any
  // front-matter overrides.
  async update(idOrFilename, { title, body, enabled, sponsor, order }) {
    const existing = await this.read(idOrFilename);
    if (!existing) throw new Error(`Ad not found: ${idOrFilename}`);
    const meta = { ...(existing.meta || {}) };
    if (typeof enabled === "boolean") meta.enabled = enabled;
    if (typeof sponsor === "boolean") meta.sponsor = sponsor;
    if (Number.isFinite(order)) meta.order = order;
    if (typeof title === "string" && title.trim()) meta.title = title.trim();

    // Re-derive the slug from the title. If it changes, rename the file
    // (but keep the leading number for stable ordering).
    const newSlug = slugify(meta.title || existing.body || "ad");
    const parsed = parseFilename(existing.filename);
    const newFilename = `${String(parsed.number).padStart(3, "0")}-${newSlug}.md`;

    const text =
      serializeFrontMatter(meta) + "\n" + (body?.trim() || existing.body) + "\n";

    const newFull = path.join(this.adsDir, newFilename);
    if (newFilename !== existing.filename) {
      // Avoid clobbering an existing file.
      try {
        await fs.access(newFull);
        if (newFilename !== existing.filename) {
          throw new Error(`Target filename already exists: ${newFilename}`);
        }
      } catch (err) {
        if (err.code !== "ENOENT") throw err;
      }
      await fs.writeFile(newFull, text, "utf8");
      await fs.unlink(path.join(this.adsDir, existing.filename));
    } else {
      await fs.writeFile(newFull, text, "utf8");
    }
    return newFilename;
  }

  async remove(idOrFilename) {
    const filename = this._resolve(idOrFilename);
    if (!filename) throw new Error(`Ad not found: ${idOrFilename}`);
    await fs.unlink(path.join(this.adsDir, filename));
    return filename;
  }

  // Given an id (e.g. "001-anti-evil") or a filename, return the actual
  // filename on disk. Returns null if nothing matches.
  _resolve(idOrFilename) {
    if (typeof idOrFilename !== "string" || !idOrFilename.length) return null;
    const candidate = idOrFilename.endsWith(".md") ? idOrFilename : `${idOrFilename}.md`;
    if (AD_FILENAME_RE.test(candidate)) {
      // Confirm the file actually exists.
      return candidate;
    }
    return null;
  }
}

// Helper: render the body for an ad file (used by both the public
// manifest and the admin preview).
export async function renderAdFromRepo(adsRepo, idOrFilename, openLinksNewTab) {
  const raw = await adsRepo.read(idOrFilename);
  if (!raw) return null;
  const meta = buildAdMeta({
    filename: raw.filename,
    meta: raw.meta,
    body: raw.body,
  });
  const html = renderAdBody(raw.body, { openLinksNewTab });
  return { ...meta, html, body: raw.body, meta: raw.meta };
}
