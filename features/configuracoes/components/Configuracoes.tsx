"use client";

import { useState, type FormEvent } from "react";
import { KeyRound, Layers, RefreshCw, Search, UserPlus, Users, UserRound, X } from "lucide-react";
import { supabase } from "@/lib/supabase";
import type { Area, Profile } from "@/types";
import { offlineProfileArgs } from "@/lib/offlineProfile";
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
  const [section, setSection] = useState("team");
  const [search, setSearch] = useState("");
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [action, setAction] = useState<Action>(null);
  const [offline, setOffline] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ text: "", error: false });
  const admin = profile?.active && profile.role === "admin";
  const current = !admin && section === "team" ? "account" : section;
  const activeCount = members.filter(m => m.active).length;
  const filters = [
    { value: "", label: "Todos", count: members.length },
    { value: "ativo", label: "Ativos", count: activeCount },
    { value: "inativo", label: "Inativos", count: members.length - activeCount },
  ];
  const areaList = (m: Profile) => areas.filter(a =>
    m.area_ids?.length ? m.area_ids.includes(a.id) : m.area_id === a.id
  ).map(a => a.name).join(" · ");
  const rows = members.filter(m =>
    (!role || role === m.role) && (!status || status === (m.active ? "ativo" : "inativo")) &&
    normalize([m.full_name, m.email, areaList(m)].join(" ")).includes(normalize(search.trim()))
  );
  function open(next: Action) {
    setFeedback({text:"", error:false});
    setOffline(false);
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
      if (action === "invite" && offline) {
        if (!admin) throw new Error("Acesso restrito à administração.");
        const args = offlineProfileArgs(name, form.getAll("areas").map(String), form.get("active") === "true");
        const { data, error } = await supabase.rpc("admin_create_offline_profile", args);
        if (error?.code === "23505") throw new Error("Já existe um cadastro com esse nome e essas áreas. Confira também os inativos.");
        if (error || !data) throw new Error("Cadastro não confirmado. Atualize a lista e confira as áreas antes de tentar novamente.");
        text = "Colaborador cadastrado sem acesso ao sistema. Nenhum convite foi enviado.";
      } else if (action !== "invite" && action.id === profile.id) {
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
        setSearch(offline ? name : email);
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
    <nav className="drNav" aria-label="Seções das configurações">
      {[
        { id: "team", label: "Colaboradores", Icon: Users },
        { id: "areas", label: "Áreas", Icon: Layers },
        { id: "account", label: "Minha conta", Icon: UserRound },
      ].filter(item => admin || item.id !== "team").map(({id, label, Icon}) =>
        <button key={id} aria-pressed={current === id} onClick={() => {setSection(id);open(null);}}>
          <Icon size={16}/>{label}
        </button>
      )}
    </nav>
    {!action && message}
    {current === "account" && <section className="panel drBar">
      <div><h3>{profile?.full_name || "Minha conta"}</h3><p>{profile?.email} · {profile && roles[profile.role]}</p></div>
      <button className="secondary" disabled={!profile?.email || busy} onClick={()=>open(profile)}>
        <KeyRound size={16}/> Alterar minha senha
      </button>
    </section>}
    {admin && current === "team" && <section className="panel drTeam">
      <div className="drBar">
        <div>
          <h3>Gestão de colaboradores</h3>
          <p>Gerencie perfis, áreas de atuação e permissões de estoque.</p>
        </div>
        <div className="drButtons">
          <button className="secondary drSquare" disabled={busy} onClick={()=>void onRefresh()} aria-label="Atualizar lista" title="Atualizar lista"><RefreshCw size={16}/></button>
          <button className="primary" disabled={busy} onClick={()=>open("invite")}><UserPlus size={16}/> Novo colaborador</button>
        </div>
      </div>
      <div className="drFilters">
        <div className="drSwitch" role="group" aria-label="Situação">
          {filters.map(f => <button key={f.value} aria-pressed={status === f.value} onClick={()=>setStatus(f.value)}>
            {f.label} <span>{f.count}</span>
          </button>)}
        </div>
        <label className="drSearch">
          <Search size={16}/>
          <input type="search" aria-label="Buscar colaboradores" placeholder="Buscar por nome, e-mail ou área" value={search} onChange={e=>setSearch(e.target.value)}/>
        </label>
        <select aria-label="Perfil de acesso" value={role} onChange={e=>setRole(e.target.value)}>
          <option value="">Todos os perfis</option>
          {Object.entries(roles).map(([id,label])=><option key={id} value={id}>{label}</option>)}
        </select>
        <button className="drClear" disabled={!search && !role && !status} onClick={()=>{setSearch("");setRole("");setStatus("");}}>Limpar filtros</button>
      </div>
      <div className="drTable" role="table" aria-label="Colaboradores cadastrados">
        <div className="drHead" role="row">
          {["Colaborador","Perfil","Áreas vinculadas","Estoque","Situação","Ações"].map(label=>
            <div key={label} role="columnheader">{label}</div>)}
        </div>
        {rows.map(m=>{
          const own = m.id === profile?.id;
          const passwordLabel = own ? "Alterar minha senha" : "Redefinir senha de " + m.full_name;
          const initials = m.full_name.trim().split(/\s+/).slice(0,2).map(word=>word.charAt(0)).join("").toUpperCase();
          return <div key={m.id} className="drRow" role="row">
            <div className="drPerson" role="cell">
              <span className="userAvatar" aria-hidden="true">{initials}</span>
              <div><strong>{m.full_name}</strong>{own && <span className="drYou">Você</span>}
                {m.without_login ? <small className="drOfflineTag">Sem acesso</small> : <small>{m.email || "Sem e-mail"}</small>}
              </div>
            </div>
            <div role="cell" data-title="Perfil">{roles[m.role]}</div>
            <div role="cell" data-title="Áreas">{areaList(m) || "Sem vínculo"}</div>
            <div role="cell" data-title="Estoque">{m.role === "admin" ? "Automático" : m.stock_manager ? "Gerencia" : "Não gerencia"}</div>
            <div role="cell" data-title="Situação">
              <span className={m.active ? "drActive" : "drInactive"}>{m.active ? "Ativo" : "Inativo"}</span>
            </div>
            <div className="drButtons" role="cell">
              <button className="secondary" aria-label={(m.without_login ? "Editar cadastro de " : "Editar acesso de ") + m.full_name}
                onClick={()=>onEdit(m)}>{m.without_login ? "Editar cadastro" : "Editar acesso"}</button>
              {!m.without_login && <button className="secondary drSquare" title={passwordLabel} aria-label={passwordLabel}
                disabled={!m.active || !m.email || busy} onClick={()=>open(m)}><KeyRound size={15}/></button>}
            </div>
          </div>;
        })}
      </div>
      <p className="drResults" role="status">{rows.length
        ? `Exibindo ${rows.length} de ${members.length} ${members.length===1 ? "colaborador" : "colaboradores"}`
        : "Nenhum colaborador encontrado. Confira os filtros ou atualize a lista."}</p>
    </section>}
    {current === "areas" && <section className="panel">
      <h3>Áreas cadastradas</h3>
      <div className="areaList">{areas.map(a=><div key={a.id}><Layers size={17}/>{a.name}<span>Ativa</span></div>)}</div>
      <p className="notice">A prioridade é controlada por gestores e administradores.</p>
    </section>}
    {action && <dialog ref={d=>{if(d && !d.open) d.showModal();}} aria-labelledby="drActionTitle"
       onCancel={e=>{e.preventDefault();if(!busy) open(null);}}>
      <form onSubmit={submit}>
        <div className="drBar"><h2 id="drActionTitle">{action==="invite" ? "Novo colaborador" : "Alterar senha"}</h2>
          <button type="button" className="iconButton" disabled={busy} onClick={()=>open(null)} aria-label="Fechar"><X size={18}/></button>
        </div>
        {action==="invite" ? <>
          <label>Tipo de cadastro
            <select value={offline ? "offline" : "invite"} disabled={busy}
              onChange={e=>{setOffline(e.target.value==="offline");setFeedback({text:"",error:false});}}>
              <option value="invite">Com acesso ao sistema</option>
              <option value="offline">Sem acesso ao sistema</option>
            </select>
          </label>
          {offline ? <p>Este colaborador poderá ser responsável por demandas nas áreas selecionadas. Não terá login nem receberá convites ou notificações.</p>
            : <p>O convite permite definir a senha de primeiro acesso. O perfil inicial será Colaborador. Após o envio, use Editar acesso para atribuir áreas e permissões.</p>}
          <label>Nome completo<input name="name" required minLength={2} maxLength={100} autoComplete="off"/></label>
          {offline ? <>
            <fieldset className="drOfflineAreas" disabled={busy}>
              <legend>Áreas vinculadas</legend>
              <div>{areas.map(area => <label key={area.id}>
                <input type="checkbox" name="areas" value={area.id}/>{area.name}
              </label>)}</div>
              <small>Selecione pelo menos uma área.</small>
            </fieldset>
            <label>Situação<select name="active" defaultValue="true" disabled={busy}>
              <option value="true">Ativo</option><option value="false">Inativo</option>
            </select></label>
          </> : <label>E-mail de acesso<input name="email" type="email" required maxLength={254} autoComplete="off"/></label>}
        </> : <p>Enviar um link para <strong>{action.email}</strong>? A senha atual continua válida até que o titular escolha outra.</p>}
        {message}
        <div className="drButtons">
          <button type="button" className="secondary" disabled={busy} onClick={()=>open(null)}>Cancelar</button>
          <button type="submit" className="primary" disabled={busy}>{busy ? "Aguarde…" : action==="invite" ? (offline ? "Cadastrar colaborador" : "Enviar convite") : "Enviar link"}</button>
        </div>
      </form>
    </dialog>}
  </div>;
}
