"""Testes dos mecanismos de segurança transversais."""

from app import create_app
from conftest import config_teste, consulta, dados_pedido, login, token_csrf


def test_csrf_ativo_rejeita_post_sem_token(client, app):
    resp = client.post("/pedido", data=dados_pedido(app))
    assert resp.status_code == 400
    assert "Formulário expirado" in resp.get_data(as_text=True)


def test_csrf_rejeita_token_falso(client, app):
    client.get("/pedido")
    dados = dados_pedido(app)
    dados["csrf_token"] = "token-inventado"
    assert client.post("/pedido", data=dados).status_code == 400


def test_csrf_protege_login_e_admin(client):
    assert client.post("/admin/login", data={"usuario": "dono", "senha": "x"}).status_code == 400
    login(client)
    assert client.post("/admin/pedidos/1/status", data={"status": "Pronto"}).status_code == 400
    assert client.post("/admin/logout").status_code == 400


def test_token_de_uma_sessao_nao_vale_em_outra(client, app):
    token = token_csrf(client, "/pedido")
    outro = app.test_client()
    outro.get("/pedido")
    dados = dados_pedido(app)
    dados["csrf_token"] = token
    assert outro.post("/pedido", data=dados).status_code == 400


def test_cabecalhos_de_seguranca(client):
    resp = client.get("/")
    assert resp.headers["X-Content-Type-Options"] == "nosniff"
    assert resp.headers["X-Frame-Options"] == "DENY"
    csp = resp.headers["Content-Security-Policy"]
    assert "default-src 'self'" in csp and "frame-ancestors 'none'" in csp
    assert "unsafe-inline" not in csp


def test_admin_nao_fica_em_cache(client):
    login(client)
    assert client.get("/admin/pedidos").headers["Cache-Control"] == "no-store"


def test_cookie_de_sessao_secure_httponly_samesite(app):
    """Com a configuração padrão (produção) o cookie sai com as três proteções."""
    app = create_app({"SECRET_KEY": "x" * 32, "DATABASE_URL": config_teste()["DATABASE_URL"]})
    resp = app.test_client().get("/pedido")  # gera token CSRF -> grava a sessão
    cookie = resp.headers["Set-Cookie"]
    assert "Secure" in cookie
    assert "HttpOnly" in cookie
    assert "SameSite=Lax" in cookie


def test_app_recusa_iniciar_sem_secret_key(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "")
    try:
        create_app({"DATABASE_URL": config_teste()["DATABASE_URL"]})
    except RuntimeError as e:
        assert "SECRET_KEY" in str(e)
    else:
        raise AssertionError("deveria exigir SECRET_KEY")


def test_injecao_sql_no_filtro_e_inofensiva(client, app):
    login(client)
    resp = client.get("/admin/pedidos?instituicao=' OR 1=1; DROP TABLE pedidos; --")
    assert resp.status_code == 200
    assert consulta(app, "SELECT COUNT(*) AS n FROM pedidos")["n"] == 0  # tabela intacta


def test_seed_insere_sabores_sem_duplicar(app):
    import seed
    from app.db import get_db
    with app.app_context():
        primeira = seed.popular(get_db())
        segunda = seed.popular(get_db())
        total = get_db().execute("SELECT COUNT(*) AS n FROM sabores").fetchone()["n"]
    esperado = sum(len(v) for v in seed.SABORES.values())
    assert segunda == 0
    assert total >= esperado and primeira > 0
    assert len(seed.SABORES["Premium"]) == 25 and "Alfajor" in seed.SABORES["Premium"]
    assert len(seed.SABORES["Especiais"]) == 6 and "Chocolate Belga" in seed.SABORES["Especiais"]
    # Ordem das categorias na página: Tradicionais, Premium, Especiais, Kids...
    assert list(seed.SABORES)[:3] == ["Tradicionais", "Premium", "Especiais"]


# ------------------------------------------------------------ limitador no banco

def test_bloqueio_vale_entre_instancias(app):
    """Na Vercel cada requisição pode cair numa instância diferente. Como as
    falhas ficam no PostgreSQL, o bloqueio vale para todas."""
    instancia_a = app.test_client()
    for _ in range(5):
        assert login(instancia_a, senha="errada").status_code == 401
    instancia_b = create_app(config_teste()).test_client()  # "outra máquina"
    assert login(instancia_b).status_code == 429


def test_limitador_apaga_registros_antigos(app):
    from app.db import get_db
    from app.seguranca import limitador_login

    with app.test_request_context():
        con = get_db()
        con.execute("INSERT INTO tentativas_falhas (tipo, ip, momento) VALUES ('login', '10.0.0.9', now() - interval '1 day')")
        con.execute("INSERT INTO bloqueios (tipo, ip, bloqueado_ate) VALUES ('login', '10.0.0.8', now() - interval '1 hour')")
        limitador_login.registrar_falha("10.0.0.1")
        assert con.execute("SELECT COUNT(*) AS n FROM tentativas_falhas WHERE ip = '10.0.0.9'").fetchone()["n"] == 0
        assert con.execute("SELECT COUNT(*) AS n FROM bloqueios").fetchone()["n"] == 0
        assert limitador_login.segundos_restantes("10.0.0.8") == 0


def test_login_certo_zera_contador(client, app):
    for _ in range(4):
        login(client, senha="errada")
    assert login(client).status_code == 302
    outro = app.test_client()  # mesmo IP, sem a sessão logada
    for _ in range(4):  # contador zerado: mais 4 falhas ainda não bloqueiam
        assert login(outro, senha="errada").status_code == 401


# ------------------------------------------------------------ produção e proxy

def test_hsts_so_em_producao(client):
    assert "Strict-Transport-Security" not in client.get("/").headers
    prod = create_app(config_teste(PRODUCAO=True, SECRET_KEY="p" * 64))
    hsts = prod.test_client().get("/").headers["Strict-Transport-Security"]
    assert "max-age=31536000" in hsts


def test_producao_desliga_debug_e_exige_chave_forte(app):
    prod = create_app(config_teste(PRODUCAO=True, SECRET_KEY="p" * 64, DEBUG=True))
    assert prod.debug is False and prod.config["DEBUG"] is False
    try:
        create_app(config_teste(PRODUCAO=True, SECRET_KEY="curta"))
    except RuntimeError as e:
        assert "32 caracteres" in str(e)
    else:
        raise AssertionError("deveria exigir SECRET_KEY forte em produção")


def test_app_recusa_iniciar_sem_database_url(monkeypatch):
    monkeypatch.setenv("DATABASE_URL", "")
    try:
        create_app({"SECRET_KEY": "x" * 32})
    except RuntimeError as e:
        assert "DATABASE_URL" in str(e)
    else:
        raise AssertionError("deveria exigir DATABASE_URL")


def falhar_login(app, ip_encaminhado: str, vezes: int = 1):
    cliente = app.test_client()
    cliente.environ_base["HTTP_X_FORWARDED_FOR"] = ip_encaminhado
    return [login(cliente, senha="errada").status_code for _ in range(vezes)][-1]


def test_com_proxy_confiavel_limitador_usa_ip_real(app):
    """Atrás da Vercel (PROXY_CONFIAVEL=1) cada cliente tem o próprio contador."""
    atras_do_proxy = create_app(config_teste(PROXY_CONFIAVEL=1))
    falhar_login(atras_do_proxy, "203.0.113.5", vezes=5)
    assert falhar_login(atras_do_proxy, "203.0.113.5") == 429   # bloqueado
    assert falhar_login(atras_do_proxy, "203.0.113.6") == 401   # outro cliente segue livre


def test_sem_proxy_cabecalho_forjado_e_ignorado(app):
    """Sem proxy configurado, trocar o X-Forwarded-For não burla o bloqueio."""
    for i in range(5):
        falhar_login(app, f"198.51.100.{i}")
    assert falhar_login(app, "198.51.100.99") == 429


def test_arquivos_estaticos_em_public(client):
    """CSS, JS e logo saem de public/static/ com as mesmas URLs de antes."""
    for arquivo in ["css/estilo.css", "css/impressao.css", "js/app.js", "img/logo.png"]:
        resp = client.get(f"/static/{arquivo}")
        assert resp.status_code == 200, arquivo
        resp.close()
    assert "/static/css/estilo.css?v=" in client.get("/").get_data(as_text=True)
