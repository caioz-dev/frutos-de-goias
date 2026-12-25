// JavaScript de conforto, usado em todas as páginas. O site funciona sem ele:
// busca, pedido e impressão também funcionam pelo servidor. As animações da
// página inicial ficam em inicio.js.
// Fica em arquivo separado porque o Content-Security-Policy proíbe
// scripts embutidos no HTML.
(function () {
  "use strict";

  // Remove acentos e deixa minúsculo: "Açaí" -> "acai".
  function normalizar(texto) {
    return texto.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  }

  // Filtro instantâneo de sabores: <input data-filtro="#id-da-lista">
  document.querySelectorAll("[data-filtro]").forEach(function (campo) {
    var alvo = document.querySelector(campo.dataset.filtro);
    if (!alvo) return;
    var semResultado = alvo.querySelector("[data-sem-resultado]");

    function aplicar() {
      var termo = normalizar(campo.value.trim());
      var algumVisivel = false;
      alvo.querySelectorAll("[data-categoria]").forEach(function (cat) {
        var visiveis = 0;
        // A categoria inteira aparece se o termo for o começo de uma palavra
        // dela (ex.: "kids", "premium"); senão, compara com o nome do sabor.
        var categoriaBate = !!termo && normalizar(cat.dataset.categoria).split(/\s+/).some(function (p) {
          return p.indexOf(termo) === 0;
        });
        cat.querySelectorAll("[data-nome]").forEach(function (item) {
          var mostra = !termo || categoriaBate || normalizar(item.dataset.nome).indexOf(termo) !== -1;
          item.hidden = !mostra;
          if (mostra) visiveis++;
        });
        cat.hidden = visiveis === 0;
        if (visiveis) algumVisivel = true;
      });
      if (semResultado) semResultado.hidden = algumVisivel;
      alvo.dispatchEvent(new CustomEvent("filtrou", { detail: { termo: termo } }));
    }
    campo.addEventListener("input", aplicar);
    // Com JavaScript o filtro é instantâneo: Enter não recarrega a página.
    if (campo.form && campo.form.matches(".busca")) {
      campo.form.addEventListener("submit", function (e) { e.preventDefault(); aplicar(); campo.blur(); });
    }
  });

  // ---------------------------------------------------------------- caixa
  // Sabores escolhidos no catálogo, guardados só neste navegador (id e
  // quantidade, sem dados pessoais). O formulário de pedido já abre preenchido.
  var CHAVE = "caixa", MAX = 9999;
  var caixa = {};
  function lerCaixa() {
    var lida = {};
    try { lida = JSON.parse(localStorage.getItem(CHAVE)) || {}; } catch (e) { /* vazia ou modo privado */ }
    caixa = {};
    Object.keys(lida).forEach(function (id) {
      var n = parseInt(lida[id], 10);
      if (/^\d+$/.test(id) && n > 0) caixa[id] = Math.min(n, MAX);
    });
  }
  lerCaixa();

  function guardar(id, n) {
    n = Math.max(0, Math.min(MAX, parseInt(n, 10) || 0));
    if (n) caixa[id] = n; else delete caixa[id];
    try { localStorage.setItem(CHAVE, JSON.stringify(caixa)); } catch (e) { /* modo privado */ }
    document.dispatchEvent(new CustomEvent("caixa", { detail: { id: String(id) } }));
  }
  // Voltar pelo botão do navegador ou mudar em outra aba: a tela acompanha.
  function sincronizar() {
    var antigas = Object.keys(caixa);
    lerCaixa();
    antigas.concat(Object.keys(caixa)).filter(function (id, i, v) { return v.indexOf(id) === i; }).forEach(function (id) {
      document.dispatchEvent(new CustomEvent("caixa", { detail: { id: id } }));
    });
  }
  window.addEventListener("pageshow", function (e) { if (e.persisted) sincronizar(); });
  window.addEventListener("storage", function (e) { if (e.key === CHAVE) sincronizar(); });
  if (document.querySelector("[data-limpar-caixa]")) {
    try { localStorage.removeItem(CHAVE); } catch (e) { /* modo privado */ }
    caixa = {};
  }

  function botao(classe, rotulo, sinal, acao) {
    var b = document.createElement("button");
    b.type = "button"; b.className = classe; b.setAttribute("aria-label", rotulo);
    b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + (sinal > 0 ? "M12 5v14M5 12h14" : "M5 12h14") + '"/></svg>';
    b.addEventListener("click", acao);
    return b;
  }
  var calmo = window.matchMedia("(prefers-reduced-motion: reduce)");

  // Botões "+" dos sabores no catálogo e na casquinha.
  document.querySelectorAll(".sabor[data-id], [data-fruta][data-id]").forEach(function (item) {
    var id = item.dataset.id;
    var nomeEl = item.querySelector(".sabor__nome, .cerrado__nome, .cerrado__botao");
    var nome = nomeEl ? nomeEl.textContent.trim() : "";
    var grupo = document.createElement("div");
    grupo.className = "qtd";
    var campo = document.createElement("input");
    campo.type = "number"; campo.min = 0; campo.max = MAX; campo.inputMode = "numeric";
    campo.setAttribute("aria-label", "Quantidade de " + nome);
    var menos = botao("qtd__botao", "Tirar um " + nome, -1, function () { guardar(id, (caixa[id] || 0) - 1); if (!caixa[id]) mais.focus(); });
    var mais = botao("qtd__botao qtd__mais", "Pôr " + nome + " no pedido", 1, function () {
      guardar(id, (caixa[id] || 0) + 1);
      voar(item);
    });
    campo.addEventListener("change", function () { guardar(id, campo.value); });
    grupo.append(menos, campo, mais);
    item.appendChild(grupo);
    var mostrar = function (e) {
      if (e && e.detail.id !== id) return;
      var n = caixa[id] || 0;
      campo.value = n; item.classList.toggle("escolhido", n > 0);
      menos.hidden = campo.hidden = !n;
    };
    document.addEventListener("caixa", mostrar);
    mostrar();
    var forma = item.querySelector(".sabor__forma");
    if (forma) forma.addEventListener("click", function () { mais.click(); });
  });

  // Barra fixa com o total e os últimos picolés escolhidos.
  var barra = document.querySelector("[data-caixa]");
  var recentes = [];
  function fotoDe(id) {
    var img = document.querySelector('.sabor[data-id="' + id + '"] img');
    return img && img.src;
  }
  if (barra) {
    var pilha = barra.querySelector("[data-caixa-pilha]");
    recentes = Object.keys(caixa).filter(fotoDe).slice(-3);
    var pintar = function (e) {
      var total = Object.keys(caixa).reduce(function (s, k) { return s + caixa[k]; }, 0);
      if (e) {
        recentes = recentes.filter(function (i) { return i !== e.detail.id && caixa[i]; });
        if (caixa[e.detail.id] && fotoDe(e.detail.id)) recentes.push(e.detail.id);
        recentes = recentes.slice(-3);
      }
      barra.querySelector("[data-caixa-total]").textContent = total;
      if (barra.hidden && total && !calmo.matches && barra.animate) {
        barra.hidden = false;
        barra.animate([{ translate: "0 130%" }, { translate: "0 0" }], { duration: 480, easing: "cubic-bezier(.2,1.4,.4,1)" });
      }
      barra.hidden = !total;
      pilha.textContent = "";
      recentes.forEach(function (id) { var i = new Image(); i.src = fotoDe(id); i.alt = ""; pilha.appendChild(i); });
    };
    document.addEventListener("caixa", pintar);
    pintar();
  }

  // O picolé escolhido voa até a caixa.
  function voar(item) {
    if (!barra || calmo.matches || !item.animate) return;
    var origem = item.querySelector(".sabor__forma img");
    var src = origem ? origem.src : fotoDe(item.dataset.id);
    if (!src) return;
    var a = (origem || item.querySelector(".qtd")).getBoundingClientRect(), b = barra.getBoundingClientRect();
    var i = new Image(); i.src = src; i.alt = ""; i.className = "voando";
    var larg = origem ? a.width : 60;
    i.style.width = larg + "px"; i.style.left = a.left + "px"; i.style.top = a.top + "px";
    document.body.appendChild(i);
    var dx = b.left + 50 - a.left - larg / 2, dy = b.top - a.top - larg * 0.7;
    i.animate([
      { transform: "none", easing: "cubic-bezier(.3,0,.7,.6)" },
      { transform: "translate(" + dx * 0.45 + "px," + (Math.min(dy * 0.3, 0) - 90) + "px) rotate(-22deg) scale(.8)", offset: .45, easing: "cubic-bezier(.4,.2,.9,.7)" },
      { transform: "translate(" + dx + "px," + dy + "px) rotate(20deg) scale(.3)", opacity: 1, offset: .96 },
      { transform: "translate(" + dx + "px," + dy + "px) rotate(20deg) scale(.3)", opacity: 0 }
    ], { duration: 640 }).onfinish = function () {
      i.remove();
      barra.querySelector("[data-caixa-pilha]").animate([{ transform: "none" }, { transform: "translateY(-9px)" }, { transform: "none" }], { duration: 260, easing: "ease-out" });
    };
  }

  // "Todos" mostra o catálogo inteiro; as linhas (Tradicionais, Premium...)
  // filtram. A busca olha sempre todas.
  var linhas = document.querySelector("[data-linhas]"), listaSabores = document.getElementById("lista-sabores");
  if (linhas && listaSabores) {
    var links = Array.prototype.slice.call(linhas.querySelectorAll("a"));
    var escolhida = links[0];
    var abrirLinha = function (link, animar) {
      escolhida = link;
      var todas = link.hasAttribute("data-todas");
      var alvo = document.querySelector(link.getAttribute("href"));
      links.forEach(function (l) { if (l === link) l.setAttribute("aria-current", "true"); else l.removeAttribute("aria-current"); });
      listaSabores.classList.toggle("filtrando-uma", !todas);
      listaSabores.querySelectorAll("[data-categoria]").forEach(function (c) { c.hidden = !todas && c !== alvo; });
      if (animar && !calmo.matches) {
        alvo.querySelectorAll(".sabor__forma img").forEach(function (img, i) {
          if (i < 18 && img.animate) img.animate([{ translate: "0 105%" }, { translate: "0 0" }], { duration: 520, delay: i * 28, easing: "cubic-bezier(.2,1.35,.4,1)", fill: "backwards" });
        });
      }
    };
    links.forEach(function (l) {
      l.addEventListener("click", function (e) {
        e.preventDefault();
        var busca = document.querySelector('[data-filtro="#lista-sabores"]');
        if (busca && busca.value) { busca.value = ""; busca.dispatchEvent(new Event("input")); }
        abrirLinha(l, true);
        // Quem filtra no meio da lista volta para o começo do resultado.
        var inicio = linhas.parentElement.querySelector("#lista-sabores").getBoundingClientRect().top - linhas.offsetHeight;
        if (inicio < 0) window.scrollBy({ top: inicio, behavior: "auto" });
        linhas.scrollTo({ left: l.offsetLeft - (linhas.clientWidth - l.offsetWidth) / 2, behavior: calmo.matches ? "auto" : "smooth" });
      });
    });
    listaSabores.addEventListener("filtrou", function (e) {
      if (e.detail.termo) {
        listaSabores.classList.remove("filtrando-uma");
        links.forEach(function (l) { l.removeAttribute("aria-current"); });
      } else abrirLinha(escolhida);
    });
    var daUrl = links.filter(function (l) { return l.getAttribute("href") === location.hash; })[0];
    abrirLinha(daUrl || links[0]);
  }

  // Total de unidades escolhidas no formulário de pedido.
  var form = document.querySelector("[data-form-pedido]");
  if (form) {
    var total = form.querySelector("[data-total]");
    var atualizar = function () {
      var soma = 0;
      form.querySelectorAll("[data-qtd]").forEach(function (c) {
        var n = parseInt(c.value, 10);
        var max = parseInt(c.getAttribute("max"), 10) || 9999;
        if (n > 0 && n <= max) soma += n;
      });
      total.textContent = soma;
    };
    form.querySelectorAll("[data-qtd]").forEach(function (c) {
      var id = c.name.replace("qtd_", "");
      // Abre com o que foi escolhido no catálogo. Se o servidor devolveu o
      // formulário com erro, vale o que a pessoa já tinha digitado.
      if (form.hasAttribute("data-preencher") && caixa[id] && !c.value) c.value = caixa[id];
      var nome = c.closest("[data-nome]").dataset.nome;
      var mudar = function (d) {
        c.value = Math.max(0, Math.min(MAX, (parseInt(c.value, 10) || 0) + d)) || "";
        c.dispatchEvent(new Event("input", { bubbles: true }));
      };
      c.before(botao("qtd__botao", "Tirar um " + nome, -1, function () { mudar(-1); }));
      c.after(botao("qtd__botao qtd__mais", "Pôr mais um " + nome, 1, function () { mudar(1); }));
      c.addEventListener("input", function () { guardar(id, c.value); });
    });
    // Sabores que saíram do catálogo ou ficaram indisponíveis saem da caixa.
    Object.keys(caixa).forEach(function (id) {
      if (!form.querySelector('[name="qtd_' + id + '"]')) guardar(id, 0);
    });
    form.addEventListener("input", atualizar);
    atualizar();
    // Dois toques em "Enviar" não viram dois pedidos.
    var enviar = form.querySelector(".barra-envio button"), rotulo = enviar.textContent, enviando = false;
    form.addEventListener("submit", function (e) {
      if (enviando) { e.preventDefault(); return; }
      enviando = true; enviar.textContent = "Enviando…"; enviar.setAttribute("aria-disabled", "true");
    });
    window.addEventListener("pageshow", function () { enviando = false; enviar.textContent = rotulo; enviar.removeAttribute("aria-disabled"); });
  }

  // Contador de caracteres das observações.
  document.querySelectorAll("[data-contador]").forEach(function (area) {
    var saida = document.querySelector(area.dataset.contador);
    var max = parseInt(area.getAttribute("maxlength"), 10);
    var atualizar = function () { saida.textContent = area.value.length + " de " + max + " caracteres"; };
    area.addEventListener("input", atualizar);
    atualizar();
  });

  // Telefone colado (ex.: do WhatsApp) pode trazer caracteres invisíveis,
  // espaços e hífens especiais. Troca pelos comuns antes de o navegador
  // validar; o servidor faz a mesma limpeza.
  document.querySelectorAll("[data-telefone]").forEach(function (campo) {
    campo.addEventListener("input", function () {
      var limpo = campo.value
        .replace(/[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, "")
        .replace(/[\u00a0\u2000-\u200a\u202f]/g, " ")
        .replace(/[\u2010-\u2015]/g, "-");
      if (limpo !== campo.value) campo.value = limpo;
    });
  });

  // Lista de pedidos do dono: atualiza sozinha a cada N segundos.
  // Busca a MESMA URL (com os filtros da barra de endereço), troca só as
  // partes marcadas com data-atualizavel (lista, contadores e botão de
  // imprimir) e não toca no formulário de filtros. Pedidos que não estavam
  // na tela ganham destaque e um aviso discreto.
  var listaAuto = document.querySelector("[data-auto-atualizar]");
  if (listaAuto && window.fetch && window.DOMParser) {
    var intervalo = (parseInt(listaAuto.dataset.autoAtualizar, 10) || 30) * 1000;
    var aviso = document.querySelector("[data-aviso-novos]");
    var tituloOriginal = document.title;
    var conhecidos = {};
    var destacados = {};
    var qtdNovos = 0;
    var ocupado = false;
    var parado = false;

    document.querySelectorAll("[data-pedido-id]").forEach(function (el) {
      conhecidos[el.dataset.pedidoId] = true;
    });

    var atualizarLista = function () {
      if (ocupado || parado || document.hidden) return;
      ocupado = true;
      fetch(window.location.href, { credentials: "same-origin", cache: "no-store" })
        .then(function (r) {
          // Sessão expirada: o servidor redireciona para o login. Para de
          // atualizar; o próximo clique do dono leva ao login normalmente.
          if (r.redirected || !r.ok) { parado = r.redirected; throw new Error("sem atualização"); }
          return r.text();
        })
        .then(function (html) {
          var doc = new DOMParser().parseFromString(html, "text/html");
          doc.querySelectorAll("[data-pedido-id]").forEach(function (el) {
            var id = el.dataset.pedidoId;
            if (!conhecidos[id]) { conhecidos[id] = true; destacados[id] = true; qtdNovos++; }
            if (destacados[id]) el.classList.add("pedido-resumo--novo");
          });
          document.querySelectorAll("[data-atualizavel]").forEach(function (el) {
            var novo = doc.querySelector('[data-atualizavel="' + el.dataset.atualizavel + '"]');
            if (novo) el.replaceWith(document.importNode(novo, true));
          });
          if (qtdNovos && aviso) {
            var hora = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
            aviso.textContent = (qtdNovos === 1 ? "1 pedido novo chegou" : qtdNovos + " pedidos novos chegaram") +
              " (destacados em laranja). Última atualização às " + hora + ".";
            aviso.hidden = false;
            document.title = "(" + qtdNovos + ") " + tituloOriginal;
          }
        })
        .catch(function () { /* sem rede: tenta de novo no próximo ciclo */ })
        .then(function () { ocupado = false; });
    };

    setInterval(atualizarLista, intervalo);
    // Ao voltar para a aba (ou desbloquear o celular), atualiza na hora.
    document.addEventListener("visibilitychange", function () {
      if (!document.hidden) atualizarLista();
    });
  }

  // Botão de imprimir.
  document.querySelectorAll("[data-imprimir]").forEach(function (botao) {
    botao.addEventListener("click", function () { window.print(); });
  });
})();
