"""Aparência dos sabores: qual imagem e quais cores cada um usa.

As cores e os pedaços de cada sabor ficam em visuais.json, que também é a
fonte das imagens em public/static/img/sabores (geradas por frontend/).

Um sabor novo cadastrado pelo dono recebe a imagem mais parecida pelo nome
("Manga com Pimenta" usa a de manga); sem nenhuma parecida, usa a padrão.
"""

import json
import re
import unicodedata
from functools import lru_cache
from pathlib import Path

VISUAIS = json.loads((Path(__file__).parent / "visuais.json").read_text(encoding="utf-8"))
# Sabores com foto original da marca: img/fotos/<chave>.webp. Tirar um nome desta
# lista faz o sabor voltar para a embalagem ilustrada.
FOTOS = frozenset(json.loads((Path(__file__).parent / "fotos.json").read_text(encoding="utf-8")))
# Sabores com embalagem ilustrada (nome impresso): img/produtos/<chave>.webp.
PRODUTOS = json.loads((Path(__file__).parent / "produtos.json").read_text(encoding="utf-8"))
PADRAO = "padrao"
IGNORAR = {"com", "ao", "de", "do", "da", "e", "em"}
_PALAVRAS = {chave: frozenset(chave.split("-")) for chave in VISUAIS if chave != PADRAO}

# Frutas do cerrado apresentadas na casquinha da página inicial.
CERRADO = {
    "pequi": "Polpa amarela e perfumada em volta de um caroço cheio de espinhos. Aqui, só a polpa.",
    "baru": "Castanha de sabor tostado, que lembra amendoim.",
    "buriti": "Fruto da palmeira das veredas, de polpa laranja e cremosa.",
    "cagaita": "Amarela, azedinha e muito suculenta.",
    "mangaba": "Doce e cremosa. A melhor é a que já caiu do pé.",
    "murici": "Pequeno, amarelo e de cheiro forte, que lembra queijo.",
    "araticum": "Parente da graviola, de polpa macia e muito aromática.",
    "cajuzinho": "O caju do cerrado, menor e mais ácido que o caju comum.",
}


def _palavras(nome: str) -> list[str]:
    s = unicodedata.normalize("NFD", nome.casefold())
    return re.findall(r"[a-z0-9]+", "".join(c for c in s if unicodedata.category(c) != "Mn"))


def imagem_do_sabor(nome: str) -> str:
    """Caminho da imagem em static/: foto original, embalagem ilustrada com o nome
    ou, para sabor novo, embalagem sem nome na cor mais parecida."""
    chave = "-".join(_palavras(nome))
    if chave in FOTOS:
        return f"img/fotos/{chave}.webp"
    return f"img/produtos/{chave}.webp" if chave in PRODUTOS else f"img/sabores/{visual_do_sabor(nome)}.webp"


def miniatura_do_sabor(nome: str) -> str:
    """A mesma imagem em 128 px, para listas: 'img/mini/fotos-pequi.webp'."""
    _, pasta, arquivo = imagem_do_sabor(nome).split("/")
    return f"img/mini/{pasta}-{arquivo}"


@lru_cache(maxsize=1024)
def visual_do_sabor(nome: str) -> str:
    """'Ninho com Morango Zero' -> 'ninho-morango' (chave de visuais.json)."""
    palavras = [p for p in _palavras(nome) if p not in IGNORAR]
    conjunto = set(palavras)
    melhores = [c for c, ps in _PALAVRAS.items() if ps <= conjunto]
    if not melhores:
        return PADRAO
    # Mais palavras em comum; no empate, a que aparece antes no nome.
    return min(melhores, key=lambda c: (-len(_PALAVRAS[c]), min(palavras.index(p) for p in _PALAVRAS[c])))


def sabores_da_abertura(sabores) -> list[dict]:
    """Sabores disponíveis que têm cena própria na abertura, na ordem de visuais.json."""
    por_visual = {}
    for s in sabores:
        if s["disponivel"]:
            por_visual.setdefault(visual_do_sabor(s["nome"]), s)
    return [
        {"id": s["id"], "nome": s["nome"], "visual": chave, "v": VISUAIS[chave]}
        for chave in ABERTURA if (s := por_visual.get(chave))
    ]


def sabores_do_cerrado(sabores) -> list[dict]:
    por_visual = {visual_do_sabor(s["nome"]): s for s in sabores if s["disponivel"]}
    return [
        {"id": s["id"], "nome": s["nome"], "visual": chave, "texto": texto}
        for chave, texto in CERRADO.items() if (s := por_visual.get(chave))
    ]


ABERTURA = ["pequi", "morango", "limao-suico", "skimo", "kids-mar-azul", "acai"]
