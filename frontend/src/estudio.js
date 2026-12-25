// Fotografa os modelos para o site (usado só por imagens.mjs).
import { T, Picole, enfeite, bola, casquinha, embalagem, texturas, criarRenderer, ambiente } from "./modelos.js";
const cv = document.createElement("canvas");
const r = criarRenderer(cv, { preserveDrawingBuffer: true });
r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
const cena = new T.Scene(); cena.environment = ambiente(r);
const luz = new T.DirectionalLight(0xffffff, 1.9); luz.position.set(-4, 5, 4.5); cena.add(luz);
luz.castShadow = true; luz.shadow.mapSize.set(2048, 2048); luz.shadow.radius = 5; luz.shadow.bias = -0.0006; luz.shadow.normalBias = 0.004;
Object.assign(luz.shadow.camera, { left: -3.5, right: 3.5, top: 3.5, bottom: -3.5 });
const cam = new T.PerspectiveCamera(20, 1, 0.1, 100);
const SS = 2; // fotografa em dobro e reduz: bordas e texto limpos
function revelar(w, h, q) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d");
  x.imageSmoothingQuality = "high"; x.drawImage(cv, 0, 0, w, h);
  return c.toDataURL("image/webp", q);
}
const sombras = (o) => o.traverse((m) => { if (m.isMesh) m.castShadow = m.receiveShadow = true; });
let logo;
window.preparar = async (src, fonte) => {
  logo = new Image(); logo.src = src; await logo.decode();
  const f = new FontFace("Bagel Fat One", `url(${fonte})`); await f.load(); document.fonts.add(f);
};
function liberar(o) { o.traverse((m) => { if (!m.isMesh) return; const k = m.material; if (!Array.isArray(k) && k.map && k.userData.nao !== 1 && k.isMeshPhysicalMaterial) { k.map.dispose(); k.bumpMap?.dispose(); k.dispose(); } }); }
window.foto = (tipo, id, v, w, h, prod) => {
  r.setPixelRatio(1); r.setSize(w * SS, h * SS, false); cam.aspect = w / h;
  const o = new T.Group(); let q = 0.88;
  if (tipo === "picole" || tipo === "mordido") {
    const p = new Picole(id, v, { seg: 200, det: 2, tam: 1024 });
    if (tipo === "mordido") { for (let i = 0; i < 2; i++) p.morder(() => 0.5).f = 1; p.aplicar(); }
    o.add(p.grupo); o.rotation.set(tipo === "mordido" ? 0.3 : 0.04, -0.42, 0); o.position.y = 0.62; cam.position.set(0, 0, 15.2);
  }
  if (tipo === "fase") { // mordidas da versão leve; prod = quantas
    const p = new Picole(id, v, { seg: 200, det: 2, tam: 1024 });
    for (let i = 0; i < prod; i++) p.morder(() => 0.5).f = 1;
    p.aplicar(); if (prod >= 5) p.massa.visible = false;
    o.add(p.grupo); o.rotation.set(prod >= 5 ? 0.04 : 0.24, -0.42, 0); o.position.y = 0.62; cam.position.set(0, 0, 15.2);
  }
  if (tipo === "enfeite") { const e = enfeite(id); e.rotation.set(...[[0.55, -0.5, 0.1], [0.25, 2.2, -0.35]][prod]); o.add(e); cam.position.set(0, 0, 8); }
  if (tipo === "produto") {
    const p = new Picole(id, v, { seg: 160, det: 1, tam: 768, semPalito: true }), e = embalagem(prod, v, logo);
    p.grupo.position.set(0.02, 0.08, 0); p.grupo.rotation.z = -0.03; e.position.y = -2.72;
    o.add(p.grupo, e); o.rotation.set(0.05, -0.3, 0); o.position.y = 0.55; cam.position.set(0, 0.1, 14.4); q = 0.86;
  }
  if (tipo === "bola") { o.add(bola(id, v)); o.rotation.x = 0.1; o.position.y = -0.12; cam.position.set(0, 0.5, 6.6); }
  if (tipo === "casca") { o.add(casquinha()); o.position.y = 1.2; cam.position.set(0, 1.1, 8.6); }
  if (tipo === "produto" || tipo === "bola" || tipo === "casca") sombras(o);
  cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
  cena.add(o); r.render(cena, cam); const d = revelar(w, h, q); cena.remove(o); liberar(o);
  return d;
};
// Texturas da abertura, prontas em arquivo: o celular não precisa calculá-las.
window.textura = (id, v) => { const t = texturas(id, v, 768, true); return [t.cor.toDataURL("image/webp", 0.82), t.relevo.toDataURL("image/webp", 0.72)]; };
