# Arquitetura: sistema de pedidos da Frutos de Goiás

## 1. Visão geral

O sistema segue o modelo **cliente-servidor** clássico da web. Ele roda de duas formas com o
mesmo código: **localmente**, no PC da sorveteria (versão do Projeto Integrador, descrita
primeiro), e **em produção na internet**, na Vercel com banco no Neon (seção 1.1).

- **Cliente:** o navegador (celular ou PC) do comprador ou do dono. Ele só exibe páginas HTML e
  envia formulários. Nenhuma regra de negócio depende do navegador.
- **Servidor:** uma aplicação Python/Flask que recebe as requisições HTTP **dentro de um túnel
  TLS (HTTPS)**, valida os dados, consulta e grava no banco PostgreSQL e devolve o HTML pronto
  (renderização no servidor com Jinja2).
- **Banco de dados:** PostgreSQL acessado pelo driver `psycopg` 3, sempre com consultas
  parametrizadas. A versão entregue no Projeto Integrador (tag `v1-entrega-pi`) usava um arquivo
  SQLite; a troca foi necessária porque hospedagens serverless não têm disco gravável persistente.

```mermaid
flowchart LR
    subgraph Clientes["Clientes (rede Wi-Fi local)"]
        C1["📱 Celular<br/>empresa / escola"]
        C2["💻 PC do dono"]
    end

    subgraph Servidor["PC da sorveteria: servidor.py (0.0.0.0:5000)"]
        TLS["Camada TLS 1.2+<br/>(ssl + certificado autoassinado)"]
        WZ["Servidor HTTP Werkzeug"]
        subgraph Flask["Aplicação Flask"]
            SEG["seguranca.py<br/>CSRF · cabeçalhos · login<br/>limite de tentativas · validação"]
            PUB["rotas_publicas.py<br/>catálogo · pedido · consulta"]
            ADM["rotas_admin.py<br/>pedidos · status · impressão · sabores"]
            TPL["templates Jinja2<br/>+ static (CSS/JS)"]
        end
        DB[("PostgreSQL<br/>(instalado no PC)")]
    end

    C1 -- "HTTPS (criptografado)" --> TLS
    C2 -- "HTTPS (criptografado)" --> TLS
    TLS --> WZ --> SEG
    SEG --> PUB & ADM
    PUB & ADM -- "SQL parametrizado" --> DB
    PUB & ADM --> TPL
```

### 1.1 Versão em produção: Vercel + Neon

A mesma aplicação roda publicada na internet (branch `producao`). O código das rotas, da
validação e da segurança é o mesmo; mudam só a hospedagem e o banco:

```mermaid
flowchart LR
    subgraph Clientes["Clientes (qualquer rede)"]
        C1["📱 Celular<br/>empresa / escola"]
        C2["💻 PC / celular do dono"]
    end

    subgraph Vercel["Vercel"]
        EDGE["Borda / CDN da Vercel<br/>TLS com certificado válido<br/>sobrescreve X-Forwarded-For"]
        PUBLIC["public/static<br/>CSS · JS · logo"]
        subgraph Funcao["Função Python (serverless)"]
            PF["ProxyFix<br/>(confia em 1 proxy)"]
            FL["Aplicação Flask<br/>wsgi.py → create_app()"]
        end
    end

    subgraph Neon["Neon (PostgreSQL gerenciado)"]
        POOL["PgBouncer<br/>(URL -pooler)"]
        PG[("PostgreSQL<br/>sabores · pedidos · itens<br/>usuarios · tentativas_falhas · bloqueios")]
    end

    C1 & C2 -- "HTTPS" --> EDGE
    EDGE -- "/static/*" --> PUBLIC
    EDGE -- "demais rotas" --> PF --> FL
    FL -- "TLS (sslmode=require)<br/>SQL parametrizado" --> POOL --> PG
```

| Aspecto | Versão local (PC da sorveteria) | Produção (Vercel + Neon) |
|---|---|---|
| Ponto de entrada | `servidor.py` (Werkzeug + `ssl`) | `wsgi.py` (`app = create_app()`), detectado pela Vercel |
| HTTPS | certificado autoassinado, TLS 1.2+ | certificado válido gerenciado pela Vercel + cabeçalho HSTS |
| Banco | PostgreSQL instalado no PC | Neon, pela URL *pooled* (PgBouncer) |
| Conexão | uma por requisição | uma por requisição (a função não guarda estado; o pool fica no Neon) |
| Estáticos | servidos pelo Flask a partir de `public/static` | servidos pela CDN da Vercel a partir de `public/static`, sem passar pelo Python |
| Configuração | arquivo `.env` | variáveis de ambiente no painel da Vercel |
| IP do cliente | IP da conexão | `X-Forwarded-For` escrito pela Vercel, lido pelo `ProxyFix` |
| Limite de tentativas | no PostgreSQL | no PostgreSQL (instâncias não compartilham memória) |

**Por que conexão por requisição.** Na Vercel cada requisição é atendida por uma função que pode
ser criada e destruída a qualquer momento, e várias podem rodar ao mesmo tempo. Um pool de
conexões dentro da função não sobreviveria entre requisições e ainda poderia deixar conexões
penduradas no banco. Por isso `get_db()` abre a conexão na primeira consulta e o `teardown`
fecha ao fim da requisição. Quem reaproveita conexões é o **PgBouncer do Neon** (host com
`-pooler`). Como o PgBouncer em modo transação não suporta *prepared statements* no servidor, a
conexão é aberta com `prepare_threshold=None`.

**Transações.** A conexão usa `autocommit`: cada comando avulso (ex.: mudar status) é gravado na
hora. Operações com vários comandos usam `with con.transaction():`, que faz `BEGIN ... COMMIT`, ou
`ROLLBACK` se algo falhar. É o caso do pedido: o `INSERT` em `pedidos` (com `RETURNING id`) e os
`INSERT` dos itens ficam numa transação só.

**Datas e fuso.** `criado_em`/`atualizado_em` são `timestamptz` (instante exato) e
`data_desejada` é `date`. O servidor da Vercel roda em UTC; `app/horario.py` converte para o
horário de Brasília ao exibir, ao calcular "hoje" (data desejada não pode estar no passado, atalho
"Novos de hoje") e no filtro por data do pedido (`criado_em AT TIME ZONE 'America/Sao_Paulo'`).

**Comandos de administração.** As tabelas são criadas por `flask init-db`, `seed.py` ou
`flask criar-admin` (todos idempotentes), rodados do PC com `DATABASE_URL` apontando para o
Neon. `schema.sql` também contém as migrações (ex.: o `CHECK` de quantidade de 1–99 para
1–9999), escritas para só agir quando ainda não foram aplicadas. A aplicação publicada não cria tabelas ao iniciar, para não pagar esse custo a cada
"partida a frio" da função.

**Portabilidade.** O único arquivo pensado para a Vercel é a pasta `public/` (que outras
hospedagens também servem via Flask). `wsgi.py` é o nome padrão de WSGI em Render, Railway e
PythonAnywhere, e toda a configuração vem de variáveis de ambiente.

### Camadas e módulos

| Módulo | Responsabilidade |
|---|---|
| `wsgi.py` | Ponto de entrada em produção: `app = create_app()` (Vercel, gunicorn, PythonAnywhere) |
| `servidor.py` | Desenvolvimento local: cria o contexto TLS (`ssl.SSLContext`, mínimo TLS 1.2), carrega o certificado e inicia o servidor em `0.0.0.0` |
| `gerar_certificado.py` | Gera chave RSA 2048 e certificado X.509 autoassinado (SHA-256) com SAN para `localhost`, `127.0.0.1` e IP da rede |
| `app/__init__.py` | Fábrica da aplicação: lê a configuração (variáveis de ambiente ou `.env`), aplica as exigências de produção, `ProxyFix`, cookies e CSRF, registra rotas, erros e os comandos `flask init-db`, `flask criar-admin` e `flask trocar-senha` |
| `app/seguranca.py` | Cabeçalhos HTTP de segurança (HSTS em produção), decorador `login_obrigatorio`, limitador de tentativas no banco, validação das entradas |
| `app/rotas_publicas.py` | Rotas abertas ao público |
| `app/rotas_admin.py` | Rotas da área do dono (exigem login) |
| `app/visual.py` + `visuais.json`, `produtos.json`, `fotos.json` | Imagem e cores de cada sabor a partir do nome (seção 5) |
| `app/db.py` + `schema.sql` | Conexão PostgreSQL por requisição e criação das tabelas |
| `app/horario.py` | Data/hora no fuso de Brasília (o servidor na nuvem roda em UTC) |
| `seed.py` | Carga inicial dos sabores (`ON CONFLICT DO NOTHING`: não duplica) |
| `backup.py` | Exporta sabores, pedidos e itens em CSV e restaura num banco vazio |
| `public/static/` | CSS, JS, fontes e imagens (CDN da Vercel em produção; Flask no PC) |
| `frontend/` | Fonte das animações e gerador das imagens. Não vai para o servidor |

### Modelo de dados

```mermaid
erDiagram
    USUARIOS {
        int id PK "identity"
        text usuario UK
        text senha_hash "hash scrypt, nunca a senha"
        text sessao_token "muda na troca de senha e no logout"
        timestamptz criado_em
    }
    SABORES {
        int id PK "identity"
        text nome UK "único sem diferenciar maiúsculas: lower(nome)"
        text categoria
        boolean disponivel
    }
    PEDIDOS {
        int id PK "número do pedido (identity)"
        text nome_responsavel
        text instituicao
        text telefone "só dígitos, CHECK 10 ou 11"
        date data_desejada "opcional"
        text observacoes
        text status "Novo, Em separação, Pronto, Entregue, Cancelado"
        timestamptz criado_em
        timestamptz atualizado_em
    }
    TENTATIVAS_FALHAS {
        bigint id PK
        text tipo "login ou consulta"
        text ip
        timestamptz momento
    }
    BLOQUEIOS {
        text tipo PK
        text ip PK
        timestamptz bloqueado_ate
    }
    ITENS_PEDIDO {
        int id PK
        int pedido_id FK
        int sabor_id FK
        text nome_sabor "cópia do nome no momento do pedido"
        int quantidade "1 a 9999"
    }
    PEDIDOS ||--|{ ITENS_PEDIDO : contem
    SABORES ||--o{ ITENS_PEDIDO : referenciado
```

O nome do sabor é **copiado** para `itens_pedido`. Assim, se o dono renomear um sabor depois, os
pedidos antigos e as impressões continuam mostrando o nome original.

`TENTATIVAS_FALHAS` e `BLOQUEIOS` não se ligam às outras tabelas: guardam o estado do limitador
de tentativas (seção 4.6).

---

## 2. Rotas

### Área pública

| Método | Rota | Descrição |
|---|---|---|
| GET | `/` | Catálogo agrupado por categoria. `?q=` busca por nome, sem diferenciar acentos. Indisponíveis aparecem esmaecidos |
| GET | `/pedido` | Formulário de pedido: quantidade por sabor disponível e dados do cliente |
| POST | `/pedido` | Valida e grava o pedido; redireciona para a confirmação (padrão POST-Redirect-GET) |
| GET | `/pedido/confirmacao` | Número e resumo do pedido recém-feito. O número vem da sessão, não da URL |
| GET | `/consultar` | Formulário "Consultar meu pedido" |
| POST | `/consultar` | Número + telefone → status e itens, sem nome nem telefone na resposta |

### Área do dono (prefixo `/admin`)

| Método | Rota | Login | Descrição |
|---|---|---|---|
| GET/POST | `/admin/login` | não | Tela e verificação de login (com limite de tentativas) |
| POST | `/admin/logout` | sim | Encerra as sessões do usuário em todos os aparelhos |
| GET | `/admin/` | sim | Redireciona para a lista de pedidos |
| GET | `/admin/pedidos` | sim | Lista (mais recentes primeiro) com filtros `status`, `data_pedido`, `data_retirada`, `instituicao` |
| GET | `/admin/pedidos/<id>` | sim | Detalhe do pedido e botões de status |
| POST | `/admin/pedidos/<id>/status` | sim | Muda o status (só transições permitidas) |
| GET | `/admin/pedidos/<id>/imprimir` | sim | Folha de impressão de um pedido |
| GET | `/admin/pedidos/imprimir?filtros` | sim | Folhas de todos os pedidos filtrados (um por página) |
| GET | `/admin/sabores` | sim | Lista de sabores e formulário para adicionar |
| POST | `/admin/sabores` | sim | Adiciona um sabor |
| GET/POST | `/admin/sabores/<id>/editar` | sim | Edita nome e categoria |
| POST | `/admin/sabores/<id>/disponibilidade` | sim | Alterna disponível/indisponível |

Toda ação que **altera dados** usa POST e exige token CSRF. As rotas GET apenas consultam.

### Transições de status

```mermaid
stateDiagram-v2
    [*] --> Novo
    Novo --> EmSeparacao: separar
    EmSeparacao --> Pronto
    Pronto --> Entregue
    Novo --> Cancelado
    EmSeparacao --> Cancelado
    Pronto --> Cancelado
    EmSeparacao --> Novo: voltar (correção)
    Pronto --> EmSeparacao: voltar (correção)
    Entregue --> Pronto: voltar (correção)
    Cancelado --> Novo: reabrir
    EmSeparacao: Em separação
```

O servidor recusa qualquer outra transição, como pular de "Novo" direto para "Entregue".

---

## 3. Fluxo de um pedido: do cliente até a impressão

```mermaid
sequenceDiagram
    autonumber
    actor Cliente as Cliente (navegador)
    participant S as Servidor Flask (HTTPS)
    participant DB as PostgreSQL
    actor Dono as Dono (navegador)

    Note over Cliente,S: Handshake TLS: o servidor apresenta o certificado,<br/>as chaves de sessão são negociadas e daí em diante tudo trafega cifrado.

    Cliente->>S: GET /pedido
    S->>DB: SELECT sabores
    S-->>Cliente: HTML do formulário + token CSRF<br/>(cookie de sessão Secure, HttpOnly, SameSite=Lax)

    Cliente->>S: POST /pedido (quantidades, dados, csrf_token)
    S->>S: Confere token CSRF
    S->>S: Valida campos, quantidades 1–9999,<br/>sabor existente e disponível
    alt dados inválidos
        S-->>Cliente: 400 + formulário com mensagens de erro
    else dados válidos
        S->>DB: INSERT pedido + itens (uma transação)
        S-->>Cliente: 302 → /pedido/confirmacao
        Cliente->>S: GET /pedido/confirmacao
        S-->>Cliente: Número do pedido e resumo
    end

    Dono->>S: POST /admin/login (usuário, senha, csrf_token)
    S->>S: Limite de tentativas por IP e por conta<br/>check_password_hash
    S-->>Dono: Sessão autenticada
    Dono->>S: GET /admin/pedidos?status=Novo&data_pedido=hoje
    S->>DB: SELECT com filtros parametrizados
    S-->>Dono: Lista de pedidos
    Dono->>S: GET /admin/pedidos/imprimir?status=Novo&data_pedido=hoje
    S-->>Dono: Página de impressão (CSS @media print)
    Dono->>Dono: Imprime (um pedido por folha, com "Separado por: ____")
    Dono->>S: POST /admin/pedidos/ID/status (Em separação → Pronto → Entregue)
    S->>DB: UPDATE status

    Cliente->>S: POST /consultar (número + telefone)
    S->>DB: SELECT ... WHERE id = %s AND telefone = %s
    S-->>Cliente: Status atual do pedido
```

**Folha de separação** (`admin/imprimir.html` + `impressao.css`): cada pedido ocupa **uma**
folha A4. Faixa escura no topo (logo, número, data, status), dados do cliente em duas linhas,
itens **agrupados por categoria** (na ordem do catálogo, com subtotal por categoria; sabor que
saiu do catálogo vai para "Outros"), faixa escura com o total e espaço para "Separado por".
Fonte de 9 pt; acima de 40 sabores os itens vão para 2 colunas e acima de 80 para 3
(`ITENS_POR_COLUNA` em `rotas_admin.py`). `@page { margin: 0 }` impede o navegador de imprimir
cabeçalho e rodapé (data, título, endereço); a margem fica dentro da folha. Medido com o PDF do
Chrome: 1 a 101 sabores (o catálogo inteiro) cabem em uma página, inclusive com observação de
300 caracteres e instituição de 120. Exemplos em `docs/capturas/impressao-32-itens.png` e
`docs/capturas/impressao-60-itens.png`.

---

## 4. Mecanismos de segurança

A tabela resume os mecanismos. Cada um é detalhado em seguida.

| # | Mecanismo | Ameaça combatida | Onde está |
|---|---|---|---|
| 1 | HTTPS/TLS 1.2+ e HSTS | Espionagem e alteração dos dados na rede | Vercel (produção); `servidor.py`, `gerar_certificado.py` (PC) |
| 2 | Segredos em variáveis de ambiente | Vazamento de chaves pelo código-fonte | painel da Vercel / `.env`, `app/__init__.py` |
| 3 | Senha com hash | Vazamento do banco expor senhas | `rotas_admin.py`, comandos `criar-admin` e `trocar-senha` |
| 4 | Sessão com cookie seguro | Roubo de sessão, CSRF | `app/__init__.py` |
| 5 | Proteção CSRF | Site externo enviar formulários em nome do usuário | Flask-WTF, todos os formulários |
| 6 | Limite de tentativas (no banco, por IP real e por conta) | Adivinhação de senha (força bruta) | `seguranca.py`, `ProxyFix` em `app/__init__.py`, rotas |
| 7 | Validação no servidor | Dados inválidos ou manipulados | `seguranca.py`, rotas |
| 8 | SQL parametrizado | Injeção de SQL | todas as consultas |
| 9 | Escape automático de HTML + CSP | XSS (injeção de scripts) | Jinja2, `seguranca.py` |
| 10 | Cabeçalhos de segurança | Clickjacking, MIME sniffing, cache | `seguranca.py` |
| 11 | Controle de acesso e privacidade | Acesso indevido a dados de clientes | `login_obrigatorio`, consulta pública |

### 4.1 HTTPS/TLS: comunicação criptografada

**Por quê:** os clientes usam o site pelo Wi-Fi. Em HTTP puro, qualquer pessoa na mesma rede
poderia ler (ou alterar) o que trafega: senha do dono, nome e telefone dos clientes, cookie de
sessão. Com TLS, os dados são cifrados entre o navegador e o servidor.

**Como:**

- `gerar_certificado.py` usa a biblioteca **cryptography** para gerar uma chave **RSA de 2048
  bits** e um certificado **X.509 assinado com SHA-256**, válido por 365 dias.
- O certificado traz a extensão **SAN (Subject Alternative Name)** com `localhost`, `127.0.0.1` e
  o IP da rede local informado por `--ip`. Os navegadores modernos conferem o endereço pelo SAN,
  então sem ele o acesso pelo celular falharia mesmo depois de aceitar o aviso.
- `servidor.py` cria um `ssl.SSLContext(PROTOCOL_TLS_SERVER)` do módulo **`ssl`** da biblioteca
  padrão, define `minimum_version = TLSv1_2` (SSLv3, TLS 1.0 e 1.1 têm falhas conhecidas) e passa
  o contexto para o servidor via `ssl_context`.
- No handshake, o servidor apresenta o certificado e as chaves de sessão são negociadas por troca
  de chaves com sigilo futuro (ECDHE). O conteúdo segue cifrado com algoritmos autenticados, como
  AES-GCM ou ChaCha20-Poly1305, escolhidos pela biblioteca OpenSSL.

**Limitação da versão local, documentada de propósito:** o certificado é **autoassinado**, então
o navegador não consegue verificar a *identidade* do servidor e mostra um aviso. A *criptografia*
funciona normalmente. Pelo mesmo motivo, no PC **não** enviamos o cabeçalho HSTS: com certificado
autoassinado, ele poderia travar o acesso ao `localhost` no navegador.

**Em produção (Vercel):** o TLS termina na borda da Vercel, com certificado válido emitido e
renovado automaticamente; não há aviso no navegador. Como agora a identidade do servidor é
verificável, a aplicação envia **`Strict-Transport-Security: max-age=31536000; includeSubDomains`**
(só quando `AMBIENTE=producao` ou rodando na Vercel): por um ano o navegador passa a usar sempre
`https://` nesse domínio e nos subdomínios dele, mesmo se alguém digitar `http://`, o que impede
ataques de rebaixamento para HTTP. Os subdomínios de um domínio próprio da sorveteria também
passam a exigir HTTPS. A conexão entre a função e o Neon também é cifrada (`sslmode=require` na
URL).

### 4.2 Segredos fora do código (`.env`)

A `SECRET_KEY` assina o cookie de sessão e os tokens CSRF. Quem a conhece consegue forjar uma
sessão de dono. A `DATABASE_URL` contém a senha do banco. Por isso as duas ficam fora do código:
no PC, no arquivo `.env` (carregado com **python-dotenv** e listado no `.gitignore`); na Vercel,
nas **variáveis de ambiente** do painel do projeto, que têm prioridade sobre o `.env`. O
repositório contém só o `.env.example`.

A aplicação **se recusa a iniciar** sem `SECRET_KEY` própria (inclusive se o valor de exemplo não
for trocado) e sem `DATABASE_URL`. Em produção, exige também uma `SECRET_KEY` de pelo menos 32
caracteres e força `DEBUG=False`. A pasta `certs/` (chave privada TLS), os backups em CSV e os
bancos `*.db` antigos também ficam fora do git.

### 4.3 Senhas guardadas apenas como hash

Os comandos `flask criar-admin` e `flask trocar-senha` pedem a senha no terminal (sem exibi-la e
com confirmação; no `trocar-senha`, mínimo de 12 caracteres e só para usuário existente) e gravam só
o resultado de `werkzeug.security.generate_password_hash`, que usa **scrypt** com **salt
aleatório**. No login, `check_password_hash` refaz o cálculo e compara em tempo constante. Mesmo
que o arquivo do banco vaze, as senhas não aparecem.

Não existe senha fixa no código. Quando o usuário digitado **não existe**, o servidor compara a
senha com um hash fictício. Assim o tempo de resposta é parecido nos dois casos e a mensagem é
sempre a mesma ("Usuário ou senha incorretos"), o que impede descobrir quais usuários existem.

### 4.4 Cookie de sessão seguro

A sessão do Flask é um cookie **assinado** com a `SECRET_KEY`. Ele está configurado com:

- **`Secure`**: só trafega por HTTPS.
- **`HttpOnly`**: JavaScript da página não consegue lê-lo. Mesmo um eventual XSS não rouba a sessão.
- **`SameSite=Lax`**: o navegador não envia o cookie em POSTs vindos de outros sites (defesa
  extra contra CSRF).
- **Expiração** de 8 horas após o login, mesmo com o painel em uso.

A cada requisição da área do dono, `sessao_valida()` consulta a tabela `usuarios`. A sessão é
recusada se o usuário foi apagado ou se o `sessao_token` do cookie não é mais o do banco. Os
comandos `flask trocar-senha` e `flask criar-admin` (ao redefinir a senha) geram outro
`sessao_token`, o que derruba na hora as sessões abertas daquele usuário. O logout faz o mesmo: sair
em um aparelho encerra a sessão em todos, e uma cópia do cookie deixa de valer.

No login, a sessão anterior é **descartada** (`session.clear()`) antes de gravar o usuário, o que
evita fixação de sessão. O logout é um POST com CSRF, para que um link externo não consiga
deslogar o dono.

### 4.5 Proteção CSRF (Flask-WTF)

*Cross-Site Request Forgery* acontece quando um site malicioso faz o navegador do dono, que já
está logado, enviar um formulário para o nosso servidor (por exemplo, cancelar pedidos). O
`CSRFProtect` do **Flask-WTF** exige, em **todo** POST, um token secreto ligado à sessão e
inserido como campo oculto nos formulários. Um site externo não consegue ler esse token, então
a requisição forjada é recusada com **400 "Formulário expirado"**. Os testes verificam POST sem
token, com token falso e com token de outra sessão.

O token é de **uso único**: `rotacionar_csrf` troca o segredo da sessão depois de todo POST
aceito que redireciona, então o token usado não vale de novo. Respostas com erro de formulário
(400, 401, 429) mantêm o token, para o formulário devolvido continuar válido.

### 4.6 Limite de tentativas

`LimitadorTentativas` (em `seguranca.py`) guarda **no PostgreSQL**, por endereço IP, as falhas
recentes (tabela `tentativas_falhas`) e os bloqueios ativos (tabela `bloqueios`):

- **Login:** 5 falhas em 5 minutos bloqueiam o IP por **5 minutos** (HTTP 429). Além do IP, 10
  falhas para o mesmo usuário, de qualquer IP, bloqueiam a conta por 5 minutos (a chave é
  `conta:<usuário>`). Durante o bloqueio, até a senha correta é recusada. Um login bem-sucedido
  zera os dois contadores.
- **Consulta pública de pedido:** 10 falhas bloqueiam por 5 minutos. Isso dificulta "chutar"
  telefones para descobrir o status de pedidos alheios. Uma consulta certa não zera o contador
  (senão bastaria intercalar um pedido próprio); as falhas só expiram com a janela.
- **Envio de pedido:** no máximo 10 envios (válidos ou não) por IP a cada 10 minutos, pelo
  `LimitadorEnvios`. Acima disso, HTTP 429, sem gravar o pedido e sem perder o que foi digitado.

**Por que no banco e não em memória.** Na versão do Projeto Integrador os contadores ficavam
num dicionário em memória. Na Vercel isso não funciona: cada requisição pode ser atendida por uma
instância diferente da função, e elas não compartilham memória; um atacante teria um contador novo
a cada instância. Com o banco, todas enxergam o mesmo estado. Detalhes:

- Todas as contas de tempo usam o relógio do banco (`now()`), igual para todas as instâncias.
- Cada tentativa reserva uma vaga **antes** de a senha ou o telefone serem conferidos, numa
  transação com `pg_advisory_xact_lock` por tipo + IP. Falhas + tentativas em andamento nunca passam
  do limite, então disparar várias ao mesmo tempo não rende chutes extras.
- **Limpeza:** a cada falha registrada, apagam-se as falhas fora da janela de 5 minutos e os
  bloqueios vencidos. As tabelas ficam sempre pequenas.

**IP real atrás do proxy.** Na Vercel a conexão chega à aplicação vinda do proxy da própria
Vercel; o IP do cliente vem no cabeçalho `X-Forwarded-For`. Confiar cegamente nesse cabeçalho
seria perigoso: qualquer cliente pode enviá-lo com um IP inventado e fugir do bloqueio. Por isso:

- O `ProxyFix` do Werkzeug é configurado com `PROXY_CONFIAVEL` = número de proxies confiáveis.
  Ele lê o `X-Forwarded-For` **de trás para frente** e só aceita a quantidade de saltos
  configurada.
- Na Vercel o padrão é **1**: a documentação da Vercel garante que ela **sobrescreve** o
  `X-Forwarded-For` com o IP público do cliente e não repassa valores enviados por ele.
- Fora da Vercel o padrão é **0**: o cabeçalho é ignorado e vale o IP da conexão. Há testes para
  os dois casos (cada IP real com seu contador; cabeçalho forjado sem efeito).

### 4.7 Validação no servidor

O HTML tem `required`, `maxlength` e `min/max`, mas isso é só conforto: qualquer pessoa pode
alterar a página ou enviar requisições direto. **Toda** validação é refeita no servidor
(`validar_pedido`, `validar_sabor`, `ler_filtros`):

- Nome do responsável (obrigatório, até 100), instituição (obrigatória, até 120), observações
  (até 300). Caracteres de controle, invisíveis e de inversão de direção são removidos, os
  acentos são gravados na forma composta (NFC) e nome e instituição precisam ter letra ou número.
- Telefone: 10 ou 11 dígitos com DDD, aceitando `+55`, zero inicial, espaço, ponto, hífen e
  parênteses; é gravado só com dígitos. A regra (`TELEFONE_PATTERN`) é a mesma no `pattern` do HTML
  e no servidor, e tudo o que ela aceita passa no `CHECK` do banco.
- Data desejada: formato de data válido e não pode estar no passado.
- Quantidade: **apenas dígitos, inteiro de 1 a 9999**. Recusa `1.5`, `-1`, `1e2`, `abc`, `10000`.
  Não há limite comercial: o teto só evita erro de digitação. O banco repete a regra
  (`CHECK (quantidade BETWEEN 1 AND 9999)` em `itens_pedido`).
- Sabor: precisa **existir** e estar **disponível** no momento do envio. Um sabor marcado como
  indisponível nem aparece como campo no formulário, e mesmo que alguém o injete no POST ele é
  recusado.
- Pelo menos um item por pedido; pedido e itens são gravados numa **transação única**.
- Filtros do admin: status só da lista oficial e datas em formato ISO; valores inválidos são
  ignorados.
- Corpo das requisições limitado a 64 KB (`MAX_CONTENT_LENGTH`).
- Parâmetro `next` do login aceita só caminhos internos `/admin/...`, o que evita *open redirect*.

### 4.8 Consultas SQL parametrizadas

Todas as consultas usam marcadores `%s` e passam os valores separadamente para o `psycopg`, que
os envia ao PostgreSQL fora do texto do comando. O texto do usuário **nunca** é concatenado no
SQL, então um valor como `' OR 1=1; DROP TABLE pedidos; --` é tratado só como texto. O filtro por
instituição usa `ILIKE %s ESCAPE '\\'` e escapa `\\`, `%` e `_`.
Há um teste que envia esse ataque e confere que a tabela continua intacta.

### 4.9 XSS: escape automático e Content-Security-Policy

- O Jinja2 **escapa automaticamente** todo valor exibido: um nome como `<script>` vira
  `&lt;script&gt;` e aparece como texto. Há um teste que verifica isso.
- O cabeçalho **Content-Security-Policy** (`default-src 'self'; script-src 'self'; ...`) só
  permite carregar scripts, estilos e imagens do próprio servidor e **proíbe scripts embutidos**
  no HTML. Por isso o JavaScript fica em arquivos (`static/js/app.js` e, só na página inicial,
  `static/js/inicio.js`), e as cores de cada sabor vêm de `static/css/sabores.css`, não de `style=""`.

### 4.10 Cabeçalhos de segurança

Adicionados a toda resposta por `aplicar_cabecalhos`:

| Cabeçalho | Valor | Efeito |
|---|---|---|
| `Content-Security-Policy` | ver 4.9, com `frame-ancestors 'none'` e `form-action 'self'` | limita origens de conteúdo; formulários só enviam para o próprio site |
| `X-Content-Type-Options` | `nosniff` | o navegador não "adivinha" o tipo de arquivo |
| `X-Frame-Options` | `DENY` | o site não pode ser aberto dentro de um iframe (clickjacking) |
| `Referrer-Policy` | `same-origin` | o endereço das páginas não vaza para outros sites |
| `Permissions-Policy` | `camera=(), microphone=(), geolocation=(), payment=()` | desliga câmera, microfone, geolocalização e pagamentos no navegador |
| `Cache-Control` | `no-store` em `/admin` e na confirmação do pedido; `no-cache` nas outras páginas; `public, max-age=31536000, immutable` em estáticos com `?v=` | dados de clientes não ficam no cache; páginas sempre conferidas com o servidor (ver 4.12) |
| `Vercel-CDN-Cache-Control` | `no-store` nas páginas | a CDN da Vercel não guarda cópia das páginas (a Vercel consome o cabeçalho e não o repassa) |

### 4.11 Controle de acesso e privacidade dos clientes

- Todas as rotas `/admin/*` (exceto o login) usam o decorador `@login_obrigatorio`. Sem sessão
  válida, o usuário é redirecionado para o login.
- **Nome e telefone** dos clientes só aparecem na área logada e na tela de confirmação mostrada ao
  próprio cliente logo após o envio. O número do pedido dessa tela vem da sessão, então trocar o
  número na URL não mostra o pedido de outra pessoa. A tela vale por **30 minutos** a partir da
  criação do pedido (conferido no banco); depois, só a consulta pública.
- Em produção o site acessa o banco com a role `frutos_app` (`app/role_aplicacao.sql`), que só tem as
  permissões que as rotas usam: não apaga pedidos, não altera tabelas, não cria usuários nem troca
  senhas. O dono do banco fica só para os comandos do terminal.
- A **consulta pública** exige número **e** telefone, mostra apenas status, datas e itens, e
  responde com a mesma mensagem genérica quando o número não existe ou o telefone não confere.
- O servidor roda com `debug=False` (no PC, em `servidor.py`; em produção, forçado pela fábrica
  da aplicação). O modo debug do Flask permite executar código pelo navegador e nunca deve ficar
  ativo numa rede compartilhada. Erros inesperados mostram uma página genérica, sem detalhes
  internos.

### 4.12 Cache e atualização depois do deploy

Objetivo: depois de cada deploy, qualquer aparelho vê a versão nova só abrindo ou recarregando a
página, sem limpar cache.

- **Páginas HTML** (`aplicar_cache` em `seguranca.py`): `Cache-Control: no-cache` (o navegador
  pode guardar, mas sempre pergunta ao servidor antes de usar) e `no-store` na área do dono.
  `Vercel-CDN-Cache-Control: no-store` garante que a CDN não sirva página antiga.
- **CSS, JS e logo**: a função `estatico()` gera a URL com `?v=` = 12 primeiros caracteres do
  SHA-256 do conteúdo do arquivo (calculado uma vez por processo em produção). Se o arquivo não
  estiver acessível ao Python, usa `VERCEL_GIT_COMMIT_SHA`, que também muda a cada deploy.
  Como a página é sempre fresca, ela sempre aponta para a versão atual; por isso é seguro dar
  cache de 1 ano (`immutable`) a essas URLs. Na Vercel o cabeçalho vem do `vercel.json`, só
  quando a URL tem `?v=`; sem `?v=` vale o padrão (revalidar sempre).
- **Sem service worker e sem manifest**: nada no aparelho segura uma versão antiga.
- **Lista de pedidos do dono**: `app.js` busca a mesma URL (com os filtros) a cada 30 s, troca
  só os blocos marcados com `data-atualizavel` (lista, contadores e botão de imprimir) e
  destaca os pedidos que não estavam na tela. Não há script embutido, então a CSP continua
  `script-src 'self'`. Se a sessão expirar (redirecionamento para o login), a atualização para.

### 4.13 Limitações conhecidas (fora do escopo)

- Versão local: certificado autoassinado (ver 4.1).
- O limitador considera o IP e, no login, também a conta. Várias pessoas atrás do mesmo roteador
  com NAT (ex.: Wi-Fi de uma escola) compartilham o contador por IP; e 10 falhas contra um
  usuário bloqueiam o login dele por 5 minutos, mesmo que o atacante troque de IP.
- Os arquivos de `public/static` são servidos pela CDN da Vercel e não recebem os cabeçalhos de
  `aplicar_cabecalhos` (só CSS, JS e imagem, sem dados de clientes; HSTS vale para o domínio a
  partir de qualquer página HTML). O cache deles é definido em `vercel.json`.
- Plano gratuito do Neon: o banco "dorme" após alguns minutos sem uso, e a primeira requisição
  seguinte demora cerca de 1 segundo a mais.
- O servidor embutido do Werkzeug (`servidor.py`) é só para o PC. Em produção quem atende é a
  função da Vercel (ou gunicorn, em outra hospedagem).
- Não há registro (log) de auditoria de quem mudou cada status. Como só os donos acessam, isso
  foi considerado complexidade desnecessária para esta versão.

---

## 5. Interface e animações

As páginas saem prontas do servidor. O JavaScript só melhora a experiência: sem ele, o catálogo, a
busca, o pedido e a consulta continuam funcionando.

| Arquivo | Onde roda | O que faz |
|---|---|---|
| `static/js/app.js` | todas as páginas | filtros, busca instantânea, caixa do pedido, botões de quantidade, lista do dono |
| `static/js/inicio.js` | só na página inicial | picolés 3D, calda e casquinha (compilado de `frontend/src/`) |

**Caixa do pedido.** Os sabores escolhidos no catálogo ficam no `localStorage` do navegador (só id e
quantidade, sem dados pessoais) e preenchem o formulário. O servidor valida tudo de novo ao receber.
A caixa é esvaziada na confirmação, e o botão *Enviar* não aceita dois cliques.

**Imagem de cada sabor** (`app/visual.py`), nesta ordem:

1. foto original da marca, se o sabor está em `fotos.json`;
2. embalagem ilustrada com o nome, se está em `produtos.json`;
3. para sabor novo, embalagem sem nome na cor do sabor mais parecido.

**Desempenho da abertura.** A mesma cena tem dois "pintores", escolhidos pelo aparelho:

- **3D** (Three.js): mede o tempo de cada quadro e baixa a resolução até ficar fluido;
- **leve** (imagens movidas por CSS): entra quando não há aceleração de vídeo ou quando o 3D não dá
  conta nem na menor resolução.

`/?3d=1` e `/?leve=1` forçam um dos dois, para testar. O laço de animação para quando nada animado
está na tela, e quem pede menos movimento no sistema recebe a página sem balanço nem transições.
