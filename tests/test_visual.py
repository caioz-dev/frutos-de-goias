"""Imagem e cor de cada sabor (app/visual.py) e a página inicial nova."""

from pathlib import Path

import pytest

from app.visual import ABERTURA, CERRADO, FOTOS, PADRAO, PRODUTOS, VISUAIS, imagem_do_sabor, miniatura_do_sabor, visual_do_sabor
from seed import SABORES

ESTATICOS = Path(__file__).resolve().parent.parent / "public" / "static"


@pytest.mark.parametrize("nome, esperado", [
    ("Pequi", "pequi"),
    ("Açaí com Ninho", "acai-ninho"),
    ("Ninho com Morango Zero", "ninho-morango"),
    ("Paleta Morango", "paleta-morango"),
    ("Kids Mar Azul", "kids-mar-azul"),
    ("Manga com Pimenta", "manga"),       # sabor novo: usa o mais parecido
    ("Sabor Inventado", PADRAO),
])
def test_visual_pelo_nome(nome, esperado):
    assert visual_do_sabor(nome) == esperado


def test_todo_sabor_do_catalogo_inicial_tem_imagem_propria():
    sem = [n for nomes in SABORES.values() for n in nomes if visual_do_sabor(n) == PADRAO]
    assert sem == []


def test_embalagem_com_nome_so_para_o_proprio_sabor():
    assert imagem_do_sabor("Morango Zero") == "img/fotos/morango-zero.webp"
    assert imagem_do_sabor("Ninho Zero") == "img/produtos/ninho-zero.webp"  # sem foto original
    assert imagem_do_sabor("Manga com Pimenta") == "img/sabores/manga.webp"
    assert all(imagem_do_sabor(n).startswith(("img/fotos/", "img/produtos/")) for nomes in SABORES.values() for n in nomes)


def test_miniaturas_existem():
    nomes = [n for ns in SABORES.values() for n in ns] + ["Manga com Pimenta", "Sabor Inventado"]
    for nome in nomes:
        assert (ESTATICOS / miniatura_do_sabor(nome)).is_file(), nome


def test_imagens_existem():
    for chave in VISUAIS:
        assert (ESTATICOS / "img" / "sabores" / f"{chave}.webp").is_file(), chave
    for chave in CERRADO:
        assert (ESTATICOS / "img" / "bolas" / f"{chave}.webp").is_file(), chave
    for chave in FOTOS:
        assert (ESTATICOS / "img" / "fotos" / f"{chave}.webp").is_file(), chave
    for chave in PRODUTOS:
        assert (ESTATICOS / "img" / "produtos" / f"{chave}.webp").is_file(), chave
    for chave in ABERTURA:
        for fim in ("", "-cor", "-relevo", "-m1", "-m2", "-m3", "-m4"):
            assert (ESTATICOS / "img" / "abertura" / f"{chave}{fim}.webp").is_file(), chave + fim
    for tipo in {VISUAIS[c]["abre"]["enfeite"] for c in ABERTURA}:
        for k in (0, 1):
            assert (ESTATICOS / "img" / "abertura" / f"enfeite-{tipo}-{k}.webp").is_file(), tipo
    assert (ESTATICOS / "img" / "abertura" / "palito.webp").is_file()
    assert all("abre" in VISUAIS[c] for c in ABERTURA)


def test_inicio_mostra_abertura_so_com_sabores_disponiveis(client):
    html = client.get("/").get_data(as_text=True)
    assert "data-abertura" in html and "data-cerrado" in html
    assert 'data-nome="Pistache" data-visual="pistache">' in html  # indisponível: sem data-id


def test_busca_vai_direto_aos_resultados(client):
    html = client.get("/?q=pequi").get_data(as_text=True)
    assert "data-abertura" not in html and "data-cerrado" not in html


def test_aba_todos_conta_o_catalogo_inteiro(client):
    html = client.get("/").get_data(as_text=True)
    assert 'data-todas>Todos <span>3</span>' in html
    assert html.index("data-todas") < html.index('href="#linha-1"')


def test_sem_style_embutido(client):
    """O CSP bloqueia style="..." no HTML: as cores vêm de sabores.css."""
    for url in ("/", "/pedido", "/consultar"):
        assert " style=" not in client.get(url).get_data(as_text=True)
