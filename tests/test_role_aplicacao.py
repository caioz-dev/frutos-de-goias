"""Role de menor privilégio usada pelo site (app/role_aplicacao.sql)."""

from pathlib import Path

import psycopg
import pytest
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo

from app import create_app
from app.db import conectar
from conftest import (
    TELEFONE, URL_TESTE, config_teste, consulta, enviar_pedido, id_sabor, login, token_csrf,
)

SCRIPT = (Path(__file__).resolve().parent.parent / "app" / "role_aplicacao.sql").read_text(encoding="utf-8")
# Roles valem para o servidor inteiro: o nome leva o do banco para que os
# testes nunca mexam na role de verdade.
ROLE = "frutos_app_" + conninfo_to_dict(URL_TESTE)["dbname"]


def aplicar_script(con) -> None:
    con.execute(SCRIPT.replace("frutos_app", ROLE))


def apagar_role(con) -> None:
    if con.execute("SELECT 1 FROM pg_roles WHERE rolname = %s", (ROLE,)).fetchone():
        con.execute(sql.SQL("DROP OWNED BY {0}; DROP ROLE {0}").format(sql.Identifier(ROLE)))


@pytest.fixture
def url_restrita(app):
    """URL do banco de teste em que toda conexão assume a role restrita."""
    with conectar(URL_TESTE) as con:
        apagar_role(con)
        aplicar_script(con)
        aplicar_script(con)  # idempotente
    yield make_conninfo(URL_TESTE, options=f"-c role={ROLE}")
    with conectar(URL_TESTE) as con:
        apagar_role(con)


def test_site_inteiro_funciona_com_a_role_restrita(app, url_restrita):
    site = create_app(config_teste(DATABASE_URL=url_restrita))
    cliente, dono = site.test_client(), site.test_client()

    # Área pública: catálogo, pedido, confirmação, consulta certa e errada.
    assert cliente.get("/").status_code == 200
    assert enviar_pedido(cliente, app).status_code == 302
    assert cliente.get("/pedido/confirmacao").status_code == 200
    for telefone, esperado in ((TELEFONE, 200), ("62900000000", 404)):
        dados = {"numero": "1", "telefone": telefone, "csrf_token": token_csrf(cliente, "/consultar")}
        assert cliente.post("/consultar", data=dados).status_code == esperado

    # Área do dono.
    assert login(dono, senha="errada").status_code == 401
    assert login(dono).status_code == 302

    def enviar(url, **dados):
        # O token CSRF é de uso único: cada POST aceito troca o token.
        token = token_csrf(dono, "/admin/sabores")
        return dono.post(url, data={"csrf_token": token, **dados}).status_code

    pequi = id_sabor(app, "Pequi")
    assert enviar("/admin/pedidos/1/status", status="Em separação") == 302
    assert enviar("/admin/sabores", nome="Baru", categoria="Tradicionais") == 302
    assert enviar(f"/admin/sabores/{pequi}/editar", nome="Pequi Novo", categoria="Tradicionais") == 302
    assert enviar(f"/admin/sabores/{pequi}/disponibilidade") == 302
    for url in ("/admin/pedidos", "/admin/pedidos/1", "/admin/pedidos/1/imprimir", "/admin/pedidos/imprimir"):
        assert dono.get(url).status_code == 200, url
    assert enviar("/admin/logout") == 302
    assert dono.get("/admin/pedidos").status_code == 302

    # Bloqueio de login (grava em bloqueios).
    invasor = site.test_client()
    assert [login(invasor, senha="errada").status_code for _ in range(6)][-1] == 429
    assert consulta(app, "SELECT status FROM pedidos WHERE id = 1")["status"] == "Em separação"


@pytest.mark.parametrize("comando", [
    "DROP TABLE pedidos",
    "TRUNCATE pedidos CASCADE",
    "ALTER TABLE pedidos ADD COLUMN x text",
    "CREATE TABLE invasor (x text)",
    "CREATE ROLE invasor",
    "DELETE FROM pedidos",
    "DELETE FROM itens_pedido",
    "DELETE FROM sabores",
    "DELETE FROM usuarios",
    "UPDATE pedidos SET telefone = '62900000000'",
    "UPDATE itens_pedido SET quantidade = 1",
    "UPDATE usuarios SET senha_hash = 'x'",
    "INSERT INTO usuarios (usuario, senha_hash) VALUES ('invasor', 'x')",
    "SELECT * FROM auditoria",
])
def test_role_restrita_nao_faz_o_que_o_site_nao_precisa(url_restrita, comando):
    with conectar(url_restrita) as con, pytest.raises(psycopg.errors.InsufficientPrivilege):
        con.execute(comando)


def test_script_recusa_role_com_poder_demais(app, url_restrita):
    """Ex.: criada pelo Console do Neon, que a coloca em neon_superuser."""
    with conectar(URL_TESTE) as con:
        con.execute(sql.SQL("GRANT pg_write_all_data TO {}").format(sql.Identifier(ROLE)))
        with pytest.raises(psycopg.errors.RaiseException, match="participa de outra role"):
            aplicar_script(con)
        con.execute("ROLLBACK")
