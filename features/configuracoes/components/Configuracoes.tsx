"use client";

import { useState, type FormEvent } from "react";
import { KeyRound, Layers, RefreshCw, UserPlus, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Area, Profile } from "@/types";
import "./gestao.css";

type Props = {
  areas: Area[];
  members: Profile[];
  profile: Profile | null;
  onEdit: (member: Profile) => void;
  onRefresh: () => Promise<void>;
};

const roles = { admin: "Administrador", gestor: "Gestor", colaborador: "Colaborador" };
const normalize = (value: string) => value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
type Action = "invite" | Profile | null;

export default function Configuracoes({ areas, members, profile, onEdit, onRefresh }: Props) {
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [action, setAction] = useState<Action>(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ text: "", error: false });
  const admin = profile?.active && profile.role === "admin";
  const areaList = (m: Profile) => areas.filter(a =>
    m.area_ids?.length ? m.area_ids.includes(a.id) : m.area_id === a.id
  ).map(a => a.name).join(" · ");
  const rows = members.filter(m =>
    (!role || role === m.role) && (!status || status === (m.active ? "ativo" : "inativo")) &&
    normalize([m.full_name, m.email, areaList(m)].join(" ")).includes(normalize(search.trim()))
  );
  function open(next: Action) {
    setFeedback({text:"", error:false});
    setAction(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || !supabase || busy || !profile || !profile.active) return;
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") || "").trim().toLowerCase();
    const name = String(form.get("name") || "").trim();
    setBusy(true);
    setFeedback({text:"", error:false});
    try {
      let text: string;
      if (action !== "invite" && action.id === profile.id) {
        if (!profile.email) throw new Error("E-mail indisponível.");
        const { error } = await supabase.auth.resetPasswordForEmail(profile.email, {
          redirectTo: window.location.origin + "/",
        });
        if (error) throw new Error("Não foi possível enviar o link. Aguarde e tente novamente.");
        text = "Confira seu e-mail para definir uma nova senha.";
      } else {
        if (!admin) throw new Error("Acesso restrito à administração.");
        if (action === "invite" && members.some(m => m.email?.toLowerCase() === email))
          throw new Error("Este e-mail já está cadastrado. Localize a conta na lista.");
        const { data, error } = await supabase.functions.invoke("gestao-colaboradores", {
          body: action === "invite" ? { action, name, email } : { action:"reset", id:action.id },
        });
        if (error || !data?.message) {
          const info = error?.context instanceof Response ? await error.context.json().catch(() => null) : null;
          throw new Error(info?.message || "Serviço de contas indisponível. Atualize a lista antes de repetir.");
        }
        text = data.message;
      }
      if (action === "invite") {
        setSearch(email);
        setRole("");
        setStatus("");
        await onRefresh();
      }
      setAction(null);
      setFeedback({text, error:false});
    } catch (e) {
      setFeedback({text:e instanceof Error ? e.message : "Falha ao enviar o link.", error:true});
    } finally {
      setBusy(false);
    }
  }

  const message = feedback.text && <p role={feedback.error ? "alert" : "status"}
    className={feedback.error ? "errorBox" : "notice"}>{feedback.text}</p>;

  return <div className="drSettings">
    <div className="pageHeading">
      <div>
        <p className="eyebrow">ADMINISTRAÇÃO</p>
        <h1>Configurações</h1>
        <p className="sub">Sua conta, áreas e acessos ao portal.</p>
      </div>
    </div>
    <section className="panel drBar">
      <div><h3>Minha conta</h3><p>{profile?.email} · {profile && roles[profile.role]}</p></div>
      <button className="secondary" disabled={!profile?.email || busy} onClick={()=>open(profile)}>
        <KeyRound size={16}/> Alterar minha senha
      </button>
    </section>
    {!action && message}
    {admin && <section className="panel">
      <div className="drBar">
        <div><h3>Gestão de colaboradores</h3>
          <p>{members.filter(m=>m.active).length} ativos · {members.filter(m=>!m.active).length} inativos</p>
        </div>
        <div className="drButtons">
          <button className="secondary" disabled={busy} onClick={()=>void onRefresh()} aria-label="Atualizar lista"><RefreshCw size={16}/></button>
          <button className="primary" disabled={busy} onClick={()=>open("invite")}><UserPlus size={16}/> Novo colaborador</button>
        </div>
      </div>
      <div className="drFilters">
        <input type="search" aria-label="Buscar colaboradores" placeholder="Buscar por nome, e-mail ou área" value={search} onChange={e=>setSearch(e.target.value)}/>
        <select aria-label="Perfil de acesso" value={role} onChange={e=>setRole(e.target.value)}>
          <option value="">Todos os perfis</option>
          {Object.entries(roles).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
        <select aria-label="Situação" value={status} onChange={e=>setStatus(e.target.value)}>
          <option value="">Todas as situações</option><option value="ativo">Ativos</option><option value="inativo">Inativos</option>
        </select>
        <button className="secondary" onClick={()=>{setSearch("");setRole("");setStatus("");}}>Limpar filtros</button>
      </div>
      {rows.length === 0 && <p>Nenhum colaborador encontrado. Confira os filtros ou atualize a lista.</p>}
      {rows.map(m=><article key={m.id} className="drRow">
        <div><strong>{m.full_name}{m.id===profile?.id && " (você)"}</strong><small>{m.email || "Sem e-mail"}</small></div>
        <div>{roles[m.role]}{(m.stock_manager || m.role==="admin") && " · Estoque"}<small>{areaList(m) || "Sem área vinculada"}</small></div>
        <span className={m.active ? "drActive" : "drInactive"}>{m.active ? "Ativo" : "Inativo"}</span>
        <div className="drButtons">
          <button className="secondary" onClick={()=>onEdit(m)}>Editar acesso</button>
          {m.id!==profile?.id && <button className="secondary" disabled={!m.active || !m.email || busy}
             onClick={()=>open(m)}>Redefinir senha</button>}
        </div>
      </article>)}
    </section>}
    <section className="panel">
      <h3>Áreas cadastradas</h3>
      <div className="areaList">{areas.map(a=><div key={a.id}><Layers size={17}/>{a.name}<span>Ativa</span></div>)}</div>
      <p className="notice">A prioridade é controlada por gestores e administradores.</p>
    </section>
    {action && <dialog ref={d=>{if(d && !d.open) d.showModal();}} aria-labelledby="drActionTitle"
       onCancel={e=>{e.preventDefault();if(!busy) open(null);}}>
      <form onSubmit={submit}>
        <div className="drBar"><h2 id="drActionTitle">{action==="invite" ? "Novo colaborador" : "Alterar senha"}</h2>
          <button type="button" className="iconButton" disabled={busy} onClick={()=>open(null)} aria-label="Fechar"><X size={18}/></button>
        </div>
        {action==="invite" ? <>
          <p>O convite permite definir a senha de primeiro acesso. O perfil inicial será Colaborador. Após o envio, use Editar acesso para atribuir áreas e permissões.</p>
          <label>Nome completo<input name="name" required minLength={2} maxLength={100} autoComplete="off"/></label>
          <label>E-mail de acesso<input name="email" type="email" required maxLength={254} autoComplete="off"/></label>
        </> : <p>Enviar um link para <strong>{action.email}</strong>? A senha atual continua válida até que o titular escolha outra.</p>}
        {message}
        <div className="drButtons">
          <button type="button" className="secondary" disabled={busy} onClick={()=>open(null)}>Cancelar</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? "Enviando…" : action==="invite" ? "Enviar convite" : "Enviar link"}</button>
        </div>
      </form>
    </dialog>}
  </div>;
}
