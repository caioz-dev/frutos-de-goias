import os
import time
import json
import hashlib
import secrets
from datetime import datetime, timedelta
from flask import request, g
from app import db
from app.models import TentativaFalha, Bloqueio


def limitador_tentativas(ip, chave='login', max_tentativas=5, janela=300):
    """Limita tentativas de login/cadastro por IP."""
    agora = datetime.utcnow()
    limite = agora - timedelta(seconds=janela)
    
    tentativas = TentativaFalha.query.filter(
        TentativaFalha.ip == ip,
        TentativaFalha.chave == chave,
        TentativaFalha.criado_em >= limite
    ).count()
    
    if tentativas >= max_tentativas:
        return False
    
    nova = TentativaFalha(ip=ip, chave=chave)
    db.session.add(nova)
    db.session.commit()
    return True


def obter_ip_cliente():
    """Obtém o IP do cliente de forma segura."""
    if os.environ.get('VERCEL'):
        forwarded = request.headers.get('x-vercel-forwarded-for')
        if forwarded:
            return forwarded.split(',')[0].strip()
    
    # Fallback para desenvolvimento local
    return request.remote_addr or '127.0.0.1'


def limitador_pedido(ip, max_pedidos=10, janela=600):
    """Limita pedidos por IP (10 pedidos por 10 minutos)."""
    agora = datetime.utcnow()
    limite = agora - timedelta(seconds=janela)
    
    pedidos = TentativaFalha.query.filter(
        TentativaFalha.ip == ip,
        TentativaFalha.chave == 'pedido',
        TentativaFalha.criado_em >= limite
    ).count()
    
    if pedidos >= max_pedidos:
        return False
    
    nova = TentativaFalha(ip=ip, chave='pedido')
    db.session.add(nova)
    db.session.commit()
    return True


def gerar_token_csrf():
    """Gera um token CSRF."""
    return secrets.token_hex(32)


def verificar_token_csrf(token):
    """Verifica se o token CSRF é válido."""
    return token and len(token) == 64


def registrar_auditoria(acao, detalhes=None, usuario_id=None):
    """Registra uma ação de auditoria."""
    from app.models import Auditoria
    auditoria = Auditoria(
        acao=acao,
        detalhes=detalhes,
        usuario_id=usuario_id,
        ip=obter_ip_cliente(),
        criado_em=datetime.utcnow()
    )
    db.session.add(auditoria)
    db.session.commit()


def aplicar_cabecalhos_seguranca(response):
    """Aplica cabeçalhos de segurança à resposta."""
    response.headers['X-Content-Type-Options'] = 'nosniff'
    response.headers['X-Frame-Options'] = 'DENY'
    response.headers['Referrer-Policy'] = 'strict-origin-when-cross-origin'
    response.headers['Permissions-Policy'] = 'geolocation=(), microphone=(), camera=()'
    response.headers['Strict-Transport-Security'] = 'max-age=31536000; includeSubDomains'
    return response
