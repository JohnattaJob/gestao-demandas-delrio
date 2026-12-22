// Recebe supabase status -o env pela entrada padrão. Não carrega .env.local.
import { execFileSync } from 'node:child_process';


const origin = 'http://127.0.0.1:55321';
const project = 'gestao-demandas-delrio-homologacao';
const cases = [
  ['admin','Administrador','admin'],
  ['gestor','Gestor','gestor'],
  ['comum','Colaborador','colaborador'],
  ['delegado','Acesso individual','colaborador']
];
const password = process.env.DELRIO_SENHA_TESTE;
delete process.env.DELRIO_SENHA_TESTE;
function assert(ok, message) { if (!ok) throw Error(message); }
const docker = (args,input) => execFileSync('docker',args,{
  input,encoding:'utf8',stdio:['pipe','pipe','inherit'],timeout:20000
}).trim();
function container(service,port,external) {
  const id = docker(['inspect','--type','container','--format','{{.Id}}','supabase_'+service+'_'+project]);
  assert(/^[a-f0-9]{64}$/.test(id) && docker(['port',id,port+'/tcp']).split(/\r?\n/)
    .some(line=>['0.0.0.0:'+external,'127.0.0.1:'+external].includes(line.trim())), 'Verifique '+service+' na porta '+external);
  return id;
}
async function main() {
  assert(process.argv.length===3 && process.argv[2]==='--criar','Use --criar somente em homologação.');
  assert(password && password.length>=12 && password.length<=64,'Use uma senha de teste de 12 a 64 caracteres.');
  assert(!process.env.DOCKER_HOST && /^(unix|npipe):/.test(docker(['context','inspect','--format','{{.Endpoints.docker.Host}}'])), 'Docker local obrigatório.');
  const db = container('db',5432,55322);
  container('kong',8000,55321);
  const sql = input => docker(['exec','-i',db,'psql','-X','-qAt','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'],input);
  const env = {};
  let status='';
  for await (const chunk of process.stdin) status+=chunk;
  for (const line of status.split(/\r?\n/)) {
    const m = line.trim().match(/^(API_URL|ANON_KEY|SERVICE_ROLE_KEY)="?([^"\s]+)"?$/);
    if(m) env[m[1]]=m[2];
  }
  assert([origin,'http://localhost:55321'].includes(env.API_URL?.replace(/\/$/,'')) && env.ANON_KEY && env.SERVICE_ROLE_KEY,'Confira supabase status da homologação e as chaves locais.');
  const existing = JSON.parse(sql(`SELECT coalesce(json_object_agg(email,id),'{}'::json) FROM auth.users;`));
  assert(sql(`SELECT (SELECT count(*) FROM public.areas)=7 AND
    (SELECT count(*) FROM public.profiles)=(SELECT count(*) FROM auth.users)
    AND NOT EXISTS(SELECT FROM auth.users WHERE raw_app_meta_data->>'delrio_fixture' IS DISTINCT FROM 'local-v1')
    AND NOT EXISTS(SELECT FROM public.settings_access s JOIN auth.users u ON u.id=s.profile_id WHERE u.email <> 'delegado@example.test');`)==='t','Banco fora do estado inicial. Nenhuma alteração realizada.');
  const emails = cases.map(([key])=>key+'@example.test');
  assert(Object.keys(existing).every(email=>emails.includes(email)),'Há outras contas no banco.');
  async function api(path,key,token,body) {
    const r = await fetch(origin+path,{method:body?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(10000),
      headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},
      body:body && JSON.stringify(body)});
    assert(r.ok,path+' HTTP '+r.status);
    return r.json();
  }
  const ids=[], tokens=[];
  for (const [i,[key,name]] of cases.entries()) {
    const email=emails[i];
    const id=existing[email] ?? (await api('/auth/v1/admin/users',env.SERVICE_ROLE_KEY,env.SERVICE_ROLE_KEY,{
      email,password,email_confirm:true,user_metadata:{full_name:'Teste '+name},app_metadata:{delrio_fixture:'local-v1'}
    })).id;
    assert(/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(id) &&
      sql(`SELECT EXISTS(SELECT FROM auth.users u JOIN public.profiles p ON p.id=u.id WHERE u.id='${id}' AND u.email='${email}' AND u.raw_app_meta_data->>'delrio_fixture'='local-v1' AND p.active);`)==='t','Perfil local ausente: '+key);
    const login=await api('/auth/v1/token?grant_type=password',env.ANON_KEY,env.ANON_KEY,{email,password});
    assert(login.user?.id===id && login.access_token,'Login inválido: '+key);
    ids.push(id);
    tokens.push(login.access_token);
    console.log('Login OK',email);
  }
  if(sql('SELECT count(*) FROM public.settings_access;')==='0') sql(`BEGIN;
    UPDATE public.profiles SET role='admin' WHERE id='${ids[0]}';
    SET LOCAL ROLE authenticated;
    SET LOCAL "request.jwt.claim.sub"='${ids[0]}';
    ${cases.slice(1).map(([,name,role],i)=>`SELECT public.admin_update_profile_areas('${ids[i+1]}','Teste ${name}','${role}',ARRAY(SELECT id FROM public.areas ORDER BY name LIMIT 1),true);`).join('\n')}
    INSERT INTO public.settings_access(profile_id) VALUES ('${ids[3]}');
    COMMIT;`);
  for (const [i,[key,,role]] of cases.entries()) {
    const get = path=>api('/rest/v1/'+path,env.ANON_KEY,tokens[i]);
    const profiles=await get('profiles?select=role,active&id=eq.'+ids[i]);
    const grants=await get('settings_access?select=profile_id');
    assert(profiles.length===1 && profiles[0].active && profiles[0].role===role &&
      (i===0 || i===3 ? grants.length===1 && grants[0].profile_id===ids[3] : grants.length===0),'Revise perfil ou RLS: '+key);
    console.log('Perfil e permissões OK',key);
  }
  console.log('APROVADO - 4 logins e 1 acesso individual na homologação local.');
}
main().catch(e=>{console.error(e.message); process.exitCode=1;});
