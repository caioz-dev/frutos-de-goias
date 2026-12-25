<div align="center">

<img src="public/static/img/logo.png" alt="Frutos de Goiás" width="190">

# Frutos de Goiás

Site de catálogo e pedidos da sorveteria **Frutos de Goiás**, em Goiânia:<br>
empresas e escolas escolhem os sabores, e a loja recebe o pedido pronto para separar.

[![Abrir o site](https://img.shields.io/badge/ABRIR_O_SITE-frutos--de--goias-FFE000?style=for-the-badge&labelColor=007A2F)](https://frutos-de-goias-mu.vercel.app)

![Python](https://img.shields.io/badge/Python-3.12+-06301A?logo=python&logoColor=white)
![Flask](https://img.shields.io/badge/Flask-3.1-06301A?logo=flask&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Neon-06301A?logo=postgresql&logoColor=white)
![Three.js](https://img.shields.io/badge/Three.js-3D-06301A?logo=threedotjs&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-no_ar-06301A?logo=vercel&logoColor=white)

[![Site em movimento: picolés 3D, troca de sabor e casquinha do cerrado](docs/capturas/site.gif)](https://frutos-de-goias-mu.vercel.app)

</div>

## O que dá para fazer

**Quem compra**
- Ver os 101 sabores, filtrar por linha e buscar sem se preocupar com acento.
- Juntar os picolés numa caixa e enviar o pedido, sem cadastro e sem pagamento pelo site.
- Acompanhar a separação com o número do pedido e o telefone.

**Quem vende**
- Receber os pedidos numa lista que se atualiza sozinha e avisa quando chega um novo.
- Mudar o status: Novo → Em separação → Pronto → Entregue.
- Imprimir as folhas de separação em A4, com os itens agrupados por linha.
- Ligar, desligar, criar e editar sabores.

## Telas

| Catálogo com filtros | Casquinha do cerrado |
|---|---|
| [![Catálogo de sabores](docs/capturas/sabores.webp)](https://frutos-de-goias-mu.vercel.app/#sabores) | [![Casquinha com sabores do cerrado](docs/capturas/cerrado.webp)](https://frutos-de-goias-mu.vercel.app) |
| **Pedido** | **Área do dono** (dados fictícios) |
| [![Formulário de pedido](docs/capturas/pedido.webp)](https://frutos-de-goias-mu.vercel.app/pedido) | ![Lista de pedidos do dono](docs/capturas/dono-pedidos.webp) |

<p align="center">
  <img src="docs/capturas/celular-1-inicio.webp" alt="Início no celular" width="240">
  <img src="docs/capturas/celular-2-sabores.webp" alt="Sabores no celular" width="240">
  <img src="docs/capturas/celular-3-andamento.webp" alt="Andamento do pedido no celular" width="240">
</p>

## Destaques técnicos

- **3D que se adapta ao aparelho.** Os picolés são modelos gerados por código, com mordida de verdade
  na geometria. Se o aparelho engasga, a nitidez baixa; sem placa de vídeo, entra uma versão leve
  com a mesma cena feita de imagens.
- **Funciona sem JavaScript.** Busca, pedido e consulta são feitos no servidor; as animações são um extra.
- **Segurança.** CSRF, Content-Security-Policy sem scripts embutidos, senhas com hash, SQL parametrizado,
  limite de tentativas guardado no banco e sessão que pode ser revogada.
- **Testes.** Mais de 180 testes automatizados com pytest, contra um PostgreSQL de verdade.
- **Acessibilidade.** Navegação por teclado, contraste conferido e respeito a quem pede menos movimento.

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Servidor | Python 3.12+ e Flask, com templates Jinja2 |
| Banco | PostgreSQL no Neon, com `psycopg` 3 e sem ORM |
| Interface | HTML, CSS e JavaScript puros; Three.js só na página inicial |
| Hospedagem | Vercel, com deploy a cada `git push` na branch `producao` |
| Testes | pytest |

## Rodar no seu PC

Precisa de Python 3.12+ e PostgreSQL. O [guia de instalação](docs/instalacao.md) explica cada passo no
Windows; em resumo:

```powershell
git clone -b producao https://github.com/caioz-dev/frutos-de-goias.git
cd frutos-de-goias
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
Copy-Item .env.example .env      # preencha SECRET_KEY, DATABASE_URL e TEST_DATABASE_URL
python gerar_certificado.py      # HTTPS local
python seed.py                   # cria as tabelas e os sabores
flask criar-admin                # usuário da área do dono
python servidor.py               # https://localhost:5000
```

## Documentação

| Guia | Para quê |
|---|---|
| [Instalação](docs/instalacao.md) | Rodar no PC, mexer no visual e nos testes |
| [Deploy e backup](docs/deploy.md) | Publicar na Vercel com o Neon, migrar e restaurar o banco |
| [Arquitetura](docs/arquitetura.md) | Rotas, modelo de dados, fluxo do pedido e segurança |
| [Uso no dia a dia](docs/uso.md) | Como o cliente pede e como o dono separa |

## Estrutura

```
app/             aplicação Flask: rotas, segurança, banco e templates
public/static/   CSS, JavaScript, fontes e imagens (servidos pela CDN)
frontend/        fonte das animações 3D e gerador das imagens
tests/           testes automatizados
docs/            guias e capturas de tela
```

## Versões

| Branch | O que é |
|---|---|
| [`producao`](https://github.com/caioz-dev/frutos-de-goias/tree/producao) | Versão atual, a que está no ar |
| [`main`](https://github.com/caioz-dev/frutos-de-goias/tree/main) | Base do Projeto Integrador III-A (ADS, PUC Goiás), com SQLite. A entrega exata está na tag [`v1-entrega-pi`](https://github.com/caioz-dev/frutos-de-goias/tree/v1-entrega-pi) |

## Autor

Feito por **Caio Vitor** ([GitHub](https://github.com/caioz-dev)).

A marca, a logo e as fotos dos produtos pertencem à Frutos de Goiás. As fontes Bagel Fat One e Onest
usam a licença aberta OFL.
