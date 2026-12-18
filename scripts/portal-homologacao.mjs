// Executa apenas a interface, sem levar .env.local nem o cache de produção.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, copyFileSync, symlinkSync, rmSync, readFileSync, writeFileSync, lstatSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const origin='http://127.0.0.1:55321';
let status='';
for await (const chunk of process.stdin) status+=chunk;
const value=name=>status.split(/\r?\n/).map(s=>s.trim()).find(s=>s.startsWith(name+'='))?.slice(name.length+1).replace(/^"|"$/g,'');
const key=value('ANON_KEY');
if (![origin,'http://localhost:55321'].includes(value('API_URL')?.replace(/\/$/,'')) ||
    !key || !/^[\w-]+\.[\w-]+\.[\w-]+$/.test(key) || JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role!=='anon')
  throw Error('Esperada API de homologação na porta 55321 com chave anon.');
status='';
const result=await fetch(origin+'/auth/v1/health',{headers:{apikey:key},redirect:'error',signal:AbortSignal.timeout(5000)});
if (!result.ok) throw Error('Auth local indisponível.');
const files=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0')
  .filter(f=>/^(app|components|features|lib|public|hooks|styles|types|img)\//.test(f) ||
    ['package.json','tsconfig.json','next.config.ts','next-env.d.ts'].includes(f));
const dir=mkdtempSync(join(tmpdir(),'delrio-local-'));
try {
  for (const f of files) {
    if (!lstatSync(join(root,f)).isFile() || /(^|\/)\.env/.test(f)) throw Error('Arquivo inesperado: '+f);
    mkdirSync(dirname(join(dir,f)),{recursive:true});
    copyFileSync(join(root,f),join(dir,f));
  }
  const client=join(dir,'lib','supabase.ts');
  const src=readFileSync(client,'utf8');
  if (!src.includes('process.env.NEXT_PUBLIC_SUPABASE_URL') || !src.includes('process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY'))
    throw Error('Confira a configuração do cliente Supabase.');
  writeFileSync(client,`if (process.env.NEXT_PUBLIC_SUPABASE_URL !== "${origin}" ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY !== ${JSON.stringify(key)}) {
    throw Error("Ambiente incorreto para homologação.");
  }\n`+src);
  symlinkSync(join(root,'node_modules'),join(dir,'node_modules'),'junction');
  const env=Object.fromEntries(Object.entries(process.env).filter(([name])=>!/SUPABASE|^NEXT_PUBLIC_|^NODE_ENV$|^__NEXT_PROCESSED_ENV|^DELRIO_/i.test(name)));
  env.NEXT_PUBLIC_SUPABASE_URL=origin;
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY=key;
  env.NEXT_TELEMETRY_DISABLED='1';
  console.log('Homologação | Supabase '+origin+' | Portal http://127.0.0.1:3000');
  const run=spawnSync(process.execPath,[join(root,'node_modules/next/dist/bin/next'),'dev','--hostname','127.0.0.1','--port','3000'],{cwd:dir,env,stdio:'inherit'});
  if(run.error) throw run.error;
  process.exitCode=run.status ?? 1;
} finally {
  rmSync(dir,{recursive:true,force:true,maxRetries:3});
}
