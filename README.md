# Frutos de Goiás: sistema de pedidos

Projeto Integrador III-A, Análise e Desenvolvimento de Sistemas, PUC Goiás.

Aplicação **cliente-servidor** de consulta de informações e registro de pedidos para a sorveteria
**Frutos de Goiás** (Galvão e França Comércio de Alimentos LTDA). A comunicação entre navegador e
servidor é **criptografada com HTTPS/TLS**.

- **Clientes** (empresas e escolas) consultam o catálogo de sabores, fazem um pedido informando
  sabor e quantidade e depois acompanham o status do pedido.
- **Donos** entram com usuário e senha, veem os pedidos, mudam o status
  (Novo → Em separação → Pronto → Entregue, ou Cancelado), imprimem as listas de separação e
  gerenciam os sabores.

Não há pagamento online.

A arquitetura, as rotas, o fluxo do pedido e os mecanismos de segurança estão em
[docs/arquitetura.md](docs/arquitetura.md).

> **Versões.** A versão entregue no Projeto Integrador (servidor no PC da sorveteria, banco
> SQLite) está preservada na branch `main` e na tag `v1-entrega-pi`. A branch `producao` é a
> versão publicada na internet: **Vercel** (hospedagem) + **Neon** (PostgreSQL). Ela continua
> rodando no PC para desenvolvimento, com o mesmo passo a passo de antes.

---

## Tecnologias

| Camada | Tecnologia |
|---|---|
| Servidor | Python 3.12+ com Flask (templates Jinja2) |
| Banco de dados | PostgreSQL pelo driver `psycopg` 3 (sem ORM). Produção no Neon; desenvolvimento no Postgres do PC |
| Interface | HTML + CSS responsivo (mobile first), JavaScript mínimo |
| Segurança | TLS (Vercel em produção; `ssl` + certificado gerado com `cryptography` no PC), Flask-WTF (CSRF), `werkzeug.security` (hash de senha) |
| Hospedagem | Vercel (plano Hobby), ponto de entrada `wsgi.py`. Portável para Render, Railway ou PythonAnywhere |
| Configuração | variáveis de ambiente (painel da hospedagem) ou arquivo `.env` no PC (`python-dotenv`) |
| Testes | pytest, contra um banco PostgreSQL de teste |

## Estrutura

```
frutos-de-goias/
├── app/
│   ├── __init__.py         # fábrica da aplicação, configuração por ambiente, comandos flask
│   ├── db.py               # conexão PostgreSQL (uma por requisição)
│   ├── horario.py          # data/hora no fuso de Brasília
│   ├── schema.sql          # tabelas
│   ├── seguranca.py        # cabeçalhos, login obrigatório, limite de tentativas, validação
│   ├── rotas_publicas.py   # catálogo, pedido, consulta
│   ├── rotas_admin.py      # login, pedidos, status, impressão, sabores
│   └── templates/          # páginas HTML (Jinja2)
├── frontend/               # fonte das animações 3D e gerador de imagens (só no PC)
├── public/static/          # CSS, JS, fontes e imagens dos sabores (na Vercel, servidos direto pela CDN)
├── tests/                  # testes automatizados (pytest)
├── vercel.json             # cache longo para CSS/JS/logo versionados (?v=) na CDN da Vercel
├── docs/arquitetura.md     # documentação técnica
├── wsgi.py                 # ponto de entrada em produção (Vercel e outras hospedagens)
├── servidor.py             # servidor HTTPS para desenvolvimento no PC
├── gerar_certificado.py    # certificado TLS autoassinado (só para o PC)
├── seed.py                 # cadastra os sabores iniciais
├── backup.py               # exporta/restaura sabores e pedidos em CSV
├── requirements.txt        # dependências da aplicação (usadas pela Vercel)
├── requirements-dev.txt    # + pytest e cryptography (só no PC)
├── .python-version         # versão do Python usada pela Vercel
└── .env.example            # modelo de configuração
```

---

## Passo a passo no Windows (desenvolvimento no PC)

Os comandos abaixo são para o **PowerShell**, executados dentro da pasta do projeto.

### 1. Requisitos

- Python 3.12 ou mais novo ([python.org](https://www.python.org/downloads/)).
  Na instalação, marque **"Add Python to PATH"**.
- PostgreSQL ([postgresql.org/download/windows](https://www.postgresql.org/download/windows/)).
  Na instalação, anote a **senha do usuário `postgres`**; as outras opções podem ficar no padrão
  (porta 5432).
- Confira no PowerShell:

  ```powershell
  python --version
  ```

### 2. Criar e ativar o ambiente virtual

```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
```

Se aparecer o erro *"a execução de scripts foi desabilitada neste sistema"*, rode uma vez:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
```

Depois ative de novo. Com o ambiente ativo, a linha do terminal começa com `(venv)`.

### 3. Instalar as dependências

```powershell
pip install -r requirements-dev.txt
```

(`requirements-dev.txt` inclui o `requirements.txt` e mais o pytest e a biblioteca do certificado.)

### 4. Criar os bancos no PostgreSQL do PC

Um banco para usar o sistema no PC e outro só para os testes automatizados (que apagam tudo a
cada teste). Cada comando pede a senha do usuário `postgres`:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres frutos_dev
& "C:\Program Files\PostgreSQL\18\bin\createdb.exe" -U postgres frutos_teste
```

Se a sua versão do PostgreSQL não for a 18, troque o `18` no caminho.

### 5. Criar o arquivo `.env`

```powershell
Copy-Item .env.example .env
python -c "import secrets; print(secrets.token_hex(32))"
```

Abra o `.env` no Bloco de Notas (`notepad .env`) e:

- troque `troque-esta-chave` pela chave que o comando acima imprimiu;
- nas linhas `DATABASE_URL` e `TEST_DATABASE_URL`, troque `SUA_SENHA` pela senha do `postgres`.

A aplicação **não inicia** sem `SECRET_KEY` própria e sem `DATABASE_URL`.

> Se a senha tiver caracteres especiais (`@`, `:`, `/`, `#`, `%`...), eles precisam ser
> codificados na URL. Ex.: `@` vira `%40`. Gere a versão certa com
> `python -c "from urllib.parse import quote; print(quote('SUA_SENHA', safe=''))"`.

### 6. Gerar o certificado HTTPS (só para o PC)

Descubra o IP do PC na rede Wi-Fi:

```powershell
ipconfig
```

Procure a linha **"Endereço IPv4"** do adaptador Wi-Fi (ex.: `192.168.0.15`) e gere o certificado
incluindo esse IP:

```powershell
python gerar_certificado.py --ip 192.168.0.15
```

Isso cria `certs/cert.pem` e `certs/key.pem`. Sem o `--ip`, o certificado vale só para
`localhost` e `127.0.0.1`. **Se o IP do PC mudar, gere o certificado de novo.**

Em produção (Vercel) esse certificado **não é usado**: lá o certificado é válido e gerenciado pela
própria Vercel.

### 7. Cadastrar os sabores iniciais

```powershell
python seed.py
```

Cria as tabelas (se ainda não existirem) e cadastra os sabores. Pode rodar mais de uma vez:
sabores já existentes não são duplicados.

### 8. Criar o usuário do dono

```powershell
flask criar-admin
```

O comando pede usuário e senha (mínimo de 8 caracteres; a senha não aparece enquanto você digita).
Rodar de novo com o mesmo usuário **redefine a senha**.

#### Trocar a senha de um dono

```powershell
flask trocar-senha
```

Pede o nome do usuário e depois a nova senha duas vezes. A senha não aparece enquanto você
digita e precisa ter **no mínimo 12 caracteres**; se for mais curta ou as duas não baterem, o
comando avisa e pergunta de novo. Só o hash da senha é gravado. Se o usuário não existir, o
comando avisa e não altera nada (para criar um usuário novo, use `flask criar-admin`).

Trocar a senha encerra na hora as sessões abertas desse usuário.

Para trocar a senha **no site publicado**, rode com a `DATABASE_URL` do Neon, como no deploy:

```powershell
$env:DATABASE_URL = "COLE-AQUI-A-URL-POOLED-DO-NEON"
flask trocar-senha
Remove-Item Env:DATABASE_URL
```

### 9. Iniciar o servidor

```powershell
python servidor.py
```

O terminal mostra os endereços de acesso. Para parar, use `Ctrl+C`.

Na primeira vez, o Windows pode perguntar se o Python pode usar a rede. Marque **Redes privadas**
e clique em **Permitir acesso**. Sem isso, o celular não consegue conectar.

---

## Como acessar no PC

### Pelo PC

- Site dos clientes: <https://localhost:5000>
- Área do dono: <https://localhost:5000/admin/login>

### Pelo celular (mesma rede Wi-Fi)

1. O celular precisa estar **no mesmo Wi-Fi** que o PC.
2. No navegador do celular, acesse `https://IP-DO-PC:5000` (ex.: `https://192.168.0.15:5000`).
   Use `https://`; `http://` não funciona.
3. Se não abrir, confira se a rede do Windows está como **Rede privada** e se o firewall permitiu
   o Python (passo 9).

### Aviso de certificado autoassinado (esperado no PC)

Na primeira vez, o navegador mostra um aviso como **"Sua conexão não é particular"**
(`NET::ERR_CERT_AUTHORITY_INVALID`). Isso acontece porque o certificado foi gerado por nós e não
por uma autoridade certificadora reconhecida. **A conexão continua criptografada.** O navegador só
não consegue confirmar a identidade do servidor.

Para continuar:

- **Chrome / Edge (PC e Android):** *Avançado* → *Continuar para … (não seguro)*.
- **Firefox:** *Avançado* → *Aceitar o risco e continuar*.
- **Safari (iPhone):** *Mostrar detalhes* → *visitar este site* → confirmar.

Na versão publicada na Vercel esse aviso **não aparece**: o certificado é válido.

---

## Deploy na Vercel (com banco no Neon)

Resultado: o site fica num endereço como `https://frutos-de-goias.vercel.app`, com HTTPS válido,
acessível de qualquer celular ou PC. O código não depende da Vercel: veja
[Trocar de hospedagem](#trocar-de-hospedagem) no fim desta seção.

> **Atenção ao plano Hobby da Vercel.** Pelos termos da Vercel, o plano gratuito (Hobby) é para
> uso **pessoal e não comercial**. Para a sorveteria usar no dia a dia como ferramenta do negócio,
> o correto é o plano Pro, ou outra hospedagem (ver no fim). Para testes e demonstração, o Hobby
> atende.

### 1. Criar o banco no Neon

1. Acesse <https://neon.tech> e clique em **Sign up**. O mais simples é entrar com a conta do
   GitHub.
2. Na criação do primeiro projeto:
   - **Project name:** `frutos-de-goias`
   - **Postgres version:** deixe a sugerida.
   - **Region:** **AWS São Paulo (sa-east-1)**, se aparecer. Se não, **AWS US East (N. Virginia)**.
     Anote a escolha: a Vercel deve rodar na mesma região (passo 3.6).
   - Clique em **Create project**.
3. No painel do projeto, clique no botão **Connect** (canto superior direito).
4. Na janela que abrir:
   - **Branch:** `production` (ou `main`) · **Database:** `neondb` · **Role:** `neondb_owner`.
   - Deixe **Connection pooling** **ligado**. O endereço passa a ter `-pooler` no nome do host.
     Essa é a **URL pooled**, a certa para a Vercel, que abre muitas conexões curtas.
   - Clique em **Show password** e depois em **Copy snippet** (ou no ícone de copiar).
5. Guarde essa URL num lugar seguro (ela contém a senha). Ela tem este formato:

   ```
   postgresql://neondb_owner:SENHA@ep-nome-123456-pooler.sa-east-1.aws.neon.tech/neondb?sslmode=require&channel_binding=require
   ```

### 2. Criar as tabelas, os sabores e o usuário do dono (do seu PC)

No PowerShell, na pasta do projeto, com o ambiente virtual ativo. A variável definida no terminal
tem prioridade sobre o `.env`, então estes comandos vão para o **Neon** e não para o banco do PC:

```powershell
$env:DATABASE_URL = "COLE-AQUI-A-URL-POOLED-DO-NEON"
python seed.py
flask criar-admin
Remove-Item Env:DATABASE_URL
```

- `seed.py` cria as tabelas e cadastra os sabores. A primeira linha da saída mostra o host do
  banco: confira que termina em `neon.tech`. Rodar de novo não duplica nada.
- `flask criar-admin` cria o usuário do Nilo (senha com no mínimo 8 caracteres).
- `Remove-Item` faz o terminal voltar a usar o banco do PC.

### 3. Publicar na Vercel

1. Acesse <https://vercel.com/signup>, escolha **Hobby** e entre com o **GitHub**.
2. No painel, clique em **Add New…** → **Project**.
3. Em **Import Git Repository**, encontre `frutos-de-goias` e clique em **Import**. Se o
   repositório não aparecer, clique em **Configure GitHub App** e libere o acesso a ele.
4. Na tela de configuração:
   - **Framework Preset:** **Flask** (detectado sozinho). **Root Directory:** `./`. Não mexa em
     *Build and Output Settings*.
   - Abra **Environment Variables** e adicione as três abaixo, uma por vez (**Key** e **Value**,
     depois **Add**):

     | Key | Value |
     |---|---|
     | `SECRET_KEY` | uma chave **nova**, gerada com `python -c "import secrets; print(secrets.token_hex(32))"` (não reaproveite a do PC) |
     | `DATABASE_URL` | a URL pooled do Neon (passo 1.5) |
     | `AMBIENTE` | `producao` |

   - Clique em **Deploy**. Esse primeiro deploy usa a branch `main` (a versão do Projeto
     Integrador) e pode falhar ou mostrar erro. **É esperado**; o próximo passo corrige.
5. Definir `producao` como branch de produção:
   - Entre no projeto → **Settings** → **Environments** → **Production**.
   - Em **Branch Tracking**, troque `main` por `producao` e clique em **Save**.
   - (Em versões antigas do painel isso fica em **Settings** → **Git** → **Production Branch**.)
6. Região das funções (deixa o site bem mais rápido, porque cada página consulta o banco):
   **Settings** → **Functions** → **Function Region** → escolha **São Paulo, Brazil (gru1)** se o
   Neon ficou em São Paulo, ou **Washington, D.C., USA (iad1)** se ficou em N. Virginia →
   **Save**.
7. Disparar o deploy da branch `producao`: qualquer `git push` nela gera um deploy de produção.
   Para disparar sem mudar código:

   ```powershell
   git switch producao
   git commit --allow-empty -m "Dispara deploy de produção"
   git push
   ```

   Em **Deployments** aparece um deploy novo com o selo **Production** e a branch `producao`.
   Quando ficar **Ready**, clique em **Visit**.
8. (Opcional) Para a Vercel não gastar builds com a branch `main`: **Settings** → **Git** →
   **Ignored Build Step** → **Custom** e use o comando
   `[ "$VERCEL_GIT_COMMIT_REF" != "producao" ]` (sai com sucesso, ou seja "ignorar", em qualquer
   branch que não seja `producao`).

### 4. Conferir

- `https://SEU-PROJETO.vercel.app` mostra o catálogo com os sabores.
- `https://SEU-PROJETO.vercel.app/admin/login` aceita o usuário criado no passo 2.
- Faça um pedido de teste, veja-o na área do dono e cancele.
- Se aparecer "Algo deu errado": no projeto da Vercel, **Logs** mostra o erro. As causas mais
  comuns são `DATABASE_URL` copiada pela metade ou variáveis criadas depois do deploy (nesse caso,
  **Deployments** → **⋯** do último deploy → **Redeploy**).

Depois que o deploy rodar uma vez, o **Neon "dorme"** após alguns minutos sem acesso (plano
gratuito). A primeira página depois disso demora cerca de 1 segundo a mais; as seguintes são
normais.

### Atualizações: site sempre na versão nova

Depois de cada `git push` na `producao`, celulares e PCs veem a versão nova só **abrindo ou
recarregando** a página, sem limpar cache nem cookies:

- As páginas HTML vão com `Cache-Control: no-cache` (área do dono: `no-store`): o navegador
  sempre confere com o servidor. A CDN da Vercel não guarda cópia das páginas
  (`Vercel-CDN-Cache-Control: no-store`).
- CSS, JS e logo são chamados com `?v=` + o começo do **hash do conteúdo** do arquivo
  (ex.: `/static/css/estilo.css?v=926b5d70ff76`). Mudou o arquivo, muda o endereço, e o navegador
  baixa o novo. Por isso esses arquivos podem ficar em cache por 1 ano (`vercel.json`).
- O site não usa *service worker* nem *manifest* (há um teste que garante isso).

Para conferir pelo terminal (troque pelo endereço do site):

```powershell
curl.exe -I https://SEU-PROJETO.vercel.app/
curl.exe -I "https://SEU-PROJETO.vercel.app/static/css/estilo.css?v=COPIE-DO-HTML"
```

A página deve mostrar `Cache-Control: no-cache`; o CSS com `?v=`,
`Cache-Control: public, max-age=31536000, immutable`.

### Mudanças no banco (migrações)

A aplicação publicada **não** altera o banco sozinha. Quando um commit muda `app/schema.sql`
(como o que trocou o limite de quantidade de 99 para 9999), rode uma vez, do PC, apontando
para o Neon:

```powershell
$env:DATABASE_URL = "COLE-AQUI-A-URL-POOLED-DO-NEON"
flask init-db
Remove-Item Env:DATABASE_URL
```

`flask init-db` é idempotente: cria o que falta, aplica as migrações pendentes e não apaga dados.
Enquanto isso não for feito, pedidos com mais de 99 unidades de um sabor são recusados pelo banco
(os demais funcionam normalmente).

### Variáveis de ambiente

| Variável | Para quê | Produção | PC |
|---|---|---|---|
| `SECRET_KEY` | assina o cookie de sessão e os tokens CSRF | obrigatória, ≥ 32 caracteres | obrigatória |
| `DATABASE_URL` | endereço do PostgreSQL | obrigatória (URL pooled do Neon) | obrigatória (`frutos_dev`) |
| `AMBIENTE` | `producao` liga debug desligado, HSTS e as exigências acima | `producao` | `desenvolvimento` |
| `PROXY_CONFIAVEL` | nº de proxies confiáveis na frente da app (para achar o IP real) | não precisa (padrão 1 na Vercel) | `0` |
| `TEST_DATABASE_URL` | banco dos testes (nome com `teste`) | não usar | `frutos_teste` |
| `PORTA`, `CERT_ARQUIVO`, `CHAVE_ARQUIVO` | servidor HTTPS local | não usadas | opcionais |

### Trocar de hospedagem

Nada no código depende da Vercel. Em outra hospedagem, defina as mesmas variáveis de ambiente
(incluindo `AMBIENTE=producao` e `PROXY_CONFIAVEL=1` se houver proxy na frente) e:

- **Render / Railway:** adicione `gunicorn` ao `requirements.txt`; comando de início
  `gunicorn wsgi:app`. Os estáticos de `public/static` são servidos pelo próprio Flask.
- **PythonAnywhere:** no arquivo WSGI do painel, `from wsgi import app as application`; em
  *Static files*, mapeie `/static/` para a pasta `public/static`.

O banco pode continuar no Neon, ou ir para qualquer PostgreSQL: é só trocar a `DATABASE_URL`.

---

## Backup e restauração

Faça backup de tempos em tempos (por exemplo, toda semana), do seu PC:

```powershell
$env:DATABASE_URL = "COLE-AQUI-A-URL-DO-NEON"
python backup.py
Remove-Item Env:DATABASE_URL
```

Cria `backups/AAAA-MM-DD_HHMMSS/` com `sabores.csv`, `pedidos.csv` e `itens_pedido.csv` (abrem no
Excel). Texto de cliente que viraria fórmula no Excel sai com um apóstrofo na frente, e a restauração
devolve o original. Os arquivos têm nome e telefone de clientes: guarde-os em local seguro. A pasta `backups/`
não vai para o GitHub.

**Restaurar** (por exemplo, num projeto novo do Neon, se o antigo for perdido):

1. Crie o banco novo (passo 1 do deploy) e copie a URL pooled.
2. Restaure **antes** de rodar o `seed.py` (a restauração exige banco vazio):

   ```powershell
   $env:DATABASE_URL = "URL-DO-BANCO-NOVO"
   python backup.py --restaurar backups\2026-11-30_183000
   flask criar-admin
   Remove-Item Env:DATABASE_URL
   ```

   As tabelas são criadas, os números dos pedidos são mantidos e o próximo pedido continua a
   numeração. Os usuários do dono não entram no backup; por isso o `flask criar-admin`.
3. Troque a `DATABASE_URL` na Vercel (**Settings** → **Environment Variables**) e faça
   **Redeploy**.

**Alternativa com `pg_dump`** (cópia completa do banco, inclusive usuários). Use o `pg_dump`
instalado com o PostgreSQL do PC; ele precisa ser da mesma versão do Neon ou mais novo:

```powershell
& "C:\Program Files\PostgreSQL\18\bin\pg_dump.exe" -Fc -d "URL-DO-NEON" -f backup.dump
& "C:\Program Files\PostgreSQL\18\bin\pg_restore.exe" --no-owner -d "URL-DO-BANCO-NOVO" backup.dump
```

O Neon também guarda um histórico curto do banco: em **Branches** → **Restore** dá para voltar
o banco a um momento recente.

---

## Visual e animações

- `app/visuais.json`: cor, recheio e pedaços de cada sabor. `app/visual.py` escolhe a imagem pelo
  nome; um sabor novo usa a do mais parecido.
- `public/static/img/fotos`: fotos originais da marca (de frutosdegoias.com.br), com o fundo branco
  recortado. `app/fotos.json` diz quais sabores têm foto; tirar um nome da lista faz o sabor voltar
  para a embalagem ilustrada.
- `public/static/js/inicio.js` é **gerado**: edite `frontend/src/` e recompile. As imagens em
  `public/static/img` (menos a logo) e `css/sabores.css` também são geradas. Um sabor novo só ganha
  embalagem com o nome depois de entrar em `app/produtos.json` e rodar `npm run imagens`.

```powershell
cd frontend
npm install
npx playwright install chromium   # só para gerar imagens
npm run js                        # animações
npm run imagens                   # todas as imagens (ou: npm run imagens -- pequi)
```

Depois de mudar qualquer imagem de sabor, rode também `python frontend/miniaturas.py` (precisa do
`pillow`): são as fotinhos da lista do pedido.

A Vercel não precisa de nada disso: os arquivos prontos já vão no repositório.

---

## Rodando os testes

Os testes usam o banco de `TEST_DATABASE_URL` (passo 4 e 5 do PC). Ele é **apagado e recriado a
cada teste**; por segurança, os testes se recusam a rodar se o nome do banco não tiver `teste`.

Com o ambiente virtual ativo:

```powershell
python -m pytest
```

Para ver o nome de cada teste:

```powershell
python -m pytest -v
```

Eles cobrem, entre outros: criação de pedido válido; recusa de sabor indisponível, sabor
inexistente e quantidade inválida; validação dos campos; área do dono bloqueada sem login; senha
errada; troca de senha pelo terminal (mínimo de 12 caracteres, usuário inexistente, só o hash gravado); bloqueio após 5 falhas (inclusive entre instâncias diferentes da aplicação, como no
serverless); limpeza dos registros antigos do limitador; IP real atrás do proxy e
`X-Forwarded-For` forjado ignorado; CSRF ativo; HSTS só em produção; debug desligado e variáveis
obrigatórias em produção; mudança de status; impressão; filtros; cabeçalhos de segurança; cookies
seguros; tentativa de injeção de SQL; seed sem duplicar; backup e restauração.

---

## Uso no dia a dia

**Cliente:** abre o site → *Fazer pedido* → informa as quantidades (de 1 a 9999 unidades por
sabor; o teto só existe para pegar erro de digitação) e os dados → *Enviar pedido* →
anota o número. Para acompanhar, usa *Meu pedido* com o número e o telefone.

**Dono:** *Área do dono* (link no rodapé) → *Pedidos*:

- Atalho **"Novos de hoje"**, ou filtros por status, data do pedido, data de retirada e instituição.
- A lista **se atualiza sozinha a cada 30 segundos**, mantendo os filtros. Quando chega pedido
  novo, ele aparece com borda laranja, um aviso amarelo discreto mostra quantos chegaram e o
  título da aba ganha um contador, ex.: *(2) Pedidos*. Para limpar o destaque, recarregue a página.
- **Imprimir N pedido(s) da lista** imprime todos os pedidos filtrados, **um por folha A4**: itens
  agrupados por categoria com subtotal, total numa faixa escura e, em pedidos com mais de 40
  sabores, 2 colunas. Se aparecer data/endereço nas bordas do papel, desmarque
  *Cabeçalhos e rodapés* nas opções de impressão (no Chrome e no Edge já sai sem).
- Ao abrir um pedido: *Imprimir pedido*, *Marcar como "Em separação"* etc., ou *Cancelar pedido*.
  Também dá para voltar um passo, caso tenha clicado errado.
- *Sabores*: liga e desliga a disponibilidade com um toque, adiciona sabores e edita nome e
  categoria.
