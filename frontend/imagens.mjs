// Gera as imagens do catálogo e o CSS de cores a partir de app/visuais.json.
//   npm run imagens            todos os sabores
//   npm run imagens -- pequi   só alguns
import { chromium } from "playwright";
import { build } from "esbuild";
import fs from "node:fs";
const IMG = "../public/static/img/";
const vis = JSON.parse(fs.readFileSync("../app/visuais.json", "utf8"));
const so = process.argv.slice(2);
const CERRADO = ["pequi", "baru", "buriti", "cagaita", "mangaba", "murici", "araticum", "cajuzinho"];
const js = (await build({ entryPoints: ["src/estudio.js"], bundle: true, write: false, format: "iife" })).outputFiles[0].text;
const nav = await chromium.launch({ executablePath: process.env.CHROME || undefined, args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
const pg = await nav.newPage(); await pg.setContent("<body></body>"); await pg.addScriptTag({ content: js });
const salvar = async (arq, ...a) => fs.writeFileSync(arq, Buffer.from((await pg.evaluate((x) => window.foto(...x), a)).split(",")[1], "base64"));
const quer = (id) => !so.length || so.includes(id);
for (const [id, v] of Object.entries(vis)) if (quer(id)) await salvar(`${IMG}sabores/${id}.webp`, "picole", id, v, 260, 560);
for (const id of CERRADO) if (quer(id)) await salvar(`${IMG}bolas/${id}.webp`, "bola", id, vis[id], 520, 440);
if (quer("casquinha")) await salvar(`${IMG}bolas/casquinha.webp`, "casca", "", null, 460, 680);
await nav.close();
// Cores por sabor em CSS: o CSP do site proíbe style="" no HTML.
const css = Object.entries(vis).map(([id, v]) => `[data-visual="${id}"]{--cor:${v.c}}`).concat(
  Object.entries(vis).filter(([, v]) => v.abre).map(([id, v]) => `[data-campo="${id}"]{--campo:${v.abre.campo};--letra:${v.abre.letra};--letra-texto:${v.abre.texto}}`)).join("\n");
fs.writeFileSync("../public/static/css/sabores.css", "/* Gerado por frontend/imagens.mjs a partir de app/visuais.json. */\n" + css + "\n");
