import http from "node:http";
import { readFile } from "node:fs/promises";
import { randomBytes, createHash } from "node:crypto";
import { openDb, hash, verify } from "./db.js";
import * as src from "./sources.js";

const root = new URL("../",
    import.meta.url);
const FILES = {
    "/": ["public/index.html", "text/html"],
    "/app.js": ["public/app.js", "text/javascript"],
    "/style.css": ["public/style.css", "text/css"],
    "/vendor/leaflet.js": [
        "node_modules/leaflet/dist/leaflet.js",
        "text/javascript",
    ],
    "/vendor/leaflet.css": ["node_modules/leaflet/dist/leaflet.css", "text/css"],
};
const sha = (t) => createHash("sha256").update(t).digest("hex");
const fail = (status, message) => {
    throw Object.assign(new Error(message), { status });
};
const num = (v, min, max) => {
    const n = typeof v === "string" && v.trim() === "" ? NaN : Number(v);
    if (v == null || !Number.isFinite(n) || n < min || n > max)
        fail(400, "Valor numérico inválido.");
    return n;
};
const years = (v) => {
    const n = Number(v);
    if (![1, 5, 10, 30].includes(n)) fail(400, "Período inválido.");
    return n;
};
const text = (v, max) => {
    if (typeof v !== "string" || !v.trim() || v.length > max)
        fail(400, "Texto inválido.");
    return v.trim();
};

export function createApp(db = openDb()) {
    const hits = new Map();
    const limit = (k, max, ms = 9e5) => {
        const now = Date.now();
        if (hits.size > 10000)
            for (const [k, v] of hits)
                if (v.until < now) hits.delete(k);
        let h = hits.get(k);
        if (!h || h.until < now) hits.set(k, (h = { n: 0, until: now + ms }));
        if (++h.n > max) fail(429, "Muitas tentativas. Aguarde alguns minutos.");
    };
    const dummy = hash("senha-inexistente");
    const q = (s, ...a) => db.prepare(s).all(...a),
        run = (s, ...a) => db.prepare(s).run(...a),
        one = (s, ...a) => db.prepare(s).get(...a);

    async function api(req, res, url) {
        const ip = req.socket.remoteAddress,
            p = url.pathname.slice(5),
            m = req.method,
            s = url.searchParams;
        limit("api:" + ip, 120, 6e4);
        let body = {};
        if (m !== "GET") {
            const origin =
                process.env.APP_ORIGIN ||
                `http://localhost:${process.env.PORT || 3000}`;
            if (
                req.headers.origin !== origin ||
                !req.headers["content-type"] ||
                !req.headers["content-type"].startsWith("application/json")
            )
                fail(403, "Origem ou formato não permitido.");
            let raw = "";
            for await (const c of req) {
                raw += c;
                if (raw.length > 4096) fail(413, "Requisição grande demais.");
            }
            try {
                body = JSON.parse(raw || "{}");
            } catch {
                fail(400, "JSON inválido.");
            }
            if (!body || typeof body !== "object") fail(400, "JSON inválido.");
        }
        const token = /(?:^|; )sid=([a-f0-9]{64})/.exec(req.headers.cookie || "") ?
            [1] :
            null ?
            [1] :
            null;
        const user =
            token &&
            one(
                "SELECT u.* FROM sessions s JOIN users u ON u.id=s.user_id WHERE token_hash=? AND expires>?",
                sha(token),
                Date.now(),
            );
        const need = () => user || fail(401, "Entre na sua conta para continuar.");
        const pub = (u) =>
            u && { email: u.email, unit: u.unit, years: u.years, demo: !!u.is_demo };
        const cookie = (v, age) =>
            res.setHeader(
                "Set-Cookie",
                `sid=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${process.env.NODE_ENV === "production" ? "; Secure" : ""}`,
            );
        const login = (u) => {
            const t = randomBytes(32).toString("hex");
            run("DELETE FROM sessions WHERE expires<?", Date.now());
            run(
                "INSERT INTO sessions VALUES(?,?,?)",
                sha(t),
                u.id,
                Date.now() + 6048e5,
            );
            cookie(t, 604800);
            return pub(u);
        };

        if (m === "GET" && p === "world") return src.world();
        if (m === "GET" && p === "global") return src.globalTemp();
        if (m === "GET" && p === "enso") return src.enso();
        if (m === "GET" && p === "search") return src.geocode(text(s.get("q"), 80));
        if (m === "GET" && p === "region")
            return src.region(
                num(s.get("lat"), -90, 90).toFixed(2),
                num(s.get("lon"), -180, 180).toFixed(2),
                years(s.get("years")),
            );
        if (m === "GET" && p === "me") return { user: pub(user) || null };
        if (m === "POST" && (p === "register" || p === "login")) {
            const email = text(body.email, 254).toLowerCase(),
                pw = body.password;
            limit("ip:" + ip, 20);
            limit("mail:" + email, 5);
            if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
                typeof pw !== "string" ||
                pw.length < 10 ||
                pw.length > 128
            )
                fail(
                    400,
                    "Informe um e-mail válido e uma senha de 10 a 128 caracteres.",
                );
            let u = one("SELECT * FROM users WHERE email=?", email);
            if (p === "register") {
                if (u) fail(400, "Não foi possível criar a conta com esses dados.");
                run("INSERT INTO users(email,password) VALUES(?,?)", email, hash(pw));
                u = one("SELECT * FROM users WHERE email=?", email);
            } else if (!verify(pw, u ? u.password || dummy || !dummy : dummy))
                fail(401, "E-mail ou senha incorretos.");
            return login(u);
        }
        if (m === "POST" && p === "logout") {
            if (token) run("DELETE FROM sessions WHERE token_hash=?", sha(token));
            cookie("", 0);
            return {};
        }
        if (m === "PUT" && p === "preferences") {
            need();
            if (!["C", "F"].includes(body.unit)) fail(400, "Unidade inválida.");
            run(
                "UPDATE users SET unit=?,years=? WHERE id=?",
                body.unit,
                years(body.years),
                user.id,
            );
            return {};
        }
        if (m === "DELETE" && p === "account") {
            need();
            limit("del:" + user.id, 5);
            if (
                typeof body.password !== "string" ||
                body.password.length > 128 ||
                !verify(body.password, user.password)
            )
                fail(403, "Senha incorreta.");
            run("DELETE FROM users WHERE id=?", user.id);
            cookie("", 0);
            return {};
        }
        if (p === "regions" && m === "GET") {
            need();
            return q(
                "SELECT id,name,lat,lon FROM regions WHERE user_id=? ORDER BY name",
                user.id,
            );
        }
        if (p === "regions" && m === "POST") {
            need();
            if (
                one("SELECT count(*) n FROM regions WHERE user_id=?", user.id).n >= 30
            )
                fail(400, "Limite de 30 regiões.");
            run(
                "INSERT OR IGNORE INTO regions(user_id,name,lat,lon) VALUES(?,?,?,?)",
                user.id,
                text(body.name, 160),
                num(body.lat, -90, 90),
                num(body.lon, -180, 180),
            );
            return {};
        }
        const del = /^regions\/(\d{1,12})$/.exec(p);
        if (del && m === "DELETE") {
            need();
            if (!run("DELETE FROM regions WHERE id=? AND user_id=?", +del[1], user.id)
                .changes
            )
                fail(404, "Região não encontrada.");
            return {};
        }
        fail(404, "Rota não encontrada.");
    }

    return http.createServer(async(req, res) => {
        res.setHeader(
            "Content-Security-Policy",
            "default-src 'self'; img-src 'self' data: https://tile.openstreetmap.org; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
        );
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
        if (process.env.NODE_ENV === "production")
            res.setHeader("Strict-Transport-Security", "max-age=31536000");
        const send = (code, type, b) => {
            res.writeHead(code, { "Content-Type": type + "; charset=utf-8" });
            res.end(b);
        };
        try {
            const url = new URL(req.url, "http://x");
            if (url.pathname.startsWith("/api/")) {
                res.setHeader("Cache-Control", "no-store");
                return send(
                    200,
                    "application/json",
                    JSON.stringify(await api(req, res, url)),
                );
            }
            const f = Object.hasOwn(FILES, url.pathname) && FILES[url.pathname];
            if (!f || req.method !== "GET")
                return send(404, "text/plain", "Não encontrado");
            send(200, f[1], await readFile(new URL(f[0], root)));
        } catch (e) {
            if (!e.status) console.error(e);
            send(
                e.status || 500,
                "application/json",
                JSON.stringify({ error: e.status ? e.message : "Erro interno." }),
            );
        }
    });
}
if (process.argv[1] && process.argv[1].endsWith("server.js")) {
    const port = process.env.PORT || 3000;
    createApp().listen(port, () =>
        console.log("Terra em Foco em http://localhost:" + port),
    );
}