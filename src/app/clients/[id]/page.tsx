"use client";

import { useEffect, useState, useRef } from "react";
import { supabase } from "@/lib/supabase";
import type { Client } from "@/lib/types";
import { operacaoLabel } from "@/lib/labels";
import { useRouter, useParams, useSearchParams } from "next/navigation";
import { SeletorPercepcao, EtiquetaPercepcao, type Percepcao } from "@/components/Percepcao";
import MenuLateral from "@/components/MenuLateral";
import LogoInicio from "@/components/LogoInicio";
import BugsCentral from "@/components/BugsCentral";
import SeloBug, { IconeBug } from "@/components/SeloBug";
import { useResumoBugs } from "@/lib/useResumoBugs";
import { resumoDaCentral } from "@/lib/bugs";
import { usePermissao } from "@/lib/usePermissao";
import { useTiposContato } from "@/lib/tiposContato";

type CentralHS = {
  codigo: string | null;
  nome: string;
  tipo_central: string | null;  // Matriz | Filial
  banda: string;
  painel: number | null;
  sub_volume: number | null;
  sub_queda: number | null;
  sub_perdidas: number | null;
  sub_equilibrio: number | null;
  sub_competitivo: number | null;
  sub_financeiro: number | null;
  sub_funcionalidades: number | null;
  sub_uso: number | null;
  status: string | null;
};

type Contact = {
  id: string;
  date: string;
  type: string;
  note: string;
  canal: string;
  percepcao?: string | null;
  user_id?: string | null; // quem registrou (contatos antigos não têm)
};

type AuditLog = {
  id: string;
  action: string;
  entity: string;
  field: string | null;
  old_value: string | null;
  new_value: string | null;
  created_at: string;
  profiles: { full_name: string };
};

// Rótulo de exibição para tipo_central — o valor gravado no banco continua "Matriz" | "Filial".
const TIPO_CENTRAL_LABEL: Record<string, string> = {
  Matriz: "Central Principal",
  Filial: "Central Associada",
};

function escapeHtml(text: string) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function isHtmlNote(note: string) {
  return /<[a-z][\s\S]*>/i.test(note);
}

function noteIsEmpty(html: string) {
  return html.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").trim() === "";
}

function sanitizeNote(html: string): string {
  if (typeof window === "undefined") return "";
  const allowed = new Set(["B", "STRONG", "U", "I", "EM", "UL", "OL", "LI", "BR", "P", "DIV", "SPAN"]);
  const doc = new DOMParser().parseFromString(html, "text/html");
  const clean = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return escapeHtml(node.textContent ?? "");
    if (node.nodeType !== Node.ELEMENT_NODE) return "";
    const el = node as Element;
    const children = Array.from(el.childNodes).map(clean).join("");
    if (!allowed.has(el.tagName)) return children;
    const tag = el.tagName.toLowerCase();
    if (tag === "br") return "<br>";
    return `<${tag}>${children}</${tag}>`;
  };
  return Array.from(doc.body.childNodes).map(clean).join("");
}

function RichTextEditor({ initialValue, onChange, placeholder }: { initialValue: string; onChange: (html: string) => void; placeholder?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (ref.current) {
      ref.current.innerHTML = isHtmlNote(initialValue)
        ? sanitizeNote(initialValue)
        : escapeHtml(initialValue).replace(/\n/g, "<br>");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function emit() {
    if (ref.current) onChange(ref.current.innerHTML);
  }

  function exec(command: string) {
    ref.current?.focus();
    document.execCommand(command);
    emit();
  }

  function closestLi(node: Node | null): HTMLElement | null {
    let cur: Node | null = node;
    while (cur && cur !== ref.current) {
      if (cur.nodeType === Node.ELEMENT_NODE && (cur as Element).tagName === "LI") return cur as HTMLElement;
      cur = cur.parentNode;
    }
    return null;
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return;
    const li = closestLi(sel.anchorNode);

    // Tab dentro de um tópico → subtópico | Shift+Tab → volta um nível
    if (e.key === "Tab") {
      if (li) {
        e.preventDefault();
        document.execCommand(e.shiftKey ? "outdent" : "indent");
        emit();
      }
      return;
    }

    // Backspace em tópico vazio → remove a bolinha e vira linha normal
    if (e.key === "Backspace") {
      if (li && sel.isCollapsed && (li.textContent ?? "").trim() === "") {
        e.preventDefault();
        document.execCommand("outdent");
        emit();
      }
      return;
    }

    // "-" + espaço no início da linha → vira tópico automaticamente
    if (e.key === " " && !li && sel.isCollapsed) {
      const node = sel.anchorNode;
      if (
        node &&
        node.nodeType === Node.TEXT_NODE &&
        sel.anchorOffset === 1 &&
        (node.textContent ?? "").startsWith("-") &&
        !node.previousSibling
      ) {
        e.preventDefault();
        const range = document.createRange();
        range.setStart(node, 0);
        range.setEnd(node, 1);
        range.deleteContents();
        document.execCommand("insertUnorderedList");
        emit();
      }
    }
  }

  const btn = "px-2.5 py-1 text-xs rounded border border-gray-200 bg-white text-gray-600 hover:bg-gray-100 transition-colors";

  return (
    <div>
      <div className="flex gap-1.5 mb-1.5">
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec("bold"); }} className={`${btn} font-bold`} title="Negrito (Ctrl+B)">B</button>
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec("italic"); }} className={`${btn} italic`} title="Itálico (Ctrl+I)">I</button>
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec("underline"); }} className={`${btn} underline`} title="Sublinhado (Ctrl+U)">U</button>
        <span className="text-[11px] text-gray-400 self-center ml-1">dica: &quot;-&quot; + espaço cria tópicos</span>
      </div>
      <div
        ref={ref}
        contentEditable
        onInput={emit}
        onKeyDown={handleKeyDown}
        data-placeholder={placeholder}
        className="w-full min-h-24 max-h-60 overflow-y-auto rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 [&_ul]:list-disc [&_ul]:pl-5 [&_ul_ul]:list-[circle] [&_ol]:list-decimal [&_ol]:pl-5 empty:before:content-[attr(data-placeholder)] empty:before:text-gray-400 empty:before:pointer-events-none"
      />
    </div>
  );
}

function ContactNote({ note }: { note: string }) {
  const [expanded, setExpanded] = useState(false);
  const [clamped, setClamped] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el) setClamped(el.scrollHeight > el.clientHeight + 1);
  }, [note]);

  return (
    <div className="mt-2">
      {isHtmlNote(note) ? (
        <div
          ref={ref}
          dangerouslySetInnerHTML={{ __html: sanitizeNote(note) }}
          className={`text-sm text-gray-700 [&_ul]:list-disc [&_ul]:pl-5 [&_ul_ul]:list-[circle] [&_ol]:list-decimal [&_ol]:pl-5 ${expanded ? "" : "line-clamp-5"}`}
        />
      ) : (
        <div
          ref={ref}
          className={`text-sm text-gray-700 whitespace-pre-wrap ${expanded ? "" : "line-clamp-5"}`}
        >
          {note}
        </div>
      )}
      {(clamped || expanded) && (
        <button
          onClick={() => setExpanded(!expanded)}
          className="text-xs text-blue-500 hover:text-blue-700 mt-1 font-medium"
        >
          {expanded ? "ver menos" : "ver mais"}
        </button>
      )}
    </div>
  );
}

export default function ClientPage() {
  const router = useRouter();
  const { podeRegistrar, podeEditar, userId } = usePermissao();
  // Quem só registra pode mexer apenas nos contatos que ele mesmo registrou.
  const podeMexerNoContato = (c: Contact) => podeEditar || (podeRegistrar && !!userId && c.user_id === userId);
  const { id } = useParams();
  const searchParams = useSearchParams();
  const contatoAlvo = searchParams.get("contato");
  const [destacado, setDestacado] = useState<string | null>(null);
  const [client, setClient] = useState<Client | null>(null);
  const [csm, setCsm] = useState<{ full_name: string } | null>(null);
  const [csmsList, setCsmsList] = useState<{ id: string; full_name: string }[]>([]);
  const [editandoInfo, setEditandoInfo] = useState(false);
  const [salvandoInfo, setSalvandoInfo] = useState(false);
  const [infoForm, setInfoForm] = useState<{
    csm_id: string; cluster: string; plano: string; operacao: string; rede: string; cidade: string;
    representante_legal: string; telefone: string; email: string;
  }>({ csm_id: "", cluster: "", plano: "", operacao: "", rede: "", cidade: "", representante_legal: "", telefone: "", email: "" });
  const [contacts, setContacts] = useState<Contact[]>([]);
  const [audit, setAudit] = useState<AuditLog[]>([]);
  const [observacoes, setObservacoes] = useState("");
  const [savingObservacoes, setSavingObservacoes] = useState(false);
  const [editingObservacoes, setEditingObservacoes] = useState(false);
  const [savedObservacoes, setSavedObservacoes] = useState("");
  const [loading, setLoading] = useState(true);
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);
  const resumoBugs = useResumoBugs();
  const [activeTab, setActiveTab] = useState<"contatos" | "health" | "bugs" | "historico">(
    searchParams.get("aba") === "bugs" ? "bugs" : "contatos"
  );
  const [healthScore, setHealthScore] = useState<{ score: number | null; banda: string; nps: number | null; suporte: number | null; saude_filiais: number | null; operacao: string; rede: string; n_centrais: number | null } | null>(null);
  const [centraisRede, setCentraisRede] = useState<CentralHS[]>([]);
  const [centralExpandida, setCentralExpandida] = useState<string | null>(null);
  const [healthCarregando, setHealthCarregando] = useState(true);
  const [auditLimit, setAuditLimit] = useState(10);
  const { rotulo: rotuloTipo, cor: corTipoContato, opcoes: opcoesTipo } = useTiposContato();
  const tipoPadrao = opcoesTipo[0]?.chave ?? "adoption";
  const [autores, setAutores] = useState<Record<string, { nome: string; area: string | null }>>({});
  const [form, setForm] = useState<{ type: string; date: string; note: string; canal: string; percepcao: Percepcao }>({ type: "adoption", date: new Date().toISOString().split("T")[0], note: "", canal: "whatsapp", percepcao: null });
  const [showTentativaModal, setShowTentativaModal] = useState(false);
  const [tentativaForm, setTentativaForm] = useState<{ date: string; canal: string; note: string; percepcao: Percepcao }>({ date: new Date().toISOString().split("T")[0], canal: "whatsapp", note: "", percepcao: null });
  const [savingTentativa, setSavingTentativa] = useState(false);

  async function loadContacts() {
    const { data } = await supabase
      .from("client_contacts")
      .select("*")
      .eq("client_id", id)
      .order("date", { ascending: false });
    setContacts(data ?? []);

    // Quem registrou cada contato (nome + área), para a linha do tempo compartilhada
    const ids = [...new Set((data ?? []).map((c: Contact) => c.user_id).filter((x): x is string => !!x))];
    if (ids.length > 0) {
      const { data: perfis } = await supabase.from("profiles").select("id, full_name, area_id").in("id", ids);
      const areaIds = [...new Set((perfis ?? []).map((p: { area_id: string | null }) => p.area_id).filter((x): x is string => !!x))];
      const { data: areasData } = areaIds.length > 0
        ? await supabase.from("areas").select("id, nome").in("id", areaIds)
        : { data: [] as { id: string; nome: string }[] };
      const nomeArea = Object.fromEntries((areasData ?? []).map((a: { id: string; nome: string }) => [a.id, a.nome]));
      setAutores(Object.fromEntries((perfis ?? []).map((p: { id: string; full_name: string; area_id: string | null }) => [
        p.id, { nome: p.full_name?.split(" ")[0] ?? "—", area: p.area_id ? nomeArea[p.area_id] ?? null : null },
      ])));
    }
  }

  async function loadAudit() {
    const { data } = await supabase
      .from("client_audit")
      .select("*")
      .eq("client_id", id)
      .order("created_at", { ascending: false });

    if (data && data.length > 0) {
      const userIds = [...new Set(data.map((d: { user_id: string }) => d.user_id))];
      const { data: profilesData } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", userIds);
      const profileMap = Object.fromEntries((profilesData ?? []).map((p: { id: string; full_name: string }) => [p.id, p]));
      setAudit(data.map((d: { user_id: string }) => ({ ...d, profiles: profileMap[d.user_id] ?? { full_name: "—" } })) as unknown as AuditLog[]);
    } else {
      setAudit([]);
    }
  }

  async function logAudit(action: string, entity: string, field?: string, oldValue?: string, newValue?: string) {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    await supabase.from("client_audit").insert({
      client_id: id,
      user_id: user.id,
      action,
      entity,
      field: field ?? null,
      old_value: oldValue ?? null,
      new_value: newValue ?? null,
    });
  }

  async function carregarHealthScore(bandeira: string | null) {
    setHealthCarregando(true);
    setCentraisRede([]);
    setCentralExpandida(null);
    const codigo = (bandeira ?? "").trim();
    if (!codigo) { setHealthScore(null); setHealthCarregando(false); return; }

    const camposRede = "rede, operacao, score, banda, nps, suporte, saude_filiais, n_centrais, codigo_matriz";
    const camposCentral = "codigo, nome, tipo_central, banda, painel, sub_volume, sub_queda, sub_perdidas, sub_equilibrio, sub_competitivo, sub_financeiro, sub_funcionalidades, sub_uso, status, rede";

    type RedeRow = { rede: string; operacao: string; score: number | null; banda: string; nps: number | null; suporte: number | null; saude_filiais: number | null; n_centrais: number | null; codigo_matriz: string | null };

    // 1) Descobre a REDE do cliente: primeiro tenta pela matriz (codigo_matriz = código),
    //    senão pela central (codigo = código) e pega o nome da rede dela.
    let nomeRede: string | null = null;

    const { data: redePorMatriz } = await supabase
      .from("hs_scores").select(camposRede)
      .eq("tipo", "rede").eq("codigo_matriz", codigo).limit(1);

    if (redePorMatriz && redePorMatriz.length > 0) {
      const r = redePorMatriz[0] as RedeRow;
      nomeRede = r.rede;
      setHealthScore({ score: r.score, banda: r.banda, nps: r.nps, suporte: r.suporte, saude_filiais: r.saude_filiais, operacao: r.operacao, rede: r.rede, n_centrais: r.n_centrais });
    } else {
      // acha a central pelo código e descobre a rede dela
      const { data: central } = await supabase
        .from("hs_scores").select("rede").eq("tipo", "central").eq("codigo", codigo).limit(1);
      if (central && central.length > 0) {
        nomeRede = (central[0] as { rede: string }).rede;
        // busca a linha de rede correspondente (se houver) pro cabeçalho
        const { data: redeDaCentral } = await supabase
          .from("hs_scores").select(camposRede).eq("tipo", "rede").eq("rede", nomeRede).limit(1);
        if (redeDaCentral && redeDaCentral.length > 0) {
          const r = redeDaCentral[0] as RedeRow;
          setHealthScore({ score: r.score, banda: r.banda, nps: r.nps, suporte: r.suporte, saude_filiais: r.saude_filiais, operacao: r.operacao, rede: r.rede, n_centrais: r.n_centrais });
        } else {
          setHealthScore(null);
        }
      } else {
        setHealthScore(null);
      }
    }

    // 2) Busca TODAS as centrais dessa rede (matriz + filiais)
    if (nomeRede) {
      const { data: centrais } = await supabase
        .from("hs_scores").select(camposCentral)
        .eq("tipo", "central").eq("rede", nomeRede);
      if (centrais && centrais.length > 0) {
        // ordena: matriz primeiro, depois por painel desc
        const lista = (centrais as (CentralHS & { rede: string })[]).sort((a, b) => {
          const am = a.tipo_central === "Matriz" ? 0 : 1;
          const bm = b.tipo_central === "Matriz" ? 0 : 1;
          if (am !== bm) return am - bm;
          return (b.painel ?? -1) - (a.painel ?? -1);
        });
        setCentraisRede(lista);
      }
    }

    setHealthCarregando(false);
  }

  useEffect(() => {
    async function load() {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }

      const { data: client } = await supabase
        .from("clients")
        .select("*")
        .eq("id", id)
        .single();

      if (!client) { router.push("/dashboard"); return; }
      setClient(client);
      setObservacoes(client.observacoes ?? "");
      setSavedObservacoes(client.observacoes ?? "");

      // Health Score: casa o código do cliente (bandeira) com a central/rede
      void carregarHealthScore(client.bandeira);

      if (client.csm_id) {
        const { data: profile } = await supabase
          .from("profiles")
          .select("full_name")
          .eq("id", client.csm_id)
          .single();
        setCsm(profile);
      }

      // Lista de quem tem carteira (papel csm), para o dropdown de reatribuição.
      // Usuários de outras áreas sem carteira não aparecem.
      const { data: rolesCarteira } = await supabase.from("user_roles").select("user_id").eq("role", "csm");
      const idsCarteira = (rolesCarteira ?? []).map((r: { user_id: string }) => r.user_id);
      const { data: todosCsms } = await supabase
        .from("profiles")
        .select("id, full_name")
        .in("id", idsCarteira)
        .order("full_name");
      if (todosCsms) setCsmsList(todosCsms as { id: string; full_name: string }[]);

      await loadContacts();
      await loadAudit();
      setLoading(false);
    }
    load();
    // Carrega uma vez ao montar; as funções de load são estáveis neste contexto.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // Se veio de um link com ?contato=ID, abre a aba contatos, rola até o registro e o destaca
  useEffect(() => {
    if (!contatoAlvo || contacts.length === 0) return;
    if (!contacts.some(c => c.id === contatoAlvo)) return;
    const t = setTimeout(() => {
      setActiveTab("contatos");
      const el = document.getElementById(`contato-${contatoAlvo}`);
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "center" });
        setDestacado(contatoAlvo);
        setTimeout(() => setDestacado(null), 2600);
      }
    }, 300);
    return () => clearTimeout(t);
  }, [contatoAlvo, contacts]);

  async function handleSaveTentativa() {
    setSavingTentativa(true);
    await supabase.from("client_contacts").insert({
      client_id: id,
      date: tentativaForm.date,
      type: "tentativa",
      note: tentativaForm.note || "Tentativa de contato",
      canal: tentativaForm.canal,
      percepcao: tentativaForm.percepcao,
    });
    await logAudit("registrou", "Contato", "Tipo", undefined, "Tentativa de contato");
    await loadContacts();
    await loadAudit();
    setTentativaForm({ date: new Date().toISOString().split("T")[0], canal: "whatsapp", note: "", percepcao: null });
    setShowTentativaModal(false);
    setSavingTentativa(false);
  }

  async function handleSaveObservacoes() {
    setSavingObservacoes(true);
    const { data: clientData } = await supabase
      .from("clients")
      .select("observacoes")
      .eq("id", id)
      .single();
    
    await supabase.from("clients").update({ observacoes }).eq("id", id);
    await logAudit("editou", "Observações", "Observações", clientData?.observacoes ?? "(vazio)", observacoes);
    await loadAudit();
    setSavedObservacoes(observacoes);
    setEditingObservacoes(false);
    setSavingObservacoes(false);
  }

  function abrirEdicaoInfo() {
    if (!client) return;
    setInfoForm({
      csm_id: client.csm_id ?? "",
      cluster: client.cluster ?? "",
      plano: client.plano ?? "",
      operacao: client.operacao ?? "",
      rede: client.rede ?? "",
      cidade: client.cidade ?? "",
      representante_legal: client.representante_legal ?? "",
      telefone: client.telefone ?? "",
      email: client.email ?? "",
    });
    setEditandoInfo(true);
  }

  async function handleSaveInfo() {
    if (!client) return;
    setSalvandoInfo(true);

    const updateObj = {
      csm_id: infoForm.csm_id || null,
      cluster: infoForm.cluster || null,
      plano: infoForm.plano || null,
      operacao: infoForm.operacao || null,
      rede: infoForm.rede || null,
      cidade: infoForm.cidade || null,
      representante_legal: infoForm.representante_legal || null,
      telefone: infoForm.telefone || null,
      email: infoForm.email || null,
    };
    const { error } = await supabase.from("clients").update(updateObj).eq("id", id);

    if (!error) {
      // registra no histórico as mudanças relevantes
      if ((client.csm_id ?? "") !== infoForm.csm_id) {
        const nomeAntigo = csm?.full_name ?? "(sem CSM)";
        const nomeNovo = csmsList.find(c => c.id === infoForm.csm_id)?.full_name ?? "(sem CSM)";
        await logAudit("editou", "Cliente", "CSM Responsável", nomeAntigo, nomeNovo);
        setCsm(nomeNovo === "(sem CSM)" ? null : { full_name: nomeNovo });
      }
      if ((client.cluster ?? "") !== infoForm.cluster) await logAudit("editou", "Cliente", "Cluster", client.cluster ?? "(vazio)", infoForm.cluster || "(vazio)");
      // atualiza o estado local do cliente
      setClient({ ...client, ...updateObj, operacao: infoForm.operacao });
      await loadAudit();
      setEditandoInfo(false);
    }
    setSalvandoInfo(false);
  }

  async function handleSaveContact() {
    if (noteIsEmpty(form.note)) return;
    setSaving(true);

    if (editingContact) {
      const fields: { key: keyof Contact; label: string }[] = [
        { key: "type", label: "Tipo" },
        { key: "date", label: "Data" },
        { key: "note", label: "Anotação" },
        { key: "canal", label: "Canal" },
      ];

      for (const field of fields) {
        const oldVal = String(editingContact[field.key] ?? "");
        const newVal = String(form[field.key as keyof typeof form] ?? "");
        if (oldVal !== newVal) {
          await logAudit("editou", "Contato", field.label, oldVal, newVal);
        }
      }

      await supabase.from("client_contacts").update({
        type: form.type,
        date: form.date,
        note: form.note,
        canal: form.canal,
        percepcao: form.percepcao,
      }).eq("id", editingContact.id);
    } else {
      await supabase.from("client_contacts").insert({
        client_id: id,
        date: form.date,
        type: form.type,
        note: form.note,
        canal: form.canal,
        percepcao: form.percepcao,
      });

      await logAudit("registrou", "Contato", "Tipo", undefined, rotuloTipo(form.type));
      // O "último contato" do cliente é atualizado pelo banco (só com contatos do CS).
    }

    await loadContacts();
    await loadAudit();
    setForm({ type: tipoPadrao, date: new Date().toISOString().split("T")[0], note: "", canal: "whatsapp", percepcao: null });
    setEditingContact(null);
    setShowModal(false);
    setSaving(false);
  }

  async function handleDelete(contact: Contact) {
    if (!confirm("Tem certeza que deseja excluir este registro?")) return;
    await logAudit("excluiu", "Contato", "Data", contact.date, undefined);
    await supabase.from("client_contacts").delete().eq("id", contact.id);
    // O banco recalcula o "último contato" do cliente.

    await loadContacts();
    await loadAudit();
  }

  function openEdit(contact: Contact) {
    setEditingContact(contact);
    setForm({ type: contact.type, date: contact.date, note: contact.note, canal: contact.canal ?? "whatsapp", percepcao: (contact.percepcao as Percepcao) ?? null });
    setShowModal(true);
  }

  const canalLabel: Record<string, string> = {
    whatsapp: "WhatsApp",
    ligacao: "Ligação",
    email: "E-mail",
    meet: "Meet",
  };

  const clusterLabel: Record<string, string> = {
    A: "A",
    B: "B",
    C: "C",
    D: "D",
  };

  const operacaoColor: Record<string, string> = {
    Corridas: "bg-blue-100 text-blue-700",
    Entregas: "bg-orange-100 text-orange-700",
    Mototáxi: "bg-purple-100 text-purple-700",
    Táxi: "bg-emerald-100 text-emerald-700",
  };

  const planoColor: Record<string, string> = {
    Start: "bg-gray-100 text-gray-600",
    Essencial: "bg-slate-100 text-slate-700",
    Growth: "bg-blue-100 text-blue-700",
    Super: "bg-cyan-100 text-cyan-700",
    Top: "bg-amber-100 text-amber-700",
    Ouro: "bg-yellow-100 text-yellow-700",
    Master: "bg-purple-100 text-purple-700",
  };

  if (loading) return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-800 flex items-center justify-center">
      <p className="text-slate-400 text-sm">Carregando...</p>
    </div>
  );

  if (!client) return null;

  // Percepção atual = a do contato mais recente que tenha percepção preenchida
  const percepcaoAtual = contacts.find(c => c.percepcao) ?? null;

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-800">
      <header className="sticky top-0 z-40 bg-white dark:bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MenuLateral />
          <LogoInicio />
        </div>
        <button onClick={() => router.back()} className="text-sm text-gray-500 hover:text-gray-700">← Voltar</button>
      </header>

      <main className="max-w-4xl mx-auto px-6 py-8 space-y-6">

        {/* Header do cliente */}
        <div className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm p-6">
          <div className="flex items-start justify-between">
            <div>
              <div className="flex items-center gap-3 flex-wrap">
                <h2 className="text-2xl font-semibold text-gray-900">{client.marca}</h2>
                {client.operacao && (
                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${operacaoColor[client.operacao] ?? "bg-gray-100 text-gray-600"}`}>
                    {operacaoLabel(client.operacao)}
                  </span>
                )}
                {client.plano && (
                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${planoColor[client.plano] ?? "bg-gray-100 text-gray-600"}`}>
                    {client.plano.charAt(0).toUpperCase() + client.plano.slice(1)}
                  </span>
                )}
                {client.carteira && (
                  <span className={`text-xs px-2 py-1 rounded-full font-medium ${
                    client.carteira === "Carteirizado" ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"
                  }`}>
                    {client.carteira}
                  </span>
                )}
                {percepcaoAtual && (
                  <EtiquetaPercepcao value={percepcaoAtual.percepcao as Percepcao} data={percepcaoAtual.date} />
                )}
                <SeloBug bandeira={client.bandeira} tamanho="md" />
              </div>
              <p className="text-sm text-gray-400 mt-1">Código da Central {client.bandeira}</p>
            </div>
            <span className={`text-xs px-3 py-1 rounded-full font-medium ${
              client.status === "ativo" ? "bg-green-100 text-green-700" :
              client.status === "churned" ? "bg-red-100 text-red-700" :
              "bg-gray-100 text-gray-600"
            }`}>
              {client.status}
            </span>
          </div>
        </div>

        {/* Aviso de bugs em aberto (Monday) */}
        {(() => {
          const r = resumoDaCentral(resumoBugs, client.bandeira);
          if (!r || r.abertos === 0) return null;
          return (
            <div className="rounded-2xl border border-red-200 bg-red-50 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 h-9 w-9 rounded-full bg-red-100 text-red-700 flex items-center justify-center shrink-0">
                  <IconeBug className="h-5 w-5" />
                </span>
                <div>
                  <p className="font-semibold text-red-800">
                    {r.abertos === 1 ? "Esta central tem 1 bug em aberto" : `Esta central tem ${r.abertos} bugs em aberto`}
                  </p>
                  <p className="text-sm text-red-700/90 mt-0.5">
                    {[
                      r.foraPrazo ? `${r.foraPrazo} fora do prazo` : "todos dentro do prazo",
                      r.graves ? `${r.graves} grave${r.graves > 1 ? "s" : ""}` : null,
                    ].filter(Boolean).join(" · ")}
                    {" · "}vale considerar antes de falar com o cliente.
                  </p>
                </div>
              </div>
              <button
                onClick={() => { setActiveTab("bugs"); document.getElementById("abas-cliente")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}
                className="px-4 py-2 rounded-lg text-sm font-medium bg-red-600 text-white hover:bg-red-700"
              >
                Ver bugs
              </button>
            </div>
          );
        })()}

        {/* Informações */}
        <div className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-medium text-gray-900">Informações</h3>
            {!editandoInfo ? (
              podeEditar && <button onClick={abrirEdicaoInfo} className="text-xs text-blue-600 hover:text-blue-700 font-medium">Editar</button>
            ) : (
              <div className="flex items-center gap-2">
                <button onClick={() => setEditandoInfo(false)} disabled={salvandoInfo} className="text-xs text-gray-500 hover:text-gray-700">Cancelar</button>
                <button onClick={handleSaveInfo} disabled={salvandoInfo} className="text-xs bg-blue-600 text-white px-3 py-1 rounded-lg hover:bg-blue-700 disabled:opacity-50">{salvandoInfo ? "Salvando..." : "Salvar"}</button>
              </div>
            )}
          </div>

          {!editandoInfo ? (
            <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <div>
                <dt className="text-xs text-gray-400 mb-1">CSM Responsável</dt>
                <dd className="text-sm font-medium text-gray-900">{csm?.full_name ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-400 mb-1">Cluster</dt>
                <dd className="text-sm font-medium text-gray-900">{client.cluster ? clusterLabel[client.cluster] ?? client.cluster : "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-400 mb-1">Plano</dt>
                <dd className="text-sm font-medium text-gray-900">{client.plano ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-400 mb-1">Serviço</dt>
                <dd className="text-sm font-medium text-gray-900">{client.operacao ? operacaoLabel(client.operacao) : "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-400 mb-1">Marca</dt>
                <dd className="text-sm font-medium text-gray-900">{client.rede ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-400 mb-1">Cidade</dt>
                <dd className="text-sm font-medium text-gray-900">{client.cidade ?? "—"}</dd>
              </div>
              <div>
                <dt className="text-xs text-gray-400 mb-1">Health Score</dt>
                <dd className="text-sm font-medium">
                  {healthScore && healthScore.score !== null ? (
                    <span style={{ color: healthScore.banda === "Verde" ? "#16a34a" : healthScore.banda === "Amarelo" ? "#f59e0b" : healthScore.banda === "Vermelho" ? "#dc2626" : "#64748b" }}>
                      {Math.round(healthScore.score)}
                      <span className="text-gray-400 font-normal"> · {healthScore.banda === "Verde" ? "Saudável" : healthScore.banda === "Amarelo" ? "Em risco" : healthScore.banda === "Vermelho" ? "Crítico" : healthScore.banda}</span>
                    </span>
                  ) : (
                    <span className="text-gray-900">—</span>
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-xs text-gray-400 mb-1">Último contato</dt>
                <dd className="text-sm font-medium text-gray-900">
                  {client.last_contact ? new Date(client.last_contact).toLocaleDateString("pt-BR") : "—"}
                </dd>
              </div>
            </dl>
          ) : (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label className="block text-xs text-gray-400 mb-1">CSM Responsável</label>
                <select value={infoForm.csm_id} onChange={e => setInfoForm({ ...infoForm, csm_id: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="">— Sem CSM —</option>
                  {csmsList.map(c => <option key={c.id} value={c.id}>{c.full_name}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Cluster</label>
                <select value={infoForm.cluster} onChange={e => setInfoForm({ ...infoForm, cluster: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="">—</option>
                  {["A", "B", "C", "D"].map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Plano</label>
                <select value={infoForm.plano} onChange={e => setInfoForm({ ...infoForm, plano: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="">—</option>
                  {["Start", "Essencial", "Growth", "Super", "Top", "Ouro", "Master"].map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Serviço</label>
                <select value={infoForm.operacao} onChange={e => setInfoForm({ ...infoForm, operacao: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="">—</option>
                  {["Corridas", "Entregas", "Mototáxi", "Táxi"].map(o => <option key={o} value={o}>{operacaoLabel(o)}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Marca</label>
                <input value={infoForm.rede} onChange={e => setInfoForm({ ...infoForm, rede: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <div>
                <label className="block text-xs text-gray-400 mb-1">Cidade</label>
                <input value={infoForm.cidade} onChange={e => setInfoForm({ ...infoForm, cidade: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
            </div>
          )}
        </div>

        {/* Contato */}
        {(editandoInfo || client.representante_legal || client.telefone || client.email) && (
          <div className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm p-6">
            <h3 className="font-medium text-gray-900 mb-4">Contato</h3>
            {!editandoInfo ? (
              <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <dt className="text-xs text-gray-400 mb-1">Representante legal</dt>
                  <dd className="text-sm font-medium text-gray-900">{client.representante_legal ?? "—"}</dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-400 mb-1">Telefone</dt>
                  <dd className="text-sm font-medium text-gray-900">
                    {client.telefone ? (
                      <a href={`tel:${client.telefone}`} className="text-blue-600 hover:underline">{client.telefone}</a>
                    ) : "—"}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-gray-400 mb-1">E-mail</dt>
                  <dd className="text-sm font-medium text-gray-900 break-all">
                    {client.email ? (
                      <a href={`mailto:${client.email}`} className="text-blue-600 hover:underline">{client.email}</a>
                    ) : "—"}
                  </dd>
                </div>
              </dl>
            ) : (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Representante legal</label>
                  <input value={infoForm.representante_legal} onChange={e => setInfoForm({ ...infoForm, representante_legal: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">Telefone</label>
                  <input value={infoForm.telefone} onChange={e => setInfoForm({ ...infoForm, telefone: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
                <div>
                  <label className="block text-xs text-gray-400 mb-1">E-mail</label>
                  <input value={infoForm.email} onChange={e => setInfoForm({ ...infoForm, email: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
                </div>
              </div>
            )}
          </div>
        )}
        <div className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div id="abas-cliente" className="flex border-b border-slate-200/60 overflow-x-auto scroll-mt-24">
            <button onClick={() => setActiveTab("contatos")} className={`px-6 py-3 text-sm font-medium transition-colors ${activeTab === "contatos" ? "text-blue-600 border-b-2 border-blue-600" : "text-gray-500 hover:text-gray-700"}`}>
              Registro de Contatos
            </button>
            <button onClick={() => setActiveTab("health")} className={`px-6 py-3 text-sm font-medium transition-colors ${activeTab === "health" ? "text-blue-600 border-b-2 border-blue-600" : "text-gray-500 hover:text-gray-700"}`}>
              Health Score
            </button>
            <button onClick={() => setActiveTab("bugs")} className={`px-6 py-3 text-sm font-medium transition-colors ${activeTab === "bugs" ? "text-blue-600 border-b-2 border-blue-600" : "text-gray-500 hover:text-gray-700"}`}>
              <span className="inline-flex items-center gap-1.5">
                Controle de Bugs
                {(resumoDaCentral(resumoBugs, client.bandeira)?.abertos ?? 0) > 0 && (
                  <span className="text-[11px] leading-none px-1.5 py-0.5 rounded-full bg-red-600 text-white tabular-nums">
                    {resumoDaCentral(resumoBugs, client.bandeira)!.abertos}
                  </span>
                )}
              </span>
            </button>
            <button onClick={() => setActiveTab("historico")} className={`px-6 py-3 text-sm font-medium transition-colors ${activeTab === "historico" ? "text-blue-600 border-b-2 border-blue-600" : "text-gray-500 hover:text-gray-700"}`}>
              Histórico de Registros
            </button>
          </div>

          <div className="p-6">

            {/* Registro de Contatos */}
            {activeTab === "contatos" && (
              <>
                <div className="flex items-center justify-between mb-4">
                  <p className="text-sm text-gray-500">{contacts.length} registros</p>
                  {podeRegistrar && (
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setShowTentativaModal(true)}
                      className="text-xs border border-gray-200 bg-white text-gray-700 px-3 py-1.5 rounded-lg hover:bg-slate-100 transition-colors inline-flex items-center gap-1.5"
                    >
                      <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="#dc2626" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M10.68 13.31a16 16 0 0 0 3.41 2.6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7 2 2 0 0 1 1.72 2v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.42 19.42 0 0 1-3.33-2.67m-2.67-3.34a19.79 19.79 0 0 1-3.07-8.63A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91" />
                        <line x1="22" y1="2" x2="2" y2="22" />
                      </svg>
                      Registrar tentativa de contato
                    </button>
                    <button
                      onClick={() => { setEditingContact(null); setForm({ type: tipoPadrao, date: new Date().toISOString().split("T")[0], note: "", canal: "whatsapp", percepcao: null }); setShowModal(true); }}
                      className="text-xs bg-blue-600 text-white px-3 py-1.5 rounded-lg hover:bg-blue-700 transition-colors"
                    >
                      + Registrar contato
                    </button>
                  </div>
                  )}
                </div>
                {contacts.length === 0 ? (
                  <p className="text-sm text-gray-400">Nenhum contato registrado ainda.</p>
                ) : (
                  <ol className="space-y-3">
                    {contacts.map((c) => (
                      <li
                        key={c.id}
                        id={`contato-${c.id}`}
                        className={`rounded-xl border p-4 transition-colors duration-500 ${
                          destacado === c.id
                            ? "border-blue-400 bg-blue-50 ring-2 ring-blue-200"
                            : "border-slate-200/70 bg-white"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className="text-xs px-2 py-0.5 rounded-full font-medium"
                              style={{ backgroundColor: corTipoContato(c.type) + "22", color: corTipoContato(c.type) }}
                            >
                              {rotuloTipo(c.type)}
                            </span>
                            {c.user_id && autores[c.user_id] && (
                              <span className="text-xs text-gray-400">
                                por {autores[c.user_id].nome}{autores[c.user_id].area ? ` · ${autores[c.user_id].area}` : ""}
                              </span>
                            )}
                            {c.canal && (
                              <span className="text-xs text-gray-400 bg-white border border-gray-200 px-2 py-0.5 rounded-full">
                                {canalLabel[c.canal] ?? c.canal}
                              </span>
                            )}
                            {c.percepcao && <EtiquetaPercepcao value={c.percepcao as Percepcao} />}
                          </div>
                          <div className="flex items-center gap-3 shrink-0">
                            <span className="text-xs text-gray-400">{new Date(c.date).toLocaleDateString("pt-BR")}</span>
                            {podeMexerNoContato(c) && (
                              <>
                                <button onClick={() => openEdit(c)} className="text-xs text-blue-500 hover:text-blue-700">editar</button>
                                <button onClick={() => handleDelete(c)} className="text-xs text-red-400 hover:text-red-600">excluir</button>
                              </>
                            )}
                          </div>
                        </div>
                        <ContactNote note={c.note} />
                      </li>
                    ))}
                  </ol>
                )}
              </>
            )}

            {/* Health Score */}
            {activeTab === "health" && (
              <div className="space-y-6">
                {healthCarregando ? (
                  <div className="h-40 animate-pulse rounded-xl bg-slate-50 dark:bg-slate-100" />
                ) : !healthScore ? (
                  <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-8 text-center">
                    <p className="text-sm font-medium text-gray-500">Sem health score para este cliente</p>
                    <p className="text-xs text-gray-400 mt-1 max-w-md mx-auto">
                      Não encontramos uma marca correspondente a <span className="font-medium">{client.marca}</span> nos
                      dados do Health Score. Isso pode acontecer se o nome não casou com os dados importados ou se ainda
                      não há dados para esta central.
                    </p>
                  </div>
                ) : (
                  <>
                    {(() => {
                      const banda = healthScore.banda;
                      const cor = banda === "Verde" ? "#16a34a" : banda === "Amarelo" ? "#f59e0b" : banda === "Vermelho" ? "#dc2626" : "#94a3b8";
                      const fundo = banda === "Verde" ? "#f0fdf4" : banda === "Amarelo" ? "#fffbeb" : banda === "Vermelho" ? "#fef2f2" : "#f8fafc";
                      const rotuloBanda = banda === "Verde" ? "Saudável" : banda === "Amarelo" ? "Em risco" : banda === "Vermelho" ? "Crítico" : "Não avaliado";
                      return (
                        <div className="rounded-2xl border p-6" style={{ borderColor: cor + "55", background: fundo }}>
                          <div className="flex items-center justify-between flex-wrap gap-4">
                            <div>
                              <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">Health Score da marca</p>
                              <p className="text-sm text-gray-500 mt-0.5">{healthScore.rede} · {operacaoLabel(healthScore.operacao)}</p>
                              <div className="flex items-center gap-3 mt-2 flex-wrap">
                                {healthScore.n_centrais !== null && (
                                  <span className="text-xs text-gray-500">{healthScore.n_centrais} {healthScore.n_centrais === 1 ? "central" : "centrais"}</span>
                                )}
                                {healthScore.nps !== null && <span className="text-xs text-gray-500">NPS: <span className="font-medium text-gray-700">{Math.round(healthScore.nps)}</span></span>}
                                {healthScore.suporte !== null && <span className="text-xs text-gray-500">Suporte: <span className="font-medium text-gray-700">{Math.round(healthScore.suporte)}</span></span>}
                              </div>
                            </div>
                            <div className="flex items-center gap-4">
                              <div className="text-right">
                                <p className="text-4xl font-bold" style={{ color: cor }}>
                                  {healthScore.score !== null ? Math.round(healthScore.score) : "—"}
                                </p>
                                <p className="text-xs text-gray-400">de 100</p>
                              </div>
                              <span className="px-3 py-1.5 rounded-full text-sm font-semibold text-white" style={{ background: cor }}>
                                {rotuloBanda}
                              </span>
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Lista de centrais da rede (matriz + filiais), expansível */}
                    <div>
                      <p className="text-xs font-semibold uppercase tracking-wider text-gray-400 mb-3">
                        Centrais da marca {centraisRede.length > 0 ? `(${centraisRede.length})` : ""}
                      </p>
                      {centraisRede.length === 0 ? (
                        <p className="text-sm text-gray-400">Nenhuma central detalhada encontrada para esta marca.</p>
                      ) : (
                        <div className="space-y-2">
                          {centraisRede.map(central => {
                            const cb = central.banda;
                            const corC = cb === "Verde" ? "#16a34a" : cb === "Amarelo" ? "#f59e0b" : cb === "Vermelho" ? "#dc2626" : "#94a3b8";
                            const ehCliente = (central.codigo ?? "") === (client.bandeira ?? "");
                            const expandida = centralExpandida === central.codigo;
                            return (
                              <div key={central.codigo ?? central.nome} className={`rounded-xl border ${ehCliente ? "border-blue-300 ring-1 ring-blue-200" : "border-slate-200/70"} bg-white overflow-hidden`}>
                                <button
                                  onClick={() => setCentralExpandida(expandida ? null : central.codigo)}
                                  className="w-full flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50 transition-colors text-left"
                                >
                                  <div className="flex items-center gap-3 min-w-0">
                                    <span className="h-2.5 w-2.5 rounded-full shrink-0" style={{ background: corC }} />
                                    <div className="min-w-0">
                                      <p className="text-sm font-medium text-gray-800 truncate">
                                        {central.nome}
                                        {ehCliente && <span className="ml-2 text-xs text-blue-600 font-normal">(este cliente)</span>}
                                      </p>
                                      <p className="text-xs text-gray-400">{central.tipo_central ? TIPO_CENTRAL_LABEL[central.tipo_central] ?? central.tipo_central : ""}{central.status && central.status !== "ATIVA" ? ` · ${central.status}` : ""}</p>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-3 shrink-0">
                                    <span className="text-sm font-semibold" style={{ color: corC }}>
                                      {central.painel !== null ? Math.round(central.painel) : "—"}
                                    </span>
                                    <span className="text-gray-300 text-xs">{expandida ? "▲" : "▼"}</span>
                                  </div>
                                </button>
                                {expandida && (
                                  <div className="px-4 pb-4 pt-1 border-t border-slate-100">
                                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-3">
                                      {([
                                        { rotulo: "Volume", valor: central.sub_volume },
                                        { rotulo: "Queda", valor: central.sub_queda },
                                        { rotulo: "Perdidas", valor: central.sub_perdidas },
                                        { rotulo: "Equilíbrio", valor: central.sub_equilibrio },
                                        { rotulo: "Competitividade", valor: central.sub_competitivo },
                                        { rotulo: "Financeiro", valor: central.sub_financeiro },
                                        { rotulo: "Funcionalidades", valor: central.sub_funcionalidades },
                                        { rotulo: "Uso", valor: central.sub_uso },
                                      ] as const).map(sub => {
                                        const v = sub.valor;
                                        const corSub = v === null ? "#94a3b8" : v >= 75 ? "#16a34a" : v >= 40 ? "#f59e0b" : "#dc2626";
                                        const rotuloSub = v === null ? "N/A" : v >= 75 ? "Bom" : v >= 40 ? "Atenção" : "Crítico";
                                        return (
                                          <div key={sub.rotulo} className="rounded-lg border border-slate-100 p-2.5">
                                            <p className="text-xs text-gray-500 mb-1">{sub.rotulo}</p>
                                            <span className="inline-block px-2 py-0.5 rounded-full text-xs font-semibold text-white" style={{ background: corSub }}>
                                              {rotuloSub}{v !== null ? ` · ${Math.round(v)}` : ""}
                                            </span>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Histórico de Registros */}
            {/* Bugs (Monday, só leitura) */}
            {activeTab === "bugs" && <BugsCentral bandeira={client.bandeira} />}

            {activeTab === "historico" && (
              <>
                {audit.length === 0 ? (
                  <p className="text-sm text-gray-400">Nenhuma alteração registrada ainda.</p>
                ) : (
                  <>
                    <ul className="space-y-3">
                      {audit.slice(0, auditLimit).map((log) => (
                        <li key={log.id} className="rounded-xl border border-slate-200/70 bg-white p-4 text-sm">
                          <div className="flex items-center justify-between mb-1">
                            <span className="font-medium text-gray-800">
                              {log.profiles?.full_name} {log.action}
                              {log.field ? ` — ${log.field}` : ""}
                            </span>
                            <span className="text-xs text-gray-400 shrink-0 ml-2">
                              {new Date(log.created_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "short", year: "numeric" })} às {new Date(log.created_at).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}
                            </span>
                          </div>
                          {(log.old_value || log.new_value) && (
                            <div className="flex items-center gap-2 text-xs mt-1">
                              {log.old_value && <span className="bg-red-50 text-red-600 px-2 py-0.5 rounded line-through">{log.old_value}</span>}
                              {log.old_value && log.new_value && <span className="text-gray-400">→</span>}
                              {log.new_value && <span className="bg-green-50 text-green-600 px-2 py-0.5 rounded">{log.new_value}</span>}
                            </div>
                          )}
                        </li>
                      ))}
                    </ul>
                    {audit.length > auditLimit && (
                      <button
                        onClick={() => setAuditLimit(prev => prev + 10)}
                        className="mt-4 w-full text-xs text-gray-500 hover:text-gray-700 border border-gray-200 rounded-lg py-2 hover:bg-slate-100 transition-colors"
                      >
                        Ver mais ({audit.length - auditLimit} restantes)
                      </button>
                    )}
                  </>
                )}
              </>
            )}

          </div>
        </div>

        {/* Observações */}
        <div className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-medium text-gray-900">Observações</h3>
            {!editingObservacoes ? (
              podeEditar && (
                <button
                  onClick={() => setEditingObservacoes(true)}
                  className="text-xs text-blue-500 hover:text-blue-700"
                >
                  {observacoes ? "Editar" : "Adicionar"}
                </button>
              )
            ) : (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => { setEditingObservacoes(false); setObservacoes(savedObservacoes); }}
                  className="text-xs text-gray-500 hover:text-gray-700"
                >
                  Cancelar
                </button>
                <button
                  onClick={handleSaveObservacoes}
                  disabled={savingObservacoes}
                  className="text-xs bg-blue-600 text-white px-3 py-1.5 rounded-lg hover:bg-blue-700 disabled:opacity-50"
                >
                  {savingObservacoes ? "Salvando..." : "Salvar"}
                </button>
              </div>
            )}
          </div>
          {editingObservacoes ? (
            <textarea
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Adicione observações sobre este cliente..."
              className="w-full rounded-lg border border-gray-200 px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
              rows={4}
              autoFocus
            />
          ) : (
            <p className="text-sm text-gray-700 whitespace-pre-wrap">
              {observacoes || <span className="text-gray-400">Nenhuma observação registrada.</span>}
            </p>
          )}
        </div>

      </main>

      {/* Modal tentativa de contato */}
      {showTentativaModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <h3 className="font-semibold text-gray-900 mb-4">Registrar tentativa de contato</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Canal</label>
                <select value={tentativaForm.canal} onChange={(e) => setTentativaForm({ ...tentativaForm, canal: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="whatsapp">WhatsApp</option>
                  <option value="ligacao">Ligação</option>
                  <option value="email">E-mail</option>
                  <option value="meet">Meet</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Data</label>
                <input type="date" value={tentativaForm.date} onChange={(e) => setTentativaForm({ ...tentativaForm, date: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <SeletorPercepcao value={tentativaForm.percepcao} onChange={(v) => setTentativaForm({ ...tentativaForm, percepcao: v })} />
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Observação (opcional)</label>
                <textarea value={tentativaForm.note} onChange={(e) => setTentativaForm({ ...tentativaForm, note: e.target.value })} placeholder="Ex: Não atendeu, deixei recado..." rows={3} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none" />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => setShowTentativaModal(false)} className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Cancelar</button>
              <button onClick={handleSaveTentativa} disabled={savingTentativa} className="flex-1 rounded-lg bg-gray-800 text-white px-4 py-2 text-sm font-medium hover:bg-gray-900 disabled:opacity-50">
                {savingTentativa ? "Salvando..." : "Registrar tentativa de contato"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal registrar/editar contato */}
      {showModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6">
            <h3 className="font-semibold text-gray-900 mb-4">{editingContact ? "Editar contato" : "Registrar contato"}</h3>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Tipo</label>
                <select value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  {opcoesTipo.map(o => <option key={o.chave} value={o.chave}>{o.rotulo}</option>)}
                  {/* ao editar um contato de tipo que não está na lista (outra área, tipo desativado) */}
                  {form.type && !opcoesTipo.some(o => o.chave === form.type) && (
                    <option value={form.type}>{rotuloTipo(form.type)}</option>
                  )}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Canal</label>
                <select value={form.canal} onChange={(e) => setForm({ ...form, canal: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                  <option value="whatsapp">WhatsApp</option>
                  <option value="ligacao">Ligação</option>
                  <option value="email">E-mail</option>
                  <option value="meet">Meet</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Data</label>
                <input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              </div>
              <SeletorPercepcao value={form.percepcao} onChange={(v) => setForm({ ...form, percepcao: v })} />
              <div>
                <label className="block text-xs font-medium text-gray-600 mb-1">Anotação</label>
                <RichTextEditor
                  initialValue={editingContact ? editingContact.note : ""}
                  onChange={(html) => setForm(prev => ({ ...prev, note: html }))}
                  placeholder="O que foi discutido?"
                />
              </div>
            </div>
            <div className="flex gap-3 mt-6">
              <button onClick={() => { setShowModal(false); setEditingContact(null); }} className="flex-1 rounded-lg border border-gray-200 px-4 py-2 text-sm text-gray-600 hover:bg-gray-50">Cancelar</button>
              <button onClick={handleSaveContact} disabled={saving || noteIsEmpty(form.note)} className="flex-1 rounded-lg bg-blue-600 text-white px-4 py-2 text-sm font-medium hover:bg-blue-700 disabled:opacity-50">
                {saving ? "Salvando..." : editingContact ? "Salvar alterações" : "Salvar"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
