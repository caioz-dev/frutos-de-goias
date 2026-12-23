"""Proteções transversais: IP real, limite de pedidos e auditoria.

As rotas não precisam mudar: o IP do Vercel é aplicado ao request antes do
login/consulta, o limite de pedidos vale no POST /pedido e cada ação
administrativa bem-sucedida vira uma linha na tabela de auditoria.
"""

import os

from flask import g, render_template, request, session

from .db import agora, get_db
from .seguranca import LimitadorTentativas


def _acao_admin() -> tuple[str, str] | None:
    """Descrição (acao, detalhe) de um POST administrativo bem-sucedido."""
    caminho = request.path
    if caminho == "/admin/login":
        return "login", ""
    if caminho == "/admin/logout":
        return "logout", ""
    if caminho.startswith("/admin/pedidos/") and caminho.endswith("/status"):
        pedido_id = (request.view_args or {}).get("pedido_id")
        novo = request.form.get("status", "")
        return "pedido_status", f"pedido={pedido_id} status={novo}"
    if caminho == "/admin/sabores":
        return "sabor_criado", request.form.get("nome", "")[:300]
    if caminho.startswith("/admin/sabores/") and caminho.endswith("/editar"):
        sabor_id = (request.view_args or {}).get("sabor_id")
        return "sabor_editado", f"id={sabor_id} nome={request.form.get('nome', '')}"[:300]
    if caminho.startswith("/admin/sabores/") and caminho.endswith("/disponibilidade"):
        sabor_id = (request.view_args or {}).get("sabor_id")
        return "sabor_disponibilidade", f"id={sabor_id}"[:300]
    return None


def init_app(app) -> None:
    limitador_pedido = LimitadorTentativas(max_falhas=10, bloqueio_segundos=600)
    app.extensions["limitador_pedido"] = limitador_pedido

    @app.before_request
    def preparar_requisicao():
        if os.environ.get("VERCEL"):
            encaminhado = request.headers.get("x-vercel-forwarded-for") or request.headers.get("x-real-ip") or ""
            if encaminhado:
                request.environ["REMOTE_ADDR"] = encaminhado.split(",")[0].strip()
        g.audit_user_id = session.get("usuario_id")
        if request.method == "POST" and request.path == "/pedido":
            ip = request.remote_addr or "?"
            espera = limitador_pedido.segundos_restantes(ip)
            if espera:
                return render_template(
                    "erro.html",
                    titulo="Muitos pedidos seguidos",
                    mensagem=f"Aguarde {espera // 60 + 1} minuto(s) e tente de novo.",
                ), 429
            limitador_pedido.registrar_falha(ip)
        return None

    @app.after_request
    def registrar_acao_admin(resposta):
        if request.method != "POST" or not request.path.startswith("/admin"):
            return resposta
        if resposta.status_code >= 400:
            return resposta
        acao = _acao_admin()
        if not acao:
            return resposta
        usuario_id = session.get("usuario_id") or g.get("audit_user_id")
        con = get_db()
        try:
            con.execute(
                "INSERT INTO auditoria (usuario_id, acao, detalhe, criado_em) VALUES (?, ?, ?, ?)",
                (usuario_id, acao[0], acao[1], agora()),
            )
            con.commit()
        except Exception:
            con.rollback()
        return resposta
