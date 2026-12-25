// Página inicial. Três partes independentes, um só laço de animação:
//   1. abertura: roda de picolés 3D (arrastar, arremessar, morder);
//   2. pingos: a cor do sabor derrete sobre a seção de baixo;
//   3. casquinha: bolas de sorvete empilhadas com mola.
// Sem placa de vídeo, a abertura usa a versão leve: a mesma cena e os mesmos
// movimentos, com imagens prontas no lugar do 3D.
import { T, Picole, enfeite, criarRenderer, ambiente, sorteio, texturasDeImagens, MORDIDAS } from "./modelos.js";

const CALMO = matchMedia("(prefers-reduced-motion: reduce)");
const $ = (s, r = document) => r.querySelector(s);
const limita = (v, a, b) => Math.min(b, Math.max(a, v));
const versao = (img) => (img.src.split("?")[1] ? "?" + img.src.split("?")[1] : "");

class Mola {
  constructor(v = 0, k = 170, c = 18) { this.v = this.alvo = v; this.vel = 0; this.k = k; this.c = c; }
  passo(dt) {
    if (CALMO.matches) { this.v = this.alvo; this.vel = 0; return this.v; }
    this.vel += ((this.alvo - this.v) * this.k - this.vel * this.c) * dt;
    return (this.v += this.vel * dt);
  }
  get parada() { return Math.abs(this.vel) < 0.002 && Math.abs(this.alvo - this.v) < 0.002; }
}

// ---------------------------------------------------------------- laço
const partes = [];
let antes = 0, rodando = false;
function acordar() {
  if (rodando) return;
  rodando = true;
  requestAnimationFrame((t) => { antes = t - 16; laco(t); });
}
function laco(t) {
  const real = t - antes, dt = Math.min(real / 1000, 0.05); antes = t;
  // Nada na tela: o laço para e só volta quando uma parte aparecer.
  if (!partes.some((p) => p.visivel)) { rodando = false; return; }
  for (const p of partes) if (p.visivel) {
    p.cadencia?.(real);
    // Passos curtos deixam as molas estáveis mesmo com o celular lento.
    for (let r = dt; r > 0; r -= 1 / 90) p.fisica?.(Math.min(r, 1 / 90));
    p.quadro(dt, t / 1000);
  }
  requestAnimationFrame(laco);
}
function registrar(el, p) {
  p.visivel = false; partes.push(p);
  new IntersectionObserver((e) => { p.visivel = e[e.length - 1].isIntersecting; if (p.visivel) acordar(); }, { rootMargin: "0px" }).observe(el);
}

// Posições medidas só quando a página muda de tamanho. Perguntar a cada quadro
// obrigaria o navegador a recalcular a página inteira.
const medidas = [];
function medirSempreQueMudar(f) { medidas.push(f); f(); }
new ResizeObserver(() => medidas.forEach((f) => f())).observe(document.body);
const topoDe = (el) => el.getBoundingClientRect().top + scrollY;

// ---------------------------------------------------------------- calda
// Contorno de calda escorrendo: pingos arredondados e vãos em arco.
function calda(w, base, gotas, topo = -400) {
  let d = `M0,${topo}V${base.toFixed(1)}`, x = 0;
  const soma = gotas.reduce((a, g) => a + g.l + g.v, 0), f = w / soma;
  for (const g of gotas) {
    const v = g.v * f, l = g.l * f, c = Math.max(g.h, 0);
    d += `A${v / 2},${Math.min(v / 2, c * 0.6 + 1).toFixed(1)} 0 0 1 ${(x + v).toFixed(1)},${base.toFixed(1)}`;
    d += `V${(base + c).toFixed(1)}A${(l / 2).toFixed(1)},${(l / 2).toFixed(1)} 0 0 0 ${(x + v + l).toFixed(1)},${(base + c).toFixed(1)}V${base.toFixed(1)}`;
    x += v + l;
  }
  return d + `V${topo}Z`;
}
function criarGotas(semente, w) {
  const r = sorteio(semente), n = Math.round(limita(w / 105, 5, 15));
  return Array.from({ length: n }, () => ({ l: 34 + r() * 46, v: 20 + r() * 34, t: 0.15 + Math.pow(r(), 1.6) * 0.85, h: 0, mola: new Mola(0, 60, 9) }));
}

// ---------------------------------------------------------------- 1. abertura
const pingosEl = $("[data-pingos]");
const abertura = $("[data-abertura]");
if (abertura) iniciarAbertura(abertura);

function iniciarAbertura(sec) {
  const tela = $("[data-tela]", sec), foto = $("[data-foto]", sec), nome = $("[data-nome-gigante]", sec);
  const sabores = JSON.parse(tela.dataset.sabores), N = sabores.length;
  const cortina = $(".abertura__cortina path", sec), atualSR = $("[data-sabor-atual]", sec);
  const contorno = nome.cloneNode(); contorno.classList.add("abertura__nome--contorno"); nome.after(contorno);
  let W = 1, H = 1, estreito = false, atual = -1, transicao = null, gotasCortina = [];

  function escreverNome(texto, animar) {
    for (const el of [nome, contorno]) {
      el.textContent = "";
      texto.split(" ").forEach((p, i, todas) => {
        const b = document.createElement("b");
        for (const letra of p) { const s = document.createElement("i"); s.textContent = letra; b.append(s); }
        el.append(b);
        if (i < todas.length - 1) el.append(estreito ? document.createElement("br") : "\u00a0");
      });
    }
    ajustarNome();
    if (animar && !CALMO.matches) for (const el of [nome, contorno]) el.querySelectorAll("i").forEach((s, i) =>
      s.animate([{ transform: "translateY(-.55em) scaleY(1.35)", opacity: 0 }, { transform: "none", opacity: 1 }],
        { duration: 620, delay: i * 28, easing: "cubic-bezier(.2,1.5,.4,1)", fill: "backwards" }));
  }
  function ajustarNome() {
    nome.style.fontSize = "100px";
    let larg = 0; nome.querySelectorAll("b").forEach((b) => { larg = estreito ? Math.max(larg, b.offsetWidth) : larg + b.offsetWidth + 24; });
    const linhas = estreito ? nome.querySelectorAll("b").length : 1;
    const px = Math.min((W * (estreito ? 0.93 : 0.9)) / larg * 100, (H * (estreito ? 0.36 : 0.56)) / linhas);
    nome.style.fontSize = contorno.style.fontSize = px + "px";
  }
  function medir() {
    W = sec.clientWidth; H = sec.clientHeight; const e = W <= 760;
    if (e !== estreito && atual >= 0) { estreito = e; escreverNome(sabores[atual].nome); } else { estreito = e; ajustarNome(); }
  }

  function trocar(i, animar = true) {
    if (i === atual) return;
    atual = i;
    const s = sabores[i], a = s.v.abre;
    atualSR.textContent = s.nome;
    if (animar && !CALMO.matches) {
      if (transicao) sec.style.setProperty("--campo", transicao.cor);
      gotasCortina = criarGotas(s.visual + i, W);
      transicao = { cor: a.campo, t: 0, nome: s.nome, letra: a.letra, texto: a.texto };
      cortina.setAttribute("fill", a.campo);
    } else {
      escreverNome(s.nome);
      sec.style.setProperty("--campo", a.campo);
      sec.style.setProperty("--letra", a.letra); sec.style.setProperty("--letra-texto", a.texto);
    }
    pingosEl?.style.setProperty("--campo", a.campo);
    $('meta[name="theme-color"]')?.setAttribute("content", a.campo);
    foto.src = tela.dataset.imagens + "abertura/" + s.visual + ".webp";
    cena?.enfeitar(a.enfeite);
  }

  const pos = new Mola(0, 95, 15.5);
  const passo = (d) => { pos.alvo = Math.round(pos.alvo) + d; cena || trocar(((Math.round(pos.alvo) % N) + N) % N); };
  sec.querySelectorAll("[data-passo]").forEach((b) => b.addEventListener("click", () => passo(+b.dataset.passo)));
  $("[data-controles]", sec).hidden = false;

  let cena = null;
  medir(); trocar(0, false);
  document.fonts?.ready.then(ajustarNome);
  // No celular a barra do navegador some e volta ao rolar; isso dispara
  // "resize" sem mudar o tamanho da abertura, e aí não há nada a refazer.
  new ResizeObserver(() => { if (sec.clientWidth !== W || sec.clientHeight !== H) { medir(); cena?.medir(); } }).observe(sec);

  // ?3d e ?leve na URL forçam um dos modos (para testar).
  const url = new URLSearchParams(location.search);
  const acelerado = () => !!document.createElement("canvas").getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  try { cena = criarCena(url.has("leve") || !(url.has("3d") || acelerado())); } catch (e) { cena = criarCena(true); }
  const quadroCortina = (dt) => {
    if (!transicao) return;
    transicao.t += dt / 0.95;
    const t = transicao.t, e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
    gotasCortina.forEach((g) => { g.h = Math.sin(Math.min(t, 1) * Math.PI) * g.t * H * 0.42; });
    cortina.setAttribute("d", calda(W, -40 + e * (H + 60), gotasCortina));
    // As letras trocam quando a calda passa por elas.
    if (transicao.nome && t > 0.42) { sec.style.setProperty("--letra", transicao.letra); escreverNome(transicao.nome, true); transicao.nome = null; }
    if (t > 0.74) sec.style.setProperty("--letra-texto", transicao.texto);
    if (t >= 1) { sec.style.setProperty("--campo", transicao.cor); cortina.setAttribute("d", ""); transicao = null; }
  };
  registrar(sec, {
    cadencia: (ms) => cena?.cadencia(ms),
    fisica: (dt) => { if (!cena?.agarrado) pos.passo(dt); cena?.fisica(dt); },
    quadro: (dt, t) => {
      const i = ((Math.round(pos.v) % N) + N) % N;
      if (cena) trocar(i);
      quadroCortina(dt); cena?.quadro(dt, t);
    },
  });

  // ---- Pintores: recebem posições em unidades da cena e desenham.
  function pintor3d() {
    const r = criarRenderer(tela, { powerPreference: "high-performance" });
    const mundo = new T.Scene(); mundo.environment = ambiente(r);
    const luz = new T.DirectionalLight(0xffffff, 1.7); luz.position.set(-4, 4, 5); mundo.add(luz);
    const cam = new T.PerspectiveCamera(24, 1, 0.1, 60); cam.position.set(0, 0, 14);
    const roda = new T.Group(); mundo.add(roda);
    let pronto = Infinity;
    const folga = () => new Promise((ok) => (window.requestIdleCallback ? requestIdleCallback(ok, { timeout: 400 }) : setTimeout(ok, 30)));
    const compilar = (o) => r.compileAsync(o, cam, mundo).catch(() => {});
    const modelos = {};
    const imagem = (arq) => { const i = new Image(); i.src = tela.dataset.imagens + "abertura/" + arq + ".webp"; return i.decode().then(() => i); };
    const criar = async (s) => {
      const prontas = texturasDeImagens(...await Promise.all([imagem(s.visual + "-cor"), imagem(s.visual + "-relevo")]));
      for (const t of new Set(Object.values(prontas))) { await folga(); r.initTexture(t); }
      await folga();
      const p = new Picole(s.visual, s.v, { seg: 120, det: 1, prontas });
      const eixo = new T.Group(); eixo.add(p.grupo); p.grupo.position.y = 0.55;
      p.por = (ver, x, y, z, rx, ry, rz) => { eixo.visible = ver; eixo.position.set(x, y, z); eixo.rotation.set(rx, ry, rz); };
      p.soPalito = () => { p.massa.visible = false; };
      await compilar(eixo);
      roda.add(eixo);
      return p;
    };
    const MAX = 60, mig = new T.InstancedMesh(new T.IcosahedronGeometry(0.1, 0), new T.MeshStandardMaterial({ roughness: 0.5 }), MAX);
    mig.frustumCulled = false; mundo.add(mig);
    const o3 = new T.Object3D(), cor = new T.Color();
    for (let i = 0; i < MAX; i++) { o3.scale.setScalar(0); o3.updateMatrix(); mig.setMatrixAt(i, o3.matrix); mig.setColorAt(i, cor); }
    let niveis = [1], nivel = 0;
    const nitidez = () => { r.setPixelRatio(niveis[nivel]); r.setSize(W, H, false); };
    return {
      classe: "tem3d", criar, MAX,
      async preparar(tipo) { if (!modelos[tipo]) { await folga(); modelos[tipo] = enfeite(tipo); await compilar(modelos[tipo]); } },
      enfeite(tipo) {
        const g = (modelos[tipo] ||= enfeite(tipo)).clone(); g.scale.setScalar(0.001); mundo.add(g);
        return { por(x, y, z, s, rx, ry, rz) { g.scale.setScalar(s); g.position.set(x, y, z); g.rotation.set(rx, ry, rz); }, sumir() { mundo.remove(g); } };
      },
      tingir(k, c) { mig.setColorAt(k, cor.set(c)); mig.instanceColor.needsUpdate = true; },
      migalhas(graos, vivos) {
        if (!vivos && !mig.visible) return;
        graos.forEach((g, i) => { o3.position.copy(g.p); o3.rotation.set(g.vida * 5 + i, g.vida * 3, i); o3.scale.setScalar(g.vida > 0 ? g.s * Math.min(g.vida * 3, 1) : 0); o3.updateMatrix(); mig.setMatrixAt(i, o3.matrix); });
        mig.instanceMatrix.needsUpdate = true; mig.visible = vivos;
      },
      medir() {
        niveis = [estreito ? 2 : 1.75, 1.4, 1.1, 0.85].map((n) => Math.min(n, devicePixelRatio || 1)).filter((n, i, v) => !i || n < v[i - 1]);
        nivel = Math.min(nivel, niveis.length - 1); nitidez();
        cam.aspect = W / H; cam.fov = estreito ? 31 : 24;
        cam.setViewOffset(W, H, 0, desvio() * H, W, H);
        cam.updateProjectionMatrix();
      },
      // Devolve false quando não há mais o que aliviar.
      aliviar(media) {
        if (nivel >= niveis.length - 1) return false;
        nivel = media > 60 ? niveis.length - 1 : nivel + 1; nitidez();
        return true;
      },
      desenhar() { r.render(mundo, cam); },
      fim() { r.dispose(); },
      aoPerder(f) { tela.addEventListener("webglcontextlost", f, { once: true }); },
    };
  }

  // Versão leve: imagens dos mesmos modelos, movidas por CSS.
  function pintorLeve() {
    const palco = document.createElement("div"); palco.className = "abertura__leve"; palco.setAttribute("aria-hidden", "true"); tela.after(palco);
    const base = tela.dataset.imagens + "abertura/", GRAU = 180 / Math.PI;
    const foto = (arq) => { const i = new Image(); i.alt = ""; i.decoding = "async"; i.src = base + arq + ".webp"; return i; };
    let px = 1;
    // Coloca um elemento na cena; `alt` é a altura da imagem em unidades.
    const por = (el, x, y, z, s, rz) => {
      const f = 14 / (14 - z), t = `translate3d(${(W / 2 + (x * f) / px).toFixed(1)}px,${(H * (0.5 - desvio()) - (y * f) / px).toFixed(1)}px,0) rotate(${(-rz * GRAU).toFixed(2)}deg) scale(${Math.max(s * f, 0).toFixed(3)})`;
      if (el.t !== t) el.style.transform = el.t = t;
    };
    const MAX = 12, graos = Array.from({ length: MAX }, () => { const d = document.createElement("i"); d.hidden = true; palco.append(d); return d; });
    return {
      classe: "temleve", MAX,
      async criar(s) {
        const el = document.createElement("div"), fases = [foto(s.visual), ...[1, 2, 3, 4].map((n) => foto(`${s.visual}-m${n}`)), foto("palito")];
        el.className = "abertura__picole"; await fases[0].decode(); el.append(fases[0]); palco.append(el);
        fases.slice(1).forEach((f) => f.decode().catch(() => {}));
        let n = 0, ultimaZ = null;
        const fase = (k) => { if (el.firstChild !== fases[k]) el.replaceChildren(fases[k]); };
        return {
          v: s.v,
          morder() { const m = MORDIDAS[n]; if (!m) return null; n++; return { x: m[0], y: m[1], r: m[2], f: 0 }; },
          aplicar() { fase(n); }, soPalito() { fase(5); }, inteiro() { n = 0; fase(0); },
          get acabou() { return n >= MORDIDAS.length; },
          por(ver, x, y, z, rx, ry, rz) {
            if (el.hidden === ver) el.hidden = !ver;
            if (!ver) return;
            const zi = 50 + Math.round(z * 4); if (zi !== ultimaZ) el.style.zIndex = ultimaZ = zi;
            por(el, x, y - 0.07, z, 1, rz);
          },
        };
      },
      async preparar(tipo) { await Promise.all([0, 1].map((k) => foto(`enfeite-${tipo}-${k}`).decode().catch(() => {}))); },
      enfeite(tipo, i) {
        const el = foto(`enfeite-${tipo}-${i % 2}`); el.className = "abertura__enfeite"; palco.append(el);
        let z0 = null;
        return { por(x, y, z, s, rx, ry, rz) { if (z0 === null) el.style.zIndex = z0 = 50 + Math.round(z * 4); por(el, x, y, z, s, rz + (rx - 0.4) * 0.5); }, sumir() { el.remove(); } };
      },
      tingir(k, c) { graos[k].style.background = c; },
      migalhas(lista) { lista.forEach((g, k) => { const d = graos[k], v = g.vida > 0; if (d.hidden === v) d.hidden = !v; if (v) por(d, g.p.x, g.p.y, g.p.z, g.s * Math.min(g.vida * 3, 1), g.vida * 5 + k); }); },
      medir() { px = escala(); palco.style.setProperty("--u", 1 / px + "px"); },
      // Aparelho muito fraco: tira o balanço contínuo e só move o que a pessoa mexer.
      aliviar() { if (calmaria) return true; calmaria = true; return true; },
      desenhar() {}, fim() { palco.remove(); }, aoPerder() {},
    };
  }
  let calmaria = false;
  // No celular o picolé sobe para dar lugar ao texto.
  function desvio() { return estreito ? 0.125 : 0.03; }
  // Unidades da cena por pixel, na distância do picolé do meio.
  function escala() { return (2 * Math.tan(((estreito ? 31 : 24) * Math.PI) / 360) * 14) / H; }

  // ---- Cena: roda, molas, mordidas e arrasto; igual nos dois pintores.
  function criarCena(leve) {
    const P = leve ? pintorLeve() : pintor3d(), itens = [], fimCena = new AbortController(), ouvir = { signal: fimCena.signal };
    let enfeites = [], saindo = [], pronto = Infinity;
    const criar = async (i) => {
      const p = await P.criar(sabores[i]);
      p.sobe = new Mola(-7, 80, 12); p.sobe.alvo = 0;
      p.giro = new Mola(0, 120, 9); p.inclina = new Mola(0, 60, 14); p.anim = null; p.volta = 0;
      itens[i] = p;
    };
    // O primeiro sabor aparece logo; os outros entram em fila, sem travar a tela.
    (async () => {
      for (const i of new Set([0, 1 % N, N - 1, ...Array(N).keys()])) try { await criar(i); } catch (e) { /* sem a imagem, este sabor fica de fora */ }
      // Frutas e enfeites de todos os sabores, prontos antes do primeiro clique.
      for (const s of sabores) await P.preparar(s.v.abre.enfeite);
      pronto = performance.now();
    })();

    // Enfeites (fruta, chocolate, bolhas) em volta do picolé.
    const LUGARES = [[-2.35, 1.75, -0.6, 0.85], [2.5, 1.55, -0.8, 0.72], [-2.05, -0.35, 1.5, 0.5], [2.0, -0.75, 1.8, 0.74], [-5.3, 2.2, -2.6, 0.9], [5.9, -1.3, -2.4, 0.9], [1.35, 2.15, 1.4, 0.36]];
    function enfeitar(tipo) {
      saindo.push(...enfeites); enfeites.forEach((e) => { e.esc.alvo = 0; e.vy = 2 + Math.random() * 3; });
      enfeites = LUGARES.slice(0, estreito ? 5 : 7).map(([x, y, z, s], i) => {
        return { g: P.enfeite(tipo, i), x, y, z, s, i, esc: new Mola(0, 90 - i * 6, 9), vy: 0, atraso: 0.12 + i * 0.05, rot: [i * 1.3, i * 2.1, i * 0.7], px: new Mola(0, 40, 7), py: new Mola(0, 40, 7) };
      });
    }

    // Migalhas da mordida.
    const graos = Array.from({ length: P.MAX }, () => ({ vida: 0, p: new T.Vector3(), v: new T.Vector3(), s: 1 }));
    let proximo = 0;

    const rato = { x: 0, y: 0 }, incX = new Mola(0, 60, 11), incY = new Mola(0, 60, 11);
    let agarrado = false, x0 = 0, xAnt = 0, tAnt = 0, vel = 0, andou = 0, p0 = 0, vy0 = 0;
    const largura = () => (estreito ? 2.9 : 4.7);
    let px = 1, soma = 0, conta = 0, ruins = 0;
    // Se o aparelho não dá conta, a nitidez do 3D baixa aos poucos até ficar
    // liso. Em último caso, entra a versão leve.
    const fixo = !leve && url.has("3d");
    function cadencia(ms) {
      if (fixo || performance.now() < pronto + 1200 || ms > 1500) return;
      soma += ms; conta++;
      if (conta < 24 && soma < 1500) return;
      const media = soma / conta; soma = conta = 0;
      if (media > (leve ? 45 : 22) && P.aliviar(media)) return;
      if (media > 50 && !leve) { if (++ruins >= 2) desistir(); } else ruins = 0;
    }
    function desistir() {
      fimCena.abort(); P.fim(); pos.vel = 0; pos.v = pos.alvo = Math.round(pos.alvo);
      cena = criarCena(true);
    }

    function medirCena() {
      px = escala(); P.medir();
    }
    medirCena();

    tela.addEventListener("pointerdown", (e) => {
      if (e.button) return;
      agarrado = true; andou = 0; vel = 0; x0 = xAnt = e.clientX; vy0 = e.clientY; tAnt = e.timeStamp; p0 = pos.v; pos.vel = 0;
      tela.setPointerCapture(e.pointerId); tela.classList.add("agarrado");
    }, ouvir);
    tela.addEventListener("pointermove", (e) => {
      const b = sec.getBoundingClientRect();
      rato.x = ((e.clientX - b.left) / W) * 2 - 1; rato.y = ((e.clientY - b.top) / H) * 2 - 1;
      if (!agarrado) return;
      andou = Math.max(andou, Math.hypot(e.clientX - x0, e.clientY - vy0));
      pos.v = pos.alvo = p0 - ((e.clientX - x0) * px) / largura();
      const dt = Math.max(e.timeStamp - tAnt, 1);
      vel = vel * 0.6 + ((-(e.clientX - xAnt) * px) / largura() / dt) * 1000 * 0.4;
      xAnt = e.clientX; tAnt = e.timeStamp;
    }, ouvir);
    const soltar = (e) => {
      if (!agarrado) return;
      agarrado = false; tela.classList.remove("agarrado");
      if (e.timeStamp - tAnt > 90) vel = 0;
      pos.alvo = Math.round(limita(pos.v + vel * 0.28, p0 - 3, p0 + 3)); pos.vel = vel;
      if (e.type === "pointerup" && andou < 7) {
        const lado = (e.clientX - sec.getBoundingClientRect().left - W / 2) * px;
        if (Math.abs(lado) > largura() * 0.55) passo(Math.sign(lado)); else morder();
      }
    };
    tela.addEventListener("pointerup", soltar, ouvir); tela.addEventListener("pointercancel", soltar, ouvir);
    $("[data-morder]", sec).addEventListener("click", morder, ouvir);

    function morder() {
      const p = itens[((Math.round(pos.alvo) % N) + N) % N];
      if (!p || p.anim || p.volta) return;
      const b = p.morder(); if (!b) return;
      p.anim = { b, t: 0 }; p.inclina.alvo = 0.34; // mostra o miolo
      p.giro.vel += b.x > 0 ? 3.2 : -3.2; p.sobe.vel -= 5;
      const miolo = p.v.i || p.v.c;
      for (let i = 0; i < (leve ? 6 : 13); i++) {
        const g = graos[proximo], k = proximo; proximo = (proximo + 1) % P.MAX;
        g.vida = 1.5; g.s = 0.4 + Math.random() * 1.1;
        g.p.set(b.x * 0.8 + (Math.random() - 0.5) * 0.7, b.y - b.r * 0.75 + 0.55 + Math.random() * 0.3, 0.45);
        g.v.set((Math.random() - 0.5) * 4 + b.x * 2, 1.5 + Math.random() * 3.2, 1 + Math.random() * 2);
        P.tingir(k, Math.random() < 0.5 ? p.v.c : miolo);
      }
    }

    const c = {
      get agarrado() { return agarrado; },
      medir: medirCena, enfeitar, cadencia,
      fisica(dt) {
        incX.alvo = rato.x; incY.alvo = rato.y; incX.passo(dt); incY.passo(dt);
        for (const p of itens) if (p) { p.sobe.passo(dt); p.giro.passo(dt); }
        for (const e of enfeites) { if ((e.atraso -= dt) < 0) e.esc.alvo = 1; e.esc.passo(dt); e.px.alvo = -rato.x * e.z * 0.13; e.py.alvo = rato.y * e.z * 0.1; e.px.passo(dt); e.py.passo(dt); }
        for (const e of saindo) { e.esc.passo(dt); e.vy -= 26 * dt; e.y += e.vy * dt; }
        for (const g of graos) if (g.vida > 0) { g.vida -= dt; g.v.y -= 15 * dt; g.p.addScaledVector(g.v, dt); }
      },
      quadro(dt, t) {
        const anda = CALMO.matches || calmaria ? 0 : 1;
        itens.forEach((p, i) => {
          if (!p) return;
          let d = (((i - pos.v) % N) + N) % N; if (d > N / 2) d -= N;
          const a = Math.abs(d);
          p.por(a < 2.6, d * largura() * (1 - a * 0.05), p.sobe.v + (estreito ? -0.28 : 0.85) * Math.min(a, 1.4) + Math.sin(t * 1.15 + i) * 0.07 * anda, -Math.pow(a, 1.15) * 3.4,
            incY.v * 0.16 + p.inclina.passo(dt), incX.v * 0.42 - d * 0.55 + Math.sin(t * 0.7 + i) * 0.1 * anda - 0.22, -0.12 - d * 0.1 + p.giro.v * 0.14);
          if (p.anim) {
            p.anim.t += dt / (CALMO.matches ? 0.01 : 0.13); p.anim.b.f = Math.min(p.anim.t, 1); p.aplicar();
            if (p.anim.t >= 1) { p.anim = null; if (p.acabou) { p.soPalito(); p.volta = 0.9; } }
          }
          if (p.volta > 0) { // só o palito: cai e volta inteiro
            p.volta -= dt;
            if (p.volta < 0.45) p.sobe.alvo = -8;
            if (p.volta <= 0) { p.volta = 0; p.inteiro(); p.inclina.alvo = 0; p.sobe.v = -7; p.sobe.vel = 0; p.sobe.alvo = 0; }
          }
        });
        const gx = estreito ? 0.66 : 1;
        for (const e of [...enfeites, ...saindo]) {
          const s = Math.max(e.esc.v, 0.001) * e.s * (estreito ? 0.62 : 1);
          e.g.por(e.x * gx + e.px.v, e.y + e.py.v + Math.sin(t * 0.9 + e.i * 2) * 0.13 * anda, e.z, s,
            e.rot[0] * 0.35 + 0.4 + Math.sin(t * 0.5 + e.i) * 0.3 * anda, e.rot[1] + t * 0.22 * anda, e.rot[2] * 0.4);
        }
        saindo = saindo.filter((e) => { if (e.y < -9 || e.esc.v < 0.01) { e.g.sumir(); return false; } return true; });
        P.migalhas(graos, graos.some((g) => g.vida > 0));
        P.desenhar();
        if (!mostrou && itens[((Math.round(pos.alvo) % N) + N) % N]) { mostrou = true; sec.classList.remove("tem3d", "temleve"); sec.classList.add(P.classe); }
      },
    };
    let mostrou = false;
    enfeitar(sabores[Math.max(atual, 0)].v.abre.enfeite);
    P.aoPerder(desistir);
    return c;
  }
}

// ---------------------------------------------------------------- 2. pingos
const pingos = pingosEl;
if (pingos) {
  const caminho = $("path", pingos), dono = pingos.parentElement;
  let w = 0, gotas = [], y0 = 0, vh = 1, ultimo = -1;
  medirSempreQueMudar(() => { y0 = topoDe(dono); vh = innerHeight; if (w !== dono.clientWidth) { w = dono.clientWidth; gotas = criarGotas("calda", w); ultimo = -1; } });
  registrar(dono, {
    fisica: (dt) => gotas.forEach((g) => g.mola.passo(dt)),
    quadro: () => {
      // Quanto mais a pessoa rola, mais a calda escorre.
      const p = limita(1 - (y0 - scrollY) / vh, 0, 1), alt = w < 760 ? 105 : 210;
      if (scrollY > y0 + 300 || (p === ultimo && gotas.every((g) => g.mola.parada))) return; // parada ou fora da tela
      ultimo = p;
      gotas.forEach((g) => { g.mola.alvo = (0.12 + p * 1.05) * g.t; g.h = g.mola.v * alt; });
      caminho.setAttribute("d", calda(w, 14, gotas, -1));
    },
  });
}

// ---------------------------------------------------------------- 3. casquinha
const cerrado = $("[data-cerrado]");
if (cerrado) {
  const casq = $("[data-casquinha]", cerrado), cone = $(".casquinha__cone", casq), linhas = [...cerrado.querySelectorAll("[data-fruta]")];
  const v = versao(cone);
  $(".casquinha__bola--parada", casq)?.remove();
  $("[data-ajuda-cerrado]", cerrado).hidden = false;
  let pilha = [], fora = [], S = 1, ultimoY = scrollY, vez = 0, comecou = false, topo = 0, altura = 0;
  medirSempreQueMudar(() => { S = cone.clientWidth / 0.72; topo = topoDe(casq); altura = casq.clientHeight; });
  const giro = new Mola(0, 60, 5);
  let dormindo = false;

  linhas.forEach((li, i) => {
    const rot = $(".cerrado__nome", li), b = document.createElement("button"), mais = document.createElement("div"), d = document.createElement("div");
    b.type = "button"; b.className = "cerrado__botao"; b.textContent = rot.textContent; b.setAttribute("aria-expanded", "false");
    rot.replaceWith(b); mais.className = "cerrado__mais"; mais.append(d); d.append(...[...li.children].filter((x) => x !== b)); li.append(mais);
    b.addEventListener("click", () => por(i));
    // Baixa a imagem antes do clique.
    b.addEventListener("pointerenter", () => { new Image().src = casq.dataset.imagens + li.dataset.fruta + ".webp"; }, { once: true });
  });
  casq.addEventListener("click", () => por((vez + 1) % linhas.length));

  function por(i) {
    vez = i;
    linhas.forEach((li, k) => { li.classList.toggle("aberta", k === i); $("button", li).setAttribute("aria-expanded", k === i); });
    if (pilha.length === 3) { const b = pilha.shift(); b.sai = 0; fora.push(b); }
    const img = new Image(520, 440);
    img.alt = ""; img.className = "casquinha__bola"; img.src = casq.dataset.imagens + linhas[i].dataset.fruta + ".webp" + v;
    casq.append(img);
    pilha.push({ img, y: new Mola(5, 130, 13), x: new Mola(0, 90, 7), am: new Mola(0, 260, 11), bateu: false, inc: (Math.random() - 0.5) * 9, espelho: Math.random() < 0.5 ? -1 : 1 });
    pilha[pilha.length - 1].y.vel = -9;
  }
  registrar(cerrado, {
    fisica: (dt) => {
      const dy = scrollY - ultimoY; ultimoY = scrollY;
      giro.vel += limita(dy, -60, 60) * 0.25; giro.passo(dt);
      pilha.forEach((b, i) => {
        b.y.alvo = i * 0.47;
        // Em queda livre até encostar; depois a mola assenta.
        if (!b.bateu && !CALMO.matches) {
          b.y.vel -= 30 * dt; b.y.v += b.y.vel * dt;
          if (b.y.v <= b.y.alvo) {
            b.bateu = true; b.am.vel = 7; giro.vel += b.inc * 3.5;
            pilha.slice(0, i).forEach((o) => { o.am.vel += 4; });
            b.y.vel *= 0.18;
          }
        } else b.y.passo(dt);
        b.am.passo(dt); b.x.alvo = giro.v * (0.006 + i * 0.007); b.x.passo(dt);
      });
      fora.forEach((b) => { b.sai += dt / 0.28; });
    },
    quadro: () => {
      const y = topo - scrollY;
      if (!comecou && y < innerHeight * 0.72 && y + altura > 0) {
        comecou = true; por(0);
        if (linhas.length > 2) { setTimeout(() => pilha.length === 1 && por(1), 520); setTimeout(() => pilha.length === 2 && por(2), 1040); }
      }
      const quieta = giro.parada && !fora.length && pilha.every((b) => b.y.parada && b.x.parada && b.am.parada);
      if (quieta && dormindo) return;
      dormindo = quieta;
      casq.style.setProperty("--giro", (giro.v * 0.25).toFixed(2) + "deg");
      const pinta = (b, some = 0) => {
        const a = b.am.v;
        b.img.style.transform = `translate(${(b.x.v * S).toFixed(1)}px, ${(-(b.y.v - some * 0.45) * S).toFixed(1)}px) rotate(${(b.inc + giro.v * 0.4).toFixed(2)}deg) scale(${((1 + a * 0.35) * (1 - some * 0.4) * b.espelho).toFixed(3)}, ${((1 - a * 0.4) * (1 - some * 0.6)).toFixed(3)})`;
      };
      pilha.forEach((b) => pinta(b));
      fora = fora.filter((b) => { if (b.sai >= 1 || CALMO.matches) { b.img.remove(); return false; } pinta(b, b.sai); b.img.style.opacity = 1 - b.sai; return true; });
    },
  });
}
acordar();
