// Fotografa os modelos para o catálogo (usado só por imagens.mjs).
import { T, Picole, bola, casquinha, enfeite, criarRenderer, ambiente } from "./modelos.js";
const cv = document.createElement("canvas");
const r = criarRenderer(cv, { preserveDrawingBuffer: true });
const cena = new T.Scene(); cena.environment = ambiente(r);
const luz = new T.DirectionalLight(0xffffff, 1.9); luz.position.set(-4, 4, 4); cena.add(luz);
const cam = new T.PerspectiveCamera(20, 1, 0.1, 100);
window.foto = (tipo, id, v, w, h) => {
  r.setPixelRatio(1); r.setSize(w, h, false); cam.aspect = w / h;
  let o;
  if (tipo === "picole") { o = new Picole(id, v, { seg: 160, det: 1 }).grupo; o.rotation.set(0.04, -0.42, 0); o.position.y = 0.62; cam.position.set(0, 0, 15.2); }
  if (tipo === "mordido") { const p = new Picole(id, v, { seg: 160, det: 2 }); for (let i = 0; i < 2; i++) p.morder(() => .5).f = 1; p.aplicar(); o = p.grupo; o.rotation.set(0.12, -0.42, 0); o.position.y = 0.62; cam.position.set(0, 0, 15.2); }
  if (tipo === "bola") { o = bola(id, v); o.rotation.set(0.1, 0, 0); o.position.y = -0.12; cam.position.set(0, 0.5, 6.6); }
  if (tipo === "casca") { o = casquinha(); o.position.y = 1.2; cam.position.set(0, 1.1, 8.6); }
  if (tipo === "enfeite") { o = enfeite(id); o.rotation.set(0.5, -0.5, 0.2); cam.position.set(0, 0, 6); }
  cam.lookAt(0, 0, 0); cam.updateProjectionMatrix();
  cena.add(o); r.render(cena, cam); cena.remove(o);
  return cv.toDataURL("image/webp", 0.86);
};
