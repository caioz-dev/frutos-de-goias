# Deploy, backup e manutenção

Como publicar na Vercel com o banco no Neon e como guardar cópias dos dados.
Para rodar no PC, veja [instalacao.md](instalacao.md).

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

**Role do site (menor privilégio).** O `neondb_owner` pode apagar tabelas e trocar senhas, então o
site não deve usá-lo. No Neon, abra o **SQL Editor** com a role `neondb_owner`:

1. Cole e execute o conteúdo de `app/role_aplicacao.sql`. Ele cria a role `frutos_app` só com as
   permissões que o site usa. Não crie essa role pelo painel **Roles**: as criadas por lá leem e
   escrevem em tudo.
2. Gere uma senha com `python -c "import secrets; print(secrets.token_urlsafe(32))"` e execute
   `ALTER ROLE frutos_app WITH PASSWORD 'A-SENHA-GERADA';`.
3. A **URL do site** é a URL pooled do passo 1.5 com `frutos_app` no lugar de `neondb_owner` e a
   senha nova. Ela vai só para a Vercel. Os comandos do terminal (`seed.py`, `flask ...` e
   `backup.py`) continuam com a URL do `neondb_owner`.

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
     | `DATABASE_URL` | a URL do site, com a role `frutos_app` (fim do passo 2) |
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

Se uma mudança criar uma tabela, libere-a em `app/role_aplicacao.sql` e execute o arquivo de novo.

### Variáveis de ambiente

| Variável | Para quê | Produção | PC |
|---|---|---|---|
| `SECRET_KEY` | assina o cookie de sessão e os tokens CSRF | obrigatória, ≥ 32 caracteres | obrigatória |
| `DATABASE_URL` | endereço do PostgreSQL | obrigatória (URL pooled do Neon, role `frutos_app`) | obrigatória (`frutos_dev`) |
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
