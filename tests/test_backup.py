"""Backup em CSV e restauração num banco vazio (backup.py)."""

import pytest

import backup
from conftest import URL_TESTE, banco_zerado, consulta, enviar_pedido


@pytest.fixture
def banco_de_teste(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", URL_TESTE)


def test_backup_e_restauracao(client, app, tmp_path, banco_de_teste):
    enviar_pedido(client, app)
    enviar_pedido(app.test_client(), app, instituicao="Empresa Ipê Amarelo")

    pasta = backup.exportar(tmp_path)
    assert (pasta / "pedidos.csv").read_text(encoding="utf-8").count("\n") == 3  # cabeçalho + 2

    banco_zerado()  # "perdemos" o banco
    backup.restaurar(pasta)

    assert consulta(app, "SELECT COUNT(*) AS n FROM pedidos")["n"] == 2
    assert consulta(app, "SELECT instituicao FROM pedidos WHERE id = 2")["instituicao"] == "Empresa Ipê Amarelo"
    assert consulta(app, "SELECT COUNT(*) AS n FROM itens_pedido WHERE pedido_id = 1")["n"] == 2
    # O próximo pedido continua a numeração (nº 3), sem conflito de ID.
    enviar_pedido(app.test_client(), app)
    assert consulta(app, "SELECT MAX(id) AS m FROM pedidos")["m"] == 3


def test_restauracao_recusa_banco_com_dados(app, tmp_path, banco_de_teste):
    pasta = backup.exportar(tmp_path)
    with pytest.raises(SystemExit):
        backup.restaurar(pasta)  # o banco de teste já tem sabores
