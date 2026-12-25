// Modelos 3D de picolé, bola de sorvete, casquinha e enfeites.
// Tudo é gerado por código (sem arquivos .glb): a cor e os pedaços de cada
// sabor vêm de app/visuais.json.
import * as T from "three";

const V2 = (x, y) => new T.Vector2(x, y);
export function sorteio(semente) {
  let a = 0;
  for (const c of String(semente)) a = (a * 31 + c.charCodeAt(0)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------- luz
// Estúdio com três "softboxes": é o reflexo delas que dá o aspecto gelado.
export function ambiente(renderer) {
  const cena = new T.Scene();
  cena.background = new T.Color(0x4d565c);
  const placa = (w, h, forca, x, y, z) => {
    const m = new T.Mesh(new T.PlaneGeometry(w, h), new T.MeshBasicMaterial({ color: new T.Color(forca, forca, forca), side: T.DoubleSide }));
    m.position.set(x, y, z); m.lookAt(0, 0, 0); cena.add(m);
  };
  placa(5, 9, 5, -7, 3, 4);
  placa(2.2, 9, 7, 7, 1, 2);
  placa(9, 4, 3.6, 0, 8, 1);
  placa(10, 5, .7, 0, -7, 3);
  const pm = new T.PMREMGenerator(renderer);
  const tex = pm.fromScene(cena, 0.035).texture;
  pm.dispose();
  return tex;
}

// ---------------------------------------------------------------- texturas
function ruidoSuave(ctx, w, h, cor, n, r, alfa, rnd) {
  ctx.fillStyle = cor;
  for (let i = 0; i < n; i++) {
    ctx.globalAlpha = alfa * rnd();
    ctx.beginPath();
    ctx.ellipse(rnd() * w, rnd() * h, r * (0.4 + rnd()), r * (0.3 + rnd() * 0.7), rnd() * 6.3, 0, 6.3);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
function mistura(a, b, t) { return "#" + new T.Color(a).lerp(new T.Color(b), t).getHexString(); }

export function texturas(id, v, tam = 512) {
  const w = tam, h = tam * 2, k = tam / 512, rnd = sorteio(id);
  const novo = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const cCor = novo(), cRel = novo(), a = cCor.getContext("2d"), b = cRel.getContext("2d");
  a.fillStyle = v.c; a.fillRect(0, 0, w, h);
  b.fillStyle = "#808080"; b.fillRect(0, 0, w, h);
  ruidoSuave(a, w, h, mistura(v.c, "#ffffff", 0.35), 110, 34 * k, 0.22, rnd);
  ruidoSuave(a, w, h, mistura(v.c, "#3a0a00", 0.28), 90, 30 * k, 0.16, rnd);
  if (v.c2) ruidoSuave(a, w, h, v.c2, 80, 52 * k, 0.4, rnd);

  if (v.faixa) { // recheio em ondas
    for (let i = 0; i < 4; i++) {
      const y0 = h * (0.12 + i * 0.25);
      for (const [ctx, cor, larg] of [[a, v.faixa, 46], [b, "#a8a8a8", 40]]) {
        const r2 = sorteio(id + i);
        ctx.strokeStyle = cor; ctx.lineWidth = larg * k * (0.7 + r2() * 0.6); ctx.lineCap = "round";
        ctx.beginPath();
        for (let x = -20; x <= w + 20; x += 12) {
          const y = y0 + Math.sin(x / (70 * k) + i * 1.7) * 34 * k + x * 0.16;
          x < 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
    }
  }
  for (const [forma, cor, qtd, esc] of v.p || []) {
    for (let i = 0; i < qtd; i++) {
      const x = rnd() * w, y = rnd() * h, ang = rnd() * 6.3;
      const base = { pedaco: 27, semente: 9, lasca: 13 }[forma] * esc * k * (0.65 + rnd() * 0.7);
      const des = (ctx, preench, dx, f) => {
        ctx.save(); ctx.translate(x + dx, y + dx); ctx.rotate(ang); ctx.scale(f, f);
        ctx.fillStyle = preench; ctx.beginPath();
        if (forma === "semente") ctx.ellipse(0, 0, base, base * 0.62, 0, 0, 6.3);
        else if (forma === "lasca") {
          ctx.moveTo(-base, -base * 0.4); ctx.lineTo(base * 0.5, -base * 0.6);
          ctx.lineTo(base, base * 0.3); ctx.lineTo(-base * 0.4, base * 0.55);
        } else {
          for (let q = 0; q <= 12; q++) {
            const t = (q / 12) * 6.283, rr = base * (0.86 + 0.09 * Math.sin(t * 2 + ang * 5) + 0.05 * Math.sin(t * 5 + ang));
            q ? ctx.lineTo(Math.cos(t) * rr, Math.sin(t) * rr * 0.75) : ctx.moveTo(Math.cos(t) * rr, Math.sin(t) * rr * 0.75);
          }
        }
        ctx.closePath(); ctx.fill(); ctx.restore();
      };
      a.globalAlpha = 0.25; des(a, "#3a1200", 2 * k, 1.12);
      a.globalAlpha = forma === "pedaco" ? 0.62 : 0.95; des(a, cor, 0, 1);
      a.globalAlpha = 0.35; if (forma === "pedaco") des(a, mistura(cor, "#ffffff", 0.4), -3 * k, 0.5);
      a.globalAlpha = 1;
      des(b, "#9a9a9a", 0, 1.1); des(b, "#b4b4b4", 0, 0.8);
    }
  }
  if (v.ponta) { // casca da melancia na base
    const g = a.createLinearGradient(0, h * 0.8, 0, h);
    g.addColorStop(0, v.c); g.addColorStop(0.12, "#fbf3d8"); g.addColorStop(0.34, "#d8eaa8"); g.addColorStop(0.42, v.ponta); g.addColorStop(1, v.ponta);
    a.fillStyle = g; a.fillRect(0, h * 0.8, w, h * 0.2);
  }
  // Cristais de gelo: grão fino só no relevo.
  const img = b.getImageData(0, 0, w, h), f = v.t === "casca" ? 6 : v.t === "creme" ? 22 : 15;
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rnd() - 0.5) * f;
    img.data[i] += n; img.data[i + 1] += n; img.data[i + 2] += n;
  }
  b.putImageData(img, 0, 0);
  const tx = (c, srgb) => {
    const t = new T.CanvasTexture(c);
    if (srgb) t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.MirroredRepeatWrapping; t.anisotropy = 4;
    return t;
  };
  return { map: tx(cCor, true), bumpMap: tx(cRel, false) };
}

export function materialMassa(id, v, tam) {
  const casca = v.t === "casca", agua = v.t === "agua";
  const m = new T.MeshPhysicalMaterial({
    ...texturas(id, v, tam),
    bumpScale: casca ? 1.2 : 2.6,
    roughness: casca ? 0.3 : agua ? 0.36 : 0.56,
    clearcoat: casca ? 0.6 : agua ? 0.55 : 0.16,
    clearcoatRoughness: casca ? 0.18 : 0.3,
    emissive: new T.Color(v.c), emissiveIntensity: casca ? 0.08 : agua ? 0.26 : 0.24,
    envMapIntensity: 0.8,
  });
  // "miolo" = 1 nos vértices que viraram marca de mordida.
  const miolo = { value: new T.Color(v.i || mistura(v.c, "#ffffff", 0.3)) };
  m.onBeforeCompile = (s) => {
    s.uniforms.uMiolo = miolo;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float miolo; varying float vMiolo;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMiolo = miolo;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uMiolo; varying float vMiolo;")
      .replace("#include <map_fragment>", "#include <map_fragment>\nfloat mi = smoothstep(.35,.75,vMiolo); diffuseColor.rgb = mix(diffuseColor.rgb, uMiolo, mi*.88);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance = mix(totalEmissiveRadiance, uMiolo*.16, mi);");
  };
  m.customProgramCacheKey = () => "massa";
  return m;
}

// ---------------------------------------------------------------- picolé
const ALT = 3.1; // altura da massa
function geometriaMassa(paleta, seg, det) {
  const L = paleta ? 0.98 : 0.86, P = paleta ? 0.46 : 0.42, topo = paleta ? 0.3 : 0.72, base = 0.13;
  const aneis = [];
  const y0 = -ALT / 2, y1 = ALT / 2;
  for (let i = 0; i <= 5 * det; i++) { const t = i / (5 * det); aneis.push([y0 + base * (1 - Math.cos((t * Math.PI) / 2)), 1 - base * (1 - Math.sin((t * Math.PI) / 2)) * 1.1, 1]); }
  aneis.unshift([y0, 0.001, 1]);
  const corpo = 26 * det;
  for (let i = 1; i <= corpo; i++) { const t = i / corpo; aneis.push([y0 + base + (y1 - topo - y0 - base) * t, 1 - 0.035 * t, 1]); }
  const cupula = 40 * det;
  for (let i = 1; i <= cupula; i++) { // topo arredondado: também vira o miolo da mordida
    const t = Math.sin((i / cupula) * Math.PI * 0.5), ang = (t * Math.PI) / 2, n = 0.86;
    aneis.push([y1 - topo + topo * Math.pow(Math.sin(ang), n), 0.965 * Math.pow(Math.max(Math.cos(ang), 0), n), Math.cos(ang)]);
  }
  const pos = [], uv = [], ind = [];
  const n = 3.4;
  // Textura sem esticar nas laterais: u segue o contorno do picolé.
  const arco = [0], M = 400;
  const ponto = (t) => [L * Math.pow(Math.cos(t), 2 / n) || 0, P * Math.pow(Math.sin(t), 2 / 2.7) || 0];
  for (let i = 1; i <= M; i++) { const a = ponto(((i - 1) / M) * Math.PI / 2), b = ponto(Math.min((i / M) * Math.PI / 2, 1.5707)); arco.push(arco[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const uDe = (x) => { const q = Math.acos(Math.min(1, Math.pow(Math.abs(x), n / 2))) / (Math.PI / 2) * M, i = Math.min(M - 1, Math.floor(q)); const s = arco[M] - (arco[i] + (arco[i + 1] - arco[i]) * (q - i)); return 0.5 + (Math.sign(x) * s) / (ALT / 2); };
  for (const [y, r, g] of aneis) for (let j = 0; j <= seg; j++) {
    const t = (j / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    let x = Math.sign(c) * Math.pow(Math.abs(c), 2 / n), z = Math.sign(s) * Math.pow(Math.abs(s), 2 / 2.7);
    // Sulcos verticais, como os da forma de picolé.
    if (!paleta) z *= 1 - 0.13 * g * Math.pow(0.5 + 0.5 * Math.cos(x * Math.PI * 3), 3) * (Math.abs(x) < 0.72 ? 1 : 0);
    const u = uDe(x * r);
    x *= L * r; z *= P * r;
    pos.push(x, y, z);
    uv.push(u, (y - y0) / ALT);
  }
  const c = seg + 1;
  for (let i = 0; i < aneis.length - 1; i++) for (let j = 0; j < seg; j++) {
    const a = i * c + j, b = a + c;
    ind.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
  geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geo.setAttribute("miolo", new T.Float32BufferAttribute(new Float32Array(pos.length / 3), 1));
  geo.setIndex(ind);
  geo.userData = { c, aneis: aneis.length };
  normais(geo);
  return geo;
}
function normais(geo) { // costura as normais na emenda do anel
  geo.computeVertexNormals();
  const { c, aneis } = geo.userData, n = geo.attributes.normal;
  for (let i = 0; i < aneis; i++) {
    const a = i * c, b = a + c - 1;
    const x = n.getX(a) + n.getX(b), y = n.getY(a) + n.getY(b), z = n.getZ(a) + n.getZ(b), l = Math.hypot(x, y, z) || 1;
    n.setXYZ(a, x / l, y / l, z / l); n.setXYZ(b, x / l, y / l, z / l);
  }
}
const CACHE = {};
function massaBase(paleta, seg, det) {
  const k = [paleta, seg, det].join();
  return (CACHE[k] ||= geometriaMassa(paleta, seg, det));
}
let matPalito;
function palito() {
  if (!matPalito) {
    const c = document.createElement("canvas"); c.width = 128; c.height = 512;
    const x = c.getContext("2d"), r = sorteio("palito");
    x.fillStyle = "#e9c792"; x.fillRect(0, 0, 128, 512);
    for (let i = 0; i < 70; i++) { x.globalAlpha = 0.05 + r() * 0.16; x.fillStyle = r() > 0.4 ? "#a9753a" : "#fff0cf"; x.fillRect(r() * 128, 0, 0.6 + r() * 3, 512); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.repeat.set(1.6, 0.4);
    matPalito = new T.MeshStandardMaterial({ map: t, roughness: 0.72, envMapIntensity: 0.8 });
  }
  const f = new T.Shape(), w = 0.17, h = 2.35;
  f.moveTo(-w, 0); f.lineTo(-w, h - w); f.absarc(0, h - w, w, Math.PI, 0, true); f.lineTo(w, 0); f.absarc(0, 0, w, 0, Math.PI, true);
  const g = CACHE.palito ||= new T.ExtrudeGeometry(f, { depth: 0.06, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3, curveSegments: 14 });
  const m = new T.Mesh(g, matPalito);
  m.position.set(0, -ALT / 2 - 1.15, -0.03);
  return m;
}

export class Picole {
  constructor(id, v, { seg = 112, det = 1, tam = 512 } = {}) {
    this.id = id; this.v = v;
    this.grupo = new T.Group();
    this.base = massaBase(v.forma === "paleta", seg, det);
    this.massa = new T.Mesh(this.base, materialMassa(id, v, tam));
    this.grupo.add(this.massa, palito());
    this.mordidas = [];
    this.nivel = ALT / 2;
  }
  // Corta a massa por cima: cada mordida é um arco, com a marca dos dentes.
  // Os vértices acima do corte descem até ele e formam o miolo.
  aplicar() {
    if (this.massa.geometry === this.base) {
      this.massa.geometry = this.base.clone();
      this.massa.geometry.userData = this.base.userData;
    }
    const p0 = this.base.attributes.position, g = this.massa.geometry, p = g.attributes.position, m = g.attributes.miolo;
    const piso = -ALT / 2 + 0.02;
    for (let i = 0; i < p0.count; i++) {
      const x = p0.getX(i), y = p0.getY(i), z = p0.getZ(i);
      let corte = 1e9;
      for (const b of this.mordidas) {
        const d = (x - b.x) / b.r;
        if (Math.abs(d) < 1) {
          const dente = 0.045 * Math.abs(Math.sin((x - b.x) * 9.5)) * b.f;
          corte = Math.min(corte, b.y - Math.sqrt(1 - d * d) * b.r * b.f + dente + z * z * 0.35 * b.f + Math.sin(x * 23 + z * 31) * 0.012);
        }
      }
      corte = Math.max(corte, piso);
      const dentro = y > corte;
      p.setY(i, dentro ? corte : y);
      m.setX(i, dentro ? 1 : 0);
    }
    p.needsUpdate = m.needsUpdate = true;
    normais(g);
  }
  // Prepara a próxima mordida; devolve null quando só sobrou o palito.
  morder(rnd = Math.random) {
    const n = this.mordidas.length;
    const planos = [[0.52, 1.62, 0.92], [-0.55, 1.3, 1.05], [0.35, 0.55, 1.12], [-0.45, 0.05, 1.15], [0.15, -0.75, 1.5]];
    if (n >= planos.length) return null;
    const [x, y, r] = planos[n];
    const b = { x: x + (rnd() - 0.5) * 0.12, y, r, f: 0 };
    this.mordidas.push(b);
    return b;
  }
  get acabou() { return this.mordidas.length >= 5; }
  inteiro() {
    this.mordidas = [];
    if (this.massa.geometry !== this.base) { this.massa.geometry.dispose(); this.massa.geometry = this.base; }
    this.massa.visible = true;
  }
}

// ---------------------------------------------------------------- sorvete
function hash3(x, y, z) { const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return s - Math.floor(s); }
function ruido(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), f = (t) => t * t * (3 - 2 * t);
  const u = f(x - i), v = f(y - j), w = f(z - k), l = (a, b, t) => a + (b - a) * t;
  const c = (a, b, d) => hash3(i + a, j + b, k + d);
  return l(l(l(c(0, 0, 0), c(1, 0, 0), u), l(c(0, 1, 0), c(1, 1, 0), u), v), l(l(c(0, 0, 1), c(1, 0, 1), u), l(c(0, 1, 1), c(1, 1, 1), u), v), w);
}
export function bola(id, v) {
  const g = new T.SphereGeometry(1, 220, 160), p = g.attributes.position, s = sorteio(id)() * 50;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), ang = Math.atan2(z, x);
    let r = 1;
    // Riscos deixados pela concha, mais a textura cremosa.
    const q = ruido(x * 1.6 + s, y * 7 + ruido(x * 2, y * 2, z * 2 + s) * 3, z * 1.6);
    r += (Math.pow(q, 1.6) - 0.35) * 0.1;
    r += (ruido(x * 9 + s, y * 9, z * 9) - 0.5) * 0.05 + (ruido(x * 24, y * 24 + s, z * 24) - 0.5) * 0.024;
    // Saia irregular na base.
    const aba = Math.exp(-Math.pow((y + 0.6) / 0.1, 2));
    r += aba * (0.06 + 0.15 * ruido(Math.cos(ang) * 3.2 + s, Math.sin(ang) * 3.2, 1) + 0.09 * ruido(x * 9, y * 9 + s, z * 9));
    let ny = y * r; if (ny < -0.66) ny = -0.66 + (ny + 0.66) * 0.2;
    p.setXYZ(i, x * r, ny, z * r);
  }
  g.computeVertexNormals();
  g.setAttribute("miolo", new T.Float32BufferAttribute(new Float32Array(p.count), 1));
  const m = materialMassa(id, { ...v, t: "creme" }, 512);
  m.map.repeat.set(3, 1); m.bumpMap.repeat.set(3, 1); m.bumpScale = 3.4;
  return new T.Mesh(g, m);
}
export function casquinha() {
  const c = document.createElement("canvas"), r = document.createElement("canvas");
  c.width = c.height = r.width = r.height = 1024;
  const a = c.getContext("2d"), b = r.getContext("2d");
  a.fillStyle = "#DE9A4B"; a.fillRect(0, 0, 1024, 1024); b.fillStyle = "#333"; b.fillRect(0, 0, 1024, 1024);
  ruidoSuave(a, 1024, 1024, "#B86E28", 200, 60, 0.3, sorteio("casca"));
  for (let k = -8; k < 16; k++) for (const d of [1, -1]) {
    const x = k * 128;
    for (const [q, cor, larg] of [[a, "#C98238", 34], [a, "#F0BC74", 22], [b, "#999", 34], [b, "#fff", 18]]) {
      q.strokeStyle = cor; q.lineWidth = larg; q.beginPath(); q.moveTo(x, 0); q.lineTo(x + d * 768, 1024); q.stroke();
    }
  }
  const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; const h = new T.CanvasTexture(r);
  for (const x of [t, h]) { x.wrapS = x.wrapT = T.RepeatWrapping; x.repeat.set(2, 1); x.anisotropy = 8; }
  const mat = new T.MeshStandardMaterial({ map: t, bumpMap: h, bumpScale: 9, roughness: 0.68, side: T.DoubleSide });
  const perfil = [];
  for (let i = 0; i <= 40; i++) { const t = i / 40; perfil.push(V2(0.05 + 0.87 * Math.pow(t, 0.92), -2.5 + 2.4 * t)); }
  perfil.push(V2(0.97, -0.08), V2(1.0, -0.02), V2(1.0, 0.1), V2(0.97, 0.14), V2(0.92, 0.12), V2(0.88, 0), V2(0.4, -1.1));
  const g = new T.LatheGeometry(perfil, 96), p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setY(i, (p.getY(i) + 2.5) / 2.6);
  return new T.Mesh(g, mat);
}

// ---------------------------------------------------------------- enfeites
const std = (cor, o = {}) => new T.MeshPhysicalMaterial({ color: cor, roughness: 0.35, clearcoat: 0.5, clearcoatRoughness: 0.2, ...o });
const FEITOS = {
  pequi() { // caroços amarelos dentro da casca verde
    const g = new T.Group();
    const r = (R, ox, oz) => {
      const q = new T.SphereGeometry(R, 40, 30), p = q.attributes.position;
      for (let i = 0; i < p.count; i++) { const n = 1 + (ruido(p.getX(i) * 5, p.getY(i) * 5, p.getZ(i) * 5) - 0.5) * 0.12; p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * 0.84, p.getZ(i) * n); }
      q.computeVertexNormals();
      const m = new T.Mesh(q, std("#FFB90F", { roughness: 0.5, clearcoat: 0.25, emissive: "#F29A00", emissiveIntensity: 0.18 })); m.position.set(ox, 0.12, oz); return m;
    };
    const casca = new T.Mesh(new T.SphereGeometry(0.72, 48, 24, 0, 6.3, 1.45, 1.7), std("#6FA62C", { roughness: 0.6, clearcoat: 0.1, side: T.DoubleSide }));
    const dentro = new T.Mesh(new T.SphereGeometry(0.64, 48, 24, 0, 6.3, 1.45, 1.7), std("#F6F0C4", { roughness: 0.8, clearcoat: 0, side: T.DoubleSide }));
    const borda = new T.Mesh(new T.RingGeometry(0.632, 0.716, 48), std("#DDE3A0", { side: T.DoubleSide, clearcoat: 0, roughness: 0.8 }));
    borda.rotation.x = -Math.PI / 2; borda.position.y = 0.083;
    g.add(casca, dentro, borda, r(0.5, 0, 0));
    return g;
  },
  morango() {
    const g = new T.Group(), q = new T.SphereGeometry(0.55, 48, 40), p = q.attributes.position;
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 0.55, f = 0.62 + 0.42 * Math.pow(Math.max(0, y + 1) / 2, 0.55); p.setXYZ(i, p.getX(i) * f, y * 0.7, p.getZ(i) * f); }
    q.computeVertexNormals();
    g.add(new T.Mesh(q, std("#E51B34", { emissive: "#A00018", emissiveIntensity: 0.2 })));
    const s = new T.InstancedMesh(new T.SphereGeometry(0.026, 8, 6), std("#FFD97A"), 90), o = new T.Object3D();
    for (let i = 0; i < 90; i++) {
      const y = 0.88 - (i / 90) * 1.72, a = i * 2.4, rr = Math.sqrt(Math.max(0, 1 - y * y)) * 0.55 * (0.62 + 0.42 * Math.pow((y + 1) / 2, 0.55));
      o.position.set(Math.cos(a) * rr, y * 0.7, Math.sin(a) * rr); o.scale.set(1, 1.5, 1); o.updateMatrix(); s.setMatrixAt(i, o.matrix);
    }
    g.add(s);
    for (let i = 0; i < 7; i++) { const f = folha(0.42, "#3E9A33"); f.position.y = 0.6; f.rotation.set(0, (i / 7) * 6.28, 0); f.children[0].rotation.z = -0.35; g.add(f); }
    return g;
  },
  limao() {
    const c = document.createElement("canvas"); c.width = c.height = 512; const x = c.getContext("2d");
    x.translate(256, 256); const disco = (r, cor) => { x.fillStyle = cor; x.beginPath(); x.arc(0, 0, r, 0, 6.3); x.fill(); };
    disco(256, "#5FA022"); disco(236, "#F4F8D4");
    for (let i = 0; i < 10; i++) { x.save(); x.rotate((i / 10) * 6.283); x.fillStyle = "#B7DB4E"; x.beginPath(); x.moveTo(16, 0); x.quadraticCurveTo(120, -72, 212, -56); x.quadraticCurveTo(226, 0, 212, 56); x.quadraticCurveTo(120, 72, 16, 0); x.fill(); x.fillStyle = "#D3EC83"; x.beginPath(); x.ellipse(140, -10, 56, 14, 0, 0, 6.3); x.fill(); x.restore(); }
    const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace;
    const face = std("#fff", { map: t, roughness: 0.22, clearcoat: 0.9 });
    const m = new T.Mesh(new T.CylinderGeometry(0.66, 0.66, 0.15, 64), [std("#5FA022", { roughness: 0.5 }), face, face]);
    m.rotation.x = Math.PI / 2; const g = new T.Group(); g.add(m); return g;
  },
  choco() {
    const g = new T.Group(), f = new T.Shape(); f.moveTo(-0.5, -0.36); f.lineTo(0.5, -0.36); f.lineTo(0.5, 0.36); f.lineTo(-0.5, 0.36);
    const mat = std("#4F2616", { roughness: 0.3 });
    g.add(new T.Mesh(new T.ExtrudeGeometry(f, { depth: 0.12, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 4 }), mat));
    for (const sx of [-0.25, 0.25]) { const b = new T.Mesh(new T.CylinderGeometry(0.24, 0.32, 0.12, 4, 1), mat); b.rotation.set(Math.PI / 2, Math.PI / 4, 0); b.position.set(sx, 0, 0.22); b.scale.z = 1; g.add(b); }
    return g;
  },
  bolha() {
    const g = new T.Group();
    g.add(new T.Mesh(new T.SphereGeometry(0.46, 48, 36), std("#35B4F2", { roughness: 0.08, clearcoat: 1, clearcoatRoughness: 0.03, emissive: "#0A7FD0", emissiveIntensity: 0.25 })));
    return g;
  },
  acai() {
    const g = new T.Group(), mat = std("#3B0F38", { roughness: 0.42, clearcoat: 0.35 });
    for (const [x, y, z, r] of [[0, 0, 0, 0.36], [0.55, 0.2, -0.1, 0.32], [0.2, 0.55, 0.1, 0.33]]) {
      const b = new T.Mesh(new T.SphereGeometry(r, 36, 28), mat); b.position.set(x, y, z); g.add(b);
      const t = new T.Mesh(new T.SphereGeometry(0.07, 12, 8), std("#8C6A4A")); t.position.set(x, y + r * 0.95, z); g.add(t);
    }
    const f = folha(0.8, "#4C9A3C"); f.position.set(-0.1, 0.25, -0.2); f.rotation.set(0.4, 2.6, 0.3); g.add(f);
    return g;
  },
};
function folha(t, cor) {
  const s = new T.Shape(); s.moveTo(0, 0); s.quadraticCurveTo(t * 0.45, t * 0.32, t, 0); s.quadraticCurveTo(t * 0.45, -t * 0.32, 0, 0);
  const q = new T.ShapeGeometry(s, 14), p = q.attributes.position;
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin((p.getX(i) / t) * 3.1) * t * 0.16 - Math.abs(p.getY(i)) * 0.35);
  q.computeVertexNormals();
  const m = new T.Mesh(q, std(cor, { side: T.DoubleSide, roughness: 0.5, clearcoat: 0.2 })); m.rotation.x = -Math.PI / 2;
  const g = new T.Group(); g.add(m); return g;
}
export function enfeite(tipo) { return (FEITOS[tipo] || FEITOS.bolha)(); }

export function criarRenderer(canvas, extra = {}) {
  const r = new T.WebGLRenderer({ canvas, alpha: true, antialias: true, ...extra });
  r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 0.98;
  return r;
}
export { T, ALT };
