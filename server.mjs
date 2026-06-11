// ads-box — main server entry point.
//
// Run with `node server.mjs` (or `npm start`). The server reads ad
// files from ./ads (configurable via ADS_DIR) and persists orders +
// admin config in ./data (configurable via DATA_DIR). Both are
// designed to be Docker volume mounts.

import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promises as fs } from "node:fs";

import { buildApiRouter } from "./src/routes/api.mjs";
import { buildPagesRouter } from "./src/routes/pages.mjs";
import { AdminAuth } from "./src/lib/auth.mjs";
import { OrderStore } from "./src/lib/orders.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number.parseInt(process.env.PORT || "3000", 10);
const HOST = process.env.HOST || "0.0.0.0";
const ADS_DIR = path.resolve(process.env.ADS_DIR || path.join(__dirname, "ads"));
const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, "data"));
const PUBLIC_DIR = path.join(__dirname, "src", "public");
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || null;
const CACHE_TTL_SECONDS = Number.parseInt(process.env.MANIFEST_CACHE_TTL || "60", 10);
// Base path for when this app runs behind a reverse-proxy subdirectory
// (e.g. Apache serves /ads-system/ → this container).
// Must start and end with /. Defaults to / so existing deployments are
// unaffected.
const BASE_PATH = ("BASE_PATH" in process.env ? process.env.BASE_PATH : "/").replace(/\/$/, "") + "/";

// A tiny in-memory manifest cache. The public /api/ads endpoint is
// cheap (just file reads + a single markdown render) but caching
// keeps the response snappy when many embed widgets hit it in
// parallel.
class ManifestCache {
  constructor(ttlSeconds) { this.ttl = ttlSeconds; this.entry = null; }
  manifestTtlSeconds() { return this.ttl; }
  getManifest() {
    if (this.entry && this.entry.expiresAt > Date.now()) return this.entry.body;
    return null;
  }
  setManifest(body, ttl) {
    this.entry = { body, expiresAt: Date.now() + ttl * 1000 };
  }
  invalidate() { this.entry = null; }
}

async function main() {
  await fs.mkdir(ADS_DIR, { recursive: true });
  await fs.mkdir(DATA_DIR, { recursive: true });

  const auth = new AdminAuth({
    dataDir: DATA_DIR,
    envToken: ADMIN_TOKEN,
    logger: console,
  });
  await auth.init();

  const orders = new OrderStore(path.join(DATA_DIR, "orders.json"));
  const cache = new ManifestCache(CACHE_TTL_SECONDS);

  const app = express();
  app.disable("x-powered-by");
  app.set("trust proxy", true);

  // Simple request log; helpful when running in Docker.
  app.use((req, res, next) => {
    const ts = new Date().toISOString();
    console.log(`[${ts}] ${req.method} ${req.path}`);
    next();
  });

  // Mount API + pages, passing BASE_PATH so routers can set correct
  // cookie Path and generate proxy-safe URLs. The routers are mounted
  // under BASE_PATH so that, behind a prefix-preserving reverse proxy
  // (Apache ProxyPass /ad-system/ http://host:port/ad-system/), the
  // /ad-system/ prefix is stripped from req.url before route matching.
  const apiRouter = buildApiRouter({ adsDir: ADS_DIR, dataDir: DATA_DIR, auth, orders, cache, basePath: BASE_PATH });
  const pagesRouter = buildPagesRouter({
    adsDir: ADS_DIR,
    publicDir: PUBLIC_DIR,
    auth,
    orders,
    basePath: BASE_PATH,
  });
  app.use(BASE_PATH, apiRouter);
  app.use(BASE_PATH, pagesRouter);

  // Invalidate the cache whenever an ad file or settings file changes.
  // (Watch is best-effort — on systems that don't support it, the cache
  // will simply expire after MANIFEST_CACHE_TTL.)
  if (ADS_DIR) {
    try {
      const { watch } = await import("node:fs");
      watch(ADS_DIR, { recursive: false }, () => cache.invalidate());
    } catch {
      // ignore — watch may not be available on every filesystem
    }
  }

  app.use((err, req, res, next) => {
    console.error("[ads-box] unhandled error:", err);
    if (req.accepts(["html", "json"]) === "json") {
      return res.status(500).json({ error: "internal error" });
    }
    res.status(500).type("html").send(
      `<!doctype html><html><body style="font-family:system-ui;padding:40px;">
        <h1>Something went wrong</h1>
        <p>Check the server logs for the trace.</p>
      </body></html>`,
    );
  });

  app.listen(PORT, HOST, () => {
    console.log(`[ads-box] listening on http://${HOST}:${PORT}`);
    console.log(`[ads-box] ads directory:  ${ADS_DIR}`);
    console.log(`[ads-box] data directory: ${DATA_DIR}`);
    console.log(`[ads-box] admin token:    ${auth.token()}`);
    console.log(`[ads-box] base path:      ${BASE_PATH}`);
    console.log(`[ads-box] open:           ${BASE_PATH}admin`);
  });
}

main().catch((err) => {
  console.error("[ads-box] fatal:", err);
  process.exit(1);
});
