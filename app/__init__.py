"""Fábrica da aplicação Flask da sorveteria Frutos de Goiás.

Aqui são ligadas as peças: configuração (.env ou variáveis de ambiente da
hospedagem), banco, proteção CSRF, cookies de sessão seguros, cabeçalhos de
segurança, proxy confiável e as rotas.

Nada aqui depende da Vercel: em outra hospedagem (Render, Railway,
PythonAnywhere...) basta definir as mesmas variáveis de ambiente.
"""

import hashlib
import os
from datetime import date, datetime, timedelta
from pathlib import Path

import click
from dotenv import load_dotenv
from flask import Flask, render_template, url_for
from flask_wtf.csrf import CSRFError, CSRFProtect
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import generate_password_hash

from . import db
from .horario import agora, para_local
from .seguranca import TELEFONE_MAX, TELEFONE_PATTERN, aplicar_cabecalhos, rotacionar_csrf
from .visual import imagem_do_sabor, miniatura_do_sabor, visual_do_sabor

PASTA_PROJETO = Path(__file__).resolve().parent.parent

csrf = CSRFProtect()

STATUS = ["Novo", "Em separação", "Pronto", "Entregue", "Cancelado"]


def em_producao() -> bool:
    """AMBIENTE=producao liga as exigências de produção. Na Vercel a variável
    VERCEL existe sempre, então lá isso vale mesmo se AMBIENTE for esquecida."""
    return os.environ.get("AMBIENTE", "").strip().lower() == "producao" or bool(os.environ.get("VERCEL"))


def proxies_confiaveis() -> int:
    """Quantos proxies reversos confiáveis ficam na frente da aplicação.

    Padrão: 1 na Vercel (o proxy dela sobrescreve o X-Forwarded-For com o IP
    real do cliente, então o cliente não consegue falsificá-lo) e 0 nos
    outros lugares (acesso direto, cabeçalhos de proxy são ignorados).
    """
    valor = os.environ.get("PROXY_CONFIAVEL", "1" if os.environ.get("VERCEL") else "0").strip()
    if not valor.isdigit():
        raise RuntimeError("PROXY_CONFIAVEL deve ser um número inteiro (0 = sem proxy, 1 = um proxy).")
    return int(valor)


def create_app(config_extra: dict | None = None) -> Flask:
    # Lê o arquivo .env (SECRET_KEY etc.), se existir. Variáveis já definidas
    # no ambiente (painel da hospedagem ou terminal) têm prioridade sobre ele.
    load_dotenv(PASTA_PROJETO / ".env")

    # Arquivos estáticos (CSS, JS, logo) ficam em public/static/. Na Vercel a
    # pasta public/ é servida direto pela CDN, sem passar pelo Python; no PC
    # (ou em outra hospedagem) o próprio Flask serve a mesma pasta. As URLs
    # são iguais nos dois casos: /static/css/estilo.css etc.
    app = Flask(__name__, static_folder=str(PASTA_PROJETO / "public" / "static"), static_url_path="/static")

    chave = os.environ.get("SECRET_KEY", "")
    app.config.update(
        PRODUCAO=em_producao(),
        PROXY_CONFIAVEL=proxies_confiaveis(),
        SECRET_KEY=chave,
        # Endereço do PostgreSQL, ex.: postgresql://usuario:senha@host/banco?sslmode=require
        DATABASE_URL=os.environ.get("DATABASE_URL", ""),
        # ---- Cookie de sessão ----
        # Secure: o navegador só envia o cookie por HTTPS.
        # HttpOnly: JavaScript da página não consegue ler o cookie (protege contra XSS).
        # SameSite=Lax: o cookie não acompanha POSTs vindos de outros sites (ajuda contra CSRF).
        SESSION_COOKIE_SECURE=True,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_NAME="sessao_sorveteria",
        PERMANENT_SESSION_LIFETIME=timedelta(hours=8),
        # ---- CSRF (Flask-WTF) ----
        WTF_CSRF_TIME_LIMIT=None,  # o token vale enquanto durar a sessão
        # Limita o tamanho do corpo das requisições (nenhum formulário passa disso).
        MAX_CONTENT_LENGTH=64 * 1024,
    )
    if config_extra:
        app.config.update(config_extra)

    if not app.config["SECRET_KEY"] or app.config["SECRET_KEY"] == "troque-esta-chave":
        raise RuntimeError(
            "SECRET_KEY não configurada. Copie .env.example para .env e gere uma chave com:\n"
            '  python -c "import secrets; print(secrets.token_hex(32))"'
        )
    if not app.config["DATABASE_URL"]:
        raise RuntimeError(
            "DATABASE_URL não configurada. Informe o endereço do PostgreSQL no .env "
            "(ou nas variáveis de ambiente da hospedagem). Veja docs/instalacao.md."
        )
    if app.config["PRODUCAO"]:
        # Em produção o modo debug fica SEMPRE desligado: ele permite executar
        # código pelo navegador e mostra detalhes internos nos erros.
        app.config["DEBUG"] = False
        app.debug = False
        if len(app.config["SECRET_KEY"]) < 32:
            raise RuntimeError("Em produção a SECRET_KEY precisa ter pelo menos 32 caracteres.")

    # Atrás de um proxy (Vercel, Render...), o IP do cliente chega no
    # cabeçalho X-Forwarded-For. O ProxyFix só confia no número de proxies
    # configurado, contando de trás para frente; com 0 o cabeçalho é ignorado
    # e vale o IP da conexão. É esse IP que o limitador de tentativas usa.
    proxies = app.config["PROXY_CONFIAVEL"]
    if proxies:
        app.wsgi_app = ProxyFix(app.wsgi_app, x_for=proxies, x_proto=proxies)

    db.init_app(app)

    # Proteção CSRF em TODOS os formulários POST: cada formulário leva um token
    # secreto ligado à sessão; requisições sem o token correto são recusadas e,
    # depois de um POST aceito, o token é trocado (uso único).
    csrf.init_app(app)

    app.after_request(aplicar_cabecalhos)
    app.after_request(rotacionar_csrf)

    from .rotas_admin import bp as bp_admin
    from .rotas_publicas import bp as bp_publico

    app.register_blueprint(bp_publico)
    app.register_blueprint(bp_admin)

    registrar_erros(app)
    registrar_filtros(app)
    registrar_comandos(app)
    return app


def registrar_erros(app: Flask) -> None:
    @app.errorhandler(CSRFError)
    def erro_csrf(e):
        return render_template(
            "erro.html",
            titulo="Formulário expirado",
            mensagem="Por segurança, recarregue a página e envie o formulário novamente.",
        ), 400

    @app.errorhandler(404)
    def nao_encontrado(e):
        return render_template("erro.html", titulo="Página não encontrada", mensagem="O endereço acessado não existe."), 404

    @app.errorhandler(413)
    def grande_demais(e):
        return render_template("erro.html", titulo="Envio muito grande", mensagem="Os dados enviados excedem o limite."), 413

    @app.errorhandler(500)
    def erro_interno(e):
        # Página genérica: detalhes do erro ficam só no log do servidor.
        return render_template(
            "erro.html", titulo="Algo deu errado",
            mensagem="Não foi possível concluir agora. Tente novamente em instantes.",
        ), 500


def versao_estatico(pasta: str, arquivo: str) -> str:
    """Versão de um arquivo estático para o ?v= da URL.

    É o começo do hash SHA-256 do CONTEÚDO do arquivo: muda sempre que o
    arquivo muda (em qualquer deploy) e só nesse caso, então CSS, JS e logo
    podem ficar em cache por 1 ano no navegador sem risco de versão velha.
    Se o arquivo não estiver acessível para o Python (a Vercel serve public/
    pela CDN), usa o commit do deploy (VERCEL_GIT_COMMIT_SHA), que também
    muda a cada deploy.
    """
    caminho = Path(pasta) / arquivo
    try:
        return hashlib.sha256(caminho.read_bytes()).hexdigest()[:12]
    except OSError:
        return os.environ.get("VERCEL_GIT_COMMIT_SHA", "")[:12] or "dev"


def registrar_filtros(app: Flask) -> None:
    # Hash calculado uma vez por arquivo em produção (os arquivos não mudam
    # durante a vida do processo); no PC é recalculado a cada página, para que
    # editar o CSS apareça no próximo recarregamento.
    versoes: dict[str, str] = {}

    # O HTML usa a mesma regra de telefone que o servidor.
    app.jinja_env.globals.update(TELEFONE_PATTERN=TELEFONE_PATTERN, TELEFONE_MAX=TELEFONE_MAX)
    # Imagem e cor de cada sabor, a partir do nome.
    app.jinja_env.globals.update(visual=visual_do_sabor, imagem=imagem_do_sabor, miniatura=miniatura_do_sabor)

    @app.template_global("estatico")
    def estatico(arquivo: str) -> str:
        """URL de arquivo estático com versão: /static/css/estilo.css?v=3fa1c2..."""
        if app.config["PRODUCAO"]:
            if arquivo not in versoes:
                versoes[arquivo] = versao_estatico(app.static_folder, arquivo)
            versao = versoes[arquivo]
        else:
            versao = versao_estatico(app.static_folder, arquivo)
        return url_for("static", filename=arquivo, v=versao)

    @app.template_filter("data_br")
    def data_br(valor) -> str:
        """date -> '25/11/2026'; datetime (timestamptz) -> '25/11/2026 14:30' no
        horário de Brasília; texto ISO ('2026-11-25') -> '25/11/2026'."""
        if not valor:
            return ""
        if isinstance(valor, datetime):
            return para_local(valor).strftime("%d/%m/%Y %H:%M")
        if isinstance(valor, date):
            return valor.strftime("%d/%m/%Y")
        a, m, d = str(valor)[:10].split("-")
        return f"{d}/{m}/{a}"

    @app.template_filter("telefone_br")
    def telefone_br(digitos: str) -> str:
        if len(digitos) == 11:
            return f"({digitos[:2]}) {digitos[2:7]}-{digitos[7:]}"
        if len(digitos) == 10:
            return f"({digitos[:2]}) {digitos[2:6]}-{digitos[6:]}"
        return digitos

    @app.template_filter("classe_status")
    def classe_status(status: str) -> str:
        return {"Novo": "novo", "Em separação": "separacao", "Pronto": "pronto",
                "Entregue": "entregue", "Cancelado": "cancelado"}.get(status, "")


SENHA_MIN_TROCA = 12  # flask trocar-senha


def gravar_senha(con, usuario_id: int, senha_hash: str) -> None:
    """Grava o hash novo e troca o sessao_token, o que derruba as sessões abertas."""
    con.execute(
        "UPDATE usuarios SET senha_hash = %s, sessao_token = gen_random_uuid()::text WHERE id = %s",
        (senha_hash, usuario_id),
    )


def registrar_comandos(app: Flask) -> None:
    @app.cli.command("init-db")
    def init_db():
        """Cria as tabelas no banco de DATABASE_URL (não apaga nada)."""
        db.criar_tabelas(db.get_db())
        click.echo("Tabelas criadas/conferidas.")

    @app.cli.command("criar-admin")
    @click.option("--usuario", prompt="Usuário", help="Nome de usuário do dono.")
    @click.password_option("--senha", prompt="Senha", confirmation_prompt="Repita a senha")
    def criar_admin(usuario: str, senha: str):
        """Cria (ou redefine a senha de) um usuário da área do dono."""
        usuario = usuario.strip()
        if not usuario or len(usuario) > 40:
            raise click.ClickException("Usuário deve ter entre 1 e 40 caracteres.")
        if len(senha) < 8:
            raise click.ClickException("A senha deve ter pelo menos 8 caracteres.")
        con = db.get_db()
        db.criar_tabelas(con)  # garante as tabelas num banco novo (ex.: Neon)
        # Guarda apenas o HASH da senha (scrypt + salt), nunca a senha em si.
        senha_hash = generate_password_hash(senha)
        existente = con.execute("SELECT id FROM usuarios WHERE usuario = %s", (usuario,)).fetchone()
        if existente:
            gravar_senha(con, existente["id"], senha_hash)
            msg = f"Senha do usuário '{usuario}' redefinida."
        else:
            con.execute(
                "INSERT INTO usuarios (usuario, senha_hash, criado_em) VALUES (%s, %s, %s)",
                (usuario, senha_hash, agora()),
            )
            msg = f"Usuário '{usuario}' criado."
        click.echo(msg)

    @app.cli.command("trocar-senha")
    @click.option("--usuario", prompt="Usuário", help="Usuário do dono que vai trocar a senha.")
    def trocar_senha(usuario: str):
        """Troca a senha de um usuário existente da área do dono.

        A nova senha é pedida duas vezes, sem aparecer na tela, e nunca é aceita
        como argumento (ficaria no histórico do terminal)."""
        usuario = usuario.strip()
        con = db.get_db()
        existente = con.execute("SELECT id FROM usuarios WHERE usuario = %s", (usuario,)).fetchone()
        if not existente:
            raise click.ClickException(
                f"O usuário '{usuario}' não existe. Nada foi alterado. "
                "Para criar um usuário novo, use: flask criar-admin"
            )

        def validar(senha: str) -> str:
            if len(senha) < SENHA_MIN_TROCA:
                # UsageError faz o click mostrar o aviso e perguntar de novo.
                raise click.UsageError(f"A senha deve ter pelo menos {SENHA_MIN_TROCA} caracteres.")
            return senha

        senha = click.prompt(
            "Nova senha", hide_input=True, confirmation_prompt="Repita a nova senha", value_proc=validar
        )
        # Guarda apenas o HASH (scrypt + salt aleatório), nunca a senha em si.
        gravar_senha(con, existente["id"], generate_password_hash(senha))
        click.echo(f"Senha do usuário '{usuario}' trocada.")
