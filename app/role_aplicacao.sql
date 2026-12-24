-- Role que o SITE usa para acessar o banco (menor privilégio).
--
-- O dono do banco (neondb_owner) pode apagar tabelas, criar roles e trocar
-- senhas. O site não precisa de nada disso: se a DATABASE_URL vazar ou surgir
-- uma falha na aplicação, o estrago fica limitado ao que está liberado aqui.
--
-- Rode com o DONO do banco, depois de criar as tabelas (flask init-db). Pode
-- ser executado várias vezes; rode de novo quando schema.sql ganhar tabelas.
-- No Neon, crie esta role SÓ por SQL: as criadas pelo Console, pela API ou
-- pela CLI entram em neon_superuser, que lê e escreve em tudo.
--
-- A role nasce sem senha e, assim, não consegue entrar. Defina a senha à
-- parte e nunca a grave neste arquivo:
--     ALTER ROLE frutos_app WITH PASSWORD '...';
--
-- Comandos do terminal (init-db, criar-admin, trocar-senha, seed.py e a
-- restauração do backup.py) continuam usando a URL do dono.

BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frutos_app') THEN
        CREATE ROLE frutos_app LOGIN;
    END IF;
END $$;

-- Parte do zero: tira o que tiver sido liberado antes (inclusive por coluna).
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM frutos_app;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM frutos_app;
REVOKE ALL ON SCHEMA public FROM frutos_app;
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO frutos_app;

-- Login lê o usuário; logout só troca o token de sessão. A senha e a criação
-- de usuários ficam com o dono do banco.
GRANT SELECT, UPDATE (sessao_token) ON usuarios TO frutos_app;
-- O site nunca apaga sabores, pedidos nem itens.
GRANT SELECT, INSERT, UPDATE ON sabores TO frutos_app;
GRANT SELECT, INSERT, UPDATE (status, atualizado_em) ON pedidos TO frutos_app;
GRANT SELECT, INSERT ON itens_pedido TO frutos_app;
-- Limite de tentativas: grava, conta e limpa os registros vencidos.
GRANT SELECT, INSERT, DELETE ON tentativas_falhas TO frutos_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON bloqueios TO frutos_app;
-- auditoria: nenhum código a usa ainda, então nada é liberado.

-- Conferência: se a role tiver poder demais, desfaz tudo e avisa.
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'frutos_app'
               AND (rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN
        RAISE EXCEPTION 'frutos_app tem atributos de administrador: apague-a e crie de novo por SQL';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_auth_members m JOIN pg_roles r ON r.oid = m.member
               WHERE r.rolname = 'frutos_app') THEN
        RAISE EXCEPTION 'frutos_app participa de outra role (ex.: neon_superuser): apague-a e crie de novo por SQL';
    END IF;
    IF EXISTS (SELECT 1 FROM pg_class c JOIN pg_roles r ON r.oid = c.relowner
               WHERE r.rolname = 'frutos_app') THEN
        RAISE EXCEPTION 'frutos_app é dona de tabelas: passe-as para o dono do banco';
    END IF;
    IF has_schema_privilege('frutos_app', 'public', 'CREATE') THEN
        RAISE EXCEPTION 'frutos_app ainda pode criar tabelas no schema public';
    END IF;
END $$;

COMMIT;
