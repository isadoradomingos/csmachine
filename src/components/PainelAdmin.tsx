"use client";

import { useEffect, useState, useCallback } from "react";
import { supabase, usuarioAtual } from "@/lib/supabase";
import { limparBase } from "@/lib/base";
import type { UserRole } from "@/lib/types";
import { useRouter } from "next/navigation";
import SeletorArea, { type Area } from "@/components/SeletorArea";
import AreasPermissoes from "@/components/AreasPermissoes";
import GerenciarTiposContato from "@/components/GerenciarTiposContato";
import { TituloPagina, Abas, BOTAO_SECUNDARIO } from "@/components/Pagina";
import { fetchAdmin } from "@/lib/fetchAdmin";

type User = {
  id: string;
  full_name: string;
  monthly_goal: number | null;
  roles: string[];
  ativo: boolean;
  area_id: string | null;
};

// Monta a lista de papéis a partir das caixinhas de acesso.
function papeis(carteira: boolean, admin: boolean): string[] {
  return [...(carteira ? ["csm"] : []), ...(admin ? ["admin"] : [])];
}

// Conteúdo da página Admin (aberta pelo menu lateral, só para admin).
export default function PainelAdmin() {
  const router = useRouter();
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [aba, setAba] = useState<"usuarios" | "permissoes" | "tipos">("usuarios");
  const [showInvite, setShowInvite] = useState(false);
  const formVazio = { full_name: "", email: "", area_id: "", carteira: true, admin: false, monthly_goal: 49 };
  const [inviteForm, setInviteForm] = useState(formVazio);
  const [editUser, setEditUser] = useState<User | null>(null);
  const [editForm, setEditForm] = useState({ full_name: "", email: "", monthly_goal: 49, hasMeta: true, area_id: "", carteira: true, admin: false });
  const [areas, setAreas] = useState<Area[]>([]);
  const [filtroArea, setFiltroArea] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);
  const [inviting, setInviting] = useState(false);
  const [inviteStatus, setInviteStatus] = useState<"idle" | "success" | "error">("idle");
  const [inviteError, setInviteError] = useState("");

  const load = useCallback(async () => {
    const user = await usuarioAtual();
    if (!user) { router.push("/login"); return; }

    const [{ data: roles }, { data: profiles }, { data: listaAreas }] = await Promise.all([
      supabase.from("user_roles").select("user_id, role"),
      // Todos os perfis (inclusive usuários de outras áreas, sem carteira nem admin)
      supabase.from("profiles").select("*").order("full_name"),
      supabase.from("areas").select("id, nome, grupo, ordem").eq("ativo", true).order("ordem"),
    ]);

    const isAdmin = (roles ?? []).some((r: UserRole) => r.user_id === user.id && r.role === "admin");
    if (!isAdmin) { router.push("/dashboard"); return; }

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

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setInviting(true);
    setInviteStatus("idle");
    setInviteError("");

    const res = await fetchAdmin("/api/invite", {
      full_name: inviteForm.full_name,
      email: inviteForm.email,
      area_id: inviteForm.area_id || null,
      roles: papeis(inviteForm.carteira, inviteForm.admin),
      monthly_goal: inviteForm.monthly_goal,
    });
    const data = await res.json().catch(() => ({}));

    if (!res.ok) {
      setInviteStatus("error");
      setInviteError(data.error ?? "Erro ao cadastrar usuário");
      setInviting(false);
      return;
    }

    setInviteStatus("success");
    setInviting(false);
    setInviteForm(formVazio);
    await load();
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
    const mudou = novosPapeis.length !== editUser.roles.length || novosPapeis.some(r => !editUser.roles.includes(r));
    if (mudou) {
      const res = await fetchAdmin("/api/update-roles", { user_id: id, roles: novosPapeis });
      if (!res.ok) {
        const corpo = await res.json().catch(() => ({}));
        setSavingEdit(false);
        alert(`Não consegui salvar o acesso (carteira/admin): ${corpo.error ?? res.status}`);
        return;
      }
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
      limparBase();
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

  if (loading) return <p className="text-slate-400 text-sm text-center py-10">Carregando...</p>;

  return (
    <div>
        <div className="space-y-6">
          <TituloPagina
            titulo="Painel de Gestão"
            descricao="Pessoas, permissões e importação de dados do CRM."
            acoes={<>
              <button onClick={() => router.push("/admin/base")} className={BOTAO_SECUNDARIO}>Base de clientes</button>
              <button onClick={() => router.push("/admin/importar")} className={BOTAO_SECUNDARIO}>Atualizar carteira de clientes</button>
              <button onClick={() => router.push("/health-score?aba=motor")} className={BOTAO_SECUNDARIO}>Atualizar health score</button>
              <button onClick={() => router.push("/admin/zendesk")} className={BOTAO_SECUNDARIO}>Zendesk</button>
            </>}
          />
          <Abas
            ativa={aba}
            aoMudar={setAba}
            abas={[{ id: "usuarios", rotulo: "Usuários" }, { id: "permissoes", rotulo: "Permissões por área" }, { id: "tipos", rotulo: "Tipos de contato" }]}
          />

            {/* Gestão de usuários */}
            {aba === "usuarios" && <div className="bg-cartao rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-200/60 flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-medium text-gray-900">Usuários</h3>
                <div className="flex flex-wrap items-center gap-2">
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
                  onClick={() => { setShowInvite(true); setInviteStatus("idle"); setInviteError(""); }}
                  className="text-sm bg-marca text-white px-4 py-2 rounded-lg hover:bg-marca-forte transition-colors"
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
                    className={`px-6 py-4 flex flex-wrap items-center justify-between gap-3 transition-colors ${u.ativo === false ? "bg-slate-50 opacity-60" : "hover:bg-slate-100"}`}
                  >
                    <div
                      onClick={() => { if (u.roles.includes("csm")) window.location.assign(`/dashboard?csm=${u.id}`); }}
                      className={`flex items-center gap-3 grow basis-52 min-w-0 ${u.roles.includes("csm") ? "cursor-pointer" : ""}`}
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
                        className="text-xs px-3 py-1.5 rounded-lg border border-slate-200 text-gray-500 hover:bg-slate-100 hover:text-gray-700 bg-cartao transition-colors"
                      >
                        Editar
                      </button>
                      {u.roles.includes("csm") && (
                        <button
                          onClick={() => window.location.assign(`/dashboard?csm=${u.id}`)}
                          className="text-xs font-medium text-blue-600 hover:underline"
                          title="Ver carteira"
                        >
                          Ver carteira →
                        </button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            </div>}

            {/* Permissões por área */}
            {aba === "permissoes" && <AreasPermissoes />}

            {/* Tipos de contato por área */}
            {aba === "tipos" && <GerenciarTiposContato />}
        </div>

      {/* Modal convidar */}
      {showInvite && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
          <div className="bg-cartao rounded-2xl shadow-xl w-full max-w-md p-6">
            <h3 className="font-semibold text-gray-900 mb-4">Adicionar usuário</h3>
            {inviteStatus === "success" ? (
              <div className="text-center py-4 space-y-4">
                <p className="text-green-600 font-medium">✓ Usuário criado!</p>
                <p className="text-sm text-gray-500">A pessoa já pode entrar em crmgaudium.vercel.app com Entrar com Google, usando este e-mail.</p>
                <button onClick={() => { setShowInvite(false); setInviteStatus("idle"); }} className="text-sm bg-marca text-white px-4 py-2 rounded-lg hover:bg-marca-forte">Fechar</button>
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
                  <p className="text-xs text-gray-400 mt-1">Só e-mails @gaudium.com.br. A pessoa entra com Entrar com Google.</p>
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
                {inviteStatus === "error" && (
                  <div className="text-sm text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-2 space-y-2">
                    <p>{inviteError}</p>
                  </div>
                )}
                <div className="flex gap-3 pt-2">
                  <button type="button" onClick={() => setShowInvite(false)} className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Cancelar</button>
                  <button type="submit" disabled={inviting} className="flex-1 rounded-lg bg-marca text-white px-4 py-2 text-sm font-medium hover:bg-marca-forte disabled:opacity-50">
                    {inviting ? "Criando..." : "Criar usuário"}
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
          <div className="bg-cartao rounded-2xl shadow-xl w-full max-w-md p-6">
            <h3 className="font-semibold text-gray-900 mb-4">Editar usuário</h3>
            <form onSubmit={handleSaveEdit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Nome completo</label>
                <input type="text" value={editForm.full_name} onChange={e => setEditForm({ ...editForm, full_name: e.target.value })} required className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">E-mail</label>
                <input type="email" value={editForm.email} onChange={e => setEditForm({ ...editForm, email: e.target.value })} required className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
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
                <button type="submit" disabled={savingEdit} className="flex-1 rounded-lg bg-marca text-white px-4 py-2 text-sm font-medium hover:bg-marca-forte disabled:opacity-50">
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
                <button type="button" onClick={handleDeleteUser} disabled={savingEdit} className="w-full rounded-lg bg-perigo text-white px-4 py-2 text-sm font-medium hover:bg-perigo-forte disabled:opacity-50 transition-colors">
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
