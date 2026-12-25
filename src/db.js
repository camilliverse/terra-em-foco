import { DatabaseSync } from "node:sqlite";
import { readdirSync, readFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
export function openDb(path = process.env.DB_PATH || "data/terra.db") {
    if (path !== ":memory:") mkdirSync(dirname(path), { recursive: true });
    const db = new DatabaseSync(path);
    db.exec(
        "PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS migrations(name TEXT PRIMARY KEY)",
    );
    const dir = new URL("../migrations/",
        import.meta.url);
    for (const f of readdirSync(dir).sort()) {
        if (db.prepare("SELECT 1 FROM migrations WHERE name=?").get(f)) continue;
        db.exec("BEGIN");
        db.exec(readFileSync(new URL(f, dir), "utf8"));
        db.prepare("INSERT INTO migrations VALUES(?)").run(f);
        db.exec("COMMIT");
    }
    return db;
}
const key = (p, s) =>
    scryptSync(p, s, 64, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
export const hash = (p) => {
    const s = randomBytes(16);
    return s.toString("hex") + ":" + key(p, s).toString("hex");
};
export const verify = (p, h) => {
    const [s, k] = h.split(":");
    return timingSafeEqual(key(p, Buffer.from(s, "hex")), Buffer.from(k, "hex"));
};