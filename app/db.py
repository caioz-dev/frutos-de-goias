"""Acesso ao banco de dados PostgreSQL (driver psycopg, versão 3).

Regra de ouro deste projeto: TODA consulta usa parâmetros (%s) e nunca
concatena texto vindo do usuário no SQL. Isso impede injeção de SQL.

Conexão por requisição: abre na primeira consulta e fecha ao fim da
requisição. É o modelo certo para hospedagem serverless (Vercel), onde não
há um processo de longa duração para manter um pool; o pool fica do lado do
Neon (URL "pooled", que passa pelo PgBouncer).
"""

from pathlib import Path

import psycopg
from flask import current_app, g
from psycopg.rows import dict_row

from .horario import agora  # noqa: F401  (reexportado para as rotas)

ESQUEMA = Path(__file__).parent / "schema.sql"


def conectar(url: str) -> psycopg.Connection:
    """Abre uma conexão nova.

    * autocommit=True: cada comando avulso é gravado na hora. Operações com
      mais de um comando usam `with con.transaction():` (BEGIN ... COMMIT,
      ou ROLLBACK se der erro no meio).
    * dict_row: as linhas vêm como dicionários (row["nome"]).
    * prepare_threshold=None: não usa "prepared statements" no servidor, que
      não funcionam através do PgBouncer em modo transação (URL pooled do Neon).
    """
    return psycopg.connect(
        url,
        autocommit=True,
        row_factory=dict_row,
        prepare_threshold=None,
        connect_timeout=10,
        application_name="frutos-de-goias",
    )


def get_db() -> psycopg.Connection:
    """Abre (uma vez por requisição) a conexão com o banco."""
    if "db" not in g:
        g.db = conectar(current_app.config["DATABASE_URL"])
    return g.db


def close_db(_erro=None) -> None:
    """Fecha a conexão ao final da requisição."""
    con = g.pop("db", None)
    if con is not None:
        con.close()


def criar_tabelas(con: psycopg.Connection) -> None:
    """Cria as tabelas caso ainda não existam (idempotente)."""
    con.execute(ESQUEMA.read_text(encoding="utf-8"))


def init_app(app) -> None:
    app.teardown_appcontext(close_db)
