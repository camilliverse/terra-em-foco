const main = document.getElementById("main");
let user = null,
    place = null,
    token = 0;
// Todo conteúdo dinâmico entra como texto (createTextNode), nunca como HTML
function el(tag, attrs = {}, ...kids) {
    const svg = [
        "svg",
        "path",
        "rect",
        "line",
        "text",
        "title",
        "circle",
    ].includes(tag);
    const n = svg ?
        document.createElementNS("http://www.w3.org/2000/svg", tag) :
        document.createElement(tag);
    for (const [k, v] of Object.entries(attrs))
        k.startsWith("on") ?
        n.addEventListener(k.slice(2), v) :
        v != null && v !== false && n.setAttribute(k, v);
    n.append(...kids.flat().filter((k) => k != null && k !== false));
    return n;
}
async function api(path, method = "GET", body) {
    const r = await fetch("/api/" + path, {
        method,
        headers: method === "GET" ? {} : { "Content-Type": "application/json" },
        body: method === "GET" ? undefined : JSON.stringify(body || {}),
    });
    const d = await r.json();
    if (!r.ok) throw new Error(d.error);
    return d;
}
const unit = () => (user ? user.unit || "C" : "C");
const conv = (v, delta) =>
    unit() === "F" ? +(v * 1.8 + (delta ? 0 : 32)).toFixed(2) : v;
const fmt = (v) => v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
const KIND = {
    observed: "Observado",
    forecast: "Previsão",
    model: "Estimativa atual de modelo",
    demo: "Demonstração",
};

function chart(series, bars) {
    const W = 640,
        H = 250,
        L = 44,
        B = 24,
        all = series.flatMap((s) => s.points);
    if (!all.length) return el("p", {}, "Sem períodos completos para exibir.");
    const xs = [...new Set(all.map((p) => p.x))].sort();
    let lo = Math.min(...all.map((p) => p.y), bars ? 0 : Infinity),
        hi = Math.max(...all.map((p) => p.y));
    const pad = (hi - lo) * 0.08 || 1;
    hi += pad;
    if (!bars) lo -= pad;
    const slot = (W - L - 8) / xs.length,
        X = (x) => L + slot * (xs.indexOf(x) + 0.5),
        Y = (y) => 8 + ((hi - y) / (hi - lo)) * (H - B - 8);
    const svg = el("svg", {
        class: "chart",
        viewBox: `0 0 ${W} ${H}`,
        role: "img",
        "aria-label": series.map((s) => s.name).join(" e "),
    });
    for (let i = 0; i < 5; i++) {
        const v = lo + ((hi - lo) * i) / 4;
        svg.append(
            el("line", { x1: L, x2: W, y1: Y(v), y2: Y(v), stroke: "#d5dedc" }),
            el(
                "text", { x: L - 6, y: Y(v) + 4, "text-anchor": "end" },
                fmt(+v.toFixed(1)),
            ),
        );
    }
    if (lo < 0 && hi > 0)
        svg.append(
            el("line", { x1: L, x2: W, y1: Y(0), y2: Y(0), stroke: "#0f272c" }),
        );
    series.forEach((s, i) => {
        const color = s.color || ["#0b5d78", "#b23a1c"][i % 2];
        if (bars)
            s.points.forEach((p) =>
                svg.append(
                    el("rect", {
                        x: X(p.x) - slot * 0.4 + (i * slot * 0.8) / series.length,
                        width: (slot * 0.8) / series.length,
                        y: Y(p.y),
                        height: Math.max(0, Y(lo) - Y(p.y)),
                        fill: color,
                    }),
                ),
            );
        else
            svg.append(
                el("path", {
                    d: s.points
                        .map((p, j) => (j ? "L" : "M") + X(p.x) + " " + Y(p.y))
                        .join(""),
                    fill: "none",
                    stroke: color,
                    "stroke-width": 2,
                    "stroke-dasharray": s.dash || i ? "6 4" : null,
                }),
            );
        s.points.forEach((p) =>
            svg.append(
                el(
                    "circle", { cx: X(p.x), cy: Y(p.y), r: 5, fill: "transparent" },
                    el("title", {}, `${s.name}, ${p.x}: ${fmt(p.y)}`),
                ),
            ),
        );
    });
    for (const i of new Set([0, xs.length >> 1, xs.length - 1]))
        svg.append(
            el(
                "text", {
                    x: X(xs[i]),
                    y: H - 6,
                    "text-anchor": i ? (i === xs.length - 1 ? "end" : "middle") : "start",
                },
                xs[i],
            ),
        );
    return svg;
}

function info(d, u, period, why) {
    const row = (a, b) => [el("dt", {}, a), el("dd", {}, b)];
    return [
        el("p", {}, why),
        el(
            "dl", { class: "meta" },
            row("Unidade", u),
            row("Período", period),
            row(
                "Fonte",
                d.url ?
                el(
                    "a", { href: d.url, target: "_blank", rel: "noopener noreferrer" },
                    d.source,
                ) :
                d.source,
            ),
            row(
                "Atualização",
                `Consultado em ${new Date(d.fetched).toLocaleString("pt-BR")}${d.stale ? " (cópia antiga: a fonte não respondeu)" : ""}`,
            ),
        ),
    ];
}

function figure(title, d, { u, why, series, bars, period }) {
    const p = series.flatMap((s) => s.points),
        xs = [...new Set(p.map((p) => p.x))].sort();
    return el(
        "section", {},
        el("h2", {}, title),
        el("span", { class: "badge " + d.kind }, KIND[d.kind]),
        series.length > 1 &&
        el(
            "p", {},
            series
            .map((s, i) => `${s.name}: linha ou barra ${i ? "vermelha" : "azul"}`)
            .join("; "),
        ),
        chart(series, bars),
        info(
            d,
            u,
            period || (xs.length ? `${xs[0]} a ${xs.at(-1)}` : "sem dados"),
            why,
        ),
        el(
            "details", {},
            el("summary", {}, "Ver dados em tabela"),
            el(
                "div", { class: "scroll" },
                el(
                    "table", {},
                    el(
                        "tr", {},
                        el("th", {}, "Data"),
                        series.map((s) => el("th", {}, s.name)),
                    ),
                    xs.map((x) =>
                        el(
                            "tr", {},
                            el("td", {}, x),
                            series.map((s) => {
                                const q = s.points.find((p) => p.x === x);
                                return el("td", {}, q ? fmt(q.y) : "sem dado");
                            }),
                        ),
                    ),
                ),
            ),
        ),
    );
}
async function load(box, fn) {
    box.replaceChildren(el("p", { role: "status" }, "Carregando dados…"));
    try {
        box.replaceChildren(...[await fn()].flat());
    } catch (e) {
        box.replaceChildren(
            el("p", { class: "error", role: "alert" }, e.message),
            el("button", { onclick: () => load(box, fn) }, "Tentar novamente"),
        );
    }
}
const pts = (d, k) =>
    d.points.map((p) => ({ x: p.x, y: k === "temp" ? conv(p.temp) : p.rain }));
const T = {
    temp: [
        "Temperatura média",
        () => "°" + unit(),
        "Média do ar a 2 m do solo. Variações de um mês isolado não definem tendência climática.",
    ],
    rain: [
        "Precipitação acumulada",
        () => "mm",
        "Soma de chuva e neve (em água equivalente) no período. 1 mm equivale a 1 litro por metro quadrado.",
    ],
};
const ensoFig = (d) =>
    figure("El Niño e La Niña (RONI)", d, {
        u: "°C (anomalia relativa)",
        series: [{ name: "RONI", points: d.points }],
        why: "Acima de +0,5 °C indica condições de El Niño; abaixo de −0,5 °C, de La Niña. Um episódio oficial exige persistência. Cada ponto é uma média de três meses, datada no mês central.",
    });

function search(onpick, label = "Cidade ou região") {
    const out = el("ul", { class: "list" }),
        input = el("input", { required: "", maxlength: 80, autocomplete: "off" });
    return el(
        "div", {},
        el(
            "form", {
                onsubmit: (e) => {
                    e.preventDefault();
                    load(out, async() => {
                        const r = await api("search?q=" + encodeURIComponent(input.value));
                        return r.length ?
                            r.map((p) =>
                                el(
                                    "li", {},
                                    p.name,
                                    el(
                                        "button", {
                                            onclick: () => {
                                                out.replaceChildren();
                                                input.value = p.name;
                                                onpick(p);
                                            },
                                        },
                                        "Selecionar",
                                    ),
                                ),
                            ) :
                            el("li", {}, "Nenhum lugar encontrado. Tente outro nome.");
                    });
                },
            },
            el("label", {}, label, input),
            el("button", {}, "Buscar"),
        ),
        out,
    );
}
const periodSelect = (onchange) => {
    const s = el(
        "select", { onchange: () => (onchange ? onchange() : null) }, [1, 5, 10, 30].map((n) =>
            el("option", { value: n }, n === 1 ? "1 ano" : n + " anos"),
        ),
    );
    s.value = user ? years || 5 : 5;
    return el("label", {}, "Histórico", s);
};

const pages = {
    global() {
        const temp = el("div"),
            ens = el("div"),
            mapBox = el("div", { id: "map" }),
            note = el("div");
        const stripes = el("div");
        main.append(
            el("h1", {}, "O planeta, medido ano a ano"),
            el(
                "p", { class: "lead" },
                "Acompanhe temperatura global, o ciclo do Pacífico e as condições em grandes cidades, sempre com a origem de cada número.",
            ),
            stripes,
            el(
                "section", {},
                el("h2", {}, "Temperatura agora em 15 cidades"),
                mapBox,
                note,
            ),
            el("div", { class: "cols" }, temp, ens),
        );
        const map = L.map(mapBox, { scrollWheelZoom: false }).setView([15, 0], 1);
        L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
            attribution: "© colaboradores do OpenStreetMap",
            maxZoom: 12,
        }).addTo(map);
        load(note, async() => {
            const d = await api("world");
            for (const c of d.cities) {
                const t = conv(c.temp);
                L.circleMarker([c.lat, c.lon], {
                        radius: 9,
                        color: "#0f272c",
                        weight: 1,
                        fillColor: c.temp >= 22 ? "#b23a1c" : c.temp >= 10 ? "#d9a32b" : "#2667a8",
                        fillOpacity: 0.9,
                    })
                    .addTo(map)
                    .bindPopup(
                        el(
                            "div", {},
                            el("strong", {}, c.name),
                            el("br"),
                            `${fmt(t)} °${unit()}, ${c.time}`,
                        ),
                    );
            }
            return [
                el("span", { class: "badge " + d.kind }, KIND[d.kind]),
                ...info(
                    d,
                    "°" + unit(),
                    "Instante da consulta (horário em cada ponto)",
                    "Toque num ponto para ver o valor. Azul: abaixo de 10 °C; amarelo: 10 a 22 °C; vermelho: 22 °C ou mais. São estimativas de modelo, não leituras de uma estação.",
                ),
                el(
                    "ul", { class: "list" },
                    d.cities.map((c) =>
                        el(
                            "li", {},
                            c.name,
                            el("span", {}, `${fmt(conv(c.temp))} °${unit()}`),
                        ),
                    ),
                ),
            ];
        });
        load(temp, async() => {
            const d = await api("global"),
                p = d.points.map((p) => ({ x: p.x, y: conv(p.y, true) }));
            const max = Math.max(...d.points.map((p) => Math.abs(p.y)));
            stripes.className = "stripes";
            stripes.replaceChildren(
                el(
                    "svg", {
                        viewBox: `0 0 ${p.length} 1`,
                        preserveAspectRatio: "none",
                        role: "img",
                        "aria-label": "Faixas de anomalia anual, de azul (mais frio) a vermelho (mais quente)",
                    },
                    d.points.map((p, i) =>
                        el(
                            "rect", {
                                x: i,
                                width: 1.05,
                                height: 1,
                                fill: `hsl(${p.y > 0 ? 10 : 207} 70% ${92 - (60 * Math.abs(p.y)) / max}%)`,
                            },
                            el("title", {}, `${p.x}: ${p.y} °C`),
                        ),
                    ),
                ),
            );
            return figure("Anomalia da temperatura global", d, {
                u: "°" + unit() + " de diferença (base 1951–1980)",
                series: [{ name: "Anomalia anual", points: p }],
                why: "Quanto cada ano ficou acima ou abaixo da média de 1951–1980. As faixas coloridas no topo usam estes mesmos valores.",
            });
        });
        load(ens, async() => ensoFig(await api("enso")));
    },
    regiao() {
        const out = el("div"),
            period = periodSelect(() => show());
        async function show() {
            if (!place)
                return out.replaceChildren(
                    el("p", {}, "Busque um lugar para ver histórico e previsão."),
                );
            const p = place,
                msg = el("span", { role: "status" });
            await load(out, async() => {
                const d = await api(
                        `region?lat=${p.lat}&lon=${p.lon}&years=${period.querySelector("select").value}`,
                    ),
                    h = d.history,
                    f = d.forecast;
                const fig = (src, k, title, when) =>
                    figure(title, src, {
                        u: T[k][1](),
                        why: T[k][2],
                        bars: k === "rain",
                        period: when,
                        series: [{
                            name: T[k][0],
                            points: pts(src, k),
                            dash: src.kind === "forecast",
                        }, ],
                    });
                return [
                    el("h2", {}, p.name),
                    user ?
                    el(
                        "button", {
                            onclick: async() => {
                                try {
                                    await api("regions", "POST", p);
                                    msg.textContent = " Região salva.";
                                } catch (e) {
                                    msg.textContent = " " + e.message;
                                }
                            },
                        },
                        "Salvar região",
                    ) :
                    el("a", { href: "#conta" }, "Entre para salvar esta região"),
                    msg,
                    el(
                        "div", { class: "cols" },
                        fig(h, "temp", `Temperatura, ${h.step}`),
                        fig(h, "rain", `Chuva, ${h.step}`),
                        fig(f, "temp", "Temperatura nos próximos 7 dias"),
                        fig(f, "rain", "Chuva nos próximos 7 dias"),
                    ),
                ];
            });
        }
        main.append(
            el("h1", {}, "Explore uma região"),
            search((p) => {
                place = p;
                show();
            }),
            el("form", {}, period),
            out,
        );
        show();
    },
    comparar() {
        const sel = [place, null],
            out = el("div"),
            period = periodSelect();
        const ind = el(
            "select", {},
            el("option", { value: "temp" }, "Temperatura"),
            el("option", { value: "rain" }, "Precipitação"),
            el("option", { value: "enso" }, "Um lugar e El Niño/La Niña"),
        );
        const names = el("p", { role: "status" });
        const label = () =>
            (names.textContent = `Lugar A: ${sel[0]?.name || "não escolhido"}. Lugar B: ${sel[1]?.name || "não escolhido"}.`);
        async function go() {
            const k = ind.value,
                y = period.querySelector("select").value;
            if (!sel[0] || (k !== "enso" && !sel[1]))
                return out.replaceChildren(
                    el("p", { class: "error" }, "Escolha os lugares antes de comparar."),
                );
            await load(out, async() => {
                const get = (p) => api(`region?lat=${p.lat}&lon=${p.lon}&years=${y}`);
                if (k === "enso") {
                    const [r, e] = await Promise.all([get(sel[0]), api("enso")]);
                    const h = r.history,
                        first = h.points[0] ? x.slice(0, 4) || "" : "";
                    return [
                        el(
                            "p", {},
                            "Os gráficos aparecem lado a lado porque têm unidades diferentes. Coincidência no tempo não demonstra que o El Niño causou a variação local.",
                        ),
                        el(
                            "div", { class: "cols" }, ["temp", "rain"].map((m) =>
                                figure(`${T[m][0]} em ${sel[0].name}`, h, {
                                    u: T[m][1](),
                                    why: T[m][2],
                                    bars: m === "rain",
                                    series: [{ name: T[m][0], points: pts(h, m) }],
                                }),
                            ),
                            ensoFig({...e, points: e.points.filter((p) => p.x >= first) }),
                        ),
                    ];
                }
                const [a, b] = await Promise.all(sel.map(get));
                return figure(
                    T[k][0], {...a.history, stale: a.history.stale || b.history.stale }, {
                        u: T[k][1](),
                        why: T[k][2],
                        bars: k === "rain",
                        series: [a, b].map((r, i) => ({
                            name: sel[i].name,
                            points: pts(r.history, k),
                        })),
                    },
                );
            });
        }
        main.append(
            el("h1", {}, "Compare lugares e indicadores"),
            el(
                "div", { class: "cols" },
                search((p) => {
                    sel[0] = p;
                    label();
                }, "Lugar A"),
                search((p) => {
                    sel[1] = p;
                    label();
                }, "Lugar B"),
            ),
            names,
            el(
                "form", {
                    onsubmit: (e) => {
                        e.preventDefault();
                        go();
                    },
                },
                el("label", {}, "Indicador", ind),
                period,
                el("button", {}, "Comparar"),
            ),
            out,
        );
        label();
    },
    indicadores() {
        const item = (t, ...p) =>
            el(
                "section", {},
                el("h2", {}, t),
                p.map((x) => el("p", { class: "lead" }, x)),
            );
        main.append(
            el("h1", {}, "Como ler os indicadores"),
            item(
                "Temperatura",
                T.temp[2],
                "Anomalia é a diferença em relação à média de um período de referência. Ela permite comparar lugares com climas muito diferentes.",
            ),
            item(
                "Precipitação",
                T.rain[2],
                "A chuva varia muito em poucos quilômetros; a grade do modelo suaviza extremos locais.",
            ),
            item(
                "El Niño e La Niña",
                "São as fases quente e fria de uma oscilação do Pacífico equatorial que altera padrões de chuva e temperatura no mundo.",
                "Desde fevereiro de 2026 a NOAA usa o índice relativo (RONI), que desconta o aquecimento médio dos trópicos. Os valores diferem do antigo ONI.",
                el(
                    "a", {
                        href: "https://www.cpc.ncep.noaa.gov/products/analysis_monitoring/enso/roni/outlook/",
                        target: "_blank",
                        rel: "noopener noreferrer",
                    },
                    "Previsão oficial do RONI no site da NOAA",
                ),
            ),
            item(
                "Observado, previsão e demonstração",
                "Observado descreve o passado. Nas regiões, vem da reanálise ERA5, que combina medições e modelo, e não de uma única estação.",
                "Previsão é uma estimativa do futuro, desenhada com linha tracejada. Demonstração são números sintéticos para testar o site.",
            ),
        );
    },
    async conta() {
        const msg = el("p", { class: "error", role: "alert" }),
            box = el("div");
        main.append(box);
        const act = (fn) => async(e) => {
            e.preventDefault();
            msg.textContent = "";
            try {
                await fn();
            } catch (x) {
                msg.textContent = x.message;
            }
        };
        const field = (t, a) => {
            const i = el("input", { required: "", ...a });
            return [el("label", {}, t, i), i];
        };
        if (!user) {
            const [le, email] = field("E-mail", {
                type: "email",
                autocomplete: "email",
                maxlength: 254,
            }), [lp, pw] = field("Senha (mínimo 10 caracteres)", {
                type: "password",
                minlength: 10,
                maxlength: 128,
                autocomplete: "current-password",
            });
            let mode = "login";
            box.append(
                el("h1", {}, "Sua conta"),
                el(
                    "p", { class: "lead" },
                    "Opcional: serve para salvar regiões e preferências. Guardamos só o e-mail e a senha protegida por hash.",
                ),
                el(
                    "form", {
                        onsubmit: act(async() => {
                            user = await api(mode, "POST", {
                                email: email.value,
                                password: pw.value,
                            });
                            render();
                        }),
                    },
                    le,
                    lp,
                    el("button", { onclick: () => (mode = "login") }, "Entrar"),
                    el(
                        "button", { class: "plain", onclick: () => (mode = "register") },
                        "Criar conta",
                    ),
                ),
                msg,
            );
            return;
        }
        const u = el(
            "select", {},
            el("option", { value: "C" }, "Celsius"),
            el("option", { value: "F" }, "Fahrenheit"),
        );
        u.value = user.unit;
        const per = periodSelect(),
            list = el("ul", { class: "list" }),
            [dl, dp] = field("Senha atual", {
                type: "password",
                autocomplete: "current-password",
            });
        box.append(
            el("h1", {}, "Sua conta"),
            el(
                "p", {},
                user.email,
                user.demo && el("span", { class: "badge demo" }, "Conta demonstrativa"),
            ),
            msg,
            el("section", {}, el("h2", {}, "Regiões salvas"), list),
            el(
                "section", {},
                el("h2", {}, "Preferências"),
                el(
                    "form", {
                        onsubmit: act(async() => {
                            const years = +per.querySelector("select").value;
                            await api("preferences", "PUT", { unit: u.value, years });
                            Object.assign(user, { unit: u.value, years });
                            msg.textContent = "Preferências salvas.";
                        }),
                    },
                    el("label", {}, "Temperatura", u),
                    per,
                    el("button", {}, "Salvar preferências"),
                ),
            ),
            el(
                "section", {},
                el(
                    "button", {
                        onclick: act(async() => {
                            await api("logout", "POST");
                            user = null;
                            render();
                        }),
                    },
                    "Sair",
                ),
                el("h2", {}, "Excluir conta"),
                el(
                    "p", {},
                    "Apaga o e-mail, as sessões e as regiões salvas. Não há como desfazer.",
                ),
                el(
                    "form", {
                        onsubmit: act(async() => {
                            await api("account", "DELETE", { password: dp.value });
                            user = null;
                            render();
                        }),
                    },
                    dl,
                    el("button", {}, "Excluir definitivamente"),
                ),
            ),
        );
        const regions = () =>
            load(list, async() => {
                const r = await api("regions");
                return r.length ?
                    r.map((p) =>
                        el(
                            "li", {},
                            p.name,
                            el(
                                "span", {},
                                el(
                                    "button", {
                                        onclick: () => {
                                            place = p;
                                            location.hash = "regiao";
                                        },
                                    },
                                    "Abrir",
                                ),
                                " ",
                                el(
                                    "button", {
                                        class: "plain",
                                        onclick: act(async() => {
                                            await api("regions/" + p.id, "DELETE");
                                            regions();
                                        }),
                                    },
                                    "Remover",
                                ),
                            ),
                        ),
                    ) :
                    el(
                        "li", {},
                        el(
                            "a", { href: "#regiao" },
                            "Busque uma região para salvar a primeira",
                        ),
                    );
            });
        regions();
    },
};

function render() {
    const h = location.hash.slice(1);
    if (h === "main") return;
    const page = Object.hasOwn(pages, h) ? h : "global";
    main.replaceChildren();
    document
        .querySelectorAll("nav a")
        .forEach((a) =>
            a.hash === "#" + page ?
            a.setAttribute("aria-current", "page") :
            a.removeAttribute("aria-current"),
        );
    pages[page]();
}
addEventListener("hashchange", render);
try {
    user = (await api("me")).user;
} catch {}
render();