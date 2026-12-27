"""Testes da área do dono: login, pedidos, status, impressão e sabores."""

import pytest
from werkzeug.security import check_password_hash

from app.db import get_db
from app.horario import hoje
from conftest import ADMIN_SENHA, ADMIN_USUARIO, consulta, enviar_pedido, id_sabor, login, token_csrf

ROTAS_PROTEGIDAS_GET = [
    "/admin/",
    "/admin/pedidos",
    "/admin/pedidos/1",
    "/admin/pedidos/1/imprimir",
    "/admin/pedidos/imprimir",
    "/admin/sabores",
    "/admin/sabores/1/editar",
]


@pytest.mark.parametrize("url", ROTAS_PROTEGIDAS_GET)
def test_admin_bloqueado_sem_login(client, app, url):
    enviar_pedido(app.test_client(), app)
    resp = client.get(url)
    assert resp.status_code == 302
    assert "/admin/login" in resp.headers["Location"]


def test_post_admin_bloqueado_sem_login(client, app):
    enviar_pedido(app.test_client(), app)
    token = token_csrf(client, "/admin/login")
    resp = client.post("/admin/pedidos/1/status", data={"status": "Em separação", "csrf_token": token})
    assert resp.status_code == 302 and "/admin/login" in resp.headers["Location"]
    assert consulta(app, "SELECT status FROM pedidos WHERE id = 1")["status"] == "Novo"


def test_login_com_senha_errada(client):
    resp = login(client, senha="senha-errada")
    assert resp.status_code == 401
    assert "Usuário ou senha incorretos" in resp.get_data(as_text=True)
    assert client.get("/admin/pedidos").status_code == 302  # continua sem acesso


def test_login_com_usuario_inexistente_tem_mesma_mensagem(client):
    resp = login(client, usuario="ninguem")
    assert resp.status_code == 401
    assert "Usuário ou senha incorretos" in resp.get_data(as_text=True)


def test_login_correto_e_logout(client):
    resp = login(client)
    assert resp.status_code == 302 and resp.headers["Location"].endswith("/admin/pedidos")
    assert client.get("/admin/pedidos").status_code == 200

    token = token_csrf(client, "/admin/pedidos")
    client.post("/admin/logout", data={"csrf_token": token})
    assert client.get("/admin/pedidos").status_code == 302


def test_bloqueia_ip_apos_5_falhas(client):
    for _ in range(5):
        assert login(client, senha="errada").status_code == 401
    resp = login(client)  # senha certa, mas o IP está bloqueado
    assert resp.status_code == 429
    assert "Muitas tentativas" in resp.get_data(as_text=True)


def test_login_nao_redireciona_para_site_externo(client):
    token = token_csrf(client, "/admin/login")
    resp = client.post("/admin/login", data={
        "usuario": ADMIN_USUARIO, "senha": ADMIN_SENHA, "csrf_token": token,
        "next": "https://site-malicioso.example/",
    })
    assert resp.headers["Location"].endswith("/admin/pedidos")


def test_senha_guardada_como_hash(app):
    guardado = consulta(app, "SELECT senha_hash FROM usuarios")["senha_hash"]
    assert ADMIN_SENHA not in guardado
    assert check_password_hash(guardado, ADMIN_SENHA)


def test_comando_criar_admin(app):
    runner = app.test_cli_runner()
    resultado = runner.invoke(args=["criar-admin", "--usuario", "maria", "--senha", "outra-senha-forte"])
    assert "criado" in resultado.output
    row = consulta(app, "SELECT senha_hash FROM usuarios WHERE usuario = 'maria'")
    assert check_password_hash(row["senha_hash"], "outra-senha-forte")

    curta = runner.invoke(args=["criar-admin", "--usuario", "joao", "--senha", "123"])
    assert curta.exit_code != 0


def hash_do_admin(app):
    return consulta(app, "SELECT senha_hash FROM usuarios WHERE usuario = %s", (ADMIN_USUARIO,))["senha_hash"]


def test_trocar_senha_grava_so_o_hash(app):
    nova = "nova-senha-bem-longa"
    resultado = app.test_cli_runner().invoke(args=["trocar-senha"], input=f"{ADMIN_USUARIO}\n{nova}\n{nova}\n")
    assert resultado.exit_code == 0, resultado.output
    assert "trocada" in resultado.output
    assert nova not in resultado.output  # não aparece na tela
    guardado = hash_do_admin(app)
    assert nova not in guardado
    assert check_password_hash(guardado, nova)
    assert not check_password_hash(guardado, ADMIN_SENHA)


def test_trocar_senha_entra_com_a_nova(app, client):
    nova = "outra-senha-com-12+"
    app.test_cli_runner().invoke(args=["trocar-senha", "--usuario", ADMIN_USUARIO], input=f"{nova}\n{nova}\n")
    assert login(client, senha=ADMIN_SENHA).status_code != 302
    assert login(client, senha=nova).status_code == 302


def test_trocar_senha_usuario_inexistente(app):
    antes = hash_do_admin(app)
    resultado = app.test_cli_runner().invoke(args=["trocar-senha"], input="fulano\n")
    assert resultado.exit_code != 0
    assert "não existe" in resultado.output
    assert "Nova senha" not in resultado.output  # avisa antes de pedir a senha
    assert hash_do_admin(app) == antes
    assert consulta(app, "SELECT COUNT(*) AS n FROM usuarios WHERE usuario = 'fulano'")["n"] == 0


def test_trocar_senha_exige_12_caracteres(app):
    antes = hash_do_admin(app)
    curta = "onze-chars!"  # 11
    resultado = app.test_cli_runner().invoke(args=["trocar-senha", "--usuario", ADMIN_USUARIO], input=f"{curta}\n")
    assert "pelo menos 12 caracteres" in resultado.output
    assert resultado.exit_code != 0
    assert hash_do_admin(app) == antes

    # Depois do aviso, pergunta de novo; 12 caracteres já servem.
    ok = "doze-chars!!"
    resultado = app.test_cli_runner().invoke(args=["trocar-senha", "--usuario", ADMIN_USUARIO],
                                             input=f"{curta}\n{ok}\n{ok}\n")
    assert resultado.exit_code == 0, resultado.output
    assert check_password_hash(hash_do_admin(app), ok)


def test_trocar_senha_confirmacao_diferente_nao_grava(app):
    antes = hash_do_admin(app)
    resultado = app.test_cli_runner().invoke(args=["trocar-senha", "--usuario", ADMIN_USUARIO],
                                             input="primeira-senha-xx\nsegunda-senha-yy\n")
    assert resultado.exit_code != 0
    assert hash_do_admin(app) == antes


# ------------------------------------------------------------ sessão x banco

def assert_sessao_recusada(client):
    """A requisição volta para o login e o cookie deixa de ter o usuário."""
    resp = client.get("/admin/pedidos")
    assert resp.status_code == 302 and "/admin/login" in resp.headers["Location"]
    with client.session_transaction() as sessao:
        assert "usuario_id" not in sessao
    assert client.get("/admin/login").status_code == 200  # sem laço de redirecionamento


def test_usuario_apagado_perde_o_acesso_na_hora(client, app):
    login(client)
    assert client.get("/admin/pedidos").status_code == 200
    with app.app_context():
        get_db().execute("DELETE FROM usuarios WHERE usuario = %s", (ADMIN_USUARIO,))
    assert_sessao_recusada(client)


@pytest.mark.parametrize("comando", ["trocar-senha", "criar-admin"])
def test_trocar_a_senha_derruba_sessoes_abertas(client, app, comando):
    login(client)
    assert client.get("/admin/pedidos").status_code == 200
    nova = "nova-senha-bem-longa"
    resultado = app.test_cli_runner().invoke(args=[comando, "--usuario", ADMIN_USUARIO], input=f"{nova}\n{nova}\n")
    assert resultado.exit_code == 0, resultado.output
    assert_sessao_recusada(client)
    assert login(client, senha=nova).status_code == 302
    assert client.get("/admin/pedidos").status_code == 200


def test_logout_invalida_copia_do_cookie(client, app):
    """Quem copiou o cookie antes do logout não pode continuar usando-o."""
    app.test_cli_runner().invoke(args=["criar-admin", "--usuario", "maria", "--senha", "outra-senha-forte"])
    maria = app.test_client()
    login(maria, usuario="maria", senha="outra-senha-forte")
    login(client)
    copia = app.test_client()
    with client.session_transaction() as sessao:
        dados = dict(sessao)
    with copia.session_transaction() as sessao:
        sessao.update(dados)
    assert copia.get("/admin/pedidos").status_code == 200

    client.post("/admin/logout", data={"csrf_token": token_csrf(client, "/admin/pedidos")})
    assert_sessao_recusada(copia)
    assert maria.get("/admin/pedidos").status_code == 200  # outro usuário não é afetado
    assert login(client).status_code == 302
    assert client.get("/admin/pedidos").status_code == 200


def test_post_com_sessao_revogada_nao_altera_nada(client, app):
    enviar_pedido(app.test_client(), app)
    login(client)
    token = token_csrf(client, "/admin/pedidos/1")
    with app.app_context():
        get_db().execute("DELETE FROM usuarios")
    resp = client.post("/admin/pedidos/1/status", data={"status": "Em separação", "csrf_token": token})
    assert resp.status_code == 302 and "/admin/login" in resp.headers["Location"]
    assert consulta(app, "SELECT status FROM pedidos WHERE id = 1")["status"] == "Novo"


def test_trocar_a_senha_de_um_nao_derruba_o_outro(client, app):
    runner = app.test_cli_runner()
    runner.invoke(args=["criar-admin", "--usuario", "maria", "--senha", "outra-senha-forte"])

    login(client)
    runner.invoke(args=["trocar-senha", "--usuario", "maria"], input="nova-senha-maria\nnova-senha-maria\n")
    assert client.get("/admin/pedidos").status_code == 200


def test_sessao_expira_8_horas_apos_o_login_mesmo_em_uso(client, monkeypatch):
    """Usar o painel não pode adiar o fim da sessão para sempre."""
    import time
    inicio = time.time()
    login(client)
    for horas in (3, 6, 7.9):
        monkeypatch.setattr(time, "time", lambda h=horas: inicio + h * 3600)
        assert client.get("/admin/pedidos").status_code == 200, horas
    monkeypatch.setattr(time, "time", lambda: inicio + 8.1 * 3600)
    assert_sessao_recusada(client)


def test_migracao_cria_token_de_sessao_em_banco_antigo(app):
    from app.db import criar_tabelas
    with app.app_context():
        con = get_db()
        con.execute("ALTER TABLE usuarios DROP COLUMN sessao_token")
        con.execute("INSERT INTO usuarios (usuario, senha_hash) VALUES ('maria', 'x')")
        criar_tabelas(con)
        tokens = [r["sessao_token"] for r in con.execute("SELECT sessao_token FROM usuarios")]
        assert len(tokens) == 2 and all(tokens) and tokens[0] != tokens[1]
        criar_tabelas(con)  # rodar de novo não derruba sessões
        assert {r["sessao_token"] for r in con.execute("SELECT sessao_token FROM usuarios")} == set(tokens)


# ------------------------------------------------------------ pedidos

def status_do_pedido(app, pedido_id=1):
    return consulta(app, "SELECT status FROM pedidos WHERE id = %s", (pedido_id,))["status"]


def mudar_status(client, novo, pedido_id=1):
    token = token_csrf(client, f"/admin/pedidos/{pedido_id}")
    return client.post(f"/admin/pedidos/{pedido_id}/status", data={"status": novo, "csrf_token": token})


def test_mudanca_de_status_segue_o_fluxo(client, app):
    enviar_pedido(app.test_client(), app)
    login(client)
    for novo in ["Em separação", "Pronto", "Entregue"]:
        mudar_status(client, novo)
        assert status_do_pedido(app) == novo


def test_status_invalido_e_recusado(client, app):
    enviar_pedido(app.test_client(), app)
    login(client)
    mudar_status(client, "Entregue")  # pular etapas não é permitido
    assert status_do_pedido(app) == "Novo"
    mudar_status(client, "Qualquer coisa")
    assert status_do_pedido(app) == "Novo"


def test_cancelar_pedido(client, app):
    enviar_pedido(app.test_client(), app)
    login(client)
    mudar_status(client, "Cancelado")
    assert status_do_pedido(app) == "Cancelado"


def test_lista_mostra_dados_do_cliente_e_filtra(client, app):
    enviar_pedido(app.test_client(), app)
    enviar_pedido(app.test_client(), app, instituicao="Empresa Ipê Amarelo")
    login(client)
    mudar_status(client, "Em separação", pedido_id=2)

    html = client.get("/admin/pedidos").get_data(as_text=True)
    assert "Maria Souza" in html and "(62) 98123-4567" in html
    # mais recente primeiro
    assert html.index("Empresa Ipê Amarelo") < html.index("Escola Municipal Cerrado")

    html = client.get("/admin/pedidos?status=Novo").get_data(as_text=True)
    assert "Escola Municipal Cerrado" in html and "Empresa Ipê Amarelo" not in html

    html = client.get("/admin/pedidos?instituicao=ipê").get_data(as_text=True)
    assert "Empresa Ipê Amarelo" in html and "Escola Municipal Cerrado" not in html

    hoje_iso = hoje().isoformat()
    assert "Escola Municipal Cerrado" in client.get(f"/admin/pedidos?data_pedido={hoje_iso}").get_data(as_text=True)
    assert "nº 1" not in client.get("/admin/pedidos?data_pedido=2000-01-01").get_data(as_text=True)


def test_filtro_por_data_de_retirada(client, app):
    enviar_pedido(app.test_client(), app, data_desejada="2099-12-24")
    enviar_pedido(app.test_client(), app, instituicao="Outra Escola")
    login(client)
    html = client.get("/admin/pedidos?data_retirada=2099-12-24").get_data(as_text=True)
    assert "Escola Municipal Cerrado" in html and "Outra Escola" not in html


def test_impressao_de_um_pedido(client, app):
    enviar_pedido(app.test_client(), app)
    login(client)
    html = client.get("/admin/pedidos/1/imprimir").get_data(as_text=True)
    for trecho in ["Pedido nº 1", "Maria Souza", "Escola Municipal Cerrado", "(62) 98123-4567",
                   "Pequi", "Total de itens", "Entregar pela manhã", "Separado por:"]:
        assert trecho in html


def test_impressao_dos_filtrados(client, app):
    enviar_pedido(app.test_client(), app)
    enviar_pedido(app.test_client(), app, instituicao="Empresa Ipê Amarelo")
    login(client)
    mudar_status(client, "Cancelado", pedido_id=2)
    html = client.get("/admin/pedidos/imprimir?status=Novo").get_data(as_text=True)
    assert html.count('<article class="folha ') == 1
    assert "Escola Municipal Cerrado" in html and "Empresa Ipê Amarelo" not in html


def test_impressao_agrupa_por_categoria_na_ordem_do_catalogo(client, app):
    with app.app_context():
        get_db().execute("INSERT INTO sabores (nome, categoria) VALUES ('Baru', 'Premium'), ('Abacaxi', 'Tradicionais')")
    enviar_pedido(app.test_client(), app, **{
        f"qtd_{id_sabor(app, 'Baru')}": "2000", f"qtd_{id_sabor(app, 'Abacaxi')}": "7",
    })  # + Pequi 10 e Açaí 5 do pedido padrão
    login(client)
    html = client.get("/admin/pedidos/1/imprimir").get_data(as_text=True)
    # Tradicionais (cadastrada primeiro) antes de Premium; dentro dela, ordem alfabética sem acento.
    posicoes = [html.index(t) for t in ["Tradicionais", "Abacaxi", "Açaí", "Pequi", "Premium", "Baru"]]
    assert posicoes == sorted(posicoes)
    assert '<span class="num">22</span>' in html      # subtotal Tradicionais: 7 + 5 + 10
    assert '<span class="num">2000</span>' in html    # subtotal Premium
    assert '<strong class="num">2022</strong>' in html  # faixa de total
    assert "folha--1col" in html


@pytest.mark.parametrize("n, colunas", [(40, 1), (41, 2), (80, 2), (81, 3)])
def test_impressao_usa_colunas_conforme_o_tamanho(client, app, n, colunas):
    with app.app_context():
        con = get_db()
        pid = con.execute("INSERT INTO pedidos (nome_responsavel, instituicao, telefone) "
                          "VALUES ('Ana', 'Escola', '62999998888') RETURNING id").fetchone()["id"]
        for k in range(n):
            con.execute("INSERT INTO itens_pedido (pedido_id, nome_sabor, quantidade) VALUES (%s, %s, 1)",
                        (pid, f"Sabor {k:03d}"))
    login(client)
    html = client.get(f"/admin/pedidos/{pid}/imprimir").get_data(as_text=True)
    assert f"folha--{colunas}col" in html
    assert html.count('class="item"') == n
    assert "Outros" in html  # sabor fora do catálogo


def test_impressao_sem_cabecalho_e_rodape_do_navegador():
    """@page com margem 0: o navegador não tem onde imprimir data, título e URL."""
    from pathlib import Path
    css = (Path(__file__).resolve().parent.parent / "public" / "static" / "css" / "impressao.css").read_text(encoding="utf-8")
    assert "@page { size: A4; margin: 0; }" in css
    assert "print-color-adjust: exact" in css  # faixas escuras saem na impressão


# ------------------------------------------------------------ sabores

def test_alternar_disponibilidade_afeta_o_pedido(client, app):
    login(client)
    pequi = id_sabor(app, "Pequi")
    token = token_csrf(client, "/admin/sabores")
    client.post(f"/admin/sabores/{pequi}/disponibilidade", data={"csrf_token": token})

    resp = enviar_pedido(app.test_client(), app)
    assert resp.status_code == 400
    assert "Pequi está indisponível" in resp.get_data(as_text=True)


def test_adicionar_e_editar_sabor(client, app):
    login(client)
    token = token_csrf(client, "/admin/sabores")
    client.post("/admin/sabores", data={"nome": "Baru com Doce de Leite", "categoria": "Premium", "csrf_token": token})
    assert "Baru com Doce de Leite" in client.get("/").get_data(as_text=True)

    # nome repetido é recusado (o POST anterior trocou o token CSRF)
    token = token_csrf(client, "/admin/sabores")
    resp = client.post("/admin/sabores", data={"nome": "pequi", "categoria": "X", "csrf_token": token})
    assert resp.status_code == 400

    novo = id_sabor(app, "Baru com Doce de Leite")
    token = token_csrf(client, "/admin/sabores")
    client.post(f"/admin/sabores/{novo}/editar", data={"nome": "Baru Cremoso", "categoria": "Especiais", "csrf_token": token})
    row = consulta(app, "SELECT nome, categoria FROM sabores WHERE id = %s", (novo,))
    assert (row["nome"], row["categoria"]) == ("Baru Cremoso", "Especiais")


def test_editar_sabor_nao_altera_pedidos_antigos(client, app):
    enviar_pedido(app.test_client(), app)
    login(client)
    token = token_csrf(client, "/admin/sabores")
    client.post(f"/admin/sabores/{id_sabor(app, 'Pequi')}/editar",
                data={"nome": "Pequi Novo", "categoria": "Tradicionais", "csrf_token": token},
                follow_redirects=True)
    html = client.get("/admin/pedidos/1").get_data(as_text=True)
    assert "Pequi" in html and "Pequi Novo" not in html


def test_lista_de_pedidos_pronta_para_atualizar_sozinha(client, app):
    enviar_pedido(app.test_client(), app)
    login(client)
    html = client.get("/admin/pedidos?status=Novo").get_data(as_text=True)
    assert 'data-auto-atualizar="30"' in html
    assert 'data-pedido-id="' in html
    assert 'data-atualizavel="lista"' in html and 'data-atualizavel="atalhos"' in html
    assert "data-aviso-novos" in html
    # Nada de script embutido: a atualização vem do app.js (CSP script-src 'self').
    assert html.count("<script") == 1 and '<script src="/static/js/app.js?v=' in html
