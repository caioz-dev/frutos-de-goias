"""Mecanismos de segurança da aplicação.

Reúne em um só lugar:
  * cabeçalhos HTTP de segurança;
  * exigência de login nas rotas administrativas;
  * limite de tentativas (login, consulta pública e envio de pedidos);
  * validação dos dados enviados pelos formulários.

A criptografia da comunicação (HTTPS/TLS) é feita pela hospedagem
(Vercel, com certificado válido) em produção, ou por servidor.py com o
certificado gerado por gerar_certificado.py no desenvolvimento local.
"""

import re
import secrets
import time
import unicodedata
from datetime import date
from functools import wraps
from urllib.parse import urlsplit

from flask import current_app, flash, redirect, request, session, url_for

from .db import get_db
from .horario import hoje

# --------------------------------------------------------------------------
# Cabeçalhos de segurança
# --------------------------------------------------------------------------

# Content-Security-Policy: o navegador só carrega CSS, JS e imagens do próprio
# servidor. Scripts embutidos no HTML (inline) ficam proibidos, o que reduz
# muito o risco de XSS. frame-ancestors 'none' impede que o site seja aberto
# dentro de um <iframe> de outro site (clickjacking).
CSP = (
    "default-src 'self'; "
    "script-src 'self'; "
    "style-src 'self'; "
    "img-src 'self' data:; "
    "form-action 'self'; "
    "frame-ancestors 'none'; "
    "base-uri 'self'; "
    "object-src 'none'"
)


# Cache: o site deve aparecer atualizado logo depois de cada deploy, sem o
# cliente precisar limpar nada no celular ou no PC.
#   * Páginas HTML: o navegador sempre confere com o servidor (no-cache) e a
#     CDN da Vercel não guarda cópia (Vercel-CDN-Cache-Control: no-store; a
#     Vercel consome esse cabeçalho e não o repassa ao navegador).
#   * Área do dono e confirmação do pedido: no-store (dados de clientes nem são
#     gravados no disco).
#   * CSS/JS/logo com ?v=<hash do conteúdo>: cache de 1 ano, "immutable".
#     É seguro porque qualquer mudança no arquivo muda o hash e, portanto, a
#     URL que as páginas (sempre frescas) pedem. Na Vercel esses arquivos vêm
#     da CDN e o mesmo cabeçalho é definido em vercel.json.
CACHE_ESTATICO_VERSIONADO = "public, max-age=31536000, immutable"


def aplicar_cache(resposta):
    if request.endpoint == "static":
        if request.args.get("v") and resposta.status_code in (200, 304):
            resposta.headers["Cache-Control"] = CACHE_ESTATICO_VERSIONADO
        return resposta  # sem ?v=: mantém o padrão do Flask (revalida sempre)
    if request.path.startswith("/admin") or request.endpoint == "publico.confirmacao":
        resposta.headers["Cache-Control"] = "no-store"
    else:
        resposta.headers["Cache-Control"] = "no-cache"
    resposta.headers["Vercel-CDN-Cache-Control"] = "no-store"
    return resposta


def aplicar_cabecalhos(resposta):
    """Executado depois de toda requisição (after_request)."""
    resposta.headers["Content-Security-Policy"] = CSP
    # Impede que o navegador "adivinhe" o tipo de um arquivo (MIME sniffing).
    resposta.headers["X-Content-Type-Options"] = "nosniff"
    # Proteção contra clickjacking para navegadores antigos (complementa o CSP).
    resposta.headers["X-Frame-Options"] = "DENY"
    # Não vaza o endereço completo das páginas para outros sites.
    resposta.headers["Referrer-Policy"] = "same-origin"
    # Desliga câmera, microfone, geolocalização e pagamentos: o site não usa nada disso.
    resposta.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=(), payment=()"
    aplicar_cache(resposta)
    # HSTS: o navegador passa a usar SEMPRE https neste domínio por 1 ano,
    # mesmo que alguém digite http://. Só em produção, onde o certificado é
    # válido; com o certificado autoassinado local isso travaria o localhost.
    # includeSubDomains vale para subdomínios do domínio próprio, se houver.
    if current_app.config.get("PRODUCAO"):
        resposta.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    return resposta


def rotacionar_csrf(resposta):
    """Token CSRF de uso único: um POST aceito que redireciona troca o segredo da sessão.

    O token usado deixa de valer e o próximo formulário recebe um novo. Respostas
    que devolvem a página com erro (400, 401, 429) não rotacionam, para o
    formulário mostrado continuar válido.
    """
    if request.method == "POST" and resposta.status_code in (301, 302, 303, 307, 308):
        session["csrf_token"] = secrets.token_urlsafe(32)
    return resposta


# --------------------------------------------------------------------------
# Autenticação
# --------------------------------------------------------------------------


def iniciar_sessao(usuario) -> None:
    """Grava o usuário autenticado (linha da tabela usuarios) na sessão."""
    # Limpa a sessão anterior antes de autenticar (evita fixação de sessão).
    session.clear()
    session["usuario_id"] = usuario["id"]
    session["usuario"] = usuario["usuario"]
    session["sessao_token"] = usuario["sessao_token"]
    session["login_em"] = int(time.time())
    session.permanent = True


def sessao_valida() -> bool:
    """Confere a sessão com o banco; se não valer mais, apaga-a.

    O cookie sozinho não basta: o usuário pode ter sido apagado ou trocado a
    senha depois do login. O prazo conta a partir do login (login_em), porque
    o Flask renova a validade do cookie a cada resposta.
    """
    usuario_id = session.get("usuario_id")
    if usuario_id is None:
        return False
    prazo = current_app.permanent_session_lifetime.total_seconds()
    if time.time() - session.get("login_em", 0) < prazo:
        row = get_db().execute("SELECT sessao_token FROM usuarios WHERE id = %s", (usuario_id,)).fetchone()
        if row and row["sessao_token"] == session.get("sessao_token"):
            return True
    session.clear()
    return False


def encerrar_sessoes() -> None:
    """Logout: troca o sessao_token e apaga a sessão deste navegador.

    Apagar só o cookie não invalidaria uma cópia dele. Como o token é por
    usuário, isto encerra as sessões dele em todos os aparelhos.
    """
    get_db().execute(
        "UPDATE usuarios SET sessao_token = gen_random_uuid()::text WHERE id = %s", (session["usuario_id"],)
    )
    session.clear()


def login_obrigatorio(view):
    """Decorador: redireciona para o login se não houver uma sessão válida."""

    @wraps(view)
    def envolvida(*args, **kwargs):
        if not sessao_valida():
            flash("Faça login para acessar a área do dono.", "aviso")
            return redirect(url_for("admin.login", next=request.full_path))
        return view(*args, **kwargs)

    return envolvida


def destino_seguro(proximo: str | None) -> str | None:
    """Aceita só caminhos internos da área admin no parâmetro ?next=.

    Evita "open redirect": um link malicioso como
    /admin/login?next=https://site-falso.com não leva o usuário para fora.
    """
    if not proximo:
        return None
    partes = urlsplit(proximo)
    if partes.scheme or partes.netloc or not partes.path.startswith("/admin/"):
        return None
    if "\\" in proximo:
        return None
    return proximo


# --------------------------------------------------------------------------
# Limite de tentativas (guardado no PostgreSQL)
# --------------------------------------------------------------------------


class LimitadorTentativas:
    """Bloqueia um IP depois de N falhas dentro de uma janela de tempo.

    As falhas ficam na tabela `tentativas_falhas` e os bloqueios na tabela
    `bloqueios`. Na hospedagem serverless (Vercel) cada requisição pode ser
    atendida por uma instância diferente, sem memória compartilhada; por isso
    o contador precisa ficar no banco. Todas as contas de tempo usam o relógio
    do banco (now()), igual para todas as instâncias.

    Cada requisição reserva uma vaga com iniciar() ANTES de conferir a senha ou
    o telefone, e a devolve no fim com registrar_falha() ou cancelar(). Falhas
    + vagas em andamento nunca passam de max_falhas; sem isso, várias
    tentativas simultâneas seriam todas conferidas antes da primeira falha
    ser gravada.

    Registros antigos são apagados a cada tentativa, então as tabelas não
    crescem sem limite.
    """

    # Uma vaga dura só o tempo da requisição. Se a função cair no meio, a vaga
    # presa deixa de contar depois deste prazo.
    VAGA_SEGUNDOS = 60

    def __init__(self, tipo: str, max_falhas: int = 5, bloqueio_segundos: int = 300):
        self.tipo = tipo
        self.tipo_vaga = f"{tipo}:andamento"
        self.max_falhas = max_falhas
        self.bloqueio_segundos = bloqueio_segundos

    def segundos_restantes(self, ip: str) -> int:
        """Quanto tempo falta para desbloquear (0 = liberado)."""
        row = get_db().execute(
            """SELECT CEIL(EXTRACT(EPOCH FROM bloqueado_ate - now()))::int AS restante
               FROM bloqueios WHERE tipo = %s AND ip = %s AND bloqueado_ate > now()""",
            (self.tipo, ip[:64]),
        ).fetchone()
        return max(row["restante"], 1) if row else 0

    def iniciar(self, ip: str) -> tuple[int, int | None]:
        """Reserva uma vaga. Retorna (segundos de espera, id da vaga).

        Espera 0 = pode conferir a tentativa; senão, recuse-a sem conferir.
        """
        ip = ip[:64]
        con = get_db()
        with con.transaction():
            # A mesma trava de registrar_falha: contar e reservar é um passo só.
            con.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (f"{self.tipo}|{ip}",))
            espera = self.segundos_restantes(ip)
            if espera:
                return espera, None
            con.execute(
                "DELETE FROM tentativas_falhas WHERE tipo = %s AND momento < now() - %s * interval '1 second'",
                (self.tipo_vaga, self.VAGA_SEGUNDOS),
            )
            usadas = con.execute(
                """SELECT COUNT(*) AS n FROM tentativas_falhas
                   WHERE ip = %s AND (tipo = %s OR (tipo = %s AND momento >= now() - %s * interval '1 second'))""",
                (ip, self.tipo_vaga, self.tipo, self.bloqueio_segundos),
            ).fetchone()["n"]
            if usadas >= self.max_falhas:
                return 1, None  # as outras tentativas ainda estão sendo conferidas
            vaga = con.execute(
                "INSERT INTO tentativas_falhas (tipo, ip) VALUES (%s, %s) RETURNING id", (self.tipo_vaga, ip)
            ).fetchone()["id"]
            return 0, vaga

    def cancelar(self, vaga: int) -> None:
        """Devolve a vaga de uma tentativa que não falhou."""
        get_db().execute("DELETE FROM tentativas_falhas WHERE id = %s AND tipo = %s", (vaga, self.tipo_vaga))

    def registrar_falha(self, ip: str, vaga: int | None = None) -> None:
        """Troca a vaga por uma falha e bloqueia o IP se chegou ao limite."""
        ip = ip[:64]
        con = get_db()
        with con.transaction():
            # Trava por (tipo, IP) até o fim da transação: duas falhas
            # simultâneas do mesmo IP não "escapam" da contagem.
            con.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (f"{self.tipo}|{ip}",))
            # Limpeza: falhas fora da janela e bloqueios vencidos (de todos os IPs).
            con.execute(
                "DELETE FROM tentativas_falhas WHERE tipo = %s AND momento < now() - %s * interval '1 second'",
                (self.tipo, self.bloqueio_segundos),
            )
            con.execute("DELETE FROM bloqueios WHERE bloqueado_ate < now()")

            if vaga is not None:
                self.cancelar(vaga)
            con.execute("INSERT INTO tentativas_falhas (tipo, ip) VALUES (%s, %s)", (self.tipo, ip))
            falhas = con.execute(
                "SELECT COUNT(*) AS n FROM tentativas_falhas WHERE tipo = %s AND ip = %s",
                (self.tipo, ip),
            ).fetchone()["n"]
            if falhas >= self.max_falhas:
                con.execute(
                    """INSERT INTO bloqueios (tipo, ip, bloqueado_ate)
                       VALUES (%s, %s, now() + %s * interval '1 second')
                       ON CONFLICT (tipo, ip) DO UPDATE SET bloqueado_ate = EXCLUDED.bloqueado_ate""",
                    (self.tipo, ip, self.bloqueio_segundos),
                )
                # Zera o contador: depois do bloqueio, começa a contar de novo.
                con.execute("DELETE FROM tentativas_falhas WHERE tipo = %s AND ip = %s", (self.tipo, ip))

    def registrar_sucesso(self, ip: str) -> None:
        get_db().execute("DELETE FROM tentativas_falhas WHERE tipo = %s AND ip = %s", (self.tipo, ip[:64]))

    def limpar(self) -> None:
        """Apaga todas as falhas e bloqueios deste tipo."""
        con = get_db()
        with con.transaction():
            con.execute("DELETE FROM tentativas_falhas WHERE tipo IN (%s, %s)", (self.tipo, self.tipo_vaga))
            con.execute("DELETE FROM bloqueios WHERE tipo = %s", (self.tipo,))


class LimitadorEnvios:
    """Aceita no máximo N envios por IP dentro de uma janela de tempo.

    Diferente do LimitadorTentativas, conta TODO envio, certo ou errado, e
    decide e registra na mesma transação: envios simultâneos do mesmo IP
    esperam a vez na trava e não furam o limite. Usa a mesma tabela
    `tentativas_falhas`. Envio recusado não é gravado, então insistir não
    prolonga a espera nem faz a tabela crescer.
    """

    def __init__(self, tipo: str, max_envios: int, janela_segundos: int):
        self.tipo = tipo
        self.max_envios = max_envios
        self.janela_segundos = janela_segundos

    def consumir(self, ip: str) -> int:
        """Registra um envio. Retorna 0 se aceito ou os segundos de espera."""
        ip = ip[:64]
        con = get_db()
        with con.transaction():
            con.execute("SELECT pg_advisory_xact_lock(hashtext(%s))", (f"{self.tipo}|{ip}",))
            # Limpeza: envios fora da janela (de todos os IPs).
            con.execute(
                "DELETE FROM tentativas_falhas WHERE tipo = %s AND momento < now() - %s * interval '1 second'",
                (self.tipo, self.janela_segundos),
            )
            row = con.execute(
                """SELECT COUNT(*) AS n,
                          CEIL(EXTRACT(EPOCH FROM MIN(momento) + %s * interval '1 second' - now()))::int AS restante
                   FROM tentativas_falhas WHERE tipo = %s AND ip = %s""",
                (self.janela_segundos, self.tipo, ip),
            ).fetchone()
            if row["n"] >= self.max_envios:
                return max(row["restante"], 1)
            con.execute("INSERT INTO tentativas_falhas (tipo, ip) VALUES (%s, %s)", (self.tipo, ip))
            return 0


# 5 senhas erradas -> IP bloqueado por 5 minutos.
limitador_login = LimitadorTentativas("login", max_falhas=5, bloqueio_segundos=300)
# 10 senhas erradas para a mesma conta -> conta bloqueada por 5 minutos, mesmo
# que venham de IPs diferentes (a chave "conta:usuario" ocupa a coluna ip).
limitador_login_conta = LimitadorTentativas("login_conta", max_falhas=10, bloqueio_segundos=300)
# A consulta pública também é limitada para dificultar "chutar" telefones.
limitador_consulta = LimitadorTentativas("consulta", max_falhas=10, bloqueio_segundos=300)
# Envio de pedidos: 10 a cada 10 minutos por IP, contra pedidos falsos em massa.
limitador_pedido = LimitadorEnvios("pedido", max_envios=10, janela_segundos=600)


# --------------------------------------------------------------------------
# Validação de entradas (sempre no servidor; o HTML pode ser burlado)
# --------------------------------------------------------------------------

LIMITES = {
    "nome_responsavel": 100,
    "instituicao": 120,
    "observacoes": 300,
    "nome_sabor": 60,
    "categoria": 40,
}

# Sem limite comercial: o teto de 9999 só evita erro de digitação (ex.: 10000
# em vez de 1000). O mesmo limite está no CHECK de itens_pedido (schema.sql).
QTD_MIN, QTD_MAX = 1, 9999


# Caracteres que não aparecem na tela, mas que o Unicode classifica como letra,
# símbolo ou acento (e não como controle/formatação).
_INVISIVEIS = set("\u034f\u115f\u1160\u17b4\u17b5\u2800\u3164\uffa0")


def texto(valor: str | None, varias_linhas: bool = False) -> str:
    """Limpa um texto digitado, sem mexer em letras, acentos, símbolos e emojis.

    * NFC: "a" + acento avulso vira "á", para busca e comparação funcionarem.
    * Remove o que não aparece na tela: controles (Cc), formatação (Cf:
      largura zero, BOM e os que invertem a direção do texto), uso privado
      (Co) e metades soltas de par UTF-16 (Cs).
    * Todo tipo de espaço vira espaço comum, sem repetição. Quebra de linha só
      é mantida com varias_linhas=True (observações).

    Aspas, < e & são aceitos de propósito: quem impede injeção são os
    parâmetros do SQL e o escape automático do Jinja.
    """
    valor = unicodedata.normalize("NFC", valor or "")
    valor = re.sub(r"\r\n?|[\u2028\u2029]", "\n", valor)
    valor = "".join(
        c for c in valor
        if c in "\n\t" or (c not in _INVISIVEIS and unicodedata.category(c) not in ("Cc", "Cf", "Co", "Cs"))
    )
    if varias_linhas:
        return "\n".join(" ".join(linha.split()) for linha in valor.split("\n")).strip()
    return " ".join(valor.split())


def so_digitos(valor: str) -> bool:
    """Só 0 a 9. str.isdigit() sozinho aceita "²" e "٣", que quebram o int()
    ou o CHECK do banco."""
    return valor.isascii() and valor.isdigit()


# Formato de telefone aceito, igual no HTML (pattern) e no servidor: DDD +
# número, com 10 dígitos (fixo) ou 11 (celular), opcionalmente com +55 e zero
# de longa distância. Entre os dígitos, só espaço, ponto, hífen e parênteses.
# O que passa aqui sempre passa no CHECK de pedidos.telefone (schema.sql).
# Dentro de [ ], os símbolos ficam escapados porque o navegador exige.
_SEP = r"[ \(\)\.\-]*"
TELEFONE_PATTERN = (
    rf"{_SEP}(?:0{_SEP})*(?:\+?{_SEP}5{_SEP}5{_SEP}(?:0{_SEP})*)?[1-9](?:{_SEP}[0-9]){{9,10}}{_SEP}"
)
TELEFONE_MAX = 30
_HIFENS = dict.fromkeys(range(0x2010, 0x2016), "-")  # hífens e travessões colados


def normalizar_telefone(valor: str | None) -> str:
    """Devolve só os dígitos, '(62) 99999-8888' -> '62999998888', ou "" se o
    telefone estiver fora do formato aceito.

    Também remove o código do país (+55) e o zero de longa distância, para
    que '+55 62 99999-8888' e '062 99999-8888' virem o mesmo número.
    """
    valor = texto(valor).translate(_HIFENS)
    if len(valor) > TELEFONE_MAX or not re.fullmatch(TELEFONE_PATTERN, valor):
        return ""
    digitos = re.sub(r"[^0-9]", "", valor).lstrip("0")
    if len(digitos) > 11:  # o formato garante que o excedente é o 55 do país
        digitos = digitos[2:].lstrip("0")
    return digitos


def validar_data_desejada(valor: str) -> tuple[str | None, str | None]:
    """Retorna (data_iso, erro). Data vazia é permitida."""
    if not valor:
        return None, None
    try:
        d = date.fromisoformat(valor)
    except ValueError:
        return None, "Data desejada inválida."
    if d < hoje():  # "hoje" no horário de Brasília, não no do servidor
        return None, "A data desejada não pode estar no passado."
    return d.isoformat(), None


def validar_quantidade(valor: str) -> int | None:
    """Converte a quantidade. Retorna None se inválida.

    Aceita apenas inteiros de 1 a 9999 escritos só com dígitos
    (rejeita '1.5', '-3', '1e2', 'abc', ' 100', '10000').
    """
    if not re.fullmatch(r"[0-9]{1,4}", valor):
        return None
    qtd = int(valor)
    return qtd if QTD_MIN <= qtd <= QTD_MAX else None


def validar_pedido(form, sabores_por_id: dict) -> tuple[dict, list[str]]:
    """Valida o formulário de pedido.

    `sabores_por_id` vem do banco: {id: Row(nome, disponivel, ...)}.
    Retorna (dados_limpos, lista_de_erros).
    """
    erros: list[str] = []
    dados = {
        "nome_responsavel": texto(form.get("nome_responsavel")),
        "instituicao": texto(form.get("instituicao")),
        "telefone": normalizar_telefone(form.get("telefone")),
        "observacoes": texto(form.get("observacoes"), varias_linhas=True),
    }

    for campo, rotulo in (("nome_responsavel", "Nome do responsável"), ("instituicao", "Instituição")):
        if not dados[campo]:
            erros.append(f"{rotulo} é obrigatório.")
        elif not any(c.isalnum() for c in dados[campo]):
            erros.append(f"{rotulo} precisa ter letras ou números.")
        elif len(dados[campo]) > LIMITES[campo]:
            erros.append(f"{rotulo} deve ter no máximo {LIMITES[campo]} caracteres.")

    if not texto(form.get("telefone")):
        erros.append("Telefone/WhatsApp é obrigatório.")
    elif not dados["telefone"]:
        erros.append("Telefone/WhatsApp inválido. Informe com DDD, ex.: (62) 99999-8888.")

    if len(dados["observacoes"]) > LIMITES["observacoes"]:
        erros.append(f"Observações devem ter no máximo {LIMITES['observacoes']} caracteres.")

    dados["data_desejada"], erro_data = validar_data_desejada(texto(form.get("data_desejada")))
    if erro_data:
        erros.append(erro_data)

    # Itens: campos chamados qtd_<id_do_sabor>. Vazio ou "0" = não escolhido.
    itens = []
    for chave, valor in form.items():
        if not chave.startswith("qtd_"):
            continue
        valor = texto(valor)
        if valor in ("", "0"):
            continue
        id_texto = chave[4:]
        sabor = sabores_por_id.get(int(id_texto)) if so_digitos(id_texto) and len(id_texto) <= 9 else None
        if sabor is None:
            erros.append("Um dos sabores escolhidos não existe.")
            continue
        if not sabor["disponivel"]:
            erros.append(f"O sabor {sabor['nome']} está indisponível no momento.")
            continue
        qtd = validar_quantidade(valor)
        if qtd is None:
            erros.append(f"Quantidade inválida para {sabor['nome']}: use um número inteiro de {QTD_MIN} a {QTD_MAX}.")
            continue
        itens.append({"sabor_id": sabor["id"], "nome_sabor": sabor["nome"], "quantidade": qtd})

    if not itens and not erros:
        erros.append("Escolha pelo menos um sabor e informe a quantidade.")

    dados["itens"] = itens
    return dados, erros
