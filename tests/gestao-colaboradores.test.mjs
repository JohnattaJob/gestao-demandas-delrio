import test from "node:test";
import assert from "node:assert/strict";
import { handle } from "../supabase/functions/gestao-colaboradores/handler.ts";

const site = "https://portal.example.org";
const id = "2b4e15ce-5046-455b-b452-722107a74e3c";
const email = "pessoa@example.org";
const invite = {action:"invite", name:"Nome Teste", email};
const reset = {action:"reset", id};
async function run(body, opts={}) {
  const sent = [];
  const client = {
    from(table) {
      assert.equal(table, "profiles");
      return {select:()=>({eq:(_,uid)=>({single:async()=>({data:uid==="actor" ?
        {role:opts.role ?? "admin", active:!opts.inactive} : {email, active:!opts.disabled}})})})};
    },
    auth:{
      getUser:async token=>({data:{user:token==="valid"?{id:"actor"}:null}}),
      admin:{
        inviteUserByEmail:async (...args)=>{sent.push(args);return {error:opts.error};},
        getUserById:async uid=>{assert.equal(uid,id);return {data:{user:{email:opts.other ?? email}}};}
      },
      resetPasswordForEmail:async (...args)=>{sent.push(args);return {};}
    }
  };
  const request = new Request(site,{method:"POST",headers:{origin:opts.origin ?? site,
    authorization:"Bearer "+(opts.token ?? "valid")},body:JSON.stringify(body)});
  const response = await handle(request,client,site);
  return {status:response.status,sent};
}
for (const [label,body,opts,status] of [
  ["sessão inválida",invite,{token:"invalid"},401],
  ["origem divergente",invite,{origin:"https://example.net"},403],
  ["gestor",invite,{role:"gestor"},403],
  ["colaborador",reset,{role:"colaborador"},403],
  ["admin inativo",invite,{inactive:true},403],
  ["destinatário inativo",reset,{disabled:true},400],
  ["e-mail divergente",reset,{other:"outro@example.org"},409],
  ["e-mail inválido",{...invite,email:"teste"},{},400],
  ["ação desconhecida",{action:"delete"},{},400],
]) test(label,async()=>assert.deepEqual(await run(body,opts),{status,sent:[]}));
test("convite ignora permissões enviadas pelo navegador", async()=>{
  assert.deepEqual(await run({...invite,role:"admin",stock_manager:true}),{
    status:200,sent:[[email,{data:{full_name:invite.name},redirectTo:site+"/"}]]});
});
test("redefinição usa o endereço de autenticação",async()=>{
  assert.deepEqual(await run({...reset,email:"ignorar@example.org"}),{
    status:200,sent:[[email,{redirectTo:site+"/"}]]});
});
test("duplicidade sem confirmação falsa",async()=>{
  assert.equal((await run(invite,{error:{code:"email_exists"}})).status,409);
});
