"""Testes da área pública: catálogo, pedido e consulta."""

from datetime import date, timedelta

import pytest

from app.db import get_db
from conftest import TELEFONE, consulta, dados_pedido, enviar_pedido, id_sabor, token_csrf


def contar_pedidos(app) -> int:
    return consulta(app, "SELECT COUNT(*) AS n FROM pedidos")["n"]


def test_catalogo_mostra_sabores_e_indisponivel_esmaecido(client):
    html = client.get("/").get_data(as_text=True)
    assert "Pequi" in html and "Pistache" in html
    assert "sabor--indisponivel" in html
    assert "Indisponível" in html


def test_busca_ignora_acentos(client):
    html = client.get("/?q=acai").get_data(as_text=True)
    assert "Açaí" in html
    assert "Pequi" not in html


def test_formulario_nao_oferece_campo_para_sabor_indisponivel(client, app):
    html = client.get("/pedido").get_data(as_text=True)
    assert f'name="qtd_{id_sabor(app, "Pistache")}"' not in html
    assert f'name="qtd_{id_sabor(app, "Pequi")}"' in html


def test_criar_pedido_valido(client, app):
    amanha = (date.today() + timedelta(days=1)).isoformat()
    resp = enviar_pedido(client, app, data_desejada=amanha)
    assert resp.status_code == 302
    assert resp.headers["Location"].endswith("/pedido/confirmacao")

    with app.app_context():
        pedido = get_db().execute("SELECT * FROM pedidos").fetchone()
        itens = get_db().execute("SELECT nome_sabor, quantidade FROM itens_pedido ORDER BY nome_sabor").fetchall()
    assert pedido["status"] == "Novo"
    assert pedido["telefone"] == "62981234567"  # gravado só com dígitos
    assert pedido["data_desejada"].isoformat() == amanha
    assert [(i["nome_sabor"], i["quantidade"]) for i in itens] == [("Açaí", 5), ("Pequi", 10)]

    html = client.get("/pedido/confirmacao").get_data(as_text=True)
    assert f"Pedido nº <strong>{pedido['id']}</strong>" in html
    assert "Total de itens" in html and "<strong>15</strong>" in html


def test_confirmacao_sem_pedido_volta_ao_catalogo(client):
    assert client.get("/pedido/confirmacao").status_code == 302


def test_rejeita_sabor_indisponivel(client, app):
    resp = enviar_pedido(client, app, **{f"qtd_{id_sabor(app, 'Pistache')}": "3"})
    assert resp.status_code == 400
    assert "Pistache está indisponível" in resp.get_data(as_text=True)
    assert contar_pedidos(app) == 0


def test_rejeita_sabor_inexistente(client, app):
    resp = enviar_pedido(client, app, qtd_9999="3")
    assert resp.status_code == 400
    assert contar_pedidos(app) == 0


@pytest.mark.parametrize("qtd", ["10000", "99999", "-1", "abc", "1.5", "1e2", "+5", " 5 0"])
def test_rejeita_quantidade_invalida(client, app, qtd):
    resp = enviar_pedido(client, app, **{f"qtd_{id_sabor(app, 'Pequi')}": qtd})
    assert resp.status_code == 400
    assert "Quantidade inválida" in resp.get_data(as_text=True)
    assert contar_pedidos(app) == 0


def test_aceita_limites_de_quantidade(client, app):
    resp = enviar_pedido(client, app, **{f"qtd_{id_sabor(app, 'Pequi')}": "9999",
                                         f"qtd_{id_sabor(app, 'Açaí')}": "1"})
    assert resp.status_code == 302
    with app.app_context():
        qtds = sorted(r["quantidade"] for r in get_db().execute("SELECT quantidade FROM itens_pedido"))
    assert qtds == [1, 9999]


@pytest.mark.parametrize("qtd", ["100", "250", "1000"])
def test_aceita_quantidades_acima_de_99(client, app, qtd):
    resp = enviar_pedido(client, app, **{f"qtd_{id_sabor(app, 'Pequi')}": qtd})
    assert resp.status_code == 302
    assert contar_pedidos(app) == 1


def test_formulario_permite_ate_9999(client):
    html = client.get("/pedido").get_data(as_text=True)
    assert 'max="9999"' in html
    assert 'max="99"' not in html
    assert "de 1 a 9999" in html


def test_rejeita_pedido_sem_itens(client, app):
    resp = enviar_pedido(client, app, **{f"qtd_{id_sabor(app, 'Pequi')}": "", f"qtd_{id_sabor(app, 'Açaí')}": "0"})
    assert resp.status_code == 400
    assert "Escolha pelo menos um sabor" in resp.get_data(as_text=True)


@pytest.mark.parametrize("campo, valor, mensagem", [
    ("nome_responsavel", "", "Nome do responsável é obrigatório"),
    ("instituicao", "   ", "Instituição é obrigatório"),
    ("telefone", "", "Telefone/WhatsApp é obrigatório"),
    ("telefone", "1234", "Telefone/WhatsApp inválido"),
    ("nome_responsavel", "x" * 101, "no máximo 100"),
    ("observacoes", "x" * 301, "no máximo 300"),
    ("data_desejada", "2020-01-01", "não pode estar no passado"),
    ("data_desejada", "31/12/2030", "Data desejada inválida"),
])
def test_valida_campos_do_cliente(client, app, campo, valor, mensagem):
    resp = enviar_pedido(client, app, **{campo: valor})
    assert resp.status_code == 400
    assert mensagem in resp.get_data(as_text=True)
    assert contar_pedidos(app) == 0


def test_html_do_cliente_e_escapado(client, app):
    """Texto com <script> é exibido como texto, nunca executado (XSS)."""
    enviar_pedido(client, app, nome_responsavel="<script>alert(1)</script>")
    html = client.get("/pedido/confirmacao").get_data(as_text=True)
    assert "<script>alert(1)</script>" not in html
    assert "&lt;script&gt;" in html


# ------------------------------------------------------------ consulta pública

def consultar(client, numero, telefone):
    token = token_csrf(client, "/consultar")
    return client.post("/consultar", data={"numero": numero, "telefone": telefone, "csrf_token": token})


def test_consulta_com_numero_e_telefone_corretos(client, app):
    enviar_pedido(client, app)
    outro = app.test_client()  # outro navegador, sem a sessão do pedido
    resp = consultar(outro, "1", "+55 62 98123-4567")
    html = resp.get_data(as_text=True)
    assert resp.status_code == 200
    assert "Pedido nº 1" in html and "Novo" in html
    # Dados pessoais não aparecem na consulta pública.
    assert "Maria Souza" not in html
    assert "98123-4567" not in html


def test_consulta_com_telefone_errado_nao_revela_pedido(client, app):
    enviar_pedido(client, app)
    resp = consultar(app.test_client(), "1", "(62) 98888-7777")
    assert resp.status_code == 404
    assert "Pedido não encontrado" in resp.get_data(as_text=True)


def test_consulta_bloqueia_apos_muitas_tentativas(client, app):
    enviar_pedido(client, app)
    outro = app.test_client()
    for _ in range(10):
        consultar(outro, "1", "(62) 90000-0000")
    resp = consultar(outro, "1", TELEFONE)  # até o correto é recusado durante o bloqueio
    assert resp.status_code == 429


def test_migracao_libera_quantidades_ate_9999(client, app):
    """Banco antigo (CHECK 1 a 99) com pedidos reais passa a aceitar até 9999
    ao rodar criar_tabelas (flask init-db), sem perder nem alterar nenhum dado."""
    from app.db import criar_tabelas

    with app.app_context():
        con = get_db()
        con.execute("ALTER TABLE itens_pedido DROP CONSTRAINT itens_pedido_quantidade_check")
        con.execute("ALTER TABLE itens_pedido ADD CONSTRAINT itens_pedido_quantidade_check "
                    "CHECK (quantidade BETWEEN 1 AND 99)")
    assert enviar_pedido(client, app).status_code == 302  # pedido feito com a regra antiga
    fotografia = ("SELECT p.id, p.instituicao, p.status, p.criado_em, i.nome_sabor, i.quantidade "
                  "FROM pedidos p JOIN itens_pedido i ON i.pedido_id = p.id ORDER BY i.id")
    with app.app_context():
        con = get_db()
        antes = con.execute(fotografia).fetchall()
        sabores_antes = con.execute("SELECT * FROM sabores ORDER BY id").fetchall()
        usuarios_antes = con.execute("SELECT * FROM usuarios ORDER BY id").fetchall()
        criar_tabelas(con)
        criar_tabelas(con)  # idempotente
        assert con.execute(fotografia).fetchall() == antes
        assert con.execute("SELECT * FROM sabores ORDER BY id").fetchall() == sabores_antes
        assert con.execute("SELECT * FROM usuarios ORDER BY id").fetchall() == usuarios_antes
        regra = con.execute(
            "SELECT pg_get_constraintdef(oid) AS d FROM pg_constraint "
            "WHERE conname = 'itens_pedido_quantidade_check'"
        ).fetchone()["d"]
    assert len(antes) == 2
    assert "9999" in regra and "<= 99)" not in regra
    assert enviar_pedido(client, app, **{f"qtd_{id_sabor(app, 'Pequi')}": "5000"}).status_code == 302


def test_banco_recusa_quantidade_acima_de_9999(app):
    import psycopg

    with app.app_context():
        con = get_db()
        pid = con.execute("INSERT INTO pedidos (nome_responsavel, instituicao, telefone) "
                          "VALUES ('a', 'b', '62999998888') RETURNING id").fetchone()["id"]
        with pytest.raises(psycopg.errors.CheckViolation):
            con.execute("INSERT INTO itens_pedido (pedido_id, nome_sabor, quantidade) VALUES (%s, 'x', 10000)", (pid,))


# ------------------------------------------------------------ limite de envios

def test_pedido_bloqueia_apos_10_envios(client, app):
    for _ in range(10):
        assert enviar_pedido(client, app).status_code == 302
    resp = enviar_pedido(client, app, nome_responsavel="Cliente Bloqueado")
    html = resp.get_data(as_text=True)
    assert resp.status_code == 429
    assert "Muitos pedidos enviados" in html
    assert "Cliente Bloqueado" in html  # o que foi digitado não se perde
    assert contar_pedidos(app) == 10


def test_limite_de_pedidos_conta_envios_invalidos_mas_nao_o_get(client, app):
    for _ in range(12):
        assert client.get("/pedido").status_code == 200
    for _ in range(10):
        assert enviar_pedido(client, app, telefone="1234").status_code == 400
    assert enviar_pedido(client, app).status_code == 429
    assert contar_pedidos(app) == 0


def test_limite_de_pedidos_e_por_ip_e_expira(app):
    from app import create_app
    from conftest import config_teste

    atras_do_proxy = create_app(config_teste(PROXY_CONFIAVEL=1))

    def enviar(ip):
        cliente = atras_do_proxy.test_client()
        cliente.environ_base["HTTP_X_FORWARDED_FOR"] = ip
        return enviar_pedido(cliente, app).status_code

    assert [enviar("203.0.113.5") for _ in range(11)] == [302] * 10 + [429]
    assert enviar("203.0.113.6") == 302  # outro cliente segue livre
    with app.app_context():  # passa o tempo da janela
        get_db().execute("UPDATE tentativas_falhas SET momento = momento - interval '1 hour'")
    assert enviar("203.0.113.5") == 302


def test_envios_simultaneos_nao_furam_o_limite(app):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    n = 16
    largada = Barrier(n, timeout=30)
    dados = dados_pedido(app)
    clientes = [app.test_client() for _ in range(n)]
    tokens = [token_csrf(c, "/pedido") for c in clientes]

    def enviar(i):
        largada.wait()
        return clientes[i].post("/pedido", data={**dados, "csrf_token": tokens[i]}).status_code

    with ThreadPoolExecutor(n) as fila:
        codigos = list(fila.map(enviar, range(n)))
    assert codigos.count(302) == 10 and codigos.count(429) == n - 10
    assert contar_pedidos(app) == 10


# ------------------------------------------------------------ contador da consulta

def test_consulta_certa_nao_zera_o_contador_de_falhas(client, app):
    """Quem tem um pedido próprio não pode intercalar consultas certas para
    chutar telefones de outros pedidos sem nunca ser bloqueado."""
    enviar_pedido(client, app)
    curioso = app.test_client()
    for _ in range(9):
        assert consultar(curioso, "1", "(62) 90000-0000").status_code == 404
    assert consultar(curioso, "1", TELEFONE).status_code == 200  # 9 falhas ainda não bloqueiam
    assert consultar(curioso, "1", "(62) 90000-0000").status_code == 404  # 10ª falha
    assert consultar(curioso, "1", TELEFONE).status_code == 429


def test_consultas_certas_nao_contam_como_falha(client, app):
    enviar_pedido(client, app)
    outro = app.test_client()
    for _ in range(12):
        assert consultar(outro, "1", TELEFONE).status_code == 200


def test_falhas_antigas_da_consulta_expiram(client, app):
    enviar_pedido(client, app)
    outro = app.test_client()
    for _ in range(9):
        consultar(outro, "1", "(62) 90000-0000")
    with app.app_context():  # passam os 5 minutos da janela
        get_db().execute("UPDATE tentativas_falhas SET momento = momento - interval '6 minutes'")
    assert consultar(outro, "1", "(62) 90000-0000").status_code == 404
    assert consultar(outro, "1", TELEFONE).status_code == 200


# ------------------------------------------------------------ Unicode e caracteres especiais

def pedido_gravado(app):
    return consulta(app, "SELECT * FROM pedidos ORDER BY id DESC LIMIT 1")


@pytest.mark.parametrize("campo", ["nome_responsavel", "instituicao"])
@pytest.mark.parametrize("valor", ["\u200b\u200d", "\u2060\ufeff", "\u3164", "\u2800", "\u00ad", "\u202e", "...", "\u0301"])
def test_rejeita_texto_invisivel_ou_sem_letras(client, app, campo, valor):
    resp = enviar_pedido(client, app, **{campo: valor})
    assert resp.status_code == 400
    assert contar_pedidos(app) == 0


def test_remove_caracteres_invisiveis_e_de_direcao(client, app):
    assert enviar_pedido(client, app, nome_responsavel="Ma\u200bria\u202e \u2066Souza\u0085\x00",
                         observacoes="sem\u202e lactose\ufeff").status_code == 302
    pedido = pedido_gravado(app)
    assert pedido["nome_responsavel"] == "Maria Souza"
    assert pedido["observacoes"] == "sem lactose"


def test_nome_fica_em_uma_linha_e_observacoes_mantem_as_quebras(client, app):
    assert enviar_pedido(client, app, nome_responsavel="Maria\r\nSouza\u2028Lima\u00a0 Reis",
                         observacoes="linha 1\r\nlinha 2\u2028linha 3").status_code == 302
    pedido = pedido_gravado(app)
    assert pedido["nome_responsavel"] == "Maria Souza Lima Reis"
    assert pedido["observacoes"] == "linha 1\nlinha 2\nlinha 3"


def test_acento_decomposto_vira_composto(client, app):
    """'a' + acento avulso (comum ao colar do macOS) é gravado como 'á'."""
    assert enviar_pedido(client, app, nome_responsavel="Joa\u0303o Jose\u0301").status_code == 302
    assert pedido_gravado(app)["nome_responsavel"] == "Jo\u00e3o Jos\u00e9"


@pytest.mark.parametrize("nome", ["D'Ávila & Filhos <Ltda>", "Müller-Nuñez Ø.", "José \"Zé\"; DROP TABLE pedidos; --",
                                  "李小龙", "Ana 100%_\\"])
def test_nomes_legitimos_ficam_como_digitados(client, app, nome):
    assert enviar_pedido(client, app, nome_responsavel=nome, observacoes="Obrigado 😀 açaí").status_code == 302
    pedido = pedido_gravado(app)
    assert pedido["nome_responsavel"] == nome
    assert pedido["observacoes"] == "Obrigado 😀 açaí"


# Bug: "²".isdigit() é verdadeiro, mas int("²") falha (erro 500).
@pytest.mark.parametrize("numero", ["²", "1²", "①", "١"])
def test_consulta_com_numero_unicode_responde_nao_encontrado(client, app, numero):
    enviar_pedido(client, app)
    resp = consultar(app.test_client(), numero, TELEFONE)
    assert resp.status_code == 404
    assert "Pedido não encontrado" in resp.get_data(as_text=True)


@pytest.mark.parametrize("campo", ["qtd_²", "qtd_" + "9" * 5000])
def test_id_de_sabor_invalido_no_formulario_e_recusado(client, app, campo):
    resp = enviar_pedido(client, app, **{campo: "3"})
    assert resp.status_code == 400
    assert "não existe" in resp.get_data(as_text=True)


def test_quantidade_com_digito_unicode_e_recusada(client, app):
    resp = enviar_pedido(client, app, **{f"qtd_{id_sabor(app, 'Pequi')}": "٥"})
    assert resp.status_code == 400
    assert "Quantidade inválida" in resp.get_data(as_text=True)


# Bug: dígito fora do ASCII passava no Python e o CHECK do banco recusava (erro 500).
@pytest.mark.parametrize("telefone", ["٦٢٩٨١٢٣٤٥٦٧", "(62) 98123-456٧", "６２９８１２３４５６７"])
def test_telefone_com_digito_unicode_tem_mensagem_de_erro(client, app, telefone):
    resp = enviar_pedido(client, app, telefone=telefone)
    assert resp.status_code == 400
    assert "Telefone/WhatsApp inválido" in resp.get_data(as_text=True)
    assert contar_pedidos(app) == 0


# ------------------------------------------------------------ formato do telefone (HTML = servidor = banco)

TELEFONES_ACEITOS = {
    "(62) 98123-4567": "62981234567",
    "62981234567": "62981234567",
    "62 3333.4444": "6233334444",
    "+55 (62) 98123-4567": "62981234567",
    "+55 (062) 98123-4567": "62981234567",
    "5562981234567": "62981234567",
    "062 98123-4567": "62981234567",
    "55 99123-4567": "55991234567",  # 55 aqui é o DDD de Santa Maria (RS)
    "\u202a+55 62 98123\u20114567\u202c": "62981234567",  # colado do WhatsApp
    "62\u00a098123\u20134567": "62981234567",
}
TELEFONES_RECUSADOS = [
    "1234", "98123-4567", "0000000000", "+55 98123-4567", "629812345678", "62 98123-4567 Ana",
    "62 3333-4444 ramal 7", "62 3333-4444 / 5555", "+1 62 98123-4567", "٦٢٩٨١٢٣٤٥٦٧", "62 98123-456²7",
    "62" + "-" * 40 + "981234567",
]


@pytest.mark.parametrize("digitado, gravado", TELEFONES_ACEITOS.items())
def test_telefone_aceito_e_gravado_normalizado(client, app, digitado, gravado):
    assert enviar_pedido(client, app, telefone=digitado).status_code == 302
    assert consulta(app, "SELECT telefone FROM pedidos")["telefone"] == gravado
    assert consultar(app.test_client(), "1", digitado).status_code == 200


@pytest.mark.parametrize("digitado", TELEFONES_RECUSADOS)
def test_telefone_fora_do_formato_e_recusado(client, app, digitado):
    resp = enviar_pedido(client, app, telefone=digitado)
    assert resp.status_code == 400
    assert "Telefone/WhatsApp inválido" in resp.get_data(as_text=True)
    assert contar_pedidos(app) == 0


@pytest.mark.parametrize("url", ["/pedido", "/consultar"])
def test_html_usa_a_mesma_regra_de_telefone_do_servidor(client, url):
    from html import unescape

    from app.seguranca import TELEFONE_MAX, TELEFONE_PATTERN

    html = unescape(client.get(url).get_data(as_text=True))
    assert f'pattern="{TELEFONE_PATTERN}"' in html
    assert f'maxlength="{TELEFONE_MAX}"' in html


# ------------------------------------------------------------ prazo da página de confirmação

def envelhecer_pedido(app, minutos: int) -> None:
    with app.app_context():
        get_db().execute("UPDATE pedidos SET criado_em = criado_em - %s * interval '1 minute'", (minutos,))


def test_confirmacao_vale_por_30_minutos(client, app):
    enviar_pedido(client, app)
    envelhecer_pedido(app, 29)
    resp = client.get("/pedido/confirmacao")
    assert resp.status_code == 200
    assert "30 minutos" in resp.get_data(as_text=True)

    envelhecer_pedido(app, 2)  # 31 minutos
    resp = client.get("/pedido/confirmacao")
    assert resp.status_code == 302
    assert resp.headers["Location"].endswith("/consultar")
    html = client.get("/consultar").get_data(as_text=True)
    assert "30 minutos" in html and "Maria Souza" not in html


def test_copia_do_cookie_de_confirmacao_tambem_expira(client, app):
    enviar_pedido(client, app)
    cookie = client.get_cookie("sessao_sorveteria").value
    envelhecer_pedido(app, 31)
    client.get("/pedido/confirmacao")  # expira no navegador original
    copia = app.test_client()
    copia.set_cookie("sessao_sorveteria", cookie)
    assert copia.get("/pedido/confirmacao").status_code == 302


def test_novo_pedido_depois_do_prazo_mostra_a_confirmacao(client, app):
    enviar_pedido(client, app)
    envelhecer_pedido(app, 31)
    client.get("/pedido/confirmacao")
    enviar_pedido(client, app, nome_responsavel="Ana Lima")
    assert "Ana Lima" in client.get("/pedido/confirmacao").get_data(as_text=True)


def test_confirmacao_nao_fica_guardada_no_navegador(client, app):
    enviar_pedido(client, app)
    assert client.get("/pedido/confirmacao").headers["Cache-Control"] == "no-store"
