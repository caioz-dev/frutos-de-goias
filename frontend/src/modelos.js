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

export function texturas(id, v, tam = 512, soCanvas = false) {
  const w = tam, h = tam * 2, k = tam / 512, rnd = sorteio(id);
  const novo = () => { const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const cCor = novo(), cRel = novo(), a = cCor.getContext("2d"), b = cRel.getContext("2d");
  a.fillStyle = v.c; a.fillRect(0, 0, w, h);
  b.fillStyle = "#808080"; b.fillRect(0, 0, w, h);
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
      // Uns pedaços ficam sob o gelo (borrados), outros chegam à superfície.
      const fundo = rnd() < 0.45;
      a.filter = `blur(${((fundo ? 5 : 1.2) * k).toFixed(1)}px)`;
      a.globalAlpha = fundo ? 0.16 : 0.32; des(a, mistura(cor, "#200800", 0.7), 2.5 * k, 1.16);
      a.globalAlpha = fundo ? 0.45 : forma === "pedaco" ? 0.82 : 0.96; des(a, cor, 0, 1);
      if (forma === "pedaco" && !fundo) { a.globalAlpha = 0.4; a.filter = `blur(${4 * k}px)`; des(a, mistura(cor, "#ffffff", 0.45), -5 * k, 0.45); }
      a.filter = "none"; a.globalAlpha = 1;
      if (!fundo) { b.filter = `blur(${2 * k}px)`; des(b, "#9c9c9c", 0, 1.08); des(b, "#b8b8b8", 0, 0.8); b.filter = "none"; }
    }
  }
  if (v.ponta) { // casca da melancia na base
    const g = a.createLinearGradient(0, h * 0.8, 0, h);
    g.addColorStop(0, v.c); g.addColorStop(0.12, "#fbf3d8"); g.addColorStop(0.34, "#d8eaa8"); g.addColorStop(0.42, v.ponta); g.addColorStop(1, v.ponta);
    a.fillStyle = g; a.fillRect(0, h * 0.8, w, h * 0.2);
  }
  gelo(id, v, a, b, w, h, k);
  const tx = (c, srgb) => {
    const t = new T.CanvasTexture(c);
    if (srgb) t.colorSpace = T.SRGBColorSpace;
    t.wrapS = t.wrapT = T.MirroredRepeatWrapping; t.anisotropy = 4;
    return t;
  };
  if (soCanvas) return { cor: cCor, relevo: cRel };
  const rel = tx(cRel, false);
  return { map: tx(cCor, true), bumpMap: rel, roughnessMap: rel };
}
// Texturas já prontas (abertura): a mesma coisa, vinda de arquivo.
export function texturasDeImagens(cor, relevo) {
  const [map, rel] = [cor, relevo].map((i) => { const t = new T.Texture(i); t.wrapS = t.wrapT = T.MirroredRepeatWrapping; t.anisotropy = 8; t.needsUpdate = true; return t; });
  map.colorSpace = T.SRGBColorSpace;
  return { map, bumpMap: rel, roughnessMap: rel };
}

// Passo final, pixel a pixel. Relevo: R = altura, G = aspereza.
//   agua:  cristais de gelo, manchas mais densas e geada por cima;
//   creme: grão fino com furinhos de ar e pouca geada;
//   casca: chocolate quase liso, com ondulação do banho.
function gelo(id, v, a, b, w, h, k) {
  const semente = sorteio(id + "gelo"), N = 256, tabela = new Float32Array(N * N);
  for (let i = 0; i < tabela.length; i++) tabela[i] = semente();
  const val = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y); let u = x - i, q = y - j; u = u * u * (3 - 2 * u); q = q * q * (3 - 2 * q);
    const X = i & 255, X1 = (i + 1) & 255, Y = (j & 255) * N, Y1 = ((j + 1) & 255) * N;
    const c = tabela[Y + X] + (tabela[Y + X1] - tabela[Y + X]) * u, d = tabela[Y1 + X] + (tabela[Y1 + X1] - tabela[Y1 + X]) * u;
    return c + (d - c) * q;
  };
  const fbm = (x, y, o) => { let s = 0, f = 0.5, t = 0; for (let i = 0; i < o; i++) { s += val(x, y) * f; t += f; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; f *= 0.5; } return s / t; };
  const pc = a.getImageData(0, 0, w, h), pr = b.getImageData(0, 0, w, h), C = pc.data, R = pr.data;
  const agua = v.t === "agua", casca = v.t === "casca", e = 1 / (k * 512);
  const lim = (x, i, s) => { const t = Math.min(1, Math.max(0, (x - i) / (s - i))); return t * t * (3 - 2 * t); };
  for (let y = 0, i = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) {
    const X = x * e, Y = y * e, rel = R[i] - 128;
    const grande = fbm(X * 3, Y * 3, 4), medio = fbm(X * 14 + 40, Y * 14, 3), fino = val(X * 150, Y * 150), pó = val(X * 330 + 7, Y * 330);
    let claro, branco, alt, asp;
    if (casca) {
      claro = 0.93 + (grande - 0.5) * 0.16; branco = lim(fbm(X * 26, Y * 26, 4), 0.62, 0.86) * 0.1;
      alt = (grande - 0.5) * 60 + (medio - 0.5) * 16 + (pó - 0.5) * 3 + rel * 0.9; asp = 0.6 + (medio - 0.5) * 0.35 + branco * 3;
    } else {
      // Agulhas de gelo: crista do ruído esticado em duas direções.
      const ag = 1 - Math.abs(val(X * 46 + Y * 18, Y * 95 - X * 12) * 2 - 1), ag2 = 1 - Math.abs(val(X * 90 - Y * 40 + 5, Y * 60 + X * 50) * 2 - 1);
      const agulha = Math.pow(ag, 6) * 0.6 + Math.pow(ag2, 7) * 0.5;
      const geada = lim(fbm(X * 5 + 3 + medio * 0.5 + Y * 1.7, Y * 5 - X * 2.1 + grande, 6) + (medio - 0.5) * 0.12 + (fino - 0.5) * 0.2 + Math.pow(Math.abs(Y / 2 - 0.5) * 2, 4) * 0.1, agua ? 0.52 : 0.6, 0.86);
      const furo = agua ? 0 : lim(val(X * 61 + medio * 2.2 + 11, Y * 61 + grande * 3), 0.86, 0.97);
      claro = agua ? 0.82 + grande * 0.3 + (medio - 0.5) * 0.18 - agulha * 0.05 : 0.93 + grande * 0.12 + (medio - 0.5) * 0.08 - furo * 0.14;
      branco = (agua ? agulha * 0.17 + geada * 0.4 * (0.6 + fino * 0.6) : geada * 0.09 * (0.5 + fino)) + (pó > 0.93 ? (agua ? 0.16 : 0.06) : 0);
      alt = (medio - 0.5) * (agua ? 46 : 34) + agulha * (agua ? 40 : 8) + (fino - 0.5) * 34 + (pó - 0.5) * 24 + geada * 20 - furo * 34 + rel * 1.1;
      asp = (agua ? 0.5 : 0.74) + geada * 0.4 + (medio - 0.5) * 0.3 - (rel > 8 ? 0.16 : 0);
    }
    branco = Math.min(branco, 0.62);
    for (let q = 0; q < 3; q++) C[i + q] = (C[i + q] * claro) * (1 - branco) + [246, 250, 252][q] * branco;
    R[i] = 128 + alt; R[i + 1] = Math.max(0, Math.min(1, asp)) * 255; R[i + 2] = 0;
  }
  a.putImageData(pc, 0, 0); b.putImageData(pr, 0, 0);
}

export function materialMassa(id, v, tam, prontas) {
  const casca = v.t === "casca", agua = v.t === "agua", tx = prontas || texturas(id, v, tam);
  const m = new T.MeshPhysicalMaterial({
    ...tx,
    bumpScale: casca ? 1.6 : agua ? 4.2 : 3.4,
    roughness: casca ? 0.62 : agua ? 0.84 : 0.92,
    clearcoat: casca ? 0.45 : 0, // verniz custa caro na placa de vídeo: só no chocolate
    clearcoatRoughness: 0.34,
    // Luz que atravessa a massa: brilho próprio na cor da textura.
    emissive: 0xffffff, emissiveMap: tx.map, emissiveIntensity: casca ? 0.05 : agua ? 0.2 : 0.17,
    envMapIntensity: 0.92,
  });
  // "miolo" = 1 nos vértices que viraram marca de mordida.
  const miolo = { value: new T.Color(v.i || mistura(v.c, "#ffffff", 0.3)) };
  m.onBeforeCompile = (s) => {
    s.uniforms.uMiolo = miolo;
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute float miolo; attribute float sombra; varying float vMiolo; varying float vSombra; varying vec3 vPos;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvMiolo = miolo; vSombra = sombra; vPos = position;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform vec3 uMiolo; varying float vMiolo; varying float vSombra; varying vec3 vPos;")
      .replace("#include <map_fragment>", "#include <map_fragment>\nfloat mi = smoothstep(.35,.75,vMiolo); diffuseColor.rgb *= mix(1., vSombra, 1.-mi);\n#ifdef USE_BUMPMAP\nfloat poro = texture2D(bumpMap, vPos.xz*.9 + vPos.y*.13).x; float poro2 = texture2D(bumpMap, vPos.zx*2.3 + .37).x;\n#else\nfloat poro = .5, poro2 = .5;\n#endif\nvec3 dentro = uMiolo * (.58 + poro*.5 + poro2*.32); diffuseColor.rgb = mix(diffuseColor.rgb, dentro, mi*.94);")
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance = mix(totalEmissiveRadiance*vSombra, dentro*.14, mi);");
  };
  m.customProgramCacheKey = () => "massa";
  return m;
}

// ---------------------------------------------------------------- picolé
const ALT = 3.1; // altura da massa
function geometriaMassa(paleta, seg, det) {
  const L = paleta ? 0.98 : 0.86, P = paleta ? 0.46 : 0.42, topo = paleta ? 0.26 : 0.5, base = 0.12;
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
  const pos = [], uv = [], ind = [], som = [];
  const n = 4.4;
  // Textura sem esticar nas laterais: u segue o contorno do picolé.
  const arco = [0], M = 400;
  const ponto = (t) => [L * Math.pow(Math.cos(t), 2 / n) || 0, P * Math.pow(Math.sin(t), 2 / 2.7) || 0];
  for (let i = 1; i <= M; i++) { const a = ponto(((i - 1) / M) * Math.PI / 2), b = ponto(Math.min((i / M) * Math.PI / 2, 1.5707)); arco.push(arco[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const uDe = (x) => { const q = Math.acos(Math.min(1, Math.pow(Math.abs(x), n / 2))) / (Math.PI / 2) * M, i = Math.min(M - 1, Math.floor(q)); const s = arco[M] - (arco[i] + (arco[i + 1] - arco[i]) * (q - i)); return 0.5 + (Math.sign(x) * s) / (ALT / 2); };
  for (const [y, r, g] of aneis) for (let j = 0; j <= seg; j++) {
    const t = (j / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
    let x = Math.sign(c) * Math.pow(Math.abs(c), 2 / n), z = Math.sign(s) * Math.pow(Math.abs(s), 2 / 2.7);
    // Sulcos verticais, como os da forma de picolé.
    const sulco = paleta ? 0 : Math.pow(0.5 + 0.5 * Math.cos(x * Math.PI * 3), 2.2) * (Math.abs(x) > 0.16 && Math.abs(x) < 0.99 ? 1 : 0) * g;
    z *= 1 - 0.15 * sulco;
    const u = uDe(g < 1 ? x * Math.min(1, r / 0.965) : x);
    x *= L * r; z *= P * r;
    // Nenhum picolé sai perfeito da forma.
    const irr = 1 + (ruido(x * 2.3 + 9, y * 1.7, z * 2.3) - 0.5) * 0.035 + (ruido(x * 7, y * 6 + 3, z * 7) - 0.5) * 0.014;
    x *= irr; z *= irr;
    som.push((1 - 0.24 * sulco) * (0.8 + 0.2 * Math.min(1, (y - y0) / 0.35)));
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
  geo.setAttribute("sombra", new T.Float32BufferAttribute(som, 1));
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
    matPalito = new T.MeshStandardMaterial({ map: t, roughness: 0.78, envMapIntensity: 0.8 });
    matPalito.onBeforeCompile = (s) => { // sombra da massa sobre o palito
      s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nvarying float vY;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvY = position.y;");
      s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vY;").replace("#include <map_fragment>", "#include <map_fragment>\ndiffuseColor.rgb *= 1. - vec3(.42,.47,.52) * exp(-max(0., 1.15 - vY) / .2);");
    };
  }
  const f = new T.Shape(), w = 0.185, h = 2.35;
  f.moveTo(-w, 0); f.lineTo(-w, h - w); f.absarc(0, h - w, w, Math.PI, 0, true); f.lineTo(w, 0); f.absarc(0, 0, w, 0, Math.PI, true);
  const g = CACHE.palito ||= new T.ExtrudeGeometry(f, { depth: 0.06, steps: 1, bevelSize: 0.025, bevelThickness: 0.025, bevelSegments: 3, curveSegments: 14 });
  const m = new T.Mesh(g, matPalito);
  m.position.set(0, -ALT / 2 - 1.15, -0.03);
  return m;
}

// Onde cada mordida acerta: x, y e raio.
export const MORDIDAS = [[0.52, 1.62, 0.92], [-0.55, 1.3, 1.05], [0.35, 0.55, 1.12], [-0.45, 0.05, 1.15], [0.15, -0.75, 1.5]];
export class Picole {
  constructor(id, v, { semPalito = false, seg = 112, det = 1, tam = 512, prontas = null } = {}) {
    this.id = id; this.v = v;
    this.grupo = new T.Group();
    this.base = massaBase(v.forma === "paleta", seg, det);
    this.massa = new T.Mesh(this.base, materialMassa(id, v, tam, prontas));
    this.grupo.add(this.massa); if (!semPalito) this.grupo.add(palito());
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
    if (n >= MORDIDAS.length) return null;
    const [x, y, r] = MORDIDAS[n];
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

// ---------------------------------------------------------------- embalagem
// Embalagem aberta, com o picolé saindo. Só é usada para fotografar o
// catálogo (estudio.js), então pode ser pesada. Cada linha tem suas cores.
const LINHAS = {
  "Tradicionais": { onda: "#003D1B", filete: "#FFD400", peso: 0 },
  "Premium": { onda: "#17120F", filete: "#D9A93F", peso: 0.12 },
  "Especiais": { onda: "#0B2A1C", filete: "#E3BE62", peso: 0.55 },
  "Kids": { onda: null, filete: "#FFD400", peso: 0.93, confete: true },
  "Paletas": { onda: "#121212", filete: "#D9A93F", peso: 0.9 },
  "Zero Açúcar": { onda: "#F4F7F6", filete: "#C9D3D0", peso: 0.5, claro: true },
};
function hsl(c, f) { const k = new T.Color(c), h = {}; k.getHSL(h, T.SRGBColorSpace); f(h); return "#" + k.setHSL(h.h, Math.min(1, h.s), Math.min(1, h.l), T.SRGBColorSpace).getHexString(); }
export function rotulo(prod, v, logo) {
  const W = 1024, H = 1500, c = document.createElement("canvas"); c.width = W; c.height = H;
  const x = c.getContext("2d"), L = LINHAS[prod.linha] || LINHAS.Tradicionais, rnd = sorteio(prod.nome);
  // Cor do sabor, clareada como no filme impresso.
  const marrom = (() => { const h = new T.Color(v.c).getHSL({}, T.SRGBColorSpace); return h.h < 0.11 && h.l < 0.5 && h.s < 0.75; })(), claro = marrom ? "#FFEFD2" : "#ffffff";
  const cor = hsl(v.t === "casca" && v.i && !/^#[567]/.test(v.i) ? v.i : v.c, (h) => { if (h.l > 0.8) { h.l = 0.82; h.s *= 0.75; } else if (h.l < 0.3) h.l = Math.max(h.l + 0.12, 0.3); });
  const base = mistura(cor, claro, L.peso);
  const g = x.createLinearGradient(0, 0, W * 0.8, H);
  g.addColorStop(0, mistura(base, claro, 0.12)); g.addColorStop(0.45, mistura(base, claro, 0.4)); g.addColorStop(1, base);
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  if (L.confete) for (let i = 0; i < 90; i++) {
    x.save(); x.translate(rnd() * W, rnd() * H); x.rotate(rnd() * 6.3); x.fillStyle = [cor, "#7FD3F7", "#FFD400", "#FF8AA5", "#78C850"][i % 5]; x.globalAlpha = 0.75;
    x.beginPath(); x.roundRect(-20, -5, 40, 10, 5); x.fill(); x.restore();
  }
  const curva = (d) => { x.beginPath(); x.moveTo(W + 10, 90 + d); x.bezierCurveTo(W * 0.86 - d, 520, W * 0.62 - d * 1.2, 760, W * 0.52 - d, 1040); x.bezierCurveTo(W * 0.44 - d, 1250, W * 0.26, 1330 - d, -10, 1385 - d); x.lineTo(-10, H + 10); x.lineTo(W + 10, H + 10); x.closePath(); };
  x.fillStyle = L.filete; curva(20); x.fill();
  const go = x.createLinearGradient(W * 0.4, 0, W, H), onda = L.onda || mistura(cor, "#200010", 0.18);
  go.addColorStop(0, mistura(onda, "#ffffff", L.claro ? 0 : 0.13)); go.addColorStop(1, onda);
  x.fillStyle = go; curva(0); x.fill();
  // Nome na vertical, como na barra da marca.
  if (prod.nome) {
    const lum = new T.Color(base).getHSL({}, T.SRGBColorSpace).l;
    let nome = prod.nome.replace(/^(Kids|Paleta) /, "");
    // Na linha Zero o selo já diz "ZERO"; fora dela, o nome precisa dizer.
    if (prod.linha === "Zero Açúcar") nome = nome.replace(/ Zero$/, "");
    let linhas = [nome];
    const partes = nome.split(" ");
    if (nome.length > 11 && partes.length > 1) {
      let melhor = 1, dif = 99;
      for (let i = 1; i < partes.length; i++) { const d = Math.abs(partes.slice(0, i).join(" ").length - partes.slice(i).join(" ").length); if (d <= dif) { dif = d; melhor = i; } }
      linhas = [partes.slice(0, melhor).join(" "), partes.slice(melhor).join(" ")];
    }
    x.save(); x.translate(W * 0.33, H * 0.415); x.rotate(-Math.PI / 2); x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = "round";
    let t = linhas.length > 1 ? 218 : 300; x.font = `${t}px "Bagel Fat One"`;
    const larg = Math.max(...linhas.map((l) => x.measureText(l).width)); t = Math.min(t, (t * 900) / larg); x.font = `${t}px "Bagel Fat One"`;
    linhas.forEach((l, i) => {
      const y = (i - (linhas.length - 1) / 2) * t * 0.92;
      x.strokeStyle = lum > 0.4 ? "rgba(255,255,255,.92)" : "rgba(0,0,0,.25)"; x.lineWidth = t * 0.14; x.strokeText(l, 0, y);
      x.fillStyle = prod.linha === "Kids" ? mistura(cor, "#300020", 0.15) : lum > 0.4 ? "#0A3A20" : "#fff"; x.fillText(l, 0, y);
    });
    x.restore();
    const selo = { Kids: "KIDS", Paletas: "PALETA", "Zero Açúcar": "ZERO", Premium: "Premium", Especiais: "Especial" }[prod.linha];
    if (selo) { x.save(); x.translate(W * 0.9, H * 0.55); x.rotate(-Math.PI / 2); x.font = '92px "Bagel Fat One"'; x.textAlign = "center"; x.fillStyle = L.claro ? "#0A7A3A" : prod.linha === "Kids" ? "#fff" : L.filete; x.fillText(selo, 0, 0); x.restore(); }
  }
  if (logo) { // etiqueta da logo, a mesma do topo do site
    const lw = 470, lh = (lw * logo.height) / logo.width; x.save(); x.shadowColor = "rgba(0,0,0,.35)"; x.shadowBlur = 24; x.shadowOffsetY = 8;
    x.beginPath(); x.roundRect(W * 0.45, H * 0.75, lw, lh, 28); x.fill(); x.shadowColor = "transparent"; x.clip(); x.drawImage(logo, W * 0.45, H * 0.75, lw, lh); x.restore();
  }
  return c;
}
const ALTP = 3.35; // altura do filme
export function embalagem(prod, v, logo) {
  const g = new T.Group(), paleta = v.forma === "paleta", s = sorteio(prod.nome + "filme")() * 40;
  const tex = new T.CanvasTexture(rotulo(prod, v, logo)); tex.colorSpace = T.SRGBColorSpace; tex.anisotropy = 16;
  const NU = 200, NV = 260, meia = paleta ? 1.2 : 1.1;
  const lado = (frente) => {
    const pos = [], uv = [], ind = [];
    for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) {
      const u = (i / NU) * 2 - 1, q = j / NV;
      const solda = Math.min(1, Math.max(0, (q - 0.065) / 0.2)), incha = Math.pow(Math.sin(solda * Math.PI * 0.5), 0.75);
      // Cheio, o filme fica mais estreito que na solda de baixo.
      let larg = meia * (1 - 0.05 * incha + 0.03 * Math.sin(q * 9 + s) * incha);
      let z = (paleta ? 0.6 : 0.55) * incha * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(u), 2.9)), 0.52);
      // Vincos: saem da solda em leque e somem no meio; no topo, a boca rasgada.
      const leque = Math.exp(-Math.pow((q - 0.12) / 0.11, 2)), ang = u * 5 + s;
      z += leque * incha * (0.5 - Math.abs(ruido(ang * 2.1, q * 3, 1) - 0.5) * 2.4) * 0.09;
      z += incha * (ruido(u * 1.6 + s, q * 2.2 + u * 1.2, 4) - 0.5) * 0.1;
      const dobra = 1 - Math.abs(ruido(u * 2.2 + q * 2.8 + s, q * 2.4 - u * 1.4, 8) * 2 - 1);
      z += incha * Math.pow(dobra, 4) * 0.05;
      const lateral = Math.exp(-Math.pow((Math.abs(u) - 0.97) / 0.1, 2));
      z += incha * lateral * (ruido(q * 22 + s, u > 0 ? 3 : 7, 2) - 0.5) * 0.09; larg += incha * (ruido(q * 13 + s, u > 0 ? 3 : 7, 6) - 0.5) * 0.045;
      if (q < 0.065) z = Math.sin(q * 420) * 0.011; // ranhuras da solda
      const boca = Math.exp(-Math.pow((1 - q) / 0.09, 2));
      z += boca * (0.05 + (ruido(u * 4 + s, 2, 3) - 0.5) * 0.2) * (1 - u * u);
      // Borda do rasgo e serrilha de baixo.
      let y = q * ALTP;
      if (j === NV || q > 0.9) y += ((q - 0.9) / 0.1) * ((ruido(u * 3.2 + s, frente ? 1 : 9, 1) - 0.5) * 0.42 + (ruido(u * 16, frente ? 2 : 5, s) - 0.5) * 0.09 + (frente ? 0 : 0.22));
      if (j === 0) y -= (Math.abs(((i / 6.25) % 1) - 0.5) * 2) * 0.075;
      pos.push(u * larg, y, frente ? z : -z * 0.9);
      uv.push(frente ? i / NU : 1 - i / NU, q * 0.985 + 0.005);
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = j * (NU + 1) + i, b = a + NU + 1; frente ? ind.push(a, a + 1, b, b, a + 1, b + 1) : ind.push(a, b, a + 1, b, b + 1, a + 1); }
    const q = new T.BufferGeometry(); q.setAttribute("position", new T.Float32BufferAttribute(pos, 3)); q.setAttribute("uv", new T.Float32BufferAttribute(uv, 2)); q.setIndex(ind); q.computeVertexNormals();
    return q;
  };
  const fora = new T.MeshPhysicalMaterial({ map: tex, roughness: 0.36, metalness: 0.12, clearcoat: 0.7, clearcoatRoughness: 0.16, envMapIntensity: 0.95 });
  const dentro = new T.MeshPhysicalMaterial({ color: "#D9DEDC", roughness: 0.34, metalness: 0.55, side: T.BackSide });
  for (const f of [true, false]) { const q = lado(f); for (const m of [fora, dentro]) { const k = new T.Mesh(q, m); k.castShadow = k.receiveShadow = true; g.add(k); } }
  g.position.y = -ALTP;
  return g;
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
  const som = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) { const y = p.getY(i), l = Math.hypot(p.getX(i), y, p.getZ(i)); som[i] = Math.min(1, 0.62 + 0.4 * Math.min(1, (y + 0.72) / 0.5)) * (0.82 + 0.18 * Math.min(1, Math.max(0, (l - 0.94) / 0.09))); }
  g.setAttribute("sombra", new T.Float32BufferAttribute(som, 1));
  const m = materialMassa(id, { ...v, t: "creme" }, 1024);
  for (const t of [m.map, m.bumpMap]) t.repeat.set(3, 1);
  m.bumpScale = 4;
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
let casquinhaFruta;
function pele() { // poros e manchas leves, para nada parecer plástico
  if (casquinhaFruta) return casquinhaFruta;
  const c = document.createElement("canvas"); c.width = c.height = 256; const x = c.getContext("2d"), im = x.createImageData(256, 256);
  for (let j = 0, i = 0; j < 256; j++) for (let k = 0; k < 256; k++, i += 4) {
    const n = 150 + (ruido(k / 26, j / 26, 1) - 0.5) * 90 + (ruido(k / 7, j / 7, 5) - 0.5) * 60 + (ruido(k / 2.1, j / 2.1, 9) - 0.5) * 60;
    im.data[i] = im.data[i + 1] = im.data[i + 2] = n; im.data[i + 3] = 255;
  }
  x.putImageData(im, 0, 0);
  const t = new T.CanvasTexture(c); t.wrapS = t.wrapT = T.MirroredRepeatWrapping; t.repeat.set(3, 2);
  return (casquinhaFruta = t);
}
const std = (cor, { clearcoat = 0.5, ...o } = {}) => (clearcoat > 0.2
  ? new T.MeshPhysicalMaterial({ color: cor, roughness: 0.35, clearcoat, clearcoatRoughness: 0.2, ...o })
  : new T.MeshStandardMaterial({ color: cor, roughness: 0.35, ...o }));
const FEITOS = {
  pequi() { // caroços amarelos dentro da casca verde
    const g = new T.Group();
    const r = (R, ox, oz) => {
      const q = new T.SphereGeometry(R, 40, 30), p = q.attributes.position;
      for (let i = 0; i < p.count; i++) { const n = 1 + (ruido(p.getX(i) * 5, p.getY(i) * 5, p.getZ(i) * 5) - 0.5) * 0.12; p.setXYZ(i, p.getX(i) * n, p.getY(i) * n * 0.84, p.getZ(i) * n); }
      q.computeVertexNormals();
      const m = new T.Mesh(q, std("#FFB405", { roughness: 0.8, clearcoat: 0.12, emissive: "#F29A00", emissiveIntensity: 0.2, bumpMap: pele(), bumpScale: 5, roughnessMap: pele() })); m.position.set(ox, 0.12, oz); return m;
    };
    const casca = new T.Mesh(new T.SphereGeometry(0.72, 48, 24, 0, 6.3, 1.45, 1.7), std("#6B9A34", { roughness: 0.95, clearcoat: 0.05, bumpMap: pele(), bumpScale: 4, roughnessMap: pele(), side: T.DoubleSide }));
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
    g.add(new T.Mesh(q, std("#DB1830", { emissive: "#A00018", emissiveIntensity: 0.18, roughness: 0.55, clearcoat: 0.35, bumpMap: pele(), bumpScale: 3, roughnessMap: pele() })));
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
    const mat = std("#4B2212", { roughness: 0.75, clearcoat: 0.25, bumpMap: pele(), bumpScale: 1.6, roughnessMap: pele() });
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
    const g = new T.Group(), mat = std("#34102F", { roughness: 1, clearcoat: 0.12, bumpMap: pele(), bumpScale: 2.5, roughnessMap: pele() });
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
