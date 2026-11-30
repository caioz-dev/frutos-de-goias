"""Data e hora no fuso da sorveteria (Goiânia = horário de Brasília).

O servidor na nuvem roda em UTC. Se usássemos date.today() direto, entre
21h e meia-noite o "hoje" do servidor já seria o dia seguinte. Por isso
toda data/hora "local" passa por aqui.
"""

import os
from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

# Pode ser trocado por variável de ambiente, mas o padrão atende a sorveteria.
FUSO_NOME = os.environ.get("FUSO_HORARIO", "America/Sao_Paulo")
FUSO = ZoneInfo(FUSO_NOME)


def agora() -> datetime:
    """Instante atual com fuso (gravado em colunas timestamptz)."""
    return datetime.now(timezone.utc)


def hoje() -> date:
    """Data de hoje no horário de Brasília."""
    return datetime.now(FUSO).date()


def para_local(momento: datetime) -> datetime:
    """Converte um timestamptz lido do banco para o horário de Brasília."""
    if momento.tzinfo is None:
        momento = momento.replace(tzinfo=timezone.utc)
    return momento.astimezone(FUSO)
