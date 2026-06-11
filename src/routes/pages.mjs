import express from "express";
import { promises as fs } from "node:fs";
import path from "node:path";
import { loadSettings, loadAds, slugify } from "../lib/loadAds.mjs";
import { renderAdBody } from "../lib/sanitize.mjs";
import { esc } from "../views/layout.mjs";
import {
  landingView,
  plansView,
  checkoutView,
  confirmationView,
  embedInfoView,
} from "../views/store.mjs";
import {
  loginView,
  dashboardView,
  adsListView,
  adEditView,
  adNewView,
  ordersListView,
  orderView,
  settingsView,
  embedView,
} from "../views/admin.mjs";
import { splitFrontMatter, buildAdMeta } from "../lib/parseAdFile.mjs";
import { requireAdmin, parseCookies } from "../lib/auth.mjs";

const AD_FILENAME_RE = /^\d+[-_].+\.md$/i;

export function buildPagesRouter({ adsDir, publicDir, auth, orders, basePath = "/" }) {
  const router = express.Router();

  // Expose basePath to every rendered view.
  router.use((req, res, next) => {
    res.locals.basePath = basePath;
    next();
  });

  // ─── Static assets served by the server ───────────────────────────
  // The embed widget JS and CSS come from src/widget/. Admin and store
  // CSS/JS come from src/public/.
  const widgetDir = path.resolve(publicDir, "..", "widget");
  router.get("/ad-widget/ad-widget.js", async (req, res, next) => {
    try {
      const file = path.join(widgetDir, "ad-widget.js");
      res.type("application/javascript");
      res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
      res.send(await fs.readFile(file, "utf8"));
    } catch (err) { next(err); }
  });
  router.get("/ad-widget/ad-widget.css", async (req, res, next) => {
    try {
      const file = path.join(widgetDir, "ad-widget.css");
      res.type("text/css");
      res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
      res.send(await fs.readFile(file, "utf8"));
    } catch (err) { next(err); }
  });
  router.get("/css/:file", async (req, res, next) => {
    if (!/^[\w-]+\.css$/.test(req.params.file)) return res.status(400).end();
    try {
      const file = path.join(publicDir, "css", req.params.file);
      res.type("text/css");
      res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
      res.send(await fs.readFile(file, "utf8"));
    } catch (err) { next(err); }
  });
  router.get("/js/:file", async (req, res, next) => {
    if (!/^[\w-]+\.js$/.test(req.params.file)) return res.status(400).end();
    try {
      const file = path.join(publicDir, "js", req.params.file);
      res.type("application/javascript");
      res.setHeader("Cache-Control", "public, max-age=300, stale-while-revalidate=3600");
      res.send(await fs.readFile(file, "utf8"));
    } catch (err) { next(err); }
  });

  // ─── Public store pages ───────────────────────────────────────────
  router.get("/", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      res.type("html").send(landingView({ settings, host: hostFromReq(req), basePath }));
    } catch (err) { next(err); }
  });

  router.get("/plans", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      res.type("html").send(plansView({ settings, basePath }));
    } catch (err) { next(err); }
  });

  router.get("/embed", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      res.type("html").send(embedInfoView({ settings, host: hostFromReq(req), basePath }));
    } catch (err) { next(err); }
  });

  router.get("/checkout", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      const plan = ["free", "starter", "pro", "sponsor"].includes(req.query.plan)
        ? req.query.plan
        : "pro";
      res.type("html").send(checkoutView({ settings, plan, basePath }));
    } catch (err) { next(err); }
  });

  router.post("/checkout", express.urlencoded({ extended: true, limit: "256kb" }), async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      const body = req.body || {};
      const errors = validateOrder(body);
      if (errors.length) {
        return res.status(400).type("html").send(checkoutView({
          settings,
          plan: body.plan || "pro",
          error: errors.join("; "),
          formValues: body,
          basePath,
        }));
      }
      const html = renderAdBody(body.body, { openLinksNewTab: settings.display.open_links_new_tab });
      const created = await orders.create({
        name: body.name.trim(),
        company: (body.company || "").trim(),
        email: body.email.trim(),
        plan: body.plan,
        title: body.title.trim(),
        link: body.link.trim(),
        body: body.body.trim(),
        html,
        slug_hint: slugify(body.title || ""),
      });
      res.redirect(`${basePath}checkout/success/${created.id}`);
    } catch (err) { next(err); }
  });

  router.get("/checkout/success/:id", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      const list = await orders.list();
      const order = list.find((o) => o.id === req.params.id);
      if (!order) return res.status(404).type("html").send(notFoundView(settings, basePath));
      res.type("html").send(confirmationView({ settings, order, basePath }));
    } catch (err) { next(err); }
  });

  // ─── Admin pages ──────────────────────────────────────────────────
  router.get("/admin/login", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      res.type("html").send(loginView({ settings, next: req.query.next, error: req.query.error, basePath }));
    } catch (err) { next(err); }
  });

  // Everything below /admin/* (except /admin/login) requires auth.
  router.use("/admin", async (req, res, next) => {
    if (req.path === "/login") return next();
    const cookies = parseCookies(req);
    if (auth.verifyCookie(cookies[auth.cookieName()])) return next();
    return res.redirect(`${basePath}admin/login?next=${encodeURIComponent(req.originalUrl)}`);
  });

  router.get("/admin", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      const { ads } = await loadAds(adsDir, settings);
      const allOrders = await orders.list();
      res.type("html").send(dashboardView({
        settings, ads, orders: allOrders,
        host: hostFromReq(req), basePath,
      }));
    } catch (err) { next(err); }
  });

  router.get("/admin/ads", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      const ads = await listAdsForAdmin(adsDir, settings);
      res.type("html").send(adsListView({ settings, ads, basePath }));
    } catch (err) { next(err); }
  });

  router.get("/admin/ads/new", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      res.type("html").send(adNewView({ settings, basePath }));
    } catch (err) { next(err); }
  });

  router.get("/admin/ads/:id", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      const filename = `${req.params.id}.md`;
      if (!AD_FILENAME_RE.test(filename)) return res.status(400).type("html").send("invalid id");
      const text = await fs.readFile(path.join(adsDir, filename), "utf8");
      const { meta, body } = splitFrontMatter(text);
      const adMeta = buildAdMeta({ filename, meta, body });
      const html = renderAdBody(body, { openLinksNewTab: settings.display.open_links_new_tab });
      res.type("html").send(adEditView({ settings, ad: { ...adMeta, body, html }, basePath }));
    } catch (err) {
      if (err.code === "ENOENT") return res.status(404).type("html").send("not found");
      next(err);
    }
  });

  router.get("/admin/orders", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      const all = await orders.list();
      res.type("html").send(ordersListView({ settings, orders: all, basePath }));
    } catch (err) { next(err); }
  });

  router.get("/admin/orders/:id", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      const all = await orders.list();
      const order = all.find((o) => o.id === req.params.id);
      if (!order) return res.status(404).type("html").send("not found");
      res.type("html").send(orderView({ settings, order, basePath }));
    } catch (err) { next(err); }
  });

  router.get("/admin/settings", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      let tomlText = "";
      try {
        tomlText = await fs.readFile(path.join(adsDir, "settings.toml"), "utf8");
      } catch (err) {
        if (err.code !== "ENOENT") throw err;
      }
      res.type("html").send(settingsView({ settings, tomlText, ok: req.query.ok, error: req.query.error, basePath }));
    } catch (err) { next(err); }
  });

  router.get("/admin/embed", async (req, res, next) => {
    try {
      const settings = await loadSettings(adsDir);
      res.type("html").send(embedView({ settings, host: hostFromReq(req), basePath }));
    } catch (err) { next(err); }
  });

  return router;
}

async function listAdsForAdmin(adsDir, settings) {
  const entries = await fs.readdir(adsDir).catch(() => []);
  const ads = [];
  for (const name of entries) {
    if (!AD_FILENAME_RE.test(name)) continue;
    try {
      const text = await fs.readFile(path.join(adsDir, name), "utf8");
      const { meta, body } = splitFrontMatter(text);
      const adMeta = buildAdMeta({ filename: name, meta, body });
      if (!adMeta) continue;
      ads.push({ ...adMeta, sponsor: !!meta?.sponsor });
    } catch {
      // skip
    }
  }
  ads.sort((a, b) => a.number - b.number || a.filename.localeCompare(b.filename));
  return ads;
}

function validateOrder(input) {
  const errors = [];
  if (!input.name || !input.name.trim()) errors.push("name is required");
  if (!input.email || !input.email.trim()) errors.push("email is required");
  if (input.email && !/^[^@]+@[^@]+\.[^@]+$/.test(input.email.trim())) errors.push("email looks invalid");
  if (!input.title || !input.title.trim()) errors.push("ad title is required");
  if (!input.link || !input.link.trim()) errors.push("click-through URL is required");
  if (input.link && !/^https?:\/\/.+/.test(input.link.trim())) errors.push("click-through URL must start with http:// or https://");
  if (!input.body || !input.body.trim()) errors.push("ad body is required");
  if (input.body && input.body.trim().length > 8000) errors.push("ad body must be under 8000 characters");
  return errors;
}

function hostFromReq(req) {
  const proto = req.headers["x-forwarded-proto"] || req.protocol || "http";
  const host = req.headers["x-forwarded-host"] || req.headers.host || "";
  if (!host) return "";
  return `${proto}://${host}`;
}

function notFoundView(settings, basePath) {
  return `<!doctype html><html><head><title>Not found</title></head>
<body style="font-family: system-ui; padding: 40px; max-width: 600px; margin: 0 auto;">
  <h1>Not found</h1>
  <p>The order ID you provided doesn't match anything in our queue. Double-check the link in your email.</p>
  <p><a href="${esc(basePath)}">Back to ${esc(settings.storefront.product_name)}</a></p>
</body></html>`;
}
