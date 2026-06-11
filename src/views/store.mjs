import { esc, attr, pageShell } from "./layout.mjs";

const PLANS = [
  { id: "free", name: "Free Tier", price: 0, per: "mo", blurb: "Get started at zero cost." },
  { id: "starter", name: "Starter", price: null, per: "mo", blurb: "For solo devs launching a small tool." },
  { id: "pro", name: "Pro", price: null, per: "mo", blurb: "For AI tools with real traction." },
  { id: "sponsor", name: "Sponsor", price: null, per: "mo", blurb: "Prominent placement, highlighted card." },
];

function priceLabel(plan, monetization) {
  if (plan.id === "free") return { value: "$0", small: " / forever" };
  if (plan.id === "starter") return { value: `$${monetization.starter_per_month}`, small: " / mo" };
  if (plan.id === "pro") return { value: `$${monetization.pro_per_month}`, small: " / mo" };
  if (plan.id === "sponsor") return { value: `$${monetization.sponsor_per_month}`, small: " / mo" };
  return { value: "—", small: "" };
}

function planFeatures(plan) {
  switch (plan.id) {
    case "free":   return ["One text ad", "Rotates alongside other free ads", "Manual review", "Good for hobby projects"];
    case "starter":return ["One text ad", "Up to 320px width", "Markdown formatting", "Email support"];
    case "pro":    return ["One text ad", "Up to 520px width", "Markdown + custom link styling", "Optional sponsored tag", "Priority review"];
    case "sponsor":return ["Prominent placement", "Highlighted card styling", "Up to 720px width", "Up to 4 links", "Stays at the top of the cycle"];
    default: return [];
  }
}

export function landingView({ settings, host, basePath = "/" }) {
  const css = `${basePath}css/store.css`;
  const bp = basePath;
  const body = `
    <header class="topbar">
      <div class="container topbar-inner">
        <div class="brand">
          <span class="brand-mark">ab</span>
          <span>${esc(settings.storefront.product_name)}</span>
        </div>
        <nav class="nav">
          <a href="${attr(bp)}plans">Plans</a>
          <a href="${attr(bp)}embed">Embed</a>
          <a href="${attr(bp)}admin">Admin</a>
        </nav>
      </div>
    </header>

    <section class="hero">
      <div class="container">
        <h1>${esc(settings.storefront.tagline)}</h1>
        <p class="lead">A self-hosted rotating-ad network for AI tools, indie software, and the long tail of useful things on the internet. No trackers, no surveillance ads, no scam-merchants — just text ads that rotate cleanly across the sites that embed the widget.</p>
        <div class="cta">
          <a class="btn btn-primary" href="${attr(bp)}plans">View plans</a>
          <a class="btn btn-secondary" href="${attr(bp)}embed">Embed snippet</a>
        </div>

        <div class="demo-ad" data-adsbox style="margin-top:36px; max-width:520px;">
          <noscript><em>JavaScript is required to see the live ad demo.</em></noscript>
        </div>
        <div class="tiny" style="max-width:520px; margin-top:8px;"> live demo, served from <code>${esc(host || "this server")}</code></div>
      </div>
    </section>

    <section>
      <div class="container">
        <h2>What you get</h2>
        <p class="section-lead">Drop a 60-character embed snippet on any page. The widget fetches a small JSON manifest, renders the next ad inside a Shadow DOM, and rotates through the list on a configurable timer. Ads are Markdown files on disk — no database, no admin lock-in.</p>
        <div class="features">
          <div class="feature">
            <h3>Markdown ad files</h3>
            <p>One file per ad. Add or remove ads by editing the <code>ads/</code> directory mounted on your server.</p>
          </div>
          <div class="feature">
            <h3>Configurable rotation</h3>
            <p>Set the delay, transition, theme, and shuffle behaviour in a single <code>settings.toml</code>.</p>
          </div>
          <div class="feature">
            <h3>Neutral by default</h3>
            <p>Auto-detects light and dark pages. The widget uses a Shadow DOM, so host CSS never bleeds in.</p>
          </div>
          <div class="feature">
            <h3>Ethical only</h3>
            <p>No crypto, gambling, supplements, dark patterns, or anything <em>"legal but slimy."</em></p>
          </div>
          <div class="feature">
            <h3>Self-hosted</h3>
            <p>Runs in a single Docker container. The ad files live in a folder mounted from the host.</p>
          </div>
          <div class="feature">
            <h3>Open source</h3>
            <p>Everything — server, widget, admin UI, store — is plain Node.js. No build step, no native deps.</p>
          </div>
        </div>
      </div>
    </section>

    <section>
      <div class="container">
        <h2>Drop it on any page</h2>
        <p class="section-lead">Two lines of HTML. That's the entire integration.</p>
        <div class="embed" id="embed-snippet-block">
          <code>&lt;div data-adsbox&gt;&lt;/div&gt;
&lt;script async src="${esc(host || "https://your-host")}${bp}ad-widget/ad-widget.js" data-api="${esc(host || "https://your-host")}${bp}api/ads"&gt;&lt;/script&gt;</code>
          <button class="btn btn-sm" data-copy="embed-snippet-block">Copy</button>
        </div>
      </div>
    </section>

    <footer class="footer">
      <div class="container row">
        <div>${esc(settings.storefront.product_name)} · self-hosted rotating ads</div>
        <div>Questions? <a href="mailto:${attr(settings.storefront.admin_email)}">${esc(settings.storefront.admin_email)}</a></div>
      </div>
    </footer>

    <script async src="${attr(bp)}ad-widget/ad-widget.js" data-api="${attr(bp)}api/ads"></script>
  `;
  return pageShell({
    title: `${settings.storefront.product_name} — ethical rotating ads for AI tools`,
    body,
    css,
  });
}

export function plansView({ settings, basePath = "/" }) {
  const mon = settings.monetization;
  const css = `${basePath}css/store.css`;
  const bp = basePath;
  const body = `
    <header class="topbar">
      <div class="container topbar-inner">
        <a class="brand" href="${attr(bp)}">
          <span class="brand-mark">ab</span>
          <span>${esc(settings.storefront.product_name)}</span>
        </a>
        <nav class="nav">
          <a href="${attr(bp)}">Home</a>
          <a href="${attr(bp)}plans">Plans</a>
          <a href="${attr(bp)}admin">Admin</a>
        </nav>
      </div>
    </header>
    <section>
      <div class="container">
        <h1>Pricing</h1>
        <p class="section-lead">No surprises, no upsells. Pick the tier that fits.</p>
        <div class="plans">
          ${PLANS.map((plan) => {
            const price = priceLabel(plan, mon);
            return `<div class="plan ${plan.id === "pro" ? "featured" : ""}">
              <h3>${esc(plan.name)}</h3>
              <div class="price">${price.value}<small>${esc(price.small)}</small></div>
              <p class="muted">${esc(plan.blurb)}</p>
              <ul>${planFeatures(plan).map((f) => `<li>${esc(f)}</li>`).join("")}</ul>
              <a class="btn ${plan.id === "pro" ? "btn-primary" : "btn-secondary"}" href="${attr(bp)}checkout?plan=${attr(plan.id)}">${plan.id === "free" ? "Sign up free" : "Choose " + plan.name}</a>
            </div>`;
          }).join("")}
        </div>
      </div>
    </section>
    <footer class="footer">
      <div class="container row">
        <div>${esc(settings.storefront.product_name)}</div>
        <div><a href="mailto:${attr(settings.storefront.admin_email)}">${esc(settings.storefront.admin_email)}</a></div>
      </div>
    </footer>
  `;
  return pageShell({ title: "Plans", body, css });
}

export function checkoutView({ settings, plan, error, formValues, basePath = "/" }) {
  const css = `${basePath}css/store.css`;
  const mon = settings.monetization;
  const bp = basePath;
  const planLabels = {
    free: "Free Tier — $0",
    starter: `Starter — $${mon.starter_per_month}/mo`,
    pro: `Pro — $${mon.pro_per_month}/mo`,
    sponsor: `Sponsor — $${mon.sponsor_per_month}/mo`,
  };
  const fv = formValues || {};
  const body = `
    <header class="topbar">
      <div class="container topbar-inner">
        <a class="brand" href="${attr(bp)}">
          <span class="brand-mark">ab</span>
          <span>${esc(settings.storefront.product_name)}</span>
        </a>
        <nav class="nav">
          <a href="${attr(bp)}">Home</a>
          <a href="${attr(bp)}plans">Plans</a>
        </nav>
      </div>
    </header>
    <section>
      <div class="container">
        <h1>Submit your ad</h1>
        <p class="section-lead">All orders are reviewed by an admin before going live. No payment is taken in this preview build — submitting here just creates a pending order in the admin queue.</p>
        <form class="form" method="POST" action="${attr(bp)}checkout">
          ${error ? `<div class="err">${esc(error)}</div>` : ""}
          <div class="row two">
            <div class="row" style="margin:0;">
              <label for="f-name">Your name</label>
              <input id="f-name" name="name" required maxlength="200" value="${attr(fv.name || "")}">
            </div>
            <div class="row" style="margin:0;">
              <label for="f-company">Company (optional)</label>
              <input id="f-company" name="company" maxlength="200" value="${attr(fv.company || "")}">
            </div>
          </div>
          <div class="row">
            <label for="f-email">Contact email</label>
            <input id="f-email" name="email" type="email" required value="${attr(fv.email || "")}">
          </div>
          <div class="row two">
            <div class="row" style="margin:0;">
              <label for="f-plan">Plan</label>
              <select id="f-plan" name="plan" required>
                <option value="free" ${plan === "free" ? "selected" : ""}>${esc(planLabels.free)}</option>
                <option value="starter" ${plan === "starter" ? "selected" : ""}>${esc(planLabels.starter)}</option>
                <option value="pro" ${plan === "pro" ? "selected" : ""}>${esc(planLabels.pro)}</option>
                <option value="sponsor" ${plan === "sponsor" ? "selected" : ""}>${esc(planLabels.sponsor)}</option>
              </select>
            </div>
            <div class="row" style="margin:0;">
              <label for="f-link">Click-through URL</label>
              <input id="f-link" name="link" type="url" required placeholder="https://example.com" value="${attr(fv.link || "")}">
            </div>
          </div>
          <div class="row">
            <label for="f-title">Ad title</label>
            <input id="f-title" name="title" required maxlength="200" value="${attr(fv.title || "")}">
            <div class="help">A short, descriptive headline. Plain text only — Markdown is rendered in the body.</div>
          </div>
          <div class="row">
            <label for="f-body">Ad body (Markdown)</label>
            <textarea id="f-body" name="body" required maxlength="8000" placeholder="## Your headline

A short description of your product or service.

[Learn more](https://example.com)">${attr(fv.body || "")}</textarea>
            <div class="help">Markdown is supported. Links will get <code>rel="noopener noreferrer sponsored"</code> automatically. Raw HTML, scripts, and event handlers are stripped.</div>
          </div>
          <div class="row">
            <button type="submit" class="btn btn-primary">Submit for review</button>
            <a class="btn btn-ghost" href="${attr(bp)}plans">Cancel</a>
          </div>
        </form>
      </div>
    </section>
    <footer class="footer">
      <div class="container row">
        <div>${esc(settings.storefront.product_name)}</div>
        <div><a href="mailto:${attr(settings.storefront.admin_email)}">${esc(settings.storefront.admin_email)}</a></div>
      </div>
    </footer>
  `;
  return pageShell({ title: "Submit your ad", body, css });
}

export function confirmationView({ settings, order, basePath = "/" }) {
  const css = `${basePath}css/store.css`;
  const bp = basePath;
  const body = `
    <header class="topbar">
      <div class="container topbar-inner">
        <a class="brand" href="${attr(bp)}">
          <span class="brand-mark">ab</span>
          <span>${esc(settings.storefront.product_name)}</span>
        </a>
      </div>
    </header>
    <section>
      <div class="container">
        <h1>Order received</h1>
        <p>Thanks, ${esc(order.name || "friend")}. Your ad submission is in the queue for admin review.</p>
        <div class="form" style="max-width:520px;">
          <div class="ok">
            <strong>Order ID:</strong>
            <span class="code">${esc(order.id)}</span>
            <br>
            <strong>Status:</strong> <span class="tag pending">pending</span>
          </div>
          <p class="muted">You'll see your ad go live in the rotation once an admin approves it. Save your order ID — if you lose it, we can't look it up without it.</p>
          <div class="row">
            <a class="btn btn-primary" href="${attr(bp)}">Back to home</a>
          </div>
        </div>
      </div>
    </section>
    <footer class="footer">
      <div class="container row">
        <div>${esc(settings.storefront.product_name)}</div>
        <div><a href="mailto:${attr(settings.storefront.admin_email)}">${esc(settings.storefront.admin_email)}</a></div>
      </div>
    </footer>
  `;
  return pageShell({ title: "Order received", body, css });
}

export function embedInfoView({ settings, host, basePath = "/" }) {
  const css = `${basePath}css/store.css`;
  const bp = basePath;
  const snippet = `<!-- ads-box embed: drop on any page where ads should appear -->
<div data-adsbox></div>
<script async src="${esc(host || "https://your-host")}${bp}ad-widget/ad-widget.js" data-api="${esc(host || "https://your-host")}${bp}api/ads"></script>`;
  const body = `
    <header class="topbar">
      <div class="container topbar-inner">
        <a class="brand" href="${attr(bp)}">
          <span class="brand-mark">ab</span>
          <span>${esc(settings.storefront.product_name)}</span>
        </a>
        <nav class="nav">
          <a href="${attr(bp)}">Home</a>
          <a href="${attr(bp)}plans">Plans</a>
          <a href="${attr(bp)}admin">Admin</a>
        </nav>
      </div>
    </header>
    <section>
      <div class="container">
        <h1>Embed the widget</h1>
        <p class="section-lead">Two lines of HTML. The widget renders inside a Shadow DOM, so host CSS won't bleed in. The page doesn't need jQuery, React, or any other library.</p>
        <h2 style="font-size:1.1rem; margin: 24px 0 8px;">The default snippet</h2>
        <div class="embed" id="embed-snippet-block">
          <code>${esc(snippet)}</code>
          <button class="btn btn-sm" data-copy="embed-snippet-block">Copy</button>
        </div>

        <h2 style="font-size:1.1rem; margin: 32px 0 8px;">Per-page overrides</h2>
        <p class="muted">All settings can be overridden per-container with <code>data-*</code> attributes.</p>
        <div class="embed"><code>&lt;div
  data-adsbox
  data-theme="dark"
  data-transition="pixel"
  data-delay-seconds="25"
  data-max-width="640px"
&gt;&lt;/div&gt;</code></div>

        <h2 style="font-size:1.1rem; margin: 32px 0 8px;">Available attributes</h2>
        <table style="width:100%; margin-top:12px; border-collapse: collapse;">
          <tr><td class="code">data-theme</td><td class="muted">auto | light | dark | neutral</td></tr>
          <tr><td class="code">data-transition</td><td class="muted">pixel | fade | flip | slide | none</td></tr>
          <tr><td class="code">data-delay-seconds</td><td class="muted">Time between ad changes</td></tr>
          <tr><td class="code">data-transition-ms</td><td class="muted">Animation duration in ms</td></tr>
          <tr><td class="code">data-max-width</td><td class="muted">e.g. 520px, 100%</td></tr>
          <tr><td class="code">data-min-height</td><td class="muted">Reserve vertical space</td></tr>
          <tr><td class="code">data-label</td><td class="muted">Show a small "Ad" / "Sponsored" label</td></tr>
          <tr><td class="code">data-label-text</td><td class="muted">Custom label text</td></tr>
        </table>

        <h2 style="font-size:1.1rem; margin: 32px 0 8px;">Re-scan the page</h2>
        <p class="muted">If you add <code>[data-adsbox]</code> containers after the page has loaded (e.g. in an SPA route change), call <code>window.adsbox.rescan()</code> to mount them.</p>
      </div>
    </section>
    <footer class="footer">
      <div class="container row">
        <div>${esc(settings.storefront.product_name)}</div>
        <div><a href="mailto:${attr(settings.storefront.admin_email)}">${esc(settings.storefront.admin_email)}</a></div>
      </div>
    </footer>
    <script async src="${attr(bp)}ad-widget/ad-widget.js" data-api="${attr(bp)}api/ads"></script>
  `;
  return pageShell({ title: "Embed the widget", body, css });
}
