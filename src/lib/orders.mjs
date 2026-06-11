import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

// Tiny file-backed store for purchase orders. Keeps things simple — no
// SQLite, no migration scripts. Concurrency: we serialize writes per file
// with a per-file mutex.
export class OrderStore {
  constructor(filePath) {
    this.filePath = filePath;
    this._writeChain = Promise.resolve();
  }

  async _read() {
    try {
      const raw = await fs.readFile(this.filePath, "utf8");
      const data = JSON.parse(raw);
      if (!Array.isArray(data.orders)) return { orders: [] };
      return data;
    } catch (err) {
      if (err.code === "ENOENT") return { orders: [] };
      throw err;
    }
  }

  async _write(data) {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data, null, 2));
    await fs.rename(tmp, this.filePath);
  }

  // Serialize writes to avoid concurrent file clobbering.
  _enqueue(fn) {
    const next = this._writeChain.then(fn, fn);
    this._writeChain = next.catch(() => {});
    return next;
  }

  list() {
    return this._enqueue(async () => {
      const data = await this._read();
      return data.orders.slice().sort((a, b) => (b.created_at || "").localeCompare(a.created_at || ""));
    });
  }

  create(order) {
    return this._enqueue(async () => {
      const data = await this._read();
      const id = crypto.randomUUID();
      const now = new Date().toISOString();
      const entry = {
        id,
        created_at: now,
        updated_at: now,
        status: "pending", // pending | approved | rejected | needs_changes
        ...order,
      };
      data.orders.push(entry);
      await this._write(data);
      return entry;
    });
  }

  update(id, patch) {
    return this._enqueue(async () => {
      const data = await this._read();
      const idx = data.orders.findIndex((o) => o.id === id);
      if (idx === -1) return null;
      data.orders[idx] = { ...data.orders[idx], ...patch, updated_at: new Date().toISOString() };
      await this._write(data);
      return data.orders[idx];
    });
  }

  remove(id) {
    return this._enqueue(async () => {
      const data = await this._read();
      const before = data.orders.length;
      data.orders = data.orders.filter((o) => o.id !== id);
      if (data.orders.length === before) return false;
      await this._write(data);
      return true;
    });
  }
}
