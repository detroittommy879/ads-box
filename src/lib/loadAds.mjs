import { promises as fs } from "node:fs";
import path from "node:path";
import toml from "@iarna/toml";
import { buildAdMeta, splitFrontMatter } from "./parseAdFile.mjs";
import { renderAdBody } from "./sanitize.mjs";

const AD_FILENAME_RE = /^\d+[-_].+\.md$/i;

// Read settings.toml from the ads directory. Falls back to safe defaults
// if the file is missing or partially broken.
export async function loadSettings(adsDir) {
  const file = path.join(adsDir, "settings.toml");
  let raw = "";
  try {
    raw = await fs.readFile(file, "utf8");
  } catch {
    raw = "";
  }
  let parsed = {};
  try {
    parsed = raw ? toml.parse(raw) : {};
  } catch (err) {
    parsed = { __error: err.message };
  }
  return normalizeSettings(parsed);
}

function normalizeSettings(raw) {
  const display = raw.display || {};
  const cache = raw.cache || {};
  const monetization = raw.monetization || {};
  const storefront = raw.storefront || {};
  return {
    display: {
      delay_seconds: numberOr(display.delay_seconds, 18),
      transition: stringOr(display.transition, "pixel"),
      transition_ms: numberOr(display.transition_ms, 700),
      max_width: stringOr(display.max_width, "520px"),
      min_height: stringOr(display.min_height, "0px"),
      theme: stringOr(display.theme, "auto"),
      shuffle_each_cycle: display.shuffle_each_cycle !== false,
      avoid_repeat_between_cycles: display.avoid_repeat_between_cycles !== false,
      open_links_new_tab: display.open_links_new_tab !== false,
      show_label: !!display.show_label,
      label_text: stringOr(display.label_text, "Ad"),
    },
    cache: {
      manifest_refresh_seconds: numberOr(cache.manifest_refresh_seconds, 300),
    },
    monetization: {
      free_tier_per_month: numberOr(monetization.free_tier_per_month, 0),
      starter_per_month: numberOr(monetization.starter_per_month, 9),
      pro_per_month: numberOr(monetization.pro_per_month, 29),
      sponsor_per_month: numberOr(monetization.sponsor_per_month, 99),
    },
    storefront: {
      product_name: stringOr(storefront.product_name, "ads-box"),
      tagline: stringOr(
        storefront.tagline,
        "An ethical rotating-ad network for AI tools, indie software, and the long tail of useful things on the internet.",
      ),
      admin_email: stringOr(storefront.admin_email, "tom@wuu73.org"),
    },
  };
}

function numberOr(v, def) {
  return Number.isFinite(v) ? v : def;
}
function stringOr(v, def) {
  return typeof v === "string" && v.length ? v : def;
}

// Read every .md file in adsDir, parse + render them, and return the
// list shaped for /api/ads. Disabled ads are kept (so the admin UI can
// show them) but excluded from the embed rotation.
export async function loadAds(adsDir, settings) {
  let entries = [];
  try {
    entries = await fs.readdir(adsDir);
  } catch {
    return { ads: [], errors: [] };
  }
  const errors = [];
  const ads = [];
  for (const name of entries) {
    if (!AD_FILENAME_RE.test(name)) continue;
    if (name === "settings.toml") continue;
    const full = path.join(adsDir, name);
    let text = "";
    try {
      text = await fs.readFile(full, "utf8");
    } catch (err) {
      errors.push({ file: name, error: err.message });
      continue;
    }
    const { meta, body } = splitFrontMatter(text);
    const adMeta = buildAdMeta({ filename: name, meta, body });
    if (!adMeta) {
      errors.push({ file: name, error: "filename does not start with a number" });
      continue;
    }
    let html = "";
    try {
      html = renderAdBody(body, {
        openLinksNewTab: settings.display.open_links_new_tab,
      });
    } catch (err) {
      errors.push({ file: name, error: `render: ${err.message}` });
      continue;
    }
    ads.push({
      id: adMeta.id,
      number: adMeta.number,
      order: adMeta.order,
      enabled: adMeta.enabled,
      title: adMeta.title,
      filename: name,
      sponsor: !!meta?.sponsor,
      html,
    });
  }
  ads.sort((a, b) => (a.order ?? 0) - (b.order ?? 0) || a.id.localeCompare(b.id));
  return { ads, errors };
}

// Compute the next available ad number. Used by the order flow and the
// admin "new ad" form to avoid filename collisions.
export async function nextAdNumber(adsDir) {
  const { ads } = await loadAds(adsDir, await loadSettings(adsDir));
  const max = ads.reduce((acc, a) => Math.max(acc, a.number || 0), 0);
  return max + 1;
}

// Slugify a string for use in a filename.
export function slugify(s) {
  return (s || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64) || "ad";
}
