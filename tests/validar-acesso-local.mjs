// Ensaio descartável. Não usa .env, URL remota ou credenciais do portal.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const db = "supabase_db_gestao-demandas-delrio-homologacao";
const docker = (args, input) => execFileSync("docker", args, {
  encoding: "utf8", input, stdio: ["pipe", "pipe", "inherit"],
});
const ports = docker(["port", db, "5432/tcp"]);
if (!/:55322\s*$/m.test(ports)) throw Error("Porta de homologação não confirmada.");
const psql = sql => docker(["exec", "-i", db, "psql", "-X", "-qAt", "-v",
  "ON_ERROR_STOP=1", "-U", "postgres", "-d", "postgres"], sql);
const scripts = ["schema", "migration_multi_area", "migration_collaborators_read_all",
  "migration_settings_access"].map(name => {
  const source = readFileSync(new URL("../supabase/" + name + ".sql", import.meta.url), "utf8");
  // Remove apenas as transações externas das migrações conhecidas.
  const sql = source.replace(/^\s*(begin|commit)\s*;\s*$/gim, "\n");
  if (/\b(commit|rollback|end transaction|start transaction)\s*;|^\s*\\/im.test(sql))
    throw Error("Controle de transação inesperado em " + name);
  return sql;
}).join("\n");

const admin = "00000000-0000-4000-8000-000000000001";
const member = "00000000-0000-4000-8000-000000000002";
const manager = "00000000-0000-4000-8000-000000000003";
const actor = id => `set local role authenticated;
set local "request.jwt.claim.sub" = '${id}';`;
const check = (condition, label) => `do $$ begin
  if (${condition}) is not true then raise exception 'Falhou: ${label}'; end if;
end $$;`;
const count = n => `(select count(profile_id) from public.settings_access) = ${n}`;
const denied = id => `do $$ begin
  insert into public.settings_access(profile_id) values ('${id}');
  raise exception 'Permissão concedida sem ser administrador';
exception when insufficient_privilege then null;
end $$;`;

const test = `
begin;
set local lock_timeout = '3s';
set local statement_timeout = '15s';
${check("not exists (select from pg_tables where schemaname='public') and not exists (select from auth.users)", "o banco precisa estar vazio")}
${scripts}
grant select on public.profiles to authenticated;
insert into auth.users(id,email) values
 ('${admin}','admin@example.invalid'), ('${member}','membro@example.invalid'),
 ('${manager}','gestor@example.invalid');
update public.profiles set role='admin' where id='${admin}';
update public.profiles set role='gestor' where id='${manager}';
${check("(select count(*) from public.profiles)=3","criação dos perfis")}
${actor(member)}
${check(count(0),"acesso inicial")}
${denied(member)}
${actor(manager)}
${denied(manager)}
${actor(admin)}
insert into public.settings_access(profile_id) values ('${member}'), ('${manager}');
${check(count(2),"concessão por administrador")}
${actor(member)}
${check(count(1)+" and exists(select profile_id from public.settings_access where profile_id=auth.uid())","visibilidade individual")}
delete from public.settings_access where profile_id='${manager}';
${actor(manager)}
${check(count(1),"bloqueio da revogação por terceiro")}
reset role;
update public.profiles set active=false where id='${manager}';
${actor(manager)}
${check(count(0),"usuário inativo")}
${actor(admin)}
delete from public.settings_access where profile_id='${member}';
${actor(member)}
${check(count(0),"revogação")}
rollback;
`;
psql(test);
if (psql("select (to_regclass('public.settings_access') is null and to_regclass('public.profiles') is null and not exists(select from auth.users));").trim() !== "t")
  throw Error("Confira a reversão da homologação.");
console.log("APROVADO - permissões locais validadas e transação revertida.");
