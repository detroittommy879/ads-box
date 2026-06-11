import express from "express";
import { promises as fs } from "node:fs";
import path from "node:path";
import { loadAds, loadSettings, slugify } from "../lib/loadAds.mjs";
import { splitFrontMatter, buildAdMeta, serializeFrontMatter } from "../lib/parseAdFile.mjs";
import { extractTokenCandidate, requireAdmin, parseCookies } from "../lib/auth.mjs";

const AD_FILENAME_RE = /^\d+[-_].+\.md$/i;

export function buildApiRouter({ adsDir, dataDir, auth, orders, cache, basePath = "/" }) {
  const router = express.Router();
  router.use(express.json({ limit: "256kb" }));
  router.use(express.urlencoded({ extended: true, limit: "256kb" }));

  // CORS for /api/ads — the embed widget may be loaded on a different
  // origin from the API server.
  router.use((req, res, next) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, DELETE, OPTIONS");
    if (req.method === "OPTIONS") return res.status(204).end();
    return next();
  });

  // ─── Public endpoints ─────────────────────────────────────────────

  // GET /api/ads — manifest the embed widget fetches.
  router.get("/api/ads", async (req, res) => {
    try {
      const ttl = cache.manifestTtlSeconds();
      const cached = cache.getManifest();
      const settings = await loadSettings(adsDir);
      const { ads, errors } = await loadAds(adsDir, settings);
      const enabled = ads.filter((a) => a.enabled !== false);
      const body = {
        version: new Date().toISOString(),
        product: settings.storefront.product_name,
        settings: settings.display,
        ads: enabled,
        errors,
      };
      cache.setManifest(body, ttl);
      res.setHeader("Cache-Control", `public, max-age=${ttl}, stale-while-revalidate=3600`);
      res.json(body);
    } catch (err) {
      console.error("[ads-box] /api/ads failed:", err);
      res.status(500).json({ error: "could not load ads" });
    }
  });

  // GET /api/settings — public subset of the settings (for the
  // preview-store landing page to display plans, tagline, etc.).
  router.get("/api/settings", async (req, res) => {
    const settings = await loadSettings(adsDir);
    res.json({
      product_name: settings.storefront.product_name,
      tagline: settings.storefront.tagline,
      admin_email: settings.storefront.admin_email,
      monetization: settings.monetization,
      display: settings.display,
    });
  });

  // GET /api/orders/:id — used by the success page to show the
  // submitted order. No auth (intentionally) — order IDs are random
  // UUIDs, so the URL is the secret.
  router.get("/api/orders/:id", async (req, res) => {
    const list = await orders.list();
    const found = list.find((o) => o.id === req.params.id);
    if (!found) return res.status(404).json({ error: "not found" });
    // Strip admin-only fields before returning to the public.
    const { admin_notes, ...pub } = found;
    res.json(pub);
  });

  // POST /api/orders — submit a new order from the public store.
  router.post("/api/orders", async (req, res) => {
    const errors = validateOrder(req.body || {});
    if (errors.length) {
      return res.status(400).json({ error: "validation failed", details: errors });
    }
    const order = {
      ...req.body,
      status: "pending",
    };
    const created = await orders.create(order);
    res.status(201).json({ id: created.id, status: created.status });
  });

  // ─── Admin endpoints ──────────────────────────────────────────────

  const admin = express.Router();
  admin.use(requireAdmin(auth, basePath));

  router.post("/api/admin/login", (req, res) => {
    const candidate = extractTokenCandidate(req);
    if (!auth.verifyToken(candidate)) {
      return res.status(401).json({ error: "invalid token" });
    }
    const cookie = auth.mintCookie();
    res.setHeader("Set-Cookie",
      `${auth.cookieName()}=${encodeURIComponent(cookie)}; HttpOnly; SameSite=Lax; Path=${basePath}; Max-Age=${auth.cookieMaxAgeSeconds()}`);
    res.json({ ok: true });
  });

  // POST /api/admin/logout — clear the session cookie.
  router.post("/api/admin/logout", (req, res) => {
    res.setHeader("Set-Cookie",
      `${auth.cookieName()}=; HttpOnly; SameSite=Lax; Path=${basePath}; Max-Age=0`);
    res.json({ ok: true });
  });
  // GET /api/admin/ads — list ads including disabled ones and raw
  // markdown for the editor.
  admin.get("/ads", async (req, res) => {
    const settings = await loadSettings(adsDir);
    const entries = await fs.readdir(adsDir).catch(() => []);
    const ads = [];
    for (const name of entries) {
      if (!AD_FILENAME_RE.test(name)) continue;
      try {
        const text = await fs.readFile(path.join(adsDir, name), "utf8");
        const { meta, body } = splitFrontMatter(text);
        const adMeta = buildAdMeta({ filename: name, meta, body });
        if (!adMeta) continue;
        const html = (await import("../lib/sanitize.mjs")).renderAdBody(body, {
          openLinksNewTab: settings.display.open_links_new_tab,
        });
        ads.push({ ...adMeta, meta, body, html });
      } catch {
        // ignore
      }
    }
    ads.sort((a, b) => a.number - b.number || a.filename.localeCompare(b.filename));
    res.json({ ads });
  });

  // GET /api/admin/ads/:id
  admin.get("/ads/:id", async (req, res) => {
    const filename = `${req.params.id}.md`;
    if (!AD_FILENAME_RE.test(filename)) {
      return res.status(400).json({ error: "invalid id" });
    }
    const full = path.join(adsDir, filename);
    try {
      const text = await fs.readFile(full, "utf8");
      const { meta, body } = splitFrontMatter(text);
      const adMeta = buildAdMeta({ filename, meta, body });
      res.json({ ...adMeta, meta, body });
    } catch (err) {
      if (err.code === "ENOENT") return res.status(404).json({ error: "not found" });
      throw err;
    }
  });

  // POST /api/admin/ads — create a new ad.
  admin.post("/ads", async (req, res) => {
    const { title, body, enabled, sponsor, order } = req.body || {};
    if (!title || typeof body !== "string") {
      return res.status(400).json({ error: "title and body are required" });
    }
    const filename = await createAdFile(adsDir, {
      title: String(title),
      body: String(body),
      enabled: enabled !== false,
      sponsor: !!sponsor,
      order: Number.isFinite(order) ? order : undefined,
    });
    res.status(201).json({ filename, id: filename.replace(/\.md$/, "") });
  });

  // PUT /api/admin/ads/:id — update an ad.
  admin.put("/ads/:id", async (req, res) => {
    const oldFilename = `${req.params.id}.md`;
    if (!AD_FILENAME_RE.test(oldFilename)) {
      return res.status(400).json({ error: "invalid id" });
    }
    const full = path.join(adsDir, oldFilename);
    let existing;
    try {
      existing = await fs.readFile(full, "utf8");
    } catch (err) {
      if (err.code === "ENOENT") return res.status(404).json({ error: "not found" });
      throw err;
    }
    const { meta } = splitFrontMatter(existing);
    const { title, body, enabled, sponsor, order } = req.body || {};
    const newMeta = { ...meta };
    if (typeof enabled === "boolean") newMeta.enabled = enabled;
    if (typeof sponsor === "boolean") newMeta.sponsor = sponsor;
    if (Number.isFinite(order)) newMeta.order = order;
    if (typeof title === "string" && title.trim()) newMeta.title = title.trim();
    if (typeof body !== "string") {
      return res.status(400).json({ error: "body is required" });
    }
    const newSlug = slugify(newMeta.title || body || "ad");
    const number = (oldFilename.match(/^(\d+)/) || [, "0"])[1];
    const newFilename = `${number}-${newSlug}.md`;
    const newFull = path.join(adsDir, newFilename);
    const text = serializeFrontMatter(newMeta) + "\n" + body.trim() + "\n";
    if (newFilename !== oldFilename) {
      try {
        await fs.access(newFull);
        if (newFilename !== oldFilename) {
          return res.status(409).json({ error: "target filename already exists" });
        }
      } catch (err) {
        if (err.code !== "ENOENT") throw err;
      }
      await fs.writeFile(newFull, text, "utf8");
      await fs.unlink(full);
    } else {
      await fs.writeFile(newFull, text, "utf8");
    }
    res.json({ filename: newFilename, id: newFilename.replace(/\.md$/, "") });
  });

  // DELETE /api/admin/ads/:id
  admin.delete("/ads/:id", async (req, res) => {
    const filename = `${req.params.id}.md`;
    if (!AD_FILENAME_RE.test(filename)) {
      return res.status(400).json({ error: "invalid id" });
    }
    try {
      await fs.unlink(path.join(adsDir, filename));
      res.json({ ok: true });
    } catch (err) {
      if (err.code === "ENOENT") return res.status(404).json({ error: "not found" });
      throw err;
    }
  });

  // GET /api/admin/orders
  admin.get("/orders", async (req, res) => {
    const list = await orders.list();
    res.json({ orders: list });
  });

  // POST /api/admin/orders/:id/approve — approve and turn into a real ad
  admin.post("/orders/:id/approve", async (req, res) => {
    const list = await orders.list();
    const order = list.find((o) => o.id === req.params.id);
    if (!order) return res.status(404).json({ error: "not found" });
    const filename = await createAdFile(adsDir, {
      title: order.title,
      body: order.body,
      enabled: true,
      sponsor: order.plan === "sponsor",
    });
    const updated = await orders.update(order.id, {
      status: "approved",
      approved_filename: filename,
      admin_notes: req.body?.admin_notes || "",
    });
    res.json({ ok: true, order: updated, filename });
  });

  // POST /api/admin/orders/:id/reject
  admin.post("/orders/:id/reject", async (req, res) => {
    const updated = await orders.update(req.params.id, {
      status: "rejected",
      admin_notes: req.body?.admin_notes || "",
    });
    if (!updated) return res.status(404).json({ error: "not found" });
    res.json({ ok: true, order: updated });
  });

  // POST /api/admin/orders/:id/needs-changes
  admin.post("/orders/:id/needs-changes", async (req, res) => {
    const updated = await orders.update(req.params.id, {
      status: "needs_changes",
      admin_notes: req.body?.admin_notes || "",
    });
    if (!updated) return res.status(404).json({ error: "not found" });
    res.json({ ok: true, order: updated });
  });

  // GET /api/admin/settings.toml
  admin.get("/settings.toml", async (req, res) => {
    try {
      const text = await fs.readFile(path.join(adsDir, "settings.toml"), "utf8");
      res.type("text/plain").send(text);
    } catch (err) {
      if (err.code === "ENOENT") return res.type("text/plain").send("");
      throw err;
    }
  });

  // PUT /api/admin/settings.toml
  admin.put("/settings.toml", async (req, res) => {
    if (typeof req.body?.text !== "string") {
      return res.status(400).json({ error: "expected { text: string }" });
    }
    // Lightweight validation: try to parse it. If it fails, reject.
    try {
      const toml = await import("@iarna/toml");
      toml.parse(req.body.text);
    } catch (err) {
      return res.status(400).json({ error: `TOML parse error: ${err.message}` });
    }
    const full = path.join(adsDir, "settings.toml");
    const tmp = `${full}.tmp`;
    await fs.writeFile(tmp, req.body.text, "utf8");
    await fs.rename(tmp, full);
    res.json({ ok: true });
  });

  router.use("/api/admin", admin);

  return router;
}

// Validate the public order form. Returns an array of human-readable
// error messages. Empty array means OK.
function validateOrder(input) {
  const errors = [];
  if (typeof input.name !== "string" || !input.name.trim()) {
    errors.push("name is required");
  } else if (input.name.length > 200) {
    errors.push("name is too long (200 char max)");
  }
  if (typeof input.email !== "string" || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(input.email)) {
    errors.push("a valid email is required");
  }
  if (typeof input.title !== "string" || !input.title.trim()) {
    errors.push("ad title is required");
  } else if (input.title.length > 200) {
    errors.push("ad title is too long (200 char max)");
  }
  if (typeof input.body !== "string" || !input.body.trim()) {
    errors.push("ad body is required");
  } else if (input.body.length > 8000) {
    errors.push("ad body is too long (8000 char max)");
  }
  if (typeof input.link !== "string" || !/^https?:\/\//i.test(input.link)) {
    errors.push("ad link must be a http(s) URL");
  }
  if (!["free", "starter", "pro", "sponsor"].includes(input.plan)) {
    errors.push("plan must be one of: free, starter, pro, sponsor");
  }
  if (input.company && (typeof input.company !== "string" || input.company.length > 200)) {
    errors.push("company is too long");
  }
  return errors;
}

// Create a new ad file from a {title, body, ...} payload, picking the
// next available number and slugging the title.
async function createAdFile(adsDir, { title, body, enabled = true, sponsor = false, order }) {
  const entries = await fs.readdir(adsDir).catch(() => []);
  const numbers = entries
    .map((n) => Number.parseInt((n.match(/^(\d+)/) || [, "0"])[1], 10))
    .filter((n) => Number.isFinite(n));
  const next = (numbers.length ? Math.max(...numbers) : 0) + 1;
  const slug = slugify(title || "ad");
  const filename = `${String(next).padStart(3, "0")}-${slug}.md`;
  const full = path.join(adsDir, filename);
  try {
    await fs.access(full);
    throw new Error(`Ad file already exists: ${filename}`);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  const meta = {
    enabled,
    order: Number.isFinite(order) ? order : next,
    title: title?.trim() || undefined,
    ...(sponsor ? { sponsor: true } : {}),
  };
  const text = serializeFrontMatter(meta) + "\n" + (body?.trim() || `## ${title || "New ad"}`) + "\n";
  await fs.writeFile(full, text, "utf8");
  return filename;
}
