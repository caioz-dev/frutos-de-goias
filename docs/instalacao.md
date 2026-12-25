# Instalação e desenvolvimento

Como rodar o projeto no seu PC, mexer no visual e rodar os testes.
Para publicar na internet, veja [deploy.md](deploy.md).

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
