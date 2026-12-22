// Exclusivo para a instalação Docker local vazia. Não usa o arquivo de dados.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';

const db = 'supabase_db_gestao-demandas-delrio-homologacao';
const mode = process.argv[2] ?? '--ensaio';
if (!['--ensaio','--aplicar','--conferir'].includes(mode) || process.argv.length > 3)
  throw Error('Opções: --conferir, --ensaio (padrão), --aplicar');
const read = path => readFileSync(new URL('../'+path, import.meta.url), 'utf8')
  .replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
const hash = text => createHash('sha256').update(text).digest('hex');
const hashes = {
  "backup/producao-2026-11-24_150940/schema-com-permissoes.sql": "e0ab6ab7ba23e96a0bee66b52500e494ddffd34fe40586c564919430e7e945a6",
  "supabase/migration_request_multi_area.sql": "33652b36dc7aa19f6d37f6c13700b8c6bc19ccb113cd91b32afe81b14b09e6b3",
  "supabase/migration_settings_access.sql": "a2dab130536243a6c7c168d6b7d42d0392c1fa68ce081be6b967905078f6dfd7",
  "supabase/migration_notifications.sql": "ad0b017dc64dfe06cda169863dc907c97b8e94c232a876d0efc9cc27ca1133c2",
  "supabase/migration_security_hardening_post_go_live.sql": "b4fbe984cd2d07ea67ebd817b94a13a43799177d1e7fda828a6d21a99aee458d"
};
const checked = path => {
  const text = read(path);
  if (hash(text) !== hashes[path]) throw Error('Arquivo diferente da revisão validada: '+path);
  return text;
};
const backup = checked('backup/producao-2026-11-24_150940/schema-com-permissoes.sql');
const schema = backup.split('\n').filter(line =>
  !/^(?:\\(?:un)?restrict |ALTER DEFAULT PRIVILEGES |GRANT USAGE ON SCHEMA public |CREATE SCHEMA public;|COMMENT ON SCHEMA public |SET (?:statement_timeout|lock_timeout|idle_in_transaction_session_timeout|transaction_timeout|row_security) )/i.test(line)
).join('\n');
const migrate = name => checked('supabase/migration_'+name+'.sql')
  .replace(/^(?:begin|commit);[ \t]*$/gim, '');
const boundary = /^\s*(?:\\|(?:begin|commit|rollback|end transaction|start transaction)\s*;|copy\s|alter default privileges|create schema)/im;
const grants = schema.indexOf('REVOKE ALL ON FUNCTION');
if (grants < 0) throw Error('Dump sem privilégios reconhecidos.');
const base = schema.slice(0, grants) + `
-- Neutraliza privilégios herdados do ambiente apenas nos objetos importados.
${[...schema.matchAll(/^CREATE TABLE (public\.\w+) /gm)].map(m =>
  'REVOKE ALL ON TABLE '+m[1]+' FROM PUBLIC, anon, authenticated;').join('\n')}
${[...schema.matchAll(/^REVOKE ALL ON FUNCTION (public\.\w+\(.*?\)) FROM PUBLIC;/gm)].map(m =>
  'REVOKE ALL ON FUNCTION '+m[1]+' FROM PUBLIC, anon, authenticated;').join('\n')}
REVOKE ALL ON SEQUENCE public.requests_protocol_seq, public.material_orders_protocol_seq FROM PUBLIC, anon, authenticated;
` + schema.slice(grants);
const setup = [
  base,
  "SET LOCAL check_function_bodies = on; SET LOCAL search_path = public, extensions, pg_catalog;",
  "CREATE TRIGGER on_auth_user_created AFTER INSERT ON auth.users FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();",
  migrate('request_multi_area'), migrate('notifications'),
  migrate('security_hardening_post_go_live'), migrate('settings_access')
].join('\n');
if (boundary.test(setup) || (base.match(/^CREATE TABLE /gm)||[]).length!==15 ||
    (base.match(/^REVOKE ALL ON FUNCTION public\..* FROM PUBLIC, anon, authenticated;/gm)||[]).length!==27)
  throw Error('Limites da transação ou estrutura inesperada.');

const empty = `NOT EXISTS (SELECT FROM pg_tables WHERE schemaname='public')
 AND NOT EXISTS (SELECT FROM auth.users)
 AND to_regprocedure('public.handle_new_user()') IS NULL
 AND NOT EXISTS (SELECT FROM pg_trigger WHERE tgrelid='auth.users'::regclass AND NOT tgisinternal)`;
const check = (expr,label) => `DO $$ BEGIN IF (${expr}) IS NOT TRUE THEN
 RAISE EXCEPTION 'Falhou: ${label}'; END IF; END $$;`;
const verify = `
INSERT INTO public.areas(name) VALUES ('Criação'),('Trade Marketing'),('Eventos e Ações'),
 ('Materiais e Estoque'),('E-commerce'),('Planejamento e Marketing'),('Social Media');
${check("(SELECT count(*) FROM pg_class WHERE relnamespace='public'::regnamespace AND relkind='r' AND relrowsecurity)=17","17 tabelas com RLS")}
${check("EXISTS (SELECT FROM information_schema.columns WHERE table_schema='public' AND table_name='notifications' AND column_name='request_id')","notifications.request_id")}
${check("NOT has_table_privilege('authenticated','public.profiles','UPDATE') AND NOT has_table_privilege('anon','public.settings_access','INSERT')","permissões mínimas")}
SAVEPOINT ficticios;
INSERT INTO auth.users(id,email) VALUES
 ('00000000-0000-4000-8000-000000000001','admin@example.invalid'),
 ('00000000-0000-4000-8000-000000000002','membro@example.invalid');
UPDATE public.profiles SET role='admin' WHERE id='00000000-0000-4000-8000-000000000001';
${check("(SELECT count(*) FROM public.profiles)=2","criação dos perfis")}
SET LOCAL ROLE authenticated;
SET LOCAL "request.jwt.claim.sub"='00000000-0000-4000-8000-000000000001';
SELECT public.admin_update_profile_areas('00000000-0000-4000-8000-000000000002','Teste local',
 'colaborador',ARRAY(SELECT id FROM public.areas ORDER BY name LIMIT 1),true);
SELECT public.admin_set_stock_permission('00000000-0000-4000-8000-000000000002',true);
INSERT INTO public.settings_access(profile_id) VALUES ('00000000-0000-4000-8000-000000000002');
SET LOCAL "request.jwt.claim.sub"='00000000-0000-4000-8000-000000000002';
${check("EXISTS(SELECT profile_id FROM public.settings_access WHERE profile_id=auth.uid()) AND EXISTS(SELECT FROM public.profiles WHERE id=auth.uid() AND stock_manager AND area_id IS NOT NULL)","concessão e vínculo")}
DO $$ BEGIN
 INSERT INTO public.settings_access(profile_id) VALUES ('00000000-0000-4000-8000-000000000001');
 RAISE EXCEPTION 'Colaborador conseguiu conceder acesso';
EXCEPTION WHEN insufficient_privilege THEN NULL; END $$;
SET LOCAL "request.jwt.claim.sub"='00000000-0000-4000-8000-000000000001';
DELETE FROM public.settings_access WHERE profile_id='00000000-0000-4000-8000-000000000002';
${check("NOT EXISTS(SELECT profile_id FROM public.settings_access)","revogação")}
ROLLBACK TO SAVEPOINT ficticios;
${check("NOT EXISTS(SELECT FROM auth.users) AND NOT EXISTS(SELECT FROM public.profiles) AND NOT EXISTS(SELECT FROM public.settings_access)","remoção das contas temporárias")}
NOTIFY pgrst, 'reload schema';
`;

function docker(args,input) {
  return execFileSync('docker',args,{input,encoding:'utf8',stdio:['pipe','pipe','inherit']}).trim();
}
function run(apply) {
  const ctx = docker(['context','inspect','--format','{{.Endpoints.docker.Host}}']);
  if (process.env.DOCKER_HOST || !/^(npipe|unix):/.test(ctx)) throw Error('Use Docker Desktop local sem DOCKER_HOST.');
  const id = docker(['inspect','--type','container','--format','{{.Id}}',db]);
  if (!/^[a-f0-9]{64}$/.test(id) || !/:55322\s*$/m.test(docker(['port',id,'5432/tcp'])))
    throw Error('Container de homologação não confirmado.');
  const sql = `BEGIN;
SET LOCAL lock_timeout='4s';
SET LOCAL statement_timeout='30s';
${check(empty,'esperada homologação vazia e sem gatilhos personalizados no Auth')}
${setup}
${verify}
${apply ? 'COMMIT;' : 'ROLLBACK;'}
SELECT ${apply ? "(SELECT count(*) FROM public.areas)=7 AND (SELECT count(*) FROM public.profiles)=0 AND to_regclass('public.settings_access') IS NOT NULL" : empty};`;
  const output = docker(['exec','-i',id,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],sql);
  if (output.split(/\r?\n/).at(-1)!=='t') throw Error('Verifique o estado final da homologação.');
  console.log(apply ? 'APLICADO LOCALMENTE - 17 tabelas com RLS, 7 áreas e nenhuma conta persistida.' :
    'ENSAIO APROVADO - estrutura, perfis, áreas, estoque e acesso conferidos. Banco vazio após ROLLBACK.');
}
console.log('Arquivos conferidos. Sem importação de dados de produção.');
if (mode !== '--conferir') run(false);
if (mode === '--aplicar') run(true);
