// JavaScript mínimo, só para conforto. O site funciona sem ele: busca,
// pedido e impressão também funcionam pelo servidor.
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
    }
    campo.addEventListener("input", aplicar);
  });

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
    form.addEventListener("input", atualizar);
    atualizar();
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
