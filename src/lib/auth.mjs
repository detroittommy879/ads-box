import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

// Auth model:
//   - On startup, the server ensures data/config.json has a secret used to
//     sign session cookies, and an admin token (printed to the log on first
//     start; can be overridden with the ADMIN_TOKEN env var).
//   - The login form at /admin/login compares the token; on success it
//     mints a signed session cookie valid for 12 hours.
//   - The cookie is HMAC-SHA256 over `${expiryMs}.${nonce}` with the
//     server secret, so verification is a constant-time compare.

const COOKIE_NAME = "adsbox_session";
const SESSION_MS = 12 * 60 * 60 * 1000;

export class AdminAuth {
  constructor({ dataDir, envToken, logger = console }) {
    this.dataDir = dataDir;
    this.configPath = path.join(dataDir, "config.json");
    this.envToken = envToken;
    this.logger = logger;
    this._writeChain = Promise.resolve();
  }

  async init() {
    await fs.mkdir(this.dataDir, { recursive: true });
    let cfg = null;
    try {
      cfg = JSON.parse(await fs.readFile(this.configPath, "utf8"));
    } catch (err) {
      if (err.code !== "ENOENT") throw err;
    }
    let changed = false;
    if (!cfg || typeof cfg !== "object") cfg = {};
    if (!cfg.secret || cfg.secret.length < 32) {
      cfg.secret = crypto.randomBytes(32).toString("hex");
      changed = true;
    }
    if (!cfg.token) {
      cfg.token = this.envToken || randomReadableToken();
      changed = true;
    }
    if (changed) {
      await this._write(cfg);
      if (!this.envToken) {
        this.logger.log(`[ads-box] Generated admin token: ${cfg.token}`);
        this.logger.log(`[ads-box] Set ADMIN_TOKEN=<value> in the environment to override.`);
      }
    }
    this.cfg = cfg;
  }

  async _write(cfg) {
    const tmp = `${this.configPath}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(cfg, null, 2));
    await fs.rename(tmp, this.configPath);
  }

  token() {
    return this.cfg.token;
  }

  // Verify a candidate token. Constant-time compare.
  verifyToken(candidate) {
    if (typeof candidate !== "string" || !candidate.length) return false;
    const a = Buffer.from(candidate);
    const b = Buffer.from(this.cfg.token);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  // Mint a session cookie value: `${expiry}.${nonce}.${hmac}`.
  mintCookie() {
    const expiry = Date.now() + SESSION_MS;
    const nonce = crypto.randomBytes(16).toString("hex");
    const payload = `${expiry}.${nonce}`;
    const sig = crypto
      .createHmac("sha256", this.cfg.secret)
      .update(payload)
      .digest("hex");
    return `${payload}.${sig}`;
  }

  // Verify a session cookie. Returns true iff signature + expiry are
  // valid.
  verifyCookie(value) {
    if (typeof value !== "string") return false;
    const parts = value.split(".");
    if (parts.length !== 3) return false;
    const [expiryStr, nonce, sig] = parts;
    const expiry = Number.parseInt(expiryStr, 10);
    if (!Number.isFinite(expiry) || expiry < Date.now()) return false;
    const expected = crypto
      .createHmac("sha256", this.cfg.secret)
      .update(`${expiry}.${nonce}`)
      .digest("hex");
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  }

  cookieName() {
    return COOKIE_NAME;
  }

  cookieMaxAgeSeconds() {
    return Math.floor(SESSION_MS / 1000);
  }
}

// Read the admin token from the request (form post, JSON body, or
// Authorization header) and return the matching string, or null.
export function extractTokenCandidate(req) {
  const auth = req.headers["authorization"];
  if (auth && auth.toLowerCase().startsWith("bearer ")) {
    return auth.slice(7).trim();
  }
  if (req.body && typeof req.body.token === "string") {
    return req.body.token;
  }
  return null;
}

// Express middleware: require an authenticated admin session.
// `basePath` lets the redirect point at the right login URL when the
// app is served behind a reverse-proxy subdirectory (e.g. /ad-system/).
export function requireAdmin(auth, basePath = "/") {
  return (req, res, next) => {
    const cookies = parseCookies(req);
    const session = cookies[auth.cookieName()];
    if (auth.verifyCookie(session)) return next();
    if (req.accepts(["html", "json"]) === "json") {
      return res.status(401).json({ error: "auth required" });
    }
    const loginUrl = `${basePath}admin/login`;
    const redirect = encodeURIComponent(req.originalUrl || `${basePath}admin`);
    return res.redirect(`${loginUrl}?next=${redirect}`);
  };
}

export function parseCookies(req) {
  const header = req.headers["cookie"] || "";
  const out = {};
  for (const part of header.split(";")) {
    const [rawK, ...rest] = part.split("=");
    if (!rawK) continue;
    const k = rawK.trim();
    if (!k) continue;
    out[k] = decodeURIComponent(rest.join("=").trim());
  }
  return out;
}

function randomReadableToken() {
  // 24-char token from a friendly alphabet. Not a substitute for real
  // auth, but enough for a single-user self-hosted admin UI.
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789abcdefghjkmnpqrstuvwxyz";
  const bytes = crypto.randomBytes(24);
  let out = "";
  for (const b of bytes) out += alphabet[b % alphabet.length];
  return out;
}
