// Static build: produce a public/manifest.json that contains every
// ad pre-rendered to safe HTML. Useful for deploying to a static host
// (GitHub Pages, Netlify, S3, etc.) without a Node server.
//
// Usage:
//   node scripts/build-manifest.mjs            # writes ./public/manifest.json
//   node scripts/build-manifest.mjs --check    # exits non-zero if anything is stale
//
// The runtime server doesn't depend on this script — it reads ads
// dynamically and serves /api/ads at request time. This script is the
// plan2 "static manifest" path, kept around for users who want it.

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadAds, loadSettings } from "../src/lib/loadAds.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const ADS_DIR = process.env.ADS_DIR
  ? path.resolve(process.env.ADS_DIR)
  : path.join(ROOT, "ads");
const OUT_DIR = process.env.OUT_DIR
  ? path.resolve(process.env.OUT_DIR)
  : path.join(ROOT, "public");

const CHECK_MODE = process.argv.includes("--check");

async function main() {
  const settings = await loadSettings(ADS_DIR);
  const { ads, errors } = await loadAds(ADS_DIR, settings);
  const enabled = ads.filter((a) => a.enabled !== false);
  const manifest = {
    version: new Date().toISOString(),
    product: settings.storefront.product_name,
    settings: settings.display,
    ads: enabled,
    errors,
  };
  const serialized = JSON.stringify(manifest, null, 2) + "\n";
  const target = path.join(OUT_DIR, "manifest.json");

  if (CHECK_MODE) {
    let existing = "";
    try { existing = await fs.readFile(target, "utf8"); } catch {}
    if (existing === serialized) {
      console.log("[build-manifest] up to date");
      return;
    }
    console.error("[build-manifest] stale — run `node scripts/build-manifest.mjs`");
    process.exit(1);
  }

  await fs.mkdir(OUT_DIR, { recursive: true });
  await fs.writeFile(target, serialized, "utf8");
  console.log(`[build-manifest] wrote ${target} (${enabled.length} ad${enabled.length === 1 ? "" : "s"})`);
  if (errors.length) {
    console.warn(`[build-manifest] ${errors.length} error${errors.length === 1 ? "" : "s"}:`);
    for (const e of errors) console.warn(`  - ${e.file}: ${e.error}`);
  }
}

main().catch((err) => {
  console.error("[build-manifest] failed:", err);
  process.exit(1);
});
