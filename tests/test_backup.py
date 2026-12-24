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


# ------------------------------------------------------------ fórmulas no CSV

PERIGOSOS = [
    '=HYPERLINK("http://site-falso.com";"clique")', "+1+1", "-1+1", "@SUM(1)", "\t=1+1", '"=1+1', "＝1+1",
    "Ana;=1+1", "Ana,=1+1", 'Ana;"=1+1', "ok\n=1+1", "ok\n\n - item", ";;=1;=2",
    "'=já tinha apóstrofo", "''=dois", "D'Ávila; e-mail a@b.com, 1+1=2", "'comum'",
]


def gravar_textos(app, textos) -> None:
    from app.db import get_db

    with app.app_context():
        for t in textos:
            get_db().execute("INSERT INTO pedidos (nome_responsavel, instituicao, telefone, observacoes) "
                             "VALUES (%s, %s, '62999998888', %s)", (t, t, t))
        # 60 caracteres é o máximo do banco: a proteção não pode estourá-lo na volta.
        get_db().execute("INSERT INTO sabores (nome, categoria) VALUES (%s, '=categoria')", ("=" + "x" * 59,))
        get_db().execute("INSERT INTO itens_pedido (pedido_id, nome_sabor, quantidade) VALUES (1, '=sabor', 1)")


def fotografia(app) -> list:
    from app.db import get_db

    with app.app_context():
        return [get_db().execute(f"SELECT * FROM {t} ORDER BY id").fetchall() for t in backup.TABELAS]


def test_csv_nao_tem_celula_que_vire_formula(app, tmp_path, banco_de_teste):
    """O Excel em português separa por ';' e não por ',': nenhum dos dois pode
    produzir uma célula que comece como fórmula."""
    import csv
    import io

    gravar_textos(app, PERIGOSOS)
    pasta = backup.exportar(tmp_path)
    for tabela in backup.TABELAS:
        conteudo = (pasta / f"{tabela}.csv").read_text(encoding="utf-8")
        for separador in ",;\t":
            for linha in csv.reader(io.StringIO(conteudo), delimiter=separador):
                for celula in linha:
                    assert not celula.lstrip(' \t\n"').startswith(tuple("=+-@＝＋－＠")), (separador, celula)


def test_restauracao_devolve_os_textos_exatamente_iguais(app, tmp_path, banco_de_teste):
    gravar_textos(app, PERIGOSOS)
    antes = fotografia(app)
    pasta = backup.exportar(tmp_path)
    banco_zerado()
    backup.restaurar(pasta)
    assert fotografia(app) == antes


def test_restaura_backup_antigo_sem_a_protecao(app, tmp_path, banco_de_teste):
    pasta = backup.exportar(tmp_path)
    with open(pasta / "pedidos.csv", "a", encoding="utf-8", newline="") as arq:
        arq.write('1,=1+1,Escola,62999998888,,- sem lactose,Novo,2026-11-30 10:00:00+00,2026-11-30 10:00:00+00\n')
    banco_zerado()
    backup.restaurar(pasta)
    pedido = consulta(app, "SELECT * FROM pedidos")
    assert (pedido["nome_responsavel"], pedido["observacoes"]) == ("=1+1", "- sem lactose")
