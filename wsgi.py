"""Ponto de entrada WSGI da aplicação em produção.

A Vercel encontra este arquivo sozinha (wsgi.py está na lista de entradas
que ela procura) e usa a variável `app` abaixo. O nome wsgi.py também é o
padrão de outras hospedagens, então trocar de provedor não exige mudar código:

    Render / Railway:   gunicorn wsgi:app        (adicione gunicorn ao requirements)
    PythonAnywhere:     no arquivo WSGI do painel: from wsgi import app as application

Não se chama app.py porque já existe o pacote app/ e os dois nomes entrariam
em conflito no import.

No PC, para desenvolvimento, continue usando:  python servidor.py
"""

from app import create_app

app = create_app()
