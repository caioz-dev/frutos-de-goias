"""Configuração compartilhada dos testes.

Os testes rodam contra um PostgreSQL de TESTE, indicado pela variável
TEST_DATABASE_URL (no .env ou no terminal). Antes de CADA teste as tabelas
são apagadas e recriadas, com alguns sabores e um usuário admin.

Proteção: o nome do banco precisa conter "teste" (ex.: frutos_teste). Assim
é impossível rodar os testes, sem querer, contra o banco de produção.

A proteção CSRF fica LIGADA, como em produção: os testes buscam o token na
página antes de enviar formulários.
"""

import os
import re
import sys
from pathlib import Path

import pytest
from dotenv import load_dotenv
from psycopg.conninfo import conninfo_to_dict
from werkzeug.security import generate_password_hash

PASTA = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(PASTA))
load_dotenv(PASTA / ".env")

from app.db import conectar, criar_tabelas, get_db  # noqa: E402
from app.horario import agora  # noqa: E402

ADMIN_USUARIO = "dono"
ADMIN_SENHA = "senha-de-teste-123"
TELEFONE = "(62) 98123-4567"

TABELAS = ["itens_pedido", "pedidos", "sabores", "usuarios", "tentativas_falhas", "bloqueios"]


def url_banco_teste() -> str:
    url = os.environ.get("TEST_DATABASE_URL", "")
    if not url:
        pytest.exit(
            "Defina TEST_DATABASE_URL no .env apontando para um banco de teste, ex.:\n"
            "  TEST_DATABASE_URL=postgresql://postgres:SUA_SENHA@localhost:5432/frutos_teste\n"
            "Veja a seção 'Rodando os testes' de docs/instalacao.md.",
            returncode=2,
        )
    nome = conninfo_to_dict(url).get("dbname", "")
    if "teste" not in nome:
        pytest.exit(f"Por segurança, o banco de teste precisa ter 'teste' no nome (atual: {nome!r}).", returncode=2)
    return url


URL_TESTE = url_banco_teste()


def config_teste(**extra) -> dict:
    config = {
        "TESTING": True,
        "SECRET_KEY": "chave-so-para-testes",
        "DATABASE_URL": URL_TESTE,
        # O cliente de testes usa http://; em produção o cookie é Secure (há
        # um teste específico verificando isso).
        "SESSION_COOKIE_SECURE": False,
    }
    config.update(extra)
    return config


def banco_zerado() -> None:
    """Apaga e recria todas as tabelas do banco de teste."""
    with conectar(URL_TESTE) as con:
        con.execute(f"DROP TABLE IF EXISTS {', '.join(TABELAS)} CASCADE")
        criar_tabelas(con)


@pytest.fixture
def app():
    from app import create_app

    banco_zerado()
    app = create_app(config_teste())
    with app.app_context():
        con = get_db()
        with con.transaction(), con.cursor() as cur:
            cur.executemany(
                "INSERT INTO sabores (nome, categoria, disponivel) VALUES (%s, %s, %s)",
                [("Pequi", "Tradicionais", True), ("Açaí", "Tradicionais", True), ("Pistache", "Especiais", False)],
            )
            cur.execute(
                "INSERT INTO usuarios (usuario, senha_hash, criado_em) VALUES (%s, %s, %s)",
                (ADMIN_USUARIO, generate_password_hash(ADMIN_SENHA), agora()),
            )
    yield app


@pytest.fixture
def client(app):
    return app.test_client()


def consulta(app, sql: str, params=()):
    """Executa um SELECT no banco de teste e devolve a primeira linha (dict)."""
    with app.app_context():
        return get_db().execute(sql, params).fetchone()


def token_csrf(client, url: str) -> str:
    """Abre a página e extrai o token CSRF do formulário."""
    html = client.get(url).get_data(as_text=True)
    achado = re.search(r'name="csrf_token" value="([^"]+)"', html)
    assert achado, f"token CSRF não encontrado em {url}"
    return achado.group(1)


def id_sabor(app, nome: str) -> int:
    return consulta(app, "SELECT id FROM sabores WHERE nome = %s", (nome,))["id"]


def dados_pedido(app, **extra) -> dict:
    dados = {
        "nome_responsavel": "Maria Souza",
        "instituicao": "Escola Municipal Cerrado",
        "telefone": TELEFONE,
        "data_desejada": "",
        "observacoes": "Entregar pela manhã",
        f"qtd_{id_sabor(app, 'Pequi')}": "10",
        f"qtd_{id_sabor(app, 'Açaí')}": "5",
    }
    dados.update(extra)
    return dados


def enviar_pedido(client, app, **extra):
    dados = dados_pedido(app, **extra)
    dados["csrf_token"] = token_csrf(client, "/pedido")
    return client.post("/pedido", data=dados)


def login(client, usuario=ADMIN_USUARIO, senha=ADMIN_SENHA):
    token = token_csrf(client, "/admin/login")
    return client.post("/admin/login", data={"usuario": usuario, "senha": senha, "csrf_token": token})
