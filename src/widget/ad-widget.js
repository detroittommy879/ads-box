// ads-box embed widget
//
// Usage:
//   <div data-adsbox></div>
//   <script async src="https://your-host/ad-widget/ad-widget.js"></script>
//
// Optional per-page overrides via data-* attributes on the container:
//   data-theme="auto" | "light" | "dark" | "neutral"
//   data-transition="pixel" | "fade" | "flip" | "slide" | "none"
//   data-delay-seconds="18"
//   data-transition-ms="700"
//   data-max-width="520px"
//   data-label="true"
//   data-label-text="Sponsored"
//
// Multiple [data-adsbox] containers on one page are each initialized
// independently. The script is idempotent — re-running it (e.g. after
// dynamic page updates) won't double-attach widgets.

(function () {
  "use strict";

  const SCRIPT_URL = (document.currentScript && document.currentScript.src) || "";
  const SCRIPT_BASE = scriptBase(SCRIPT_URL);
  const WIDGET_SCRIPT = `${SCRIPT_BASE}ad-widget.js`;
  const DEFAULT_API = `${SCRIPT_BASE}api/ads`;
  const WIDGET_CSS_URL = `${SCRIPT_BASE}ad-widget.css`;
  const VERSION = "1.0.0";

  // Internal cache for the manifest. Each cache entry has an
  // `expiresAt` so different cache buckets don't bleed into each other.
  let _manifestCache = null;
  let _manifestPromise = null;
  let _cssLoaded = null;

  function scriptBase(url) {
    if (!url) return "/ad-widget/";
    try {
      const u = new URL(".", url);
      let p = u.pathname;
      if (!p.endsWith("/")) p = p.replace(/[^/]+$/, "");
      return u.origin + p;
    } catch {
      return "/ad-widget/";
    }
  }

  function ensureCss() {
    if (_cssLoaded) return _cssLoaded;
    _cssLoaded = new Promise((resolve) => {
      // Only inject once per page.
      if (document.querySelector(`link[data-adsbox-css="1"]`)) {
        return resolve();
      }
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = WIDGET_CSS_URL;
      link.setAttribute("data-adsbox-css", "1");
      link.addEventListener("load", () => resolve(), { once: true });
      link.addEventListener("error", () => resolve(), { once: true });
      document.head.appendChild(link);
    });
    return _cssLoaded;
  }

  function loadManifest({ api, refreshSeconds }) {
    const now = Date.now();
    if (_manifestCache && _manifestCache.expiresAt > now && _manifestCache.api === api) {
      return Promise.resolve(_manifestCache.data);
    }
    if (_manifestPromise) return _manifestPromise;
    const url = withCacheBuster(api, refreshSeconds || 300);
    _manifestPromise = fetch(url, { credentials: "omit" })
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then((data) => {
        _manifestCache = { api, data, expiresAt: now + (refreshSeconds || 300) * 1000 };
        return data;
      })
      .catch((err) => {
        _manifestCache = null;
        throw err;
      })
      .finally(() => {
        _manifestPromise = null;
      });
    return _manifestPromise;
  }

  function withCacheBuster(url, refreshSeconds) {
    try {
      const u = new URL(url, window.location.href);
      const bucket = Math.floor(Date.now() / (refreshSeconds * 1000));
      u.searchParams.set("v", String(bucket));
      return u.toString();
    } catch {
      return url;
    }
  }

  function readNumberAttr(el, name, def) {
    const raw = el.getAttribute(name);
    if (raw == null) return def;
    const n = Number.parseFloat(raw);
    return Number.isFinite(n) ? n : def;
  }
  function readStringAttr(el, name, def) {
    const raw = el.getAttribute(name);
    return raw == null || raw === "" ? def : raw;
  }
  function readBoolAttr(el, name, def) {
    const raw = el.getAttribute(name);
    if (raw == null) return def;
    return raw === "" || raw === "true" || raw === "1";
  }

  function instanceSettingsFromContainer(el, defaults) {
    return {
      theme: readStringAttr(el, "data-theme", defaults.theme || "auto"),
      transition: readStringAttr(el, "data-transition", defaults.transition || "pixel"),
      delaySeconds: readNumberAttr(el, "data-delay-seconds", defaults.delay_seconds || 18),
      transitionMs: readNumberAttr(el, "data-transition-ms", defaults.transition_ms || 700),
      maxWidth: readStringAttr(el, "data-max-width", defaults.max_width || "520px"),
      minHeight: readStringAttr(el, "data-min-height", defaults.min_height || "0px"),
      showLabel: readBoolAttr(el, "data-label", !!defaults.show_label),
      labelText: readStringAttr(el, "data-label-text", defaults.label_text || "Ad"),
      shuffleEachCycle: defaults.shuffle_each_cycle !== false,
      avoidRepeatBetweenCycles: defaults.avoid_repeat_between_cycles !== false,
      openLinksNewTab: defaults.open_links_new_tab !== false,
    };
  }

  function mountWidget(el, manifest) {
    if (el.__adsboxMounted) return;
    el.__adsboxMounted = true;

    const settings = instanceSettingsFromContainer(el, manifest.settings || {});
    el.setAttribute("data-theme", settings.theme);

    const shadow = el.attachShadow ? el.attachShadow({ mode: "open" }) : el;
    if (shadow === el) {
      // Shadow DOM unavailable; fall back to a styled wrapper.
      el.classList.add("adbox-host-fallback");
    }

    // Container + label
    const card = document.createElement("div");
    card.className = "adbox-card";
    card.setAttribute("data-transition", settings.transition);
    card.style.setProperty("--adbox-max-width", settings.maxWidth);
    card.style.setProperty("--adbox-min-height", settings.minHeight);
    card.style.setProperty("--adbox-transition-ms", `${settings.transitionMs}ms`);

    const label = document.createElement("span");
    label.className = "adbox-label";
    label.textContent = settings.labelText || "Ad";
    if (!settings.showLabel) label.style.display = "none";

    const content = document.createElement("div");
    content.className = "adbox-content";

    const noise = document.createElement("div");
    noise.className = "adbox-noise";

    card.appendChild(label);
    card.appendChild(content);
    card.appendChild(noise);
    shadow.appendChild(card);

    // Render first ad synchronously so the user always sees something.
    const ads = (manifest.ads || []).filter((a) => a.enabled !== false);
    if (ads.length === 0) {
      renderEmpty(content);
      return;
    }

    let cycle = shuffleCycle(ads, null, settings);
    let position = 0;
    let timer = null;
    let visible = true;
    let current = null;

    function showAd(ad) {
      current = ad;
      // If the transition is "pixel" or other, we animate via CSS.
      const useTransition = settings.transition !== "none";
      if (useTransition && content.innerHTML) {
        content.classList.add("is-out");
        if (settings.transition === "pixel") noise.classList.add("is-on");
        const half = Math.max(60, settings.transitionMs / 2);
        window.setTimeout(() => {
          content.innerHTML = ad.html;
          // Allow paint
          window.requestAnimationFrame(() => {
            content.classList.remove("is-out");
            if (settings.transition === "pixel") {
              window.setTimeout(() => noise.classList.remove("is-on"), half);
            }
          });
        }, half);
      } else {
        content.innerHTML = ad.html;
      }
    }

    function nextAd() {
      if (position >= cycle.length) {
        const lastId = current?.id || null;
        cycle = shuffleCycle(ads, lastId, settings);
        position = 0;
      }
      showAd(cycle[position]);
      position += 1;
    }

    function start() {
      stop();
      if (ads.length === 1) {
        showAd(ads[0]);
        return;
      }
      nextAd();
      timer = window.setInterval(() => {
        if (!visible) return;
        nextAd();
      }, Math.max(1, settings.delaySeconds) * 1000);
    }

    function stop() {
      if (timer) {
        window.clearInterval(timer);
        timer = null;
      }
    }

    // Visibility — pause when tab is hidden, resume when shown.
    document.addEventListener("visibilitychange", () => {
      visible = !document.hidden;
    });

    start();
  }

  function renderEmpty(content) {
    const msg = document.createElement("div");
    msg.className = "adbox-fallback";
    msg.textContent = "";
    content.appendChild(msg);
  }

  function shuffleCycle(ads, avoidId, settings) {
    const arr = ads.slice();
    for (let i = arr.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    if (settings.avoidRepeatBetweenCycles && arr.length > 1 && arr[0].id === avoidId) {
      const swap = 1 + Math.floor(Math.random() * (arr.length - 1));
      [arr[0], arr[swap]] = [arr[swap], arr[0]];
    }
    return arr;
  }

  async function init() {
    const containers = Array.from(document.querySelectorAll("[data-adsbox]"));
    if (containers.length === 0) return;

    await ensureCss();

    // Allow the embed script to override the API endpoint with
    //   <script async src="..." data-api="https://example.com/api/ads"></script>
    const current = document.currentScript;
    let api = DEFAULT_API;
    if (current) {
      const override = current.getAttribute("data-api");
      if (override) {
        api = new URL(override, window.location.href).toString();
      }
    }

    let manifest;
    try {
      manifest = await loadManifest({ api, refreshSeconds: 300 });
    } catch (err) {
      // Quiet failure: keep the page clean. The widget does not raise
      // an error to the host page.
      console.warn("[ads-box] could not load ads:", err);
      return;
    }

    for (const el of containers) {
      try {
        mountWidget(el, manifest);
      } catch (err) {
        console.warn("[ads-box] mount failed:", err);
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }

  // Expose a small API so admins can re-scan the DOM after dynamic
  // page changes (e.g. SPA route transitions).
  window.adsbox = window.adsbox || {
    rescan() { init(); },
    version: VERSION,
    script: WIDGET_SCRIPT,
  };
})();
