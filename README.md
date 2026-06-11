# ads-box

A self-hosted rotating-ad network for AI tools, indie software, and the
long tail of useful things on the internet.

- **Ad files on disk** — each ad is a numbered Markdown file in a folder
  on your server. The admin UI and the public "purchase" flow both
  write to that folder.
- **Tiny embed widget** — drop two lines of HTML on any page to embed a
  rotating ad block. Neutral styling, Shadow DOM, light/dark/auto
  themes, four transition styles.
- **Admin UI at `/admin`** — add, edit, enable, disable, and delete
  ads. Review and approve purchase orders. Edit settings. Get the
  embed snippet.
- **Preview store at `/`** — a fake "purchase ad space" flow where
  people can pick a plan, fill out a form, and submit an order. The
  admin reviews the order and either approves it (which creates a real
  ad file) or rejects it.
- **Single Docker container** — one image, two volume mounts, port
  3000.

The widget is built from the spec in `plan2.txt`. The store and admin
UI are the "go further" part — a way to actually run this as a small
ad network for AI tools and indie projects.

---

## Quick start (Docker)

```bash
# Clone / copy this folder to your server.
cd /opt/ads-box           # or wherever you want to keep it

# Make sure the two mount points exist with sane permissions.
mkdir -p ads data

# Build + run. The first start prints an admin token to the log.
docker compose up -d --build

# Watch the log to grab the admin token.
docker compose logs ads-box

# Open the admin UI.
# http://your-server:3000/admin
```

The two volume mounts:

| Host path  | Container path | Notes                                                  |
|------------|----------------|--------------------------------------------------------|
| `./ads`    | `/app/ads`     | Ad `.md` files + `settings.toml`. Editable from the admin UI. |
| `./data`   | `/app/data`    | Persisted orders, admin session secret, generated admin token. |

To pin a specific admin token (so you don't have to grep the log):

```bash
export ADS_BOX_ADMIN_TOKEN="some-long-random-string"
docker compose up -d
```

To use a different host port:

```bash
export ADS_BOX_PORT=8080
docker compose up -d
```

---

## Quick start (no Docker)

```bash
cd /opt/ads-box
npm install
npm start
# → [ads-box] listening on http://0.0.0.0:3000
# → [ads-box] admin token: <printed-here>
```

The server reads `./ads/` for ad files and `./data/` for persistent
state. Override with `ADS_DIR=` and `DATA_DIR=` env vars.

Node 18+ is required (uses the built-in `node:fs/promises` and
`node:crypto` modules).

---

## Embed the widget on your site

```html
<div data-adsbox></div>
<script async src="https://your-ads-host.example.com/ad-widget/ad-widget.js"
        data-api="https://your-ads-host.example.com/api/ads"></script>
```

The widget:

- Fetches `/api/ads` and renders the next ad inside a Shadow DOM.
- Rotates on the configured delay (default 18 s).
- Shuffles once per full cycle (not after every ad).
- Avoids repeating the same ad between cycles when possible.
- Respects `prefers-reduced-motion`.
- Supports `data-*` overrides per container.

Per-container overrides:

```html
<div
  data-adsbox
  data-theme="dark"
  data-transition="pixel"
  data-delay-seconds="25"
  data-max-width="640px"
></div>
```

Available `data-*` attributes:

| Attribute              | Values                                  | Default          |
|------------------------|------------------------------------------|------------------|
| `data-theme`           | `auto` \| `light` \| `dark` \| `neutral` | `auto`           |
| `data-transition`      | `pixel` \| `fade` \| `flip` \| `slide` \| `none` | `pixel` |
| `data-delay-seconds`   | number                                   | `18`             |
| `data-transition-ms`   | number                                   | `700`            |
| `data-max-width`       | CSS length                               | `520px`          |
| `data-min-height`      | CSS length                               | `0px`            |
| `data-label`           | `true` to show a small label             | `false`          |
| `data-label-text`      | string                                   | `Ad`             |

Multiple `[data-adsbox]` containers on the same page each get their own
rotator. After SPA route changes, call `window.adsbox.rescan()` to
re-scan the DOM.

---

## How ads work

### File format

Each ad is one `.md` file in the `ads/` directory. The filename starts
with a number — that number controls the default sort order.

```
ads/007-my-new-ad.md
```

A simple ad:

```md
## My Cool New Tool

A short description.

[Visit Website](https://example.com)
```

Front-matter is optional. Use it to disable an ad without deleting it,
override the title, or pin the order:

```md
---
enabled = true
order = 7
title = "My Cool New Tool"
---

## My Cool New Tool

A short description.

[Visit Website](https://example.com)
```

Front-matter keys:

| Key       | Type    | Effect                                  |
|-----------|---------|-----------------------------------------|
| `enabled` | bool    | `false` hides the ad from rotation.     |
| `order`   | integer | Override the filename-based sort.       |
| `title`   | string  | Display title (defaults to first H1/H2).|
| `sponsor` | bool    | Marks the ad as sponsored in the UI.    |

### Global settings (`ads/settings.toml`)

```toml
[display]
delay_seconds = 18
transition = "pixel"          # fade | flip | slide | pixel | none
transition_ms = 700
max_width = "520px"
theme = "auto"                # auto | light | dark | neutral
shuffle_each_cycle = true
avoid_repeat_between_cycles = true
open_links_new_tab = true
show_label = false
label_text = "Ad"

[cache]
manifest_refresh_seconds = 300

[monetization]
free_tier_per_month = 0
starter_per_month = 9
pro_per_month = 29
sponsor_per_month = 99

[storefront]
product_name = "ads-box"
tagline = "An ethical rotating-ad network for AI tools ..."
admin_email = "you@example.com"
```

The admin UI has a TOML editor at `/admin/settings`. Save → the file
is re-parsed → the next request uses the new values. Bad TOML is
rejected before write.

---

## Admin UI

Visit `/admin` and enter the admin token. The token is printed to the
server log on first start. Set `ADMIN_TOKEN` in the environment to pin
it.

Available screens:

- `/admin` — dashboard with counts and recent orders.
- `/admin/ads` — list of ad files. Edit, enable/disable, delete.
- `/admin/ads/new` — create a new ad (picks the next number).
- `/admin/ads/:id` — edit an existing ad.
- `/admin/orders` — review pending and closed purchase orders.
- `/admin/orders/:id` — see order details, rendered preview, and
  approve/reject buttons.
- `/admin/settings` — edit `settings.toml`.
- `/admin/embed` — copy the embed snippet with your host pre-filled.

### Approving a purchase order

The preview store creates an order in `data/orders.json`. The admin
opens the order, sees a live-rendered preview, and clicks one of:

- **Approve & create ad** — writes a new `.md` file in the
  host-mounted `ads/` directory. The next API request includes it in
  the rotation.
- **Flag for changes** — keeps the order in the queue, marked as
  needs-changes, with optional admin notes.
- **Reject** — marks the order as rejected. The order is preserved
  for audit but the customer is told to re-submit.

Approving a sponsor-plan order automatically tags the new ad with
`sponsor = true`.

---

## Preview store (the "fake purchase" site)

Visit `/` on your running container. You'll see:

- A landing page that explains what ads-box is.
- A live demo of the embed widget (using the actual ads you've set up).
- Plan cards (Free, Starter, Pro, Sponsor) with fake prices from
  `settings.toml`.
- A checkout form at `/checkout?plan=pro` that submits a JSON order
  to the admin queue. No payment is taken — the form is a UI demo
  of the order flow.

This is the "ad system for AI tools, free tools, or not free" preview
site. It runs entirely inside the container. Customize the tagline,
admin email, and pricing in `ads/settings.toml`.

---

## Static-hosting deployment (no Node server)

If you want to host the widget on a static-only host (GitHub Pages,
Netlify, S3, etc.) and skip the Node server:

```bash
npm run build:manifest
# → public/manifest.json
```

Then upload `public/manifest.json` and the embed widget files. The
embed script just needs `/ad-widget/ad-widget.js`, `/ad-widget/ad-widget.css`,
and `/manifest.json` to exist on the same origin.

Note: the static path doesn't include the admin UI or the store —
those need the Node server.

---

## Project layout

```
ads-box/
├─ server.mjs              # Main entry point
├─ package.json
├─ Dockerfile
├─ docker-compose.yml
├─ ads/                    # Ad .md files + settings.toml  (mount: ./ads)
│  ├─ settings.toml
│  ├─ 001-anti-evil.md
│  ├─ 002-privacy.md
│  └─ ...
├─ data/                   # Orders + admin config          (mount: ./data)
│  ├─ orders.json          (created at runtime)
│  └─ config.json          (created at runtime)
├─ scripts/
│  └─ build-manifest.mjs   # Static-build option
├─ src/
│  ├─ lib/
│  │  ├─ adsRepository.mjs
│  │  ├─ auth.mjs
│  │  ├─ loadAds.mjs
│  │  ├─ orders.mjs
│  │  ├─ parseAdFile.mjs
│  │  ├─ sanitize.mjs
│  │  └─ shuffle.mjs
│  ├─ routes/
│  │  ├─ api.mjs           # JSON API (/api/ads, /api/admin/*)
│  │  └─ pages.mjs         # HTML pages (/, /admin/*)
│  ├─ views/
│  │  ├─ layout.mjs
│  │  ├─ store.mjs
│  │  └─ admin.mjs
│  ├─ widget/
│  │  ├─ ad-widget.js      # Embed script
│  │  └─ ad-widget.css     # Widget styles (Shadow DOM)
│  └─ public/
│     ├─ store.css
│     ├─ admin.css
│     └─ admin.js
└─ plan2.txt               # The original spec for the widget
```

---

## Security notes

- Admin auth is a single secret token, exchanged for a signed session
  cookie. Fine for a single-operator self-hosted system. If you want
  to expose this to the public internet, put it behind a reverse proxy
  with HTTPS and consider rate-limiting `/admin/login`.
- Ad bodies go through `sanitize-html` with a strict allow-list. Raw
  HTML, scripts, iframes, forms, and `javascript:` URLs are stripped
  before they reach the browser. The widget also renders inside a
  Shadow DOM so host CSS can't bleed in.
- Links opened in new tabs get `rel="noopener noreferrer sponsored"`
  automatically.
- The public `POST /api/orders` endpoint validates the body and
  creates a pending order. There's no rate limit — if you expose
  this on the open internet, add one at the reverse proxy.

---

## What was in plan2

This is built on top of the spec in `plan2.txt`. The widget itself —
Markdown ads, TOML settings, Shadow DOM, transitions, shuffle-once-per-
cycle, cache-busted manifest — matches the spec. Everything else (the
server, the admin UI, the store) is the "go further" layer.

The two are independent: you can use the embed widget with the Node
server (recommended, this build) or with a static manifest generated
by `scripts/build-manifest.mjs` (no server required, but no admin UI
or store).
