// Só executa no PostgreSQL local da homologação. Não usa .env ou vínculo remoto.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8")
  .replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
const docker = (args, input) => execFileSync("docker", args, {
  input, encoding:"utf8", stdio:["pipe","pipe","inherit"]
}).trim();

const mode = process.argv[2] ?? "--ensaio";
if (process.argv.length > 3 || !["--ensaio","--aplicar"].includes(mode)) throw Error("Modo inválido");
if (process.env.DOCKER_HOST || !/^(npipe|unix):/.test(docker(["context","inspect","--format","{{.Endpoints.docker.Host}}"])))
  throw Error("Use o Docker local.");
const db = "supabase_db_gestao-demandas-delrio-homologacao";
const id = docker(["inspect","--type","container","--format","{{.Id}}",db]);
if (!/^[a-f0-9]{64}$/.test(id) || !/:55322\s*$/m.test(docker(["port",id,"5432/tcp"])))
  throw Error("Banco de homologação não confirmado.");
const sql = input => docker(["exec","-i",id,"psql","-X","-qAt","-v","ON_ERROR_STOP=1","-U","postgres","-d","postgres"], input);
const ready = "select to_regprocedure('public.admin_create_offline_profile(text,uuid[],boolean)') is not null;";
const installed = sql(ready) === "t";
const migration = installed ? "" : read("supabase/migration_offline_profiles.sql");
const test = read("tests/offline-profiles.sql");
const apply = mode === "--aplicar";
const result = sql(`
begin;
set local lock_timeout = '5s';
set local statement_timeout = '45s';
do $$ begin
  if inet_server_addr() is not null or not exists (select 1 from auth.users where email='admin@example.test')
    or exists (select 1 from auth.users where email is null or email not like '%@example.test')
  then raise exception 'Esperado banco de testes local.'; end if;
end $$;
${migration}
${test}
${apply ? "commit" : "rollback"};
${ready}
`);
if (result !== (apply || installed ? "t" : "f")) throw Error("Estado final inesperado.");
console.log("Testes SQL aprovados. Dados de teste revertidos.");
console.log(apply ? "Banco de homologação pronto." : "Ensaio finalizado com rollback.");
