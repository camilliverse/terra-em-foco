const cache = new Map();
async function cached(url, hours, parse) {
    const c = cache.get(url);
    if (c && Date.now() - c.t < hours * 36e5) return c;
    try {
        const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
        if (!r.ok) throw new Error("HTTP " + r.status);
        const v = { t: Date.now(), data: parse(await r.text()), stale: false };
        if (cache.size > 500) cache.delete(cache.keys().next().value);
        cache.set(url, v);
        return v;
    } catch (e) {
        if (c) return {...c, stale: true };
        console.error("fonte indisponível:", new URL(url).host, e.message);
        throw Object.assign(
            new Error(
                "Fonte de dados indisponível no momento. Tente novamente mais tarde.",
            ), { status: 502 },
        );
    }
}
const demo = () => process.env.DEMO_MODE === "1";
const day = (d) => d.toISOString().slice(0, 10);
const meta = (c, o) => ({
    ...o,
    fetched: new Date(c.t).toISOString(),
    stale: c.stale,
    ...(demo() && {
        kind: "demo",
        source: "Dados sintéticos de demonstração (não representam medições)",
        url: null,
    }),
});
const fake = (n, f) => ({
    t: Date.now(),
    stale: false,
    data: Array.from({ length: n }, (_, i) => f(i)),
});
const OM = { source: "Open-Meteo (CC BY 4.0)", url: "https://open-meteo.com/" };

export function parseRoni(txt) {
    const months = [
        "DJF",
        "JFM",
        "FMA",
        "MAM",
        "AMJ",
        "MJJ",
        "JJA",
        "JAS",
        "ASO",
        "SON",
        "OND",
        "NDJ",
    ];
    const out = txt
        .split("\n")
        .map((l) => l.trim().split(/\s+/))
        .filter((p) => months.includes(p[0]) && Number.isFinite(+p.at(-1)))
        .map((p) => ({
            x: `${p[1]}-${String(months.indexOf(p[0]) + 1).padStart(2, "0")}`,
            y: +p.at(-1),
        }));
    if (!out.length) throw new Error("formato RONI inesperado");
    return out;
}
export function parseGistemp(csv) {
    const out = csv
        .split("\n")
        .map((l) => l.split(","))
        .filter((p) =>
            /^\d{4}$/.test(p[0]) && p[13] ?
            p[13].trim() && Number.isFinite(+p[13]) :
            false,
        )
        .map((p) => ({ x: p[0], y: +p[13] }));
    if (!out.length) throw new Error("formato GISTEMP inesperado");
    return out;
}
export async function enso() {
    const c = demo() ?
        fake(120, (i) => ({
            x: `${2016 + ((i / 12) | 0)}-${String((i % 12) + 1).padStart(2, "0")}`,
            y: +(1.4 * Math.sin(i / 7)).toFixed(2),
        })) :
        await cached(
            "https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt",
            12,
            parseRoni,
        );
    return meta(c, {
        kind: "observed",
        unit: "°C",
        source: "NOAA Climate Prediction Center, índice RONI",
        url: "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/",
        points: c.data.slice(-120),
    });
}
export async function globalTemp() {
    const c = demo() ?
        fake(75, (i) => ({
            x: String(1950 + i),
            y: +(i * 0.016 + 0.1 * Math.sin(i)).toFixed(2),
        })) :
        await cached(
            "https://data.giss.nasa.gov/gistemp/tabledata_v4/GLB.Ts+dSST.csv",
            24,
            parseGistemp,
        );
    return meta(c, {
        kind: "observed",
        unit: "°C de anomalia (base 1951–1980)",
        source: "NASA GISS, GISTEMP v4",
        url: "https://data.giss.nasa.gov/gistemp/",
        points: c.data,
    });
}
const CITIES = [
    ["Manaus", -3.1, -60.02],
    ["São Paulo", -23.55, -46.63],
    ["Nova York", 40.71, -74.01],
    ["Cidade do México", 19.43, -99.13],
    ["Lima", -12.05, -77.04],
    ["Londres", 51.51, -0.13],
    ["Cairo", 30.04, 31.24],
    ["Lagos", 6.52, 3.38],
    ["Cidade do Cabo", -33.92, 18.42],
    ["Moscou", 55.76, 37.62],
    ["Déli", 28.61, 77.21],
    ["Pequim", 39.9, 116.4],
    ["Tóquio", 35.68, 139.69],
    ["Jacarta", -6.21, 106.85],
    ["Sydney", -33.87, 151.21],
];
export async function world() {
    const c = demo() ?
        fake(CITIES.length, (i) => ({
            temp: 8 + ((i * 7) % 23),
            time: "demonstração",
        })) :
        await cached(
            `https://api.open-meteo.com/v1/forecast?latitude=${CITIES.map((c) => c[1])}&longitude=${CITIES.map((c) => c[2])}&current=temperature_2m`,
            1,
            (t) =>
            JSON.parse(t).map((r) => ({
                temp: r.current.temperature_2m,
                time: r.current.time + " UTC",
            })),
        );
    return meta(c, {
        ...OM,
        kind: "model",
        unit: "°C",
        cities: CITIES.map(([name, lat, lon], i) => ({
            name,
            lat,
            lon,
            ...c.data[i],
        })),
    });
}
export async function geocode(q) {
    if (demo())
        return [{ name: q + " (demonstração)", lat: -22.82, lon: -47.27 }];
    const c = await cached(
        "https://geocoding-api.open-meteo.com/v1/search?count=6&language=pt&name=" +
        encodeURIComponent(q),
        24,
        (t) => JSON.parse(t).results || [],
    );
    return c.data.map((r) => ({
        name: [r.name, r.admin1, r.country].filter(Boolean).join(", "),
        lat: r.latitude,
        lon: r.longitude,
    }));
}
// Agrega dias em meses (ou anos), descartando períodos com menos de 95% dos dias
export function aggregate(d, len) {
    const g = {};
    d.time.forEach((t, i) => {
        const b = g[t.slice(0, len)] || (g[t.slice(0, len)] = { t: [], p: [] });
        if (d.temperature_2m_mean[i] != null) b.t.push(d.temperature_2m_mean[i]);
        if (d.precipitation_sum[i] != null) b.p.push(d.precipitation_sum[i]);
    });
    const need = (x) =>
        len === 4 ?
        347 :
        Math.floor(new Date(+x.slice(0, 4), +x.slice(5), 0).getDate() * 0.95);
    const sum = (a) => a.reduce((s, v) => s + v, 0);
    return Object.entries(g)
        .filter(([x, b]) => b.t.length >= need(x) && b.p.length >= need(x))
        .map(([x, b]) => ({
            x,
            temp: +(sum(b.t) / b.t.length).toFixed(1),
            rain: +sum(b.p).toFixed(1),
        }));
}
const synth = (n, start, step) => {
    const d = { time: [], temperature_2m_mean: [], precipitation_sum: [] };
    for (let i = 0; i < n; i++) {
        const x = new Date(start + i * step);
        d.time.push(day(x));
        d.temperature_2m_mean.push(+(22 + 4 * Math.cos(i / 58)).toFixed(1));
        d.precipitation_sum.push(+Math.max(0, 4 + 4 * Math.cos(i / 58) + 2 * Math.sin(i)).toFixed(1), );
    }
    return d;
};
export async function region(lat, lon, years) {
    const now = new Date(),
        end = new Date(now - 6 * 864e5),
        y = now.getUTCFullYear();
    const start =
        years >= 10 ?
        `${y - years}-01-01` :
        `${y - years}-${day(now).slice(5, 7)}-01`;
    const stop = years >= 10 ? `${y - 1}-12-31` : day(end);
    const base = `latitude=${lat}&longitude=${lon}&daily=temperature_2m_mean,precipitation_sum&timezone=auto`;
    const parse = (t) => JSON.parse(t).daily;
    const s = Date.parse(start);
    const [h, f] = await Promise.all(
        demo() ?
        [{
                t: Date.now(),
                data: synth((Date.parse(stop) - s) / 864e5 + 1, s, 864e5),
                stale: false,
            },
            { t: Date.now(), data: synth(7, +now, 864e5), stale: false },
        ] :
        [
            cached(
                `https://archive-api.open-meteo.com/v1/archive?${base}&start_date=${start}&end_date=${stop}`,
                24,
                parse,
            ),
            cached(
                `https://api.open-meteo.com/v1/forecast?${base}&forecast_days=7`,
                1,
                parse,
            ),
        ],
    );
    return {
        history: meta(h, {
            ...OM,
            source: "Open-Meteo, reanálise ERA5 (CC BY 4.0)",
            kind: "observed",
            period: `${start} a ${stop}`,
            step: years >= 10 ? "anual" : "mensal",
            points: aggregate(h.data, years >= 10 ? 4 : 7),
        }),
        forecast: meta(f, {
            ...OM,
            kind: "forecast",
            points: f.data.time.map((x, i) => ({
                x,
                temp: f.data.temperature_2m_mean[i],
                rain: f.data.precipitation_sum[i],
            })),
        }),
    };
}