"""FÃ¡brica da aplicaÃ§Ã£o Flask da sorveteria Frutos de GoiÃ¡s.

Aqui estÃ£o ligadas as peÃ§as: configuraÃ§Ã£o (.env ou variÃ¡veis de ambiente da
hospedagem), banco, proteÃ§Ã£o CSRF, cookies de sessÃ£o seguros, cabeÃ§alhos de
seguranÃ§a, proxy confiÃ¡vel e as rotas.

Nada aqui depende da Vercel: em outra hospedagem (Render, Railway,
PythonAnywhere...) basta definir as mesmas variÃ¡veis de ambiente.
"""

import hashlib
import os
from datetime import date, datetime, timedelta
from pathlib import Path

import click
from dotenv import load_dotenv
from flask import Flask, render_template, url_for
from flask_wtf.csrf import CSRFError, CSRFProtect
from werkzeug.middleware.proxy_fix import ProxyFix
from werkzeug.security import generate_password_hash

from . import db
from .horario import agora, para_local
from .seguranca import aplicar_cabecalhos

PASTA_PROJETO = Path(__file__).resolve().parent.parent

csrf = CSRFProtect()

STATUS = ["Novo", "Em separaÃ§Ã£o", "Pronto", "Entregue", "Cancelado"]


def em_producao() -> bool:
    """AMBIENTE=producao liga as exigÃªncias de produÃ§Ã£o. Na Vercel a variÃ¡vel
    VERCEL existe sempre, entÃ£o lÃ¡ isso vale mesmo se AMBIENTE for esquecida."""
    return os.environ.get("AMBIENTE", "").strip().lower() == "producao" or bool(os.environ.get("VERCEL"))


def proxies_confiaveis() -> int:
    """Quantos proxies reversos confiÃ¡veis ficam na frente da aplicaÃ§Ã£o.

    PadrÃ£o: 1 na Vercel (o proxy dela sobrescreve o X-Forwarded-For com o IP
    real do cliente, entÃ£o o cliente nÃ£o consegue falsificÃ¡-lo) e 0 nos
    outros lugares (acesso direto, cabeÃ§alhos de proxy sÃ£o ignorados).
    """
    valor = os.environ.get("PROXY_CONFIAVEL", "1" if os.environ.get("VERCEL") else "0").strip()
    if not valor.isdigit():
        raise RuntimeError("PROXY_CONFIAVEL deve ser um nÃºmero inteiro (0 = sem proxy, 1 = um proxy).")
    return int(valor)


def create_app(config_extra: dict | None = None) -> Flask:
    # LÃª o arquivo .env (SECRET_KEY etc.), se existir. VariÃ¡veis jÃ¡ definidas
    # no ambiente (painel da hospedagem ou terminal) tÃªm prioridade sobre ele.
    load_dotenv(PASTA_PROJETO / ".env")

    # Arquivos estÃ¡ticos (CSS, JS, logo) ficam em public/static/. Na Vercel a
    # pasta public/ Ã© servida direto pela CDN, sem passar pelo Python; no PC
    # (ou em outra hospedagem) o °ìÜš[È›\ÚÈÙ\™HHY\ÛXH\İKˆ\ÈT“ÂˆÈğèÛÈYİXZ\È›ÜÈÚ\ÈØ\ÛÜÎˆÜİ]XËØÜÜËÙ\İ[Ë˜ÜÜÈ]Ë‚ˆ\H›\ÚÊ×Û˜[YW×Ëİ]X×Ù›Û\\İŠTÕWÔ“Ò‘UÈÈœX›XÈˆÈœİ]XÈŠKİ]X×İ\›Ü]H‹Üİ]XÈŠB‚ˆÚ]™HHÜË™[š\›Û‹™Ù]
”ÑPÔ‘UÒÑVH‹ˆŠBˆ\˜ÛÛ™šYË\]Jˆ“ÑPĞSÏY[WÜ›ÙXØ[Ê
Kˆ“ÖWĞÓÓ‘’PU‘S\›ŞY\×ØÛÛ™šX]™Z\Ê
KˆÑPÔ‘UÒÑVOXÚ]™KˆÈ[™\™péÛÈÈÜİÜ™TÔS^ˆÜİÜ™\Ü[‹Ëİ\İX\š[ÎœÙ[šPÜİØ˜[˜ÛÏÜÜÛ[ÙO\™\]Z\™BˆUPTÑWÕT“[ÜË™[š\›Û‹™Ù]
‘UPTÑWÕT“‹ˆŠKˆÈKKKHÛÛÚÚYHH6W7<:6òÒÒÒĞ¢26V7W&S¢òæfVvF÷"<;2Vçf–ò6öö¶–R÷"…EE2à¢2‡GGöæÇ“¢¦f67&—BF:v–æì:6ò6öç6VwVRÆW"ò6öö¶–R‡&÷FVvR6öçG&…52’à¢26ÖU6—FSÔÆƒ¢ò6öö¶–Rì:6ò6ö×æ†õ5G2f–æF÷2FR÷WG&÷26—FW2†§VF6öçG&55$b’à¢4U54”ôåô4ôô´”Uõ4T5U$SÕG'VRÀ¢4U54”ôåô4ôô´”Uô…EEôäÅ“ÕG'VRÀ¢4U54”ôåô4ôô´”Uõ4ÔU4•DSÒ$Æ‚"À¢4U54”ôåô4ôô´”UôäÔSÒ'6W76õ÷6÷'fWFW&–"À¢U$ÔäTåEõ4U54”ôåôÄ”dUD”ÔS×F–ÖVFVÇF††÷W'3Ó‚’À¢2ÒÒÒÒ55$b„fÆ6²ÕuDb’ÒÒÒĞ¢uDeô55$eõD”ÔUôÄ”Ô•CÔæöæRÂ2òFö¶VâfÆRVçVçFòGW&"6W7<:6ğ¢2Æ–Ö—FòFÖæ†òFò6÷'òF2&WV—6œ:|;VW2†æVæ‡VÒf÷&×VÌ:&–ò76F—76ò’à¢Ô…ô4ôåDTåEôÄTäuDƒÓcB¢#BÀ¢¢–b6öæf–uöW‡G& ¢æ6öæf–rçWFFR†6öæf–uöW‡G& ¢6†fRÒæ6öæf–u²%4T5$UEô´U’%Ğ¢–bæ÷B6†fR÷"6†fRÓÒ'G&÷VRÖW7FÖ6†fR"÷"ÆVâ†6†fR’Â3# ¢&—6R'VçF–ÖTW'&÷"€¢%4T5$UEô´U’W6VçFR÷Rg&6âW6RVÆòÖVæ÷23"6&7FW&W2ñ¸ˆ(€€€€€€€€€€€€•É”Õµ„½´èÁåÑ¡½¸€µŒ€‰¥µÁ½ÉĞÍ•É•ÑÌìÁÉ¥¹Ğ¡Í•É•ÑÌ¹Ñ½­•¹}¡•à ÌÈ¤¤ˆœ(€€€€€€€€¤(€€€¥˜¹½Ğ…ÁÀ¹½¹™¥l‰Q	M}UI0‰tè(€€€€€€€É…¥Í”IÕ¹Ñ¥µ•ÉÉ½È (€€€€€€€€€€€€‰Q	M}UI0»¼½¹™¥ÕÉ…‘„¸%¹™½Éµ”¼•¹‘•É—¼‘¼A½ÍÑÉ•ME0¹¼€¹•¹Ø€ˆ(€€€€€€€€€€€€ˆ¡½Ô¹…ÌÙ…É§…Ù•¥Ì‘”…µ‰¥•¹Ñ”‘„¡½ÍÁ•‘…•´¤¸Y•©„¼I5¸ˆ(€€€€€€€€¤(€€€¥˜…ÁÀ¹½¹™¥l‰AI=U<‰tè(€€€€€€€€Œ´ÁÉ½‘×Ÿ¼¼µ½‘¼‘•‰Õœ™¥„M5AI‘•Í±¥…‘¼è•±”Á•Éµ¥Ñ”•á•ÕÑ…È(€€€€€€€€ŒÍ‘¥¼Á•±¼¹…Ù•…‘½È”µ½ÍÑÉ„‘•Ñ…±¡•Ì¥¹Ñ•É¹½Ì¹½Ì•ÉÉ½Ì¸(€€€€€€€…ÁÀ¹½¹™¥l‰	U‰t€ô…±Í”(€€€€€€€…ÁÀ¹‘•‰Õœ€ô…±Í”((€€€€ŒÑË…Ì‘”Õ´ÁÉ½áä€¡Y•É•°°I•¹‘•È¸¸¸¤°¼%@‘¼±¥•¹Ñ”¡•„¹¼(€€€€Œ…‰—…±¡¼`µ½Éİ…É‘•µ½È¸<AÉ½áå¥àÏÌ½¹™¥„¹¼»éµ•É¼‘”ÁÉ½á¥•Ì(€€€€Œ½¹™¥ÕÉ…‘¼°½¹Ñ…¹‘¼‘”ÑË…ÌÁ…É„™É•¹Ñ”ì½´€À¼…‰—…±¡¼ƒ¤¥¹½É…‘¼(€€€€Œ”Ù…±”¼%@‘„½¹•ã¼¸ƒ$•ÍÍ”%@ÅÕ”¼±¥µ¥Ñ…‘½È‘”Ñ•¹Ñ…Ñ¥Ù…ÌÕÍ„¸(€€€ÁÉ½á¥•Ì€ô…ÁÀ¹½¹™¥l‰AI=ae}=9%Y0‰t