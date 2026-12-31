// Draws the profile README images in assets/readme from public GitHub and weather data.
// Run: node scripts/pixel-room.mjs   (GITHUB_TOKEN is optional, it only raises the rate limit)
import { mkdir, writeFile } from "node:fs/promises";

const USER = "ansh23092002";
const NAME = "ANSH SHARMA";
const WEATHER_AT = { city: "Raipur", latitude: 21.25, longitude: 81.63 }; // Change this to your city.
const OUT = new URL("../assets/readme/", import.meta.url);

const MONO = "ui-monospace,SFMono-Regular,Menlo,Consolas,'Liberation Mono',monospace";
const GOLD = "#e6cf85";
const LANG_COLORS = {
  TypeScript: "#3178c6", JavaScript: "#f1e05a", Vue: "#41b883", CSS: "#8a5cc2", HTML: "#e34c26",
  SCSS: "#c6538c", Python: "#3572a5", Java: "#b07219", PHP: "#6d78b5", Shell: "#89e051", "C++": "#f34b7d", C: "#8b8b8b",
};

/* ---------- data ---------- */

async function get(url, type = "json") {
  const headers = { "User-Agent": "readme-pixel-room" };
  if (url.startsWith("https://api.github.com/") && process.env.GITHUB_TOKEN)
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`${res.status} from ${url}`);
  return res[type]();
}

async function getCommits() {
  const data = await get(`https://api.github.com/search/commits?q=author:${USER}&sort=author-date&per_page=40`);
  const lines = data.items.map((c) => c.commit.message.split("\n")[0].trim()).filter((m) => m && !/^merge /i.test(m));
  return [...new Set(lines)].slice(0, 8);
}

async function getLanguages() {
  const repos = await get(`https://api.github.com/users/${USER}/repos?per_page=100`);
  const totals = {};
  for (const langs of await Promise.all(repos.filter((r) => !r.fork).map((r) => get(r.languages_url))))
    for (const [lang, bytes] of Object.entries(langs)) totals[lang] = (totals[lang] ?? 0) + bytes;
  return Object.entries(totals).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([lang]) => lang);
}

async function getActivity() {
  const html = await get(`https://github.com/users/${USER}/contributions`, "text");
  const days = [...html.matchAll(/<td\b[^>]*ContributionCalendar-day[^>]*>/g)]
    .map(([tag]) => ({ date: /data-date="([^"]+)"/.exec(tag)?.[1], level: Number(/data-level="(\d)"/.exec(tag)?.[1]) }))
    .filter((d) => d.date)
    .sort((a, b) => a.date.localeCompare(b.date));
  const total = /([\d,]+)\s+contributions?\s+in the last year/.exec(html)?.[1];
  if (!days.length || !total) throw new Error("Could not read the contribution calendar");
  let run = 0, best = 0;
  for (const d of days) best = Math.max(best, (run = d.level ? run + 1 : 0));
  return { days, total, best };
}

async function getWeather() {
  const { latitude, longitude } = WEATHER_AT;
  const { current } = await get(
    `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&current=weather_code,temperature_2m,is_day`,
  );
  const c = current.weather_code;
  const kind = c >= 95 ? "storm" : (c >= 71 && c <= 77) || c === 85 || c === 86 ? "snow" : c >= 51 ? "rain" : c >= 3 ? "cloud" : c === 2 ? "partly cloudy" : "clear";
  return { kind, isDay: current.is_day === 1, temp: Math.round(current.temperature_2m) };
}

/* ---------- drawing ---------- */

const GLYPHS = {
  A: "0E11111F111111", B: "1E11111E11111E", C: "0E11101010110E", D: "1E11111111111E", E: "1F10101E10101F",
  F: "1F10101E101010", G: "0E11101711110F", H: "1111111F111111", I: "0E04040404040E", J: "0702020202120C",
  K: "11121418141211", L: "1010101010101F", M: "111B1515111111", N: "11191513111111", O: "0E11111111110E",
  P: "1E11111E101010", Q: "0E11111115120D", R: "1E11111E141211", S: "0F10100E01011E", T: "1F040404040404",
  U: "1111111111110E", V: "11111111110A04", W: "11111115151B11", X: "11110A040A1111", Y: "11110A04040404",
  Z: "1F01020408101F", 0: "0E11131519110E", 1: "040C040404040E", 2: "0E11010608101F", 3: "1F02040201110E",
  4: "02060A121F0202", 5: "1F101E0101110E", 6: "0608101E11110E", 7: "1F010204080808", 8: "0E11110E11110E",
  9: "0E11110F01020C", "%": "18190204081303", "+": "0004041F040400", ">": "08040201020408", "-": "0000001F000000",
};
const pixelText = (text, x, y, size, fill) => {
  let d = "";
  [...text].forEach((ch, i) => {
    const rows = GLYPHS[ch]?.match(/../g) ?? [];
    rows.forEach((hex, r) => {
      for (let c = 0; c < 5; c++)
        if ((parseInt(hex, 16) >> (4 - c)) & 1) d += `M${x + (i * 6 + c) * size} ${y + r * size}h${size}v${size}h-${size}z`;
    });
  });
  return `<path d="${d}" fill="${fill}"/>`;
};
const textWidth = (text, size) => (text.length * 6 - 1) * size;
const rect = (x, y, w, h, fill, attrs = "") => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" ${attrs}/>`;
const esc = (s) => s.replace(/[^\x20-\x7e]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 2).trimEnd()}..` : s);

const svg = (w, h, title, css, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-label="${esc(title)}"><title>${esc(title)}</title>` +
  `<style>text{font-family:${MONO}}${css}@media (prefers-reduced-motion:reduce){*{animation:none!important}}</style>` +
  `<clipPath id="card"><rect width="${w}" height="${h}" rx="14"/></clipPath><g clip-path="url(#card)" shape-rendering="crispEdges">${body}</g></svg>\n`;

function sky({ kind, isDay }) {
  const wet = ["rain", "storm", "snow"].includes(kind);
  const open = kind === "clear" || kind === "partly cloudy"; // sun, moon and stars are visible
  const color = isDay ? (open ? "#73bfe6" : wet ? "#5f7888" : "#8fa7b5") : open ? "#10203f" : wet ? "#141c2b" : "#1c2738";
  let s = rect(6, 9, 34, 24, color);
  if (open && isDay) s += rect(10, 12, 6, 6, "#ffd75e") + rect(11, 11, 4, 8, "#ffd75e") + rect(9, 13, 8, 4, "#ffd75e");
  if (open && !isDay) {
    for (const [x, y, d] of [[9, 12, 0], [17, 18, 1], [14, 23, 2], [27, 13, 1.5], [36, 20, 0.6], [21, 11, 2.4]])
      s += rect(x, y, 1, 1, "#fff", `class="star" style="animation-delay:-${d}s"`);
    s += `<path d="M31 12h3v1h-1v3h3v-1h1v2h-1v1h-4v-1h-1z" fill="#f7eccb"/>`;
  }
  const [far, near] = isDay ? ["#3d6470", "#47717d"] : ["#17323a", "#1b3a42"];
  s += rect(6, 28, 6, 5, far) + rect(12, 25, 5, 8, near) + rect(17, 29, 8, 4, far) + rect(25, 24, 5, 9, near) + rect(30, 27, 10, 6, far);
  for (const [x, y] of [[13, 27], [15, 29], [26, 26], [28, 29], [32, 29], [36, 30], [8, 30]]) s += rect(x, y, 1, 1, isDay ? "#a9cbd4" : "#ffd75e");
  if (kind !== "clear") {
    const tone = isDay ? (wet ? "#9aa9b1" : "#e6edf0") : wet ? "#3d4a5a" : "#56657a";
    for (const [x, y, d] of [[8, 13, 0], [24, 11, -9]])
      s += `<g class="cloud" style="animation-delay:${d}s">${rect(x, y + 1, 11, 3, tone)}${rect(x + 2, y, 6, 1, tone)}</g>`;
  }
  if (wet) {
    const snow = kind === "snow";
    for (let i = 0; i < 16; i++)
      s += rect(7 + ((i * 7) % 33), 9, snow ? 1 : 0.5, snow ? 1 : 2, snow ? "#fff" : "#b9dcf2", `class="${snow ? "flake" : "drop"}" style="animation-delay:-${((i * 0.37) % 3).toFixed(2)}s"`);
  }
  if (kind === "storm") s += `<path class="bolt" d="M24 15h3l-2 4h2l-5 7 1-5h-2z" fill="#ffe98a"/>`;
  return s;
}

const DESK_X = 8; // how far the monitor and developer sit to the right of the small computer

function room({ commits, langs, weather }) {
  const css = `
.star{animation:blink 3s steps(2) infinite}.cloud{animation:drift 18s ease-in-out infinite alternate}
.drop{animation:fall .9s linear infinite}.flake{animation:fall 3s linear infinite}.bolt{animation:bolt 5s steps(1) infinite}
.data{stroke-dasharray:2 10;animation:data 1.2s linear infinite}.spark{animation:blink 2.4s steps(2) infinite}
.steam{animation:steam 2.6s linear infinite}.led{animation:blink 1.4s steps(2) infinite}.neon{animation:neon 7s infinite}
.tail{transform-origin:25px 56px;animation:tail .35s ease-in-out infinite alternate}.head{animation:bob 1.6s steps(2) infinite}
.hand{animation:bob .36s steps(2) infinite}.eye{animation:eye 4s steps(1) infinite}.log{animation:log ${commits.length * 3}s linear infinite}
@keyframes data{to{stroke-dashoffset:-12}}@keyframes blink{50%{opacity:.25}}@keyframes drift{to{transform:translateX(7px)}}
@keyframes fall{to{transform:translateY(25px)}}@keyframes bolt{0%,8%,14%{opacity:0}4%,10%{opacity:1}}@keyframes steam{from{transform:translateY(1px);opacity:.8}to{transform:translateY(-4px);opacity:0}}
@keyframes neon{0%,90%,94%,100%{opacity:1}92%,96%{opacity:.45}}@keyframes tail{from{transform:rotate(20deg)}to{transform:rotate(50deg)}}
@keyframes bob{50%{transform:translateY(.5px)}}@keyframes eye{94%{opacity:0}}@keyframes log{to{transform:translateY(-${commits.length * 19}px)}}`;

  let s = rect(0, 0, 140, 62, "#26343a");
  for (let x = 0; x < 140; x += 10) s += rect(x, 0, 5, 62, "#293940");
  s += rect(0, 60, 140, 2, "#1a2529") + rect(0, 62, 140, 18, "#5a4031");
  for (let r = 0; r < 4; r++) for (let x = -(r * 13) % 28; x < 140; x += 28) s += rect(x, 65 + r * 4, 26, 0.5, "#493327");

  // window, weather
  s += rect(4, 7, 38, 28, "#d9c6a0") + `<g clip-path="url(#pane)">${sky(weather)}</g>` + rect(22.5, 9, 1, 24, "#d9c6a0") + rect(6, 20.5, 34, 1, "#d9c6a0") + rect(2, 34, 42, 2, "#b99b68");
  const temp = `${weather.temp}`;
  s += rect(20, 39, textWidth(temp, 1) + 9, 11, "#1a2529") + pixelText(temp, 22, 41, 1, GOLD) + `<path d="M${24 + textWidth(temp, 1)} 41h3v3h-3zm1 1v1h1v-1z" fill="${GOLD}" fill-rule="evenodd"/>`;

  // neon name
  s += rect(56, 0, 0.5, 5, "#121a1d") + rect(107, 0, 0.5, 5, "#121a1d") + rect(46, 5, 71, 13, "#141c1f") + rect(47, 6, 69, 11, "#1a2529");
  s += `<g class="neon"><g opacity=".22" stroke="${GOLD}" stroke-width="1.6">${pixelText(NAME, 49, 8, 1, GOLD)}</g>${pixelText(NAME, 49, 8, 1, "#fff0b8")}</g>`;

  // shelf with a book per language
  s += rect(107, 41, 29, 2, "#8a6238") + rect(107, 43, 29, 0.7, "#6d4b29");
  langs.forEach((lang, i) => {
    const h = 19 - (i % 3) * 1.5;
    s += rect(109 + i * 5, 41 - h, 4.6, h, LANG_COLORS[lang] ?? "#7c8b91") + rect(109 + i * 5, 42 - h, 4.6, 0.7, "#0003");
  });

  // server rack
  s += rect(120, 47, 15, 16, "#12191c");
  for (let i = 0; i < 4; i++)
    s += rect(121, 48 + i * 3.6, 13, 2.8, "#2f3b40") + rect(122, 49 + i * 3.6, 1, 1, "#5be08a", `class="led" style="animation-delay:-${i * 0.33}s"`) + rect(124, 49 + i * 3.6, 1, 1, i === 2 ? "#ffb347" : "#5be08a", `class="led" style="animation-delay:-${i * 0.51}s"`) + rect(127, 49.2 + i * 3.6, 6, 0.6, "#12191c");

  // plant
  s += rect(6, 55, 9, 8, "#b4603c") + rect(5, 54, 11, 2, "#c9744c") + rect(10, 43, 1, 11, "#3f9b57") + rect(6, 46, 4, 2, "#4fb56a") + rect(11, 44, 5, 2, "#4fb56a") + rect(5, 50, 5, 2, "#3f9b57") + rect(11, 49, 4, 2, "#3f9b57");

  // dog
  s += `<g class="tail">${rect(18, 55, 7, 2, "#b8752f")}</g>`;
  for (const [x, fill] of [[26, "#b8752f"], [34, "#b8752f"], [24, "#dc9a4c"], [32, "#dc9a4c"]]) s += rect(x, 60, 2, 5, fill) + rect(x, 64, 2.5, 1, "#f6e3c3");
  s += rect(24, 55, 12, 6, "#dc9a4c") + rect(26, 60, 7, 1, "#f6e3c3") + rect(33, 53, 4, 5, "#dc9a4c");
  s += `<g class="head">${rect(33, 48, 8, 7, "#dc9a4c")}${rect(41, 51, 3, 3.5, "#f6e3c3")}${rect(43, 50.5, 1.5, 1.5, "#1d2426")}${rect(41, 54.5, 1.5, 2, "#ee7f8b")}${rect(38.5, 50, 1, 1, "#1d2426", 'class="eye"')}${rect(33, 48, 3, 6, "#80481f")}${rect(34, 47, 3, 1, "#80481f")}</g>`;
  s += rect(33, 55, 5, 1, "#d8404a") + rect(36, 56, 1, 1, GOLD);

  // rug, network cable from the rack to both computers, desk
  s += rect(50, 67, 62, 7, "#7a3140") + rect(52, 68, 58, 5, "#8f3d4d") + rect(54, 70, 54, 1, GOLD);
  for (const d of ["M120 58H115.5V64H52V52", "M120 60H117V65.5H95V52"])
    s += `<path d="${d}" fill="none" stroke="#2b7fa3" stroke-width="1"/><path class="data" d="${d}" fill="none" stroke="#a6ecff" stroke-width="1"/>`;
  s += rect(119, 57, 2, 4, "#7c8b91");
  s += rect(45, 49, 67, 3, "#9a6c3e") + rect(45, 52, 67, 1, "#75502c") + rect(47, 53, 2, 12, "#75502c") + rect(108, 53, 2, 12, "#75502c");

  // small computer
  s += rect(46, 34, 11, 12, "#e9dfcb") + rect(46, 45, 11, 1, "#c4b699") + rect(47, 35, 9, 9, "#1f1a17") + rect(49, 46, 5, 1, "#c4b699") + rect(47, 47, 9, 2, "#e9dfcb") + rect(48, 47.7, 5, 0.6, "#a89a7d");
  s += `<path class="spark" d="M51.5 36.5v6M48.5 39.5h6M49.4 37.4l4.2 4.2M53.6 37.4l-4.2 4.2" stroke="#d97757" stroke-width=".8" shape-rendering="auto"/>`;

  // monitor, coffee and developer
  s += `<g transform="translate(${DESK_X} 0)">`;
  s += rect(50, 20, 47, 25, "#0f1618") + rect(51, 21, 45, 23, "#0b2030") + rect(71, 45, 5, 3, "#0f1618") + rect(66, 48, 15, 1, "#0f1618");
  s += "@@LOG@@";
  s += rect(98, 45, 4, 4, "#f1e7d2") + rect(102, 46, 1, 2, "#f1e7d2") + rect(98.5, 45, 3, 0.8, "#a8662f");
  for (const [x, d] of [[99, 0], [100.5, 1.3]]) s += rect(x, 43, 0.7, 1.5, "#fff", `class="steam" style="animation-delay:-${d}s"`);

  // developer, seen from behind
  s += `<g class="hand">${rect(64, 50, 3, 3, "#c98f62")}</g><g class="hand" style="animation-delay:-.18s">${rect(80, 50, 3, 3, "#c98f62")}</g>`;
  s += rect(64, 53, 19, 4, "#c9a227") + rect(67, 51, 13, 7, "#c9a227");
  s += `<g class="head">${rect(71, 49, 5, 3, "#c98f62")}${rect(69, 42, 9, 8, "#1b1512")}${rect(70, 41, 7, 1, "#1b1512")}${rect(68, 45, 1, 3, "#c98f62")}${rect(78, 45, 1, 3, "#c98f62")}${rect(67, 43, 1.5, 5, "#e9eef0")}${rect(78.5, 43, 1.5, 5, "#e9eef0")}${rect(68, 40, 11, 1, "#e9eef0")}</g>`;
  s += rect(66, 55, 15, 11, "#3b4a50") + rect(67, 56, 13, 9, "#46575e") + rect(72.5, 66, 2, 3, "#12191c") + rect(67, 69, 13, 1, "#12191c") + rect(67, 70, 1.5, 1.5, "#12191c") + rect(78.5, 70, 1.5, 1.5, "#12191c");

  s += "</g>";

  const lines = commits.map((c, i) => `<text x="${314 + DESK_X * 6}" y="${142 + i * 19}" font-size="11.5" fill="#8fe3ad" xml:space="preserve"><tspan fill="${GOLD}">* </tspan>${esc(cut(c, 34))}</text>`).join("");
  const log = `</g></g><g clip-path="url(#screen)"><g class="log">${lines}<g transform="translate(0 ${commits.length * 19})">${lines}</g></g></g><g transform="scale(6)"><g transform="translate(${DESK_X} 0)">`;
  const spines = langs.map((lang, i) => {
    const x = (109 + i * 5 + 2.3) * 6;
    return `<text transform="translate(${x + 4} 240) rotate(-90)" font-size="12" font-weight="700" fill="${lang === "JavaScript" || lang === "Shell" ? "#1d2426" : "#fff"}">${esc(cut(lang, 11))}</text>`;
  }).join("");
  const defs = `<clipPath id="pane"><rect x="6" y="9" width="34" height="24"/></clipPath><clipPath id="screen"><rect x="${306 + DESK_X * 6}" y="126" width="270" height="138"/></clipPath>`;
  return svg(840, 480, `Animated pixel room of Ansh Sharma. Weather in ${WEATHER_AT.city}: ${weather.kind}, ${weather.isDay ? "day" : "night"}, ${weather.temp} degrees. Shelf: ${langs.join(", ")}. A cable links the server to the desk, where a second computer runs.`, css, `${defs}<g transform="scale(6)">${s.replace("@@LOG@@", () => log)}</g>${spines}`);
}

function activity({ days, total, best }) {
  const colors = ["#2b383d", "#5d5530", "#94802f", "#c9a227", "#f0d983"];
  const first = new Date(`${days.at(-1).date}T00:00:00Z`);
  first.setUTCDate(first.getUTCDate() - first.getUTCDay() - 25 * 7);
  let s = rect(0, 0, 840, 184, "#1d2426");
  for (const d of days) {
    const n = Math.round((new Date(`${d.date}T00:00:00Z`) - first) / 864e5);
    if (n < 0) continue;
    const week = Math.floor(n / 7);
    s += rect(28 + week * 20, 24 + (n % 7) * 20, 16, 16, colors[d.level], d.level ? `class="on" style="animation-delay:${(week * 0.12).toFixed(2)}s"` : "");
  }
  s += pixelText(total.replace(/,/g, ""), 590, 30, 5, "#f4f7f8") + `<text x="590" y="88" font-size="16" fill="#a9b5b9">contributions, last year</text>`;
  s += pixelText(`${best}`, 590, 106, 5, GOLD) + `<text x="590" y="164" font-size="16" fill="#a9b5b9">day best streak</text>`;
  return svg(840, 184, `${total} contributions in the last year, best streak ${best} days`, ".on{animation:glow 5s infinite}@keyframes glow{0%,12%,100%{opacity:1}6%{opacity:.35}}", s);
}

function stats() {
  const items = [["45%", "faster first load,", "CGMSC platform"], ["35%", "less API traffic,", "FuelTrack"], ["7+", "products live", "in production"], ["2+", "years full-time", "experience"]];
  const s = items.map(([n, a, b], i) => {
    const x = 28 + i * 204;
    return pixelText(n, x, 28, 6, i % 2 ? GOLD : "#f4f7f8") + `<text x="${x}" y="102" font-size="16" fill="#a9b5b9">${a}</text><text x="${x}" y="124" font-size="16" fill="#a9b5b9">${b}</text>`;
  }).join("");
  return svg(840, 148, "45% faster first load on the CGMSC platform, 35% less API traffic on FuelTrack, 7+ products live, 2+ years full-time experience", "", rect(0, 0, 840, 148, "#1d2426") + s);
}

const header = (title) =>
  svg(840, 56, title, ".cur{animation:c 1.1s steps(1) infinite}@keyframes c{50%{opacity:0}}",
    rect(0, 0, 840, 56, "#1d2426") + pixelText(">", 28, 17, 3, "#5be08a") + pixelText(title.toUpperCase(), 58, 17, 3, "#f4f7f8") + rect(64 + textWidth(title, 3), 17, 12, 21, GOLD, 'class="cur"'));

// Gold button for the portfolio link, with a mouse pointer that taps it.
function button(title) {
  const w = textWidth(title.toUpperCase(), 3);
  const pointer = `<g class="tap"><path transform="translate(${w + 52} 15) scale(2)" d="M0 0h1v1h1v1h1v1h1v1h1v1h1v1h1v1h1v1h-4v1h1v2h1v2h-2v-2h-1v-2h-1v1h-1v1h-1z" fill="#fff" stroke="#1d2426" stroke-width="1"/></g>`;
  return svg(w + 88, 60, title, ".tap{animation:tap 1.4s steps(2) infinite}@keyframes tap{50%{transform:translate(-4px,-4px)}}.shine{animation:shine 4s linear infinite}@keyframes shine{0%,60%{transform:translateX(-80px)}100%{transform:translateX(460px)}}",
    rect(0, 0, w + 88, 60, "#8a6d1c") + rect(0, 0, w + 88, 53, GOLD) + `<path class="shine" d="M20 0h24l-20 53h-24z" fill="#fff" opacity=".35"/>` + pixelText(title.toUpperCase(), 28, 16, 3, "#1d2426") + pointer);
}

/* ---------- write ---------- */

const [commits, langs, weather, act] = await Promise.all([getCommits(), getLanguages(), getWeather(), getActivity()]);
if (!commits.length) throw new Error("No public commits found");
const files = { "room.svg": room({ commits, langs, weather }), "activity.svg": activity(act), "stats.svg": stats(), "btn-portfolio.svg": button("Visit my portfolio") };
for (const [name, title] of [["projects", "7+ Projects"], ["activity", "Activity"], ["experience", "Experience"], ["stack", "Stack"]]) files[`h-${name}.svg`] = header(title);
await mkdir(OUT, { recursive: true });
await Promise.all(Object.entries(files).map(([name, body]) => writeFile(new URL(name, OUT), body)));
console.log({ commits, langs, weather, total: act.total, best: act.best });
