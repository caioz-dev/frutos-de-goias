// Gera as imagens do site a partir de app/visuais.json e app/produtos.json.
//   npm run imagens                 tudo (demora uns 10 minutos)
//   npm run imagens -- pequi manga  só alguns sabores
import { chromium } from "playwright";
import { build } from "esbuild";
import fs from "node:fs";
const E = "../public/static/", IMG = E + "img/";
const ler = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const vis = ler("../app/visuais.json"), produtos = ler("../app/produtos.json");
const so = process.argv.slice(2), quer = (id) => !so.length || so.includes(id);
const CERRADO = ["pequi", "baru", "buriti", "cagaita", "mangaba", "murici", "araticum", "cajuzinho"];
for (const d of ["abertura", "bolas", "produtos", "sabores"]) fs.mkdirSync(IMG + d, { recursive: true });
const js = (await build({ entryPoints: ["src/estudio.js"], bundle: true, write: false, format: "iife" })).outputFiles[0].text;
const nav = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const dado = (f, m) => `data:${m};base64,` + fs.readFileSync(f).toString("base64");
const gravar = (arq, url) => fs.writeFileSync(arq, Buffer.from(url.split(",")[1], "base64"));

const fila = [];
for (const [id, v] of Object.entries(vis)) if (quer(id)) {
  if (v.abre) {
    fila.push([`abertura/${id}`, "picole", id, v, 390, 840]);
    fila.push([`abertura/${id}`, "TEXTURA", id, v]);
    for (const n of [1, 2, 3, 4]) fila.push([`abertura/${id}-m${n}`, "fase", id, v, 390, 840, n]);
    for (const k of [0, 1]) fila.push([`abertura/enfeite-${v.abre.enfeite}-${k}`, "enfeite", v.abre.enfeite, null, 360, 360, k]);
  }
  fila.push([`sabores/${id}`, "produto", id, v, 300, 560, { nome: "", linha: "Tradicionais" }]);
}
for (const [id, p] of Object.entries(produtos)) if (quer(id)) fila.push([`produtos/${id}`, "produto", p.visual, vis[p.visual], 300, 560, p]);
if (quer("palito")) fila.push(["abertura/palito", "fase", "pequi", vis.pequi, 390, 840, 5]);
for (const id of CERRADO) if (quer(id)) fila.push([`bolas/${id}`, "bola", id, vis[id], 520, 440]);
if (quer("casquinha")) fila.push(["bolas/casquinha", "casca", "", null, 460, 680]);

await Promise.all([0, 1].map(async () => {
  const pg = await nav.newPage(); await pg.setContent("<body></body>"); await pg.addScriptTag({ content: js });
  await pg.evaluate((a) => window.preparar(...a), [dado(IMG + "logo.png", "image/png"), dado(E + "fontes/bagel-fat-one.woff2", "font/woff2")]);
  for (let t; (t = fila.shift()); ) {
    const [arq, ...a] = t;
    if (a[0] === "TEXTURA") { const [c, r] = await pg.evaluate((x) => window.textura(x[1], x[2]), a); gravar(`${IMG}${arq}-cor.webp`, c); gravar(`${IMG}${arq}-relevo.webp`, r); }
    else gravar(`${IMG}${arq}.webp`, await pg.evaluate((x) => window.foto(...x), a));
  }
}));
await nav.close();
// Cores por sabor em CSS: o CSP do site proíbe style="" no HTML.
const css = Object.entries(vis).map(([id, v]) => `[data-visual="${id}"]{--cor:${v.c}}`).concat(
  Object.entries(vis).filter(([, v]) => v.abre).map(([id, v]) => `[data-campo="${id}"]{--campo:${v.abre.campo};--letra:${v.abre.letra};--letra-texto:${v.abre.texto}}`)).join("\n");
fs.writeFileSync(E + "css/sabores.css", "/* Gerado por frontend/imagens.mjs a partir de app/visuais.json. */\n" + css + "\n");
