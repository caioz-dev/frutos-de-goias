"""Inicia o servidor HTTPS da sorveteria.

Uso:  python servidor.py

O servidor escuta em 0.0.0.0 (todas as interfaces de rede), por isso pode
ser acessado tanto pelo próprio PC quanto por um celular na mesma rede Wi-Fi.
Toda a comunicação navegador <-> servidor passa por TLS (HTTPS), usando o
certificado gerado por gerar_certificado.py.
"""

import asyncio
import os
import sys
from pathlib import Path

from hypercorn.asyncio import serve
from hypercorn.config import Config

from app import PASTA_PROJETO, create_app
from gerar_certificado import ip_da_rede_local


def main() -> None:
    app = create_app()
    cert = PASTA_PROJETO / os.environ.get("CERT_ARQUIVO", "certs/cert.pem")
    chave = PASTA_PROJETO / os.environ.get("CHAVE_ARQUIVO", "certs/key.pem")
    porta = int(os.environ.get("PORTA", "5000"))

    if not (Path(cert).exists() and Path(chave).exists()):
        sys.exit("Certificado não encontrado. Rode antes:  python gerar_certificado.py --ip <IP do PC>")

    ip = ip_da_rede_local()
    print("=" * 60)
    print(" Frutos de Goiás - servidor HTTPS iniciado")
    print(f"   No PC:       https://localhost:{porta}")
    if ip:
        print(f"   No celular:  https://{ip}:{porta}  (mesma rede Wi-Fi)")
    print(f"   Área do dono: /admin/login")
    print(" Para parar: Ctrl+C")
    print("=" * 60)

    # Servidor de produção Hypercorn (não usa o servidor de desenvolvimento do Flask).
    # TLS 1.2+ é exigido pelo contexto padrão do Python moderno; nunca use debug aqui.
    config = Config()
    config.bind = [f"0.0.0.0:{porta}"]
    config.certfile = str(cert)
    config.keyfile = str(chave)
    asyncio.run(serve(app, config))


if __name__ == "__main__":
    main()
