"""Gera img/mini (128 px) a partir de img/fotos, img/produtos e img/sabores.

Uso, na raiz do projeto:  pip install pillow  e  python frontend/miniaturas.py
"""

from pathlib import Path

from PIL import Image

IMG = Path(__file__).resolve().parent.parent / "public" / "static" / "img"
(IMG / "mini").mkdir(exist_ok=True)
n = 0
for pasta in ("fotos", "produtos", "sabores"):
    for arq in sorted((IMG / pasta).glob("*.webp")):
        img = Image.open(arq).convert("RGBA")
        img.thumbnail((128, 128), Image.LANCZOS)
        img.save(IMG / "mini" / f"{pasta}-{arq.name}", quality=80, method=6)
        n += 1
print(n, "miniaturas")
