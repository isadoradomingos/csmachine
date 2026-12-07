"use client";

import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/lib/supabase";
import Image from "next/image";
import type { UserRole } from "@/lib/types";
import { useRouter } from "next/navigation";
import AdminAnalytics from "@/components/AdminAnalytics";
import DistribuicaoCarteira from "@/components/DistribuicaoCarteira";
import EvolucaoHealthScore from "@/components/EvolucaoHealthScore";
import SaudeCarteira from "@/components/SaudeCarteira";
import RankingCsm from "@/components/RankingCsm";
import BuscaClientes from "@/components/BuscaClientes";
import MenuLateral from "@/components/MenuLateral";
import AreasPermissoes from "@/components/AreasPermissoes";
import GerenciarTiposContato from "@/components/GerenciarTiposContato";
import { fetchAdmin } from "@/lib/fetchAdmin";

// Caixa que mostra a senha provisória gerada, com botão de copiar.
function SenhaProvisoria({ senha, email }: { senha: string; email?: string }) {
  const [copiado, setCopiado] = useState(false);
  return (
    <div className="text-left bg-amber-50 border border-amber-200 rounded-lg px-3 py-3 space-y-2">
      <p className="text-xs text-amber-800">
        Passe estes dados para a pessoa por um canal seguro (ex.: mensagem direta). A senha não aparece de novo depois que esta janela fechar.
      </p>
      {email && <p className="text-sm text-gray-700"><span className="text-gray-500">Login:</span> {email}</p>}
      <div className="flex items-center gap-2">
        <code className="flex-1 text-base font-mono font-semibold text-gray-900 bg-white border border-amber-200 rounded px-2 py-1 select-all">{senha}</code>
        <button
          type="button"
          onClick={async () => {
            try { await navigator.clipboard.writeText(senha); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch {}
          }}
          className="text-xs px-3 py-1.5 rounded-lg border border-amber-300 text-amber-800 hover:bg-amber-100"
        >
          {copiado ? "Copiado!" : "Copiar"}
        </button>
      </div>
      <p className="text-xs text-amber-800">Depois de entrar, ela troca a senha em Menu → Trocar senha.</p>
    </div>
  );
}

type User = {
  id: string;
  full_name: string;
  monthly_goal: number | null;
  roles: string[];
  ativo: boolean;
  area_id: string | null;
};

type Area = { id: string; nome: string; grupo: string | null; ordem: number };

// Select de área agrupado como no organograma (grupo null vai para "Outras áreas").
function SeletorArea({ areas, value, onChange, vazio = "Selecione a área" }: {
  areas: Area[]; value: string; onChange: (v: string) => void; vazio?: string;
}) {
  const grupos: { nome: string; itens: Area[] }[] = [];
  areas.forEach(a => {
    const nome = a.grupo ?? "Outras áreas";
    let g = grupos.find(x => x.nome === nome);
    if (!g) { g = { nome, itens: [] }; grupos.push(g); }
    g.itens.push(a);
  });
  return (
    <select value={value} onChange={e => onChange(e.target.value)} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
      <option value="">{vazio}</option>
      {grupos.map(g => (
        <optgroup key={g.nome} label={g.nome}>
          {g.itens.map(a => <option key={a.id} value={a.id}>{a.nome}</option>)}
        </optgroup>
      ))}
    </select>
  );
}

// Monta a lista de papéis a partir das caixinhas de acesso.
function papeis(carteira: boolean, admin: boolean): string[] {
  return [...(carteira ? ["csm"] : []), ...(admin ? ["admin"] : [])];
}

export default function AdminPage() {
  const router = useRouter();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showInvite, setShowInvite] = useState(false);
  const formVazio = { full_name: "", email: "", area_id: "", carteira: true, admin: false, monthly_goal: 49 };
  const [inviteForm, setInviteForm] = useState(formVazio);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [editForm, setEditForm] = useState({ full_name: "", email: "", monthly_goal: 49, hasMeta: true, area_id: "", carteira: true, admin: false });
  const [areas, setAreas] = useState<Area[]>([]);
  const [filtroArea, setFiltroArea] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendStatus, setResendStatus] = useState<"idle" | "success" | "error">("idle");
  const [resendError, setResendError] = useState("");
  const [inviting, setInviting] = useState(false);
  const [inviteStatus, setInviteStatus] = useState<"idle" | "success" | "error">("idle");
  const [inviteError, setInviteError] = useState("");
  const [inviteModo, setInviteModo] = useState<"email" | "senha">("email");
  const [limiteEmail, setLimiteEmail] = useState(false);
  const [senhaGerada, setSenhaGerada] = useState<{ senha: string; email: string } | null>(null);
  const [gerandoSenha, setGerandoSenha] = useState(false);
  const [senhaEdit, setSenhaEdit] = useState<string | null>(null);
  const [abaAtiva, setAbaAtiva] = useState<"clientes" | "equipe">("clientes");

  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { router.push("/login"); return; }

    const { data: roles } = await supabase.from("user_roles").select("user_id, role");

    const isAdmin = (roles ?? []).some((r: UserRole) => r.user_id === user.id && r.role === "admin");
    if (!isAdmin) { router.push("/dashboard"); return; }

    // Todos os perfis (inclusive usuários de outras áreas, sem carteira nem admin)
    const { data: profiles } = await supabase.from("profiles").select("*").order("full_name");

    const { data: listaAreas } = await supabase.from("areas").select("id, nome, grupo, ordem").eq("ativo", true).order("ordem");
    setAreas((listaAreas as Area[]) ?? []);

    const rolesMap: Record<string, string[]> = {};
    (roles ?? []).forEach((r: UserRole) => {
      if (!rolesMap[r.user_id]) rolesMap[r.user_id] = [];
      rolesMap[r.user_id].push(r.role);
    });

    setUsers((profiles ?? []).map((p: { id: string; full_name: string; monthly_goal: number | null; ativo?: boolean; area_id?: string | null }) => ({
      ...p,
      roles: rolesMap[p.id] ?? [],
      ativo: p.ativo !== false,
      area_id: p.area_id ?? null,
    })));

    setLoading(false);
  }, [router]);

  useEffect(() => {
    // load() é async; setState ocorre após await, não é síncrono.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  async function enviarCadastro(modo: "email" | "senha") {
    setInviting(true);
    setInviteStatus("idle");
    setInviteError("");
    setLimiteEmail(false);

    const res = await fetchAdmin("/api/invite", {
      full_name: inviteForm.full_name,
      email: inviteForm.email,
      area_id: inviteForm.area_id || null,
      roles: papeis(inviteForm.carteira, inviteForm.admin),
      monthly_goal: inviteForm.monthly_goal,
      modo,
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      setInviteStatus("error");
      setInviteError(data.error ?? "Erro ao cadastrar usuário");
      setLimiteEmail(Boolean(data.limite_email));
      setInviting(false);
      return;
    }

    setSenhaGerada(data.senha_provisoria ? { senha: data.senha_provisoria, email: inviteForm.email.trim() } : null);
    setInviteStatus("success");
    setInviting(false);
    setInviteForm(formVazio);
    await load();
  }

  function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    enviarCadastro(inviteModo);
  }

  async function handleGerarSenha() {
    if (!editUser) return;
    if (!confirm(`Gerar uma nova senha provisória para ${editUser.full_name}? A senha atual deixa de funcionar.`)) return;
    setGerandoSenha(true);
    setResendStatus("idle");
    setResendError("");
    const res = await fetchAdmin("/api/senha-provisoria", { user_id: editUser.id });
    const data = await res.json().catch(() => ({}));
    setGerandoSenha(false);
    if (!res.ok) {
      setResendStatus("error");
      setResendError(data.error ?? "Erro ao gerar senha provisória");
      return;
    }
    setSenhaEdit(data.senha_provisoria);
  }

  async function abrirEdicao(u: User) {
    // Busca o email atual via função segura
    const { data: emailData } = await supabase.rpc("get_user_email", { user_id_input: u.id });
    setEditForm({
      full_name: u.full_name ?? "",
      email: emailData ?? "",
      monthly_goal: u.monthly_goal ?? 49,
      hasMeta: (u.monthly_goal ?? 0) > 0,
      area_id: u.area_id ?? "",
      carteira: u.roles.includes("csm"),
      admin: u.roles.includes("admin"),
    });
    setEditUser(u);
    setResendStatus("idle");
    setResendError("");
    setSenhaEdit(null);
  }

  async function handleResendInvite() {
    if (!editUser) return;
    setResending(true);
    setResendStatus("idle");
    setResendError("");

    const res = await fetchAdmin("/api/resend-invite", { user_id: editUser.id });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      setResendStatus("error");
      setResendError(data.error ?? "Erro ao reenviar e-mail");
      setResending(false);
      return;
    }

    setResendStatus("success");
    setResending(false);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editUser) return;
    setSavingEdit(true);
    const id = editUser.id;

    await supabase.from("profiles").update({
      full_name: editForm.full_name,
      monthly_goal: editForm.carteira && editForm.hasMeta ? editForm.monthly_goal : null,
      area_id: editForm.area_id || null,
    }).eq("id", id);

    // Atualiza email se mudou
    const { data: emailAtual } = await supabase.rpc("get_user_email", { user_id_input: id });
    if (editForm.email && editForm.email !== emailAtual) {
      await fetchAdmin("/api/update-email", { user_id: id, email: editForm.email });
    }

    // Atualiza roles
    // Acrescenta primeiro os papéis novos e só depois remove os que saíram:
    // assim um admin editando o próprio usuário não perde o admin no meio do caminho.
    const novosPapeis = papeis(editForm.carteira, editForm.admin);
    const atuais = editUser.roles;
    const adicionar = novosPapeis.filter(r => !atuais.includes(r));
    const remover = atuais.filter(r => !novosPapeis.includes(r));
    if (adicionar.length > 0) {
      await supabase.from("user_roles").insert(adicionar.map(role => ({ user_id: id, role })));
    }
    if (remover.length > 0) {
      await supabase.from("user_roles").delete().eq("user_id", id).in("role", remover);
    }

    setSavingEdit(false);
    setEditUser(null);
    await load();
  }

  async function handleDeleteUser() {
    if (!editUser) return;
    const ok = confirm(
      `Excluir ${editUser.full_name} permanentemente? Essa ação não pode ser desfeita: o acesso e o perfil são apagados de vez, e os clientes dele ficarão sem CSM.`
    );
    if (!ok) return;

    setSavingEdit(true);
    const res = await fetchAdmin("/api/delete-user", { user_id: editUser.id });

    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      alert(data.error ?? "Erro ao excluir usuário");
      setSavingEdit(false);
      return;
    }

    setSavingEdit(false);
    setEditUser(null);
    await load();
  }

  async function handleToggleAtivo(desativar: boolean) {
    if (!editUser) return;
    const id = editUser.id;
    const msg = desativar
      ? `Desativar ${editUser.full_name}? O acesso será bloqueado e os clientes ficarão sem CSM.`
      : `Reativar ${editUser.full_name}? O acesso será restaurado mas a carteira estará vazia.`;
    if (!confirm(msg)) return;

    await supabase.from("profiles").update({ ativo: !desativar }).eq("id", id);
    if (desativar) {
      await supabase.from("clients").update({ csm_id: null }).eq("csm_id", id);
    }
    setEditUser(null);
    await load();
  }

  const roleLabel = (role: string) => role === "admin" ? "Admin" : "Carteira";
  const nomeArea = (id: string | null) => areas.find(a => a.id === id)?.nome ?? null;
  const usuariosFiltrados = filtroArea === ""
    ? users
    : filtroArea === "sem"
      ? users.filter(u => !u.area_id)
      : users.filter(u => u.area_id === filtroArea);
  const roleColor = (role: string) => role === "admin" ? "bg-purple-100 text-purple-700" : "bg-blue-100 text-blue-700";

  if (loading) return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
      <p className="text-slate-400 text-sm">Carregando...</p>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-800">
      <header className="sticky top-0 z-40 bg-white dark:bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MenuLateral />
          <Image src="/machine-logo.png" alt="Machine" width={32} height={32} className="h-8 w-8 object-contain" />
          <span className="text-lg font-semibold text-gray-900">Machine <span className="font-normal text-gray-400">· CRM</span></span>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-8">
        {/* Título */}
        <div className="mb-6">
          <p className="text-xs uppercase tracking-wider text-gray-500 dark:text-slate-400 font-semibold">Administração</p>
          <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mt-1">Painel de Gestão</h2>
        </div>

        {/* Abas */}
        <div className="flex gap-1 mb-6 border-b border-slate-300 dark:border-slate-700">
          {([
            { id: "clientes", label: "Clientes" },
            { id: "equipe", label: "Equipe" },
          ] as const).map(aba => (
            <button
              key={aba.id}
              onClick={() => setAbaAtiva(aba.id)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 -mb-px transition-colors ${
                abaAtiva === aba.id
                  ? "border-blue-500 text-blue-600 dark:text-white"
                  : "border-transparent text-gray-500 hover:text-gray-700 dark:text-slate-400 dark:hover:text-slate-200"
              }`}
            >
              {aba.label}
            </button>
          ))}
        </div>

        {/* ===== ABA CLIENTES ===== */}
        {abaAtiva === "clientes" && (
          <div className="space-y-6">
            {/* Ações em destaque */}
            <div className="flex items-center gap-2 flex-wrap">
              <button
                onClick={() => router.push("/admin/importar")}
                className="text-sm px-4 py-2.5 rounded-lg transition-colors font-medium"
                style={{ background: "#16a34a", color: "white" }}
                onMouseOver={e => (e.currentTarget.style.background = "#15803d")}
                onMouseOut={e => (e.currentTarget.style.background = "#16a34a")}
              >
                ↑ Atualizar carteira de clientes
              </button>
              <button
                onClick={() => router.push("/admin/health-score")}
                className="text-sm px-4 py-2.5 rounded-lg bg-blue-600 text-white font-medium hover:bg-blue-700 transition-colors"
              >
                ♥ Atualizar health score
              </button>
            </div>

            {/* Busca de cliente */}
            <BuscaClientes />

            {/* Distribuição da carteira (cluster + operação lado a lado) */}
            <DistribuicaoCarteira />

            {/* Evolução do Health Score */}
            <EvolucaoHealthScore />

            {/* Saúde atual da carteira */}
            <SaudeCarteira />
          </div>
        )}

        {/* ===== ABA EQUIPE ===== */}
        {abaAtiva === "equipe" && (
          <div className="space-y-6">
            {/* Contatos ao longo do tempo (com filtros próprios) */}
            <AdminAnalytics />

            {/* Ranking de CSMs (com filtro próprio) */}
            <RankingCsm />

            {/* Gestão de usuários */}
            <div className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200/60 flex items-center justify-between">
                <h3 className="font-medium text-gray-900">Usuários</h3>
                <div className="flex items-center gap-2">
                {areas.length > 0 && (
                  <select
                    value={filtroArea}
                    onChange={e => setFiltroArea(e.target.value)}
                    className="text-sm rounded-lg border border-gray-200 px-2 py-2 text-gray-600 focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Todas as áreas</option>
                    {areas.map(a => <option key={a.id} value={a.id}>{a.nome}</option>)}
                    <option value="sem">Sem área</option>
                  </select>
                )}
                <button
                  onClick={() => { setShowInvite(true); setInviteStatus("idle"); setInviteError(""); setLimiteEmail(false); setSenhaGerada(null); }}
                  className="text-sm bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700 transition-colors"
                >
                  + Adicionar usuário
                </button>
                </div>
              </div>
              <ul className="divide-y divide-slate-200/60">
                {usuariosFiltrados.length === 0 && (
                  <li className="px-6 py-6 text-sm text-gray-400 text-center">Nenhum usuário nesta área.</li>
                )}
                {usuariosFiltrados.map((u) => (
                  <li
                    key={u.id}
                    className={`px-6 py-4 flex items-center justify-between transition-colors ${u.ativo === false ? "bg-slate-50 dark:bg-slate-100 opacity-60" : "hover:bg-slate-100"}`}
                  >
                    <div
                      onClick={() => { if (u.roles.includes("csm")) router.push(`/dashboard?csm=${u.id}`); }}
                      className={`flex items-center gap-3 flex-1 min-w-0 ${u.roles.includes("csm") ? "cursor-pointer" : ""}`}
                    >
                      <div className={`h-9 w-9 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 ${u.ativo === false ? "bg-gray-200 text-gray-500" : "bg-blue-100 text-blue-700"}`}>
                        {u.full_name?.split(" ").map((n: string) => n[0]).slice(0, 2).join("")}
                      </div>
                      <div>
                        <p className={`font-medium ${u.ativo === false ? "text-gray-400" : "text-gray-900"}`}>{u.full_name}</p>
                        <div className="flex gap-1.5 mt-0.5 flex-wrap">
                          {nomeArea(u.area_id) && (
                            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-slate-100 text-slate-600">{nomeArea(u.area_id)}</span>
                          )}
                          {u.roles.map(r => (
                            <span key={r} className={`text-xs px-2 py-0.5 rounded-full font-medium ${roleColor(r)}`}>{roleLabel(r)}</span>
                          ))}
                          {u.ativo === false && (
                            <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-gray-200 text-gray-500">Inativo</span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={(e) => { e.stopPropagation(); abrirEdicao(u); }}
                        className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-gray-500 hover:bg-slate-100 hover:text-gray-700 bg-white transition-colors"
                      >
                        Editar
                      </button>
                      {u.roles.includes("csm") && (
                        <button
                          onClick={() => router.push(`/dashboard?csm=${u.id}`)}
                          className="text-xs text-gray-400 hover:text-gray-600"
                          title="Ver carteira"
                        >
                          Ver carteira →
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>

            {/* Permissões por área */}
            <AreasPermissoes />

            {/* Tipos de contato por área */}
            <GerenciarTiposContato />
          </div>
        )}

      </main>

      {/* Modal convidar */}
      {showInvite && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <h3 className="font-semibold text-gray-900 mb-4">Adicionar usuário</h3>
            {inviteStatus === "success" ? (
              <div className="text-center py-4 space-y-4">
                {senhaGerada ? (
                  <>
                    <p className="text-green-600 font-medium">✓ Usuário criado!</p>
                    <SenhaProvisoria senha={senhaGerada.senha} email={senhaGerada.email} />
                  </>
                ) : (
                  <>
                    <p className="text-green-600 font-medium">✓ Convite enviado!</p>
                    <p className="text-sm text-gray-500">O usuário receberá um e-mail com as instruções de acesso.</p>
                  </>
                )}
                <button onClick={() => { setShowInvite(false); setInviteStatus("idle"); setSenhaGerada(null); }} className="text-sm bg-blue-600 text-white px-4 py-2 rounded-lg hover:bg-blue-700">Fechar</button>
              </div>
            ) : (
              <form onSubmit={handleInvite} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Nome completo</label>
                  <input type="text" value={inviteForm.full_name} onChange={e => setInviteForm({ ...inviteForm, full_name: e.target.value })} required className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="Ex: Ana Julia Pereira" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">E-mail</label>
                  <input type="email" value={inviteForm.email} onChange={e => setInviteForm({ ...inviteForm, email: e.target.value })} required className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" placeholder="usuario@gaudium.com.br" />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Área</label>
                  <SeletorArea areas={areas} value={inviteForm.area_id} onChange={v => setInviteForm({ ...inviteForm, area_id: v })} />
                </div>
                <div className="space-y-2">
                  <label className="block text-xs font-medium text-gray-600">Acesso</label>
                  <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                    <input type="checkbox" checked={inviteForm.carteira} onChange={e => setInviteForm({ ...inviteForm, carteira: e.target.checked })} className="rounded" />
                    Possui carteira de clientes
                  </label>
                  <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                    <input type="checkbox" checked={inviteForm.admin} onChange={e => setInviteForm({ ...inviteForm, admin: e.target.checked })} className="rounded" />
                    Administrador <span className="text-xs text-gray-400">(gerencia usuários e importações)</span>
                  </label>
                </div>
                {inviteForm.carteira && (
                  <div>
                    <label className="flex items-center gap-2 text-xs font-medium text-gray-600 mb-2 cursor-pointer">
                      <input type="checkbox" checked={inviteForm.monthly_goal > 0} onChange={e => setInviteForm({ ...inviteForm, monthly_goal: e.target.checked ? 49 : 0 })} className="rounded" />
                      Possui meta mensal de contatos
                    </label>
                    {inviteForm.monthly_goal > 0 && (
                      <input type="number" value={inviteForm.monthly_goal} onChange={e => setInviteForm({ ...inviteForm, monthly_goal: parseInt(e.target.value) })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                    )}
                  </div>
                )}
                <div>
                  <label className="block text-xs font-medium text-gray-600 mb-1">Como enviar o acesso</label>
                  <div className="space-y-1.5">
                    <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
                      <input type="radio" name="modo" checked={inviteModo === "email"} onChange={() => setInviteModo("email")} className="mt-0.5" />
                      <span>Convite por e-mail <span className="text-xs text-gray-400">(a pessoa cria a própria senha)</span></span>
                    </label>
                    <label className="flex items-start gap-2 text-sm text-gray-700 cursor-pointer">
                      <input type="radio" name="modo" checked={inviteModo === "senha"} onChange={() => setInviteModo("senha")} className="mt-0.5" />
                      <span>Senha provisória, sem e-mail <span className="text-xs text-gray-400">(você repassa a senha)</span></span>
                    </label>
                  </div>
                </div>
                {inviteStatus === "error" && (
                  <div className="text-sm text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-2 space-y-2">
                    <p>{inviteError}</p>
                    {limiteEmail && (
                      <button
                        type="button"
                        disabled={inviting}
                        onClick={() => { setInviteModo("senha"); enviarCadastro("senha"); }}
                        className="w-full rounded-lg bg-amber-500 text-white px-3 py-1.5 text-sm font-medium hover:bg-amber-600 disabled:opacity-50"
                      >
                        Criar com senha provisória
                      </button>
                    )}
                  </div>
                )}
                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setShowInvite(false)} className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Cancelar</button>
                  <button type="submit" disabled={inviting} className="flex-1 rounded-lg bg-blue-600 text-white px-4 py-2 text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
                    {inviting ? "Enviando..." : inviteModo === "senha" ? "Criar usuário" : "Enviar convite"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal editar usuário */}
      {editUser && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <h3 className="font-semibold text-gray-900 mb-4">Editar usuário</h3>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Nome completo</label>
                <input type="text" value={editForm.full_name} onChange={e => setEditForm({ ...editForm, full_name: e.target.value })} required className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">E-mail</label>
                <input type="email" value={editForm.email} onChange={e => setEditForm({ ...editForm, email: e.target.value })} required className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                <div className="flex items-center justify-between gap-3 mt-2">
                  <p className="text-xs text-gray-400">
                    {resendStatus === "success" ? "E-mail reenviado!" : "Reenvia o convite ou o link de redefinição de senha."}
                  </p>
                  <button
                    type="button"
                    onClick={handleResendInvite}
                    disabled={resending}
                    className="text-xs text-blue-600 hover:text-blue-700 font-medium disabled:opacity-50 shrink-0"
                  >
                    {resending ? "Enviando..." : "Reenviar e-mail"}
                  </button>
                </div>
                <div className="flex items-center justify-between gap-3 mt-1">
                  <p className="text-xs text-gray-400">Sem e-mail: cria uma senha nova para você repassar.</p>
                  <button
                    type="button"
                    onClick={handleGerarSenha}
                    disabled={gerandoSenha}
                    className="text-xs text-amber-600 hover:text-amber-700 font-medium disabled:opacity-50 shrink-0"
                  >
                    {gerandoSenha ? "Gerando..." : "Gerar senha provisória"}
                  </button>
                </div>
                {resendStatus === "error" && (
                  <p className="text-xs text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-2">{resendError}</p>
                )}
                {senhaEdit && (
                  <div className="mt-2"><SenhaProvisoria senha={senhaEdit} email={editForm.email} /></div>
                )}
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Área</label>
                <SeletorArea areas={areas} value={editForm.area_id} onChange={v => setEditForm({ ...editForm, area_id: v })} />
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-medium text-gray-600">Acesso</label>
                <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                  <input type="checkbox" checked={editForm.carteira} onChange={e => setEditForm({ ...editForm, carteira: e.target.checked })} className="rounded" />
                  Possui carteira de clientes
                </label>
                <label className="flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
                  <input type="checkbox" checked={editForm.admin} onChange={e => setEditForm({ ...editForm, admin: e.target.checked })} className="rounded" />
                  Administrador
                </label>
              </div>
              {editForm.carteira && (
                <div>
                  <label className="flex items-center gap-2 text-xs font-medium text-gray-600 mb-2 cursor-pointer">
                    <input type="checkbox" checked={editForm.hasMeta} onChange={e => setEditForm({ ...editForm, hasMeta: e.target.checked })} className="rounded" />
                    Possui meta mensal de contatos
                  </label>
                  {editForm.hasMeta && (
                    <input type="number" value={editForm.monthly_goal} onChange={e => setEditForm({ ...editForm, monthly_goal: parseInt(e.target.value) })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                  )}
                </div>
              )}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setEditUser(null)} className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Cancelar</button>
                <button type="submit" disabled={savingEdit} className="flex-1 rounded-lg bg-blue-600 text-white px-4 py-2 text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
                  {savingEdit ? "Salvando..." : "Salvar"}
                </button>
              </div>
              <div className="pt-2 border-t border-gray-100 space-y-2">
                {editUser.ativo !== false ? (
                  <button type="button" onClick={() => handleToggleAtivo(true)} className="w-full rounded-lg border border-red-200 text-red-500 px-4 py-2 text-sm hover:bg-red-50 transition-colors">
                    Desativar usuário
                  </button>
                ) : (
                  <button type="button" onClick={() => handleToggleAtivo(false)} className="w-full rounded-lg border border-green-200 text-green-600 px-4 py-2 text-sm hover:bg-green-50 transition-colors">
                    Reativar usuário
                  </button>
                )}
                <button type="button" onClick={handleDeleteUser} disabled={savingEdit} className="w-full rounded-lg bg-red-600 text-white px-4 py-2 text-sm font-medium hover:bg-red-700 disabled:opacity-50 transition-colors">
                  Excluir usuário permanentemente
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
