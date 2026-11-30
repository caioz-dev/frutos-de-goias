"""Popula o banco com os sabores iniciais da sorveteria.

Uso:  python seed.py

Usa o banco da variável DATABASE_URL (do .env ou do terminal). Para popular
o banco de produção no Neon a partir do PC, veja "Deploy na Vercel" no README.

Pode ser executado mais de uma vez: sabores que já existem (mesmo nome, sem
diferenciar maiúsculas) são ignorados pelo índice único do banco
(ON CONFLICT DO NOTHING), então nada é duplicado e as alterações feitas
pelo dono na área administrativa são preservadas.
"""

SABORES = {
    "Tradicionais": [
        "Abacate", "Abacaxi", "Abacaxi ao Leite", "Açaí", "Amendoim", "Amora", "Araticum",
        "Banana", "Buriti", "Cagaita", "Cajamanga", "Cajuzinho", "Castanha de Caju",
        "Castanha do Pará", "Chocolate", "Ciriguela", "Coalhada", "Coco Branco",
        "Coco Queimado", "Cupuaçu", "Flocos", "Goiaba", "Graviola", "Groselha",
        "Jabuticaba", "Jaca", "Kiwi", "Leite Condensado", "Lichia", "Limão Fruta",
        "Limão Suíço", "Mamão", "Manga", "Mangaba", "Maracujá", "Maracujá ao Leite",
        "Melancia", "Milho Verde", "Morango Fruta", "Morango ao Leite", "Murici",
        "Olho de Sogra", "Pequi", "Romeu e Julieta", "Tamarindo", "Taperebá", "Tapioca",
        "Umbu", "Uva",
    ],
    "Premium": [
        "Açaí com Cupuaçu", "Açaí com Ninho", "Açaí com Tapioca", "Alfajor",
        "Avelã com Chocolate", "Bacuri", "Baru", "Brigadeiro", "Chocolate Branco",
        "Chocomenta", "Coco Verde", "Doce de Leite", "Frutas do Bosque", "Maltine", "Ninho",
        "Ninho com Abacaxi", "Ninho com Coco", "Ninho com Morango", "Ninho Trufado",
        "Passas ao Rum", "Pé de Moleque", "Skimó", "Tentação", "Torta de Limão",
        "Torta de Maracujá",
    ],
    "Especiais": [
        "Chocolate Belga", "Cookies Cream", "Morango em Pedaços", "Pistache",
        "Pistache Zero", "Ninho com Pistache",
    ],
    "Kids": [
        "Kids Chiclete", "Kids Chocolate", "Kids Groselha", "Kids Mar Azul", "Kids Morango",
        "Kids Uva",
    ],
    "Paletas": [
        "Paleta Açaí", "Paleta Chocolate", "Paleta Coco", "Paleta Maracujá", "Paleta Morango",
        "Paleta Ninho",
    ],
    "Zero Açúcar": [
        "Abacaxi Zero", "Açaí Zero", "Cajamanga Zero", "Chocolate Zero", "Coco Zero",
        "Morango Zero", "Ninho com Morango Zero", "Ninho Zero", "Uva Zero",
    ],
}


def popular(con) -> int:
    """Insere os sabores que ainda não existem. Retorna quantos foram inseridos."""
    inseridos = 0
    with con.transaction(), con.cursor() as cur:
        for categoria, nomes in SABORES.items():
            for nome in nomes:
                cur.execute(
                    "INSERT INTO sabores (nome, categoria, disponivel) VALUES (%s, %s, true) "
                    "ON CONFLICT DO NOTHING",
                    (nome, categoria),
                )
                inseridos += cur.rowcount
    return inseridos


if __name__ == "__main__":
    from app import create_app
    from app.db import criar_tabelas, get_db

    app = create_app()
    with app.app_context():
        con = get_db()
        criar_tabelas(con)  # num banco novo (ex.: Neon recém-criado) cria as tabelas
        n = popular(con)
        total = con.execute("SELECT COUNT(*) AS n FROM sabores").fetchone()["n"]
    print(f"{n} sabores inseridos. Total no catálogo: {total}.")
