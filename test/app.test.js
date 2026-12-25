import test from "node:test";
import assert from "node:assert/strict";
import { openDb } from "../src/db.js";
import { createApp } from "../src/server.js";
import { parseRoni, parseGistemp, aggregate } from "../src/sources.js";
process.env.DEMO_MODE = "1";

test("parsers (amostras de formato)", () => {
    assert.deepEqual(parseRoni("SEAS YR ANOM\nDJF 2026 -0.90"), [
        { x: "2026-01", y: -0.9 },
    ]);
    assert.deepEqual(
        parseGistemp(
            "t\nYear,Jan\n2024,1,1,1,1,1,1,1,1,1,1,1,1,1.28\n2026,1,1,1,1,1,1,1,1,1,1,1,1,***",
        ), [{ x: "2024", y: 1.28 }],
    );
    assert.equal(
        aggregate({
                time: ["2026-01-01"],
                temperature_2m_mean: [20],
                precipitation_sum: [1],
            },
            7,
        ).length,
        0,
    );
});
test("API: autenticação, autorização, origem e limite", async(t) => {
    const db = openDb(":memory:"),
        app = createApp(db);
    await new Promise((r) => app.listen(0, r));
    t.after(() => app.close());
    const base = "http://127.0.0.1:" + app.address().port;
    const call = (
            path,
            method = "GET",
            body,
            cookie = "",
            origin = "http://localhost:3000",
        ) =>
        fetch(base + path, {
            method,
            body: body && JSON.stringify(body),
            headers: { origin, cookie, "content-type": "application/json" },
        });
    for (const p of[
            "/",
            "/app.js",
            "/style.css",
            "/vendor/leaflet.js",
            "/api/world",
            "/api/global",
            "/api/enso",
            "/api/region?lat=0&lon=0&years=5",
        ])
        assert.equal((await call(p)).status, 200, p);
    assert.equal((await call("/api/region?lat=999&lon=0&years=5")).status, 400);
    assert.equal((await call("/../package.json")).status, 404);
    assert.equal((await call("/api/regions")).status, 401);
    const reg = async(email) =>
        (
            await call("/api/register", "POST", {
                email,
                password: "senha-muito-longa",
            })
        ).headers
        .get("set-cookie")
        .split(";")[0];
    const a = await reg("a@ex.com"),
        b = await reg("b@ex.com");
    assert.ok(!db.prepare("SELECT password FROM users").get().password.includes("senha"), );
    assert.equal(
        (
            await call(
                "/api/regions",
                "POST", { name: "x'); DROP TABLE users;--", lat: 1, lon: 1 },
                a,
            )
        ).status,
        200,
    );
    const [r] = await (await call("/api/regions", "GET", null, a)).json();
    assert.equal(
        (await call("/api/regions/" + r.id, "DELETE", {}, b)).status,
        404,
    );
    assert.equal(
        (await call("/api/logout", "POST", {}, a, "https://mal.example")).status,
        403,
    );
    assert.equal(
        (await call("/api/regions/" + r.id, "DELETE", {}, a)).status,
        200,
    );
    assert.equal((await call("/api/logout", "POST", {}, a)).status, 200);
    assert.equal((await call("/api/regions", "GET", null, a)).status, 401);
    let s;
    for (let i = 0; i < 6; i++)
        s = (
            await call("/api/login", "POST", {
                email: "b@ex.com",
                password: "senha-errada-000",
            })
        ).status;
    assert.equal(s, 429);
});