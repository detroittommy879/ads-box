import { esc, attr, fmtDate, relative, pageShell } from "./layout.mjs";

function shell({ title, body, active, user, productName, basePath = "/" }) {
  const css = `${basePath}css/admin.css`;
  const js = `${basePath}js/admin.js`;
  const bp = basePath;
  return pageShell({
    title: `${title} — ${esc(productName)} admin`,
    body: `
      <div class="shell">
        <aside class="sidebar">
          <a class="brand" href="${attr(bp)}admin">
            <span class="brand-mark">ab</span>
            <span>${esc(productName)}</span>
          </a>
          <nav class="nav">
            <a href="${attr(bp)}admin" class="${active === "dashboard" ? "active" : ""}">Dashboard</a>
            <a href="${attr(bp)}admin/ads" class="${active === "ads" ? "active" : ""}">Ads</a>
            <a href="${attr(bp)}admin/ads/new" class="${active === "new" ? "active" : ""}">+ New ad</a>
            <a href="${attr(bp)}admin/orders" class="${active === "orders" ? "active" : ""}">Orders <span class="count warn" data-pending-count></span></a>
            <a href="${attr(bp)}admin/settings" class="${active === "settings" ? "active" : ""}">Settings</a>
            <a href="${attr(bp)}admin/embed" class="${active === "embed" ? "active" : ""}">Embed</a>
            <a href="${attr(bp)}" target="_blank">View site ↗</a>
          </nav>
          <div class="footer">
            <a href="#" id="logout-link">Log out</a>
          </div>
        </aside>
        <main class="main">
          ${body}
        </main>
      </div>
      <script src="${attr(js)}"></script>
      <script>
        // Wire up the pending-orders badge.
        fetch("${attr(bp)}api/admin/orders").then(r => r.ok ? r.json() : null).then(d => {
          if (!d) return;
          const n = (d.orders || []).filter(o => o.status === "pending").length;
          document.querySelectorAll("[data-pending-count]").forEach(el => {
            el.textContent = n || "";
            if (!n) el.style.display = "none";
          });
        }).catch(() => {});
      </script>
    `,
    css,
  });
}

export function loginView({ settings, next, error, basePath = "/" }) {
  const css = `${basePath}css/admin.css`;
  const js = `${basePath}js/admin.js`;
  return pageShell({
    title: "Admin login",
    body: `
      <div style="max-width: 380px; margin: 100px auto; padding: 0 20px;">
        <div class="card" style="text-align: center;">
          <div class="brand" style="justify-content:center; margin-bottom:16px;">
            <span class="brand-mark" style="width:32px; height:32px; border-radius:8px; display:grid; place-items:center; background: linear-gradient(135deg, var(--accent), #4ec5ff); color:white; font-weight:800;">ab</span>
            <span>${esc(settings.storefront.product_name)}</span>
          </div>
          <h2>Admin sign-in</h2>
          <p class="muted">Enter the admin token. It was printed to the server log on first start, or set <code>ADMIN_TOKEN</code> in the environment.</p>
          <form id="login-form" style="text-align: left;">
            <div id="login-error" class="alert err" style="${error ? "" : "display:none;"}">${esc(error || "")}</div>
            <div class="form-row">
              <label for="login-token">Admin token</label>
              <input id="login-token" type="password" autocomplete="off" autofocus required>
            </div>
            <button type="submit" class="btn btn-primary" style="width:100%; justify-content:center;">Sign in</button>
          </form>
        </div>
      </div>
      <script src="${attr(js)}"></script>
    `,
    css,
  });
}

export function dashboardView({ settings, ads, orders, host, basePath = "/" }) {
  const enabledAds = ads.filter((a) => a.enabled !== false).length;
  const pending = orders.filter((o) => o.status === "pending").length;
  const recent = orders.slice(0, 5);
  const bp = basePath;
  const body = `
    <h1>Dashboard</h1>
    <p class="subhead">Overview of the rotating-ad system.</p>

    <div class="stat-grid">
      <div class="stat">
        <div class="label">Total ads</div>
        <div class="value">${ads.length}</div>
      </div>
      <div class="stat">
        <div class="label">Enabled</div>
        <div class="value">${enabledAds}</div>
      </div>
      <div class="stat">
        <div class="label">Pending orders</div>
        <div class="value">${pending}</div>
      </div>
      <div class="stat">
        <div class="label">Rotation delay</div>
        <div class="value">${settings.display.delay_seconds}s</div>
      </div>
    </div>

    <div class="card">
      <h2>Quick links</h2>
      <div class="row-actions">
        <a class="btn btn-primary" href="${attr(bp)}admin/ads/new">+ New ad</a>
        <a class="btn" href="${attr(bp)}admin/ads">Manage ads</a>
        <a class="btn" href="${attr(bp)}admin/orders">Review orders</a>
        <a class="btn" href="${attr(bp)}admin/settings">Settings</a>
        <a class="btn" href="${attr(bp)}admin/embed">Embed snippet</a>
      </div>
    </div>

    <div class="card">
      <h2>Recent orders</h2>
      ${recent.length === 0
        ? `<p class="muted">No orders yet. The preview store is at <a href="${attr(bp)}">${esc(bp)}</a>.</p>`
        : `<table>
            <thead><tr><th>Created</th><th>Name</th><th>Plan</th><th>Title</th><th>Status</th><th></th></tr></thead>
            <tbody>
              ${recent.map((o) => `<tr>
                <td class="muted">${esc(relative(o.created_at))}</td>
                <td>${esc(o.name)}</td>
                <td><span class="tag ${o.plan}">${esc(o.plan)}</span></td>
                <td>${esc(o.title || "")}</td>
                <td><span class="tag ${esc(o.status)}">${esc(o.status.replace("_", " "))}</span></td>
                <td><a class="btn btn-sm" href="${attr(bp)}admin/orders/${attr(o.id)}">Open</a></td>
              </tr>`).join("")}
            </tbody>
          </table>`}
    </div>

    <div class="card">
      <h2>API endpoints</h2>
      <div class="kv">
        <div class="k">Public manifest</div>
        <div class="v code"><a href="${attr(bp)}api/ads" target="_blank">${esc(bp)}api/ads</a></div>
        <div class="k">Public settings</div>
        <div class="v code"><a href="${attr(bp)}api/settings" target="_blank">${esc(bp)}api/settings</a></div>
        <div class="k">Embed script</div>
        <div class="v code">${esc(host || "")}${bp}ad-widget/ad-widget.js</div>
      </div>
    </div>
  `;
  return shell({ title: "Dashboard", body, active: "dashboard", productName: settings.storefront.product_name, basePath });
}

export function adsListView({ settings, ads, basePath = "/" }) {
  const bp = basePath;
  const body = `
    <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom: 16px;">
      <div>
        <h1 style="margin-bottom:4px;">Ads</h1>
        <p class="subhead" style="margin:0;">${ads.length} ad file${ads.length === 1 ? "" : "s"} in rotation.</p>
      </div>
      <a class="btn btn-primary" href="${attr(bp)}admin/ads/new">+ New ad</a>
    </div>

    <div class="card">
      <table>
        <thead>
          <tr>
            <th>Order</th>
            <th>Title</th>
            <th>File</th>
            <th>Status</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          ${ads.length === 0 ? `<tr><td colspan="5" class="muted" style="text-align:center; padding:32px;">No ad files found. <a href="${attr(bp)}admin/ads/new">Create the first one</a> or check that the <code>ads/</code> directory is mounted.</td></tr>` : ""}
          ${ads.map((a) => `<tr>
            <td class="id">${esc(String(a.number).padStart(3, "0"))}</td>
            <td>
              <strong>${esc(a.title)}</strong>
              ${a.sponsor ? '<br><span class="tag sponsor">sponsor</span>' : ""}
            </td>
            <td class="id">${esc(a.filename)}</td>
            <td>
              ${a.enabled
                ? '<span class="tag on">on</span>'
                : '<span class="tag off">off</span>'}
            </td>
            <td>
              <a class="btn btn-sm" href="${attr(bp)}admin/ads/${attr(a.id)}">Edit</a>
              <button class="btn btn-sm ${a.enabled ? "" : "btn-primary"}" data-toggle-ad="${attr(a.id)}" class-on="on" class-off="">${a.enabled ? "Disable" : "Enable"}</button>
              <button class="btn btn-sm btn-danger" data-delete-ad="${attr(a.id)}" data-delete-title="${attr(a.title)}">Delete</button>
            </td>
          </tr>`).join("")}
        </tbody>
      </table>
    </div>
  `;
  return shell({ title: "Ads", body, active: "ads", productName: settings.storefront.product_name, basePath });
}

export function adEditView({ settings, ad, basePath = "/" }) {
  const bp = basePath;
  const body = `
    <h1>Edit ad</h1>
    <p class="subhead">Editing <code>${esc(ad.filename)}</code>.</p>

    <form id="edit-ad-form" data-id="${attr(ad.id)}">
      <div class="alert err" id="edit-ad-error" style="display:none;"></div>
      <div class="alert ok" id="edit-ad-ok" style="display:none;"></div>
      <div class="card">
        <div class="form-row">
          <label for="edit-ad-title">Title</label>
          <input id="edit-ad-title" type="text" value="${attr(ad.title || "")}">
        </div>
        <div class="form-row">
          <label for="edit-ad-body">Body (Markdown)</label>
          <textarea id="edit-ad-body">${esc(ad.body || "")}</textarea>
          <div class="help">Markdown is supported. The filename will be re-derived from the title.</div>
        </div>
        <div class="form-row">
          <div class="row-inline">
            <label style="display:flex; align-items:center; gap:6px;">
              <input id="edit-ad-enabled" type="checkbox" ${ad.enabled ? "checked" : ""}> Enabled
            </label>
            <label style="display:flex; align-items:center; gap:6px;">
              <input id="edit-ad-sponsor" type="checkbox" ${ad.sponsor ? "checked" : ""}> Sponsor
            </label>
          </div>
        </div>
        <div class="row-actions">
          <button type="submit" class="btn btn-primary">Save</button>
          <a class="btn" href="${attr(bp)}admin/ads">Cancel</a>
        </div>
      </div>
    </form>

    <div class="card">
      <h2>Preview</h2>
      <p class="muted tiny">Rendered with the same sanitizer the embed widget uses.</p>
      <div class="preview" data-adsbox style="background:#f8f8f8; color:#181818; border-color:#dddddd;">
        <div class="adbox-content">${ad.html || ""}</div>
      </div>
    </div>
  `;
  return shell({ title: `Edit ${ad.title}`, body, active: "ads", productName: settings.storefront.product_name, basePath });
}

export function adNewView({ settings, basePath = "/" }) {
  const bp = basePath;
  const body = `
    <h1>New ad</h1>
    <p class="subhead">The next available ad number is picked automatically. The file lands in the <code>ads/</code> directory on disk.</p>
    <form id="new-ad-form">
      <div class="alert err" id="new-ad-error" style="display:none;"></div>
      <div class="card">
        <div class="form-row">
          <label for="new-ad-title">Title</label>
          <input id="new-ad-title" type="text" required placeholder="A short headline">
        </div>
        <div class="form-row">
          <label for="new-ad-body">Body (Markdown)</label>
          <textarea id="new-ad-body" required placeholder="## Your headline

A short description.

[Learn more](https://example.com)"></textarea>
        </div>
        <div class="form-row">
          <div class="row-inline">
            <label style="display:flex; align-items:center; gap:6px;">
              <input id="new-ad-enabled" type="checkbox" checked> Enabled
            </label>
            <label style="display:flex; align-items:center; gap:6px;">
              <input id="new-ad-sponsor" type="checkbox"> Sponsor
            </label>
          </div>
        </div>
        <div class="row-actions">
          <button type="submit" class="btn btn-primary">Create ad</button>
          <a class="btn" href="${attr(bp)}admin/ads">Cancel</a>
        </div>
      </div>
    </form>
  `;
  return shell({ title: "New ad", body, active: "new", productName: settings.storefront.product_name, basePath });
}

export function ordersListView({ settings, orders, basePath = "/" }) {
  const bp = basePath;
  const body = `
    <h1>Orders</h1>
    <p class="subhead">Ad submissions from the preview store. Approve to create a real ad file, reject to drop the order.</p>
    <div class="card">
      ${orders.length === 0
        ? `<p class="muted">No orders yet.</p>`
        : `<table>
            <thead><tr><th>Created</th><th>Name</th><th>Plan</th><th>Title</th><th>Status</th><th></th></tr></thead>
            <tbody>
              ${orders.map((o) => `<tr>
                <td class="muted">${esc(relative(o.created_at))}</td>
                <td>${esc(o.name)}${o.company ? `<br><span class="tiny">${esc(o.company)}</span>` : ""}</td>
                <td><span class="tag ${esc(o.plan)}">${esc(o.plan)}</span></td>
                <td>${esc(o.title || "")}</td>
                <td><span class="tag ${esc(o.status)}">${esc(o.status.replace("_", " "))}</span></td>
                <td><a class="btn btn-sm" href="${attr(bp)}admin/orders/${attr(o.id)}">Open</a></td>
              </tr>`).join("")}
            </tbody>
          </table>`}
    </div>
  `;
  return shell({ title: "Orders", body, active: "orders", productName: settings.storefront.product_name, basePath });
}

export function orderView({ settings, order, basePath = "/" }) {
  const body = `
    <h1>Order <span class="id">${esc(order.id)}</span></h1>
    <p class="subhead">Created ${esc(fmtDate(order.created_at))}. Status: <span class="tag ${esc(order.status)}">${esc(order.status.replace("_", " "))}</span></p>

    <div class="card">
      <h2>Contact</h2>
      <div class="kv">
        <div class="k">Name</div><div class="v">${esc(order.name)}</div>
        <div class="k">Email</div><div class="v"><a href="mailto:${attr(order.email)}">${esc(order.email)}</a></div>
        <div class="k">Company</div><div class="v">${esc(order.company || "—")}</div>
        <div class="k">Plan</div><div class="v"><span class="tag ${esc(order.plan)}">${esc(order.plan)}</span></div>
        ${order.approved_filename ? `<div class="k">Ad file</div><div class="v code">${esc(order.approved_filename)}</div>` : ""}
      </div>
    </div>

    <div class="card">
      <h2>Ad copy</h2>
      <div class="kv">
        <div class="k">Title</div><div class="v">${esc(order.title)}</div>
        <div class="k">Click-through</div><div class="v"><a href="${attr(order.link)}" target="_blank" rel="noopener noreferrer">${esc(order.link)}</a></div>
        <div class="k">Body (raw)</div><div class="v"><pre class="snippet" style="white-space: pre-wrap;">${esc(order.body)}</pre></div>
        <div class="k">Rendered</div><div class="v"><div class="preview">${order.html || ""}</div></div>
      </div>
    </div>

    ${order.admin_notes ? `<div class="card"><h2>Admin notes</h2><p>${esc(order.admin_notes)}</p></div>` : ""}

    ${order.status === "pending" || order.status === "needs_changes" ? `
    <div class="card">
      <h2>Review actions</h2>
      <div class="row-actions">
        <button class="btn btn-primary" data-order-action="approve" data-order-id="${attr(order.id)}">Approve & create ad</button>
        <button class="btn" data-order-action="needs-changes" data-order-id="${attr(order.id)}">Flag for changes</button>
        <button class="btn btn-danger" data-order-action="reject" data-order-id="${attr(order.id)}">Reject</button>
      </div>
    </div>
    ` : `
    <div class="card">
      <h2>This order is closed</h2>
      <p class="muted">Status: <span class="tag ${esc(order.status)}">${esc(order.status.replace("_", " "))}</span>. To re-open, the customer should submit a new order.</p>
    </div>
    `}
  `;
  return shell({ title: "Order", body, active: "orders", productName: settings.storefront.product_name, basePath });
}

export function settingsView({ settings, tomlText, ok, error, basePath = "/" }) {
  const body = `
    <h1>Settings</h1>
    <p class="subhead">Edit <code>ads/settings.toml</code> directly. Values are read on the next /api/ads request.</p>
    <form id="settings-form">
      <div class="alert err" id="settings-error" style="${error ? "" : "display:none;"}">${esc(error || "")}</div>
      <div class="alert ok" id="settings-ok" style="${ok ? "" : "display:none;"}">${esc(ok || "")}</div>
      <div class="card">
        <div class="form-row">
          <label for="settings-text">settings.toml</label>
          <textarea id="settings-text" class="toml">${esc(tomlText)}</textarea>
          <div class="help">Click Save to validate and write the file. If parsing fails, the existing file is unchanged.</div>
        </div>
        <div class="row-actions">
          <button type="submit" class="btn btn-primary">Save</button>
        </div>
      </div>
    </form>
  `;
  return shell({ title: "Settings", body, active: "settings", productName: settings.storefront.product_name, basePath });
}

export function embedView({ settings, host, basePath = "/" }) {
  const defaultHost = host || "https://your-host.com";
  const bp = basePath;
  const body = `
    <h1>Embed snippet</h1>
    <p class="subhead">Drop one of these on any page where ads should rotate.</p>
    <div class="card">
      <h2>Your host</h2>
      <div class="form-row">
        <label for="embed-host">Public URL of your ads-box server</label>
        <input id="embed-host" type="url" value="${attr(defaultHost)}" placeholder="https://your-host.com">
        <div class="help">The snippet below updates as you type.</div>
      </div>
      <h2 style="margin-top: 24px;">Snippet</h2>
      <div class="row-actions" style="margin-bottom: 12px;">
        <button class="btn btn-sm" data-copy="embed-snippet">Copy</button>
        <a class="btn btn-sm" href="${attr(bp)}" target="_blank">View the public site</a>
      </div>
      <pre class="snippet" id="embed-snippet"></pre>
    </div>
    <div class="card">
      <h2>Per-page overrides</h2>
      <p class="muted">All settings can be overridden per-container with <code>data-*</code> attributes. See the public <a href="${attr(bp)}embed">/embed</a> page for the full list.</p>
    </div>
  `;
  return shell({ title: "Embed", body, active: "embed", productName: settings.storefront.product_name, basePath });
}
