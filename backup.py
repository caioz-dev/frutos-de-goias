"""Backup dos sabores e pedidos em arquivos CSV (e restauração).

Uso (com o ambiente virtual ativo, na pasta do projeto):

    python backup.py
        Exporta sabores, pedidos e itens do banco de DATABASE_URL para
        backups/AAAA-MM-DD_HHMMSS/ (sabores.csv, pedidos.csv, itens_pedido.csv).

    python backup.py --restaurar backups/2026-11-30_183000
        Importa uma pasta de backup num banco VAZIO (ex.: um projeto novo do
        Neon). Cria as tabelas se precisar, mantém os números dos pedidos e
        acerta os contadores de ID. Recusa se já houver sabores ou pedidos,
        para nunca misturar nem sobrescrever dados.

O banco usado é o da variável DATABASE_URL (do .env ou definida no terminal).
Os usuários do dono NÃO entram no backup (só têm o hash da senha); depois de
restaurar, crie-os de novo com:  flask criar-admin

Os CSV abrem no Excel/LibreOffice. Um texto de cliente que viraria fórmula
(ex.: "=HYPERLINK(...)") sai com um apóstrofo na frente; a restauração o tira
e devolve o texto original. Eles têm nome e telefone de clientes:
guarde-os em local seguro. A pasta backups/ está no .gitignore.
"""

import argparse
import os
import sys
from datetime import datetime
from pathlib import Path

from dotenv import load_dotenv
from psycopg.conninfo import conninfo_to_dict

PASTA_PROJETO = Path(__file__).resolve().parent
sys.path.insert(0, str(PASTA_PROJETO))

from app.db import conectar, criar_tabelas  # noqa: E402

# Ordem importa na restauração: itens dependem de pedidos e sabores.
# As colunas são fixas (nunca vêm do usuário), então montar o SQL é seguro.
TABELAS = {
    "sabores": ["id", "nome", "categoria", "disponivel"],
    "pedidos": ["id", "nome_responsavel", "instituicao", "telefone", "data_desejada",
                "observacoes", "status", "criado_em", "atualizado_em"],
    "itens_pedido": ["id", "pedido_id", "sabor_id", "nome_sabor", "quantidade"],
}

# Colunas de texto livre, as únicas que podem trazer uma fórmula.
TEXTOS = {"nome", "categoria", "nome_responsavel", "instituicao", "observacoes", "nome_sabor"}

# Onde uma célula pode começar: no início do texto e depois de vírgula, ponto e
# vírgula, tab ou quebra de linha (o Excel em português separa por ";", então
# "Ana;=1+1" viraria duas células). Se ali vier = + - ou @, entra um apóstrofo.
# Quem já tinha apóstrofo ganha mais um, para a volta ser exata.
_INICIO = r"""(^|[,;\t\n\r])([\s"]*)"""
_FORMULA = "(?=[=+@＝＋－＠-])"


def _trocar(coluna: str, padrao: str, novo: str) -> str:
    padrao, novo = padrao.replace("'", "''"), novo.replace("'", "''")
    return f"regexp_replace({coluna}, '{padrao}', '{novo}', 'g')"


def protegida(coluna: str) -> str:
    """SQL da coluna como sai no CSV."""
    return _trocar(coluna, _INICIO + "('*)" + _FORMULA, r"\1\2'\3") if coluna in TEXTOS else coluna


def original(coluna: str) -> str:
    """SQL que desfaz protegida()."""
    return _trocar(coluna, _INICIO + "'('*)" + _FORMULA, r"\1\2\3") if coluna in TEXTOS else coluna


def url_do_banco() -> str:
    load_dotenv(PASTA_PROJETO / ".env")
    url = os.environ.get("DATABASE_URL", "")
    if not url:
        sys.exit("DATABASE_URL não definida (no .env ou no terminal).")
    info = conninfo_to_dict(url)
    print(f"Banco: {info.get('host', 'local')} / {info.get('dbname', '?')}")
    return url


def exportar(destino_raiz: Path) -> Path:
    url = url_do_banco()
    pasta = destino_raiz / datetime.now().strftime("%Y-%m-%d_%H%M%S")
    pasta.mkdir(parents=True, exist_ok=False)
    with conectar(url) as con, con.cursor() as cur:
        # Um único "retrato" consistente das três tabelas.
        with con.transaction():
            cur.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
            for tabela, colunas in TABELAS.items():
                campos = ", ".join(f"{protegida(c)} AS {c}" for c in colunas)
                sql = (f"COPY (SELECT {campos} FROM {tabela} ORDER BY id) "
                       "TO STDOUT WITH (FORMAT csv, HEADER)")
                with open(pasta / f"{tabela}.csv", "wb") as arq, cur.copy(sql) as copia:
                    for bloco in copia:
                        arq.write(bloco)
                n = cur.execute(f"SELECT COUNT(*) AS n FROM {tabela}").fetchone()["n"]
                print(f"  {tabela}: {n} linha(s)")
    print(f"Backup salvo em {pasta}")
    return pasta


def restaurar(pasta: Path) -> None:
    faltando = [t for t in TABELAS if not (pasta / f"{t}.csv").is_file()]
    if faltando:
        sys.exit(f"Pasta de backup incompleta, faltam: {', '.join(f + '.csv' for f in faltando)}")
    url = url_do_banco()
    with conectar(url) as con, con.cursor() as cur:
        criar_tabelas(con)
        with con.transaction():  # tudo ou nada
            for tabela in TABELAS:
                if cur.execute(f"SELECT EXISTS (SELECT 1 FROM {tabela}) AS tem").fetchone()["tem"]:
                    sys.exit(f"A tabela {tabela} já tem dados. Restaure num banco vazio "
                             "(ex.: projeto ou branch nova no Neon) antes de rodar o seed.")
            for tabela, colunas in TABELAS.items():
                # Passa por uma tabela temporária: o texto protegido pode ter um
                # caractere a mais que o limite da tabela de verdade.
                lista = ", ".join(colunas)
                cur.execute(f"CREATE TEMP TABLE entrada ON COMMIT DROP AS SELECT {lista} FROM {tabela} WITH NO DATA")
                sql = f"COPY entrada ({lista}) FROM STDIN WITH (FORMAT csv, HEADER)"
                with open(pasta / f"{tabela}.csv", "rb") as arq, cur.copy(sql) as copia:
                    while bloco := arq.read(64 * 1024):
                        copia.write(bloco)
                cur.execute(f"INSERT INTO {tabela} ({lista}) "
                            f"SELECT {', '.join(original(c) for c in colunas)} FROM entrada ORDER BY id")
                cur.execute("DROP TABLE entrada")
                # Próximo ID continua depois do maior restaurado.
                cur.execute(
                    f"SELECT setval(pg_get_serial_sequence('{tabela}', 'id'), "
                    f"COALESCE(MAX(id), 1), MAX(id) IS NOT NULL) FROM {tabela}"
                )
                n = cur.execute(f"SELECT COUNT(*) AS n FROM {tabela}").fetchone()["n"]
                print(f"  {tabela}: {n} linha(s) restaurada(s)")
    print("Restauração concluída. Crie o usuário do dono com:  flask criar-admin")


def main() -> None:
    parser = argparse.ArgumentParser(description="Backup e restauração de sabores e pedidos (CSV).")
    parser.add_argument("--restaurar", metavar="PASTA", type=Path,
                        help="pasta de backup a importar num banco vazio")
    parser.add_argument("--destino", type=Path, default=PASTA_PROJETO / "backups",
                        help="onde criar a pasta do backup (padrão: backups/)")
    args = parser.parse_args()
    if args.restaurar:
        restaurar(args.restaurar)
    else:
        exportar(args.destino)


if __name__ == "__main__":
    main()
