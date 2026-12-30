"use client";

// Ferramentas do CS → Resumos de reuniões.
// A tarefa agendada do Claude de cada analista escreve os resumos na planilha "Resumos CS (CRM)";
// esta página importa a planilha e mostra a fila, o histórico, a equipe e as regras.
// O analista revisa, copia o registro do Pipe e a mensagem do cliente e envia as sugestões ao Produto.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { fetchAdmin } from "@/lib/fetchAdmin";
import CentraisParecidas from "@/components/CentraisParecidas";
import Pagina, { Abas, BOTAO, BOTAO_SECUNDARIO, TituloPagina } from "@/components/Pagina";

type Resumo = {
  id: string; id_evento: string; data_reuniao: string | null; titulo: string | null; cliente: string | null;
  contato: string | null; codigo_central: string | null; operacao: string | null; fonte: string | null;
  pipe: string | null; whatsapp: string | null; link_evento: string | null; no_pipe: boolean; enviado_cliente_em: string | null;
  codigo_pelo_nome?: boolean; // o resumo veio sem código e o banco achou a central pelo nome
};
type Sugestao = {
  id: string; resumo_id: string; tipo: string | null; pedido: string | null; motivo: string | null; operacao: string | null;
  codigo_central: string | null; quem_pede: string; status: string; enviada_em: string | null; na_fila_em?: string | null; erro?: string | null;
};
type DaEquipe = { id: string; user_id: string; data_reuniao: string | null; titulo: string | null; cliente: string | null; codigo_central: string | null; pipe: string | null };
type Preferencias = { compartilhar: boolean; discord: string; link_tarefa: string };
type Regra = { chave: string; valor: string; descricao: string };
type Aba = "pendentes" | "historico" | "equipe" | "regras" | "config";

// Sugestão que ainda depende do analista: sem OK, recusada pelo formulário ou gravação interrompida.
const precisaOk = (s: Sugestao) => s.status === "pendente" || s.status === "falhou" ||
  (s.status === "enviando" && (!s.na_fila_em || Date.now() - new Date(s.na_fila_em).getTime() > 120_000));

const TIPOS = ["Sugestão de melhoria", "Nova funcionalidade"];
const QUEM = ["Cliente", "Lead", "Parceiros ou fornecedores", "Interno (Gaudium)"];
const CAMPO = "w-full rounded-lg border border-slate-300 bg-cartao px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-200";

const fmtData = (iso: string | null) => iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const mesDe = (iso: string | null) => (iso ? iso.slice(0, 7) : "");
const rotuloMes = (m: string) => { const [a, n] = m.split("-"); return `${["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][+n - 1]}/${a}`; };

// Junta as edições por registro e grava tudo junto depois de uma pausa na digitação.
// Mudar outro campo (ou outro resumo) antes da gravação não descarta a edição anterior.
function useGravacaoAdiada<C extends object>(gravar: (id: string, campos: C) => void, ms = 700) {
  const fila = useRef(new Map<string, C>());
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  const descarregar = useCallback(() => {
    if (t.current) { clearTimeout(t.current); t.current = null; }
    const itens = [...fila.current];
    fila.current.clear();
    for (const [id, campos] of itens) gravar(id, campos);
  }, [gravar]);
  const agendar = useCallback((id: string, campos: C) => {
    fila.current.set(id, { ...(fila.current.get(id) ?? ({} as C)), ...campos });
    if (t.current) clearTimeout(t.current);
    t.current = setTimeout(descarregar, ms);
  }, [descarregar, ms]);
  // Fechar ou trocar de página não perde o que ainda estava na fila.
  useEffect(() => {
    window.addEventListener("pagehide", descarregar);
    return () => { window.removeEventListener("pagehide", descarregar); descarregar(); };
  }, [descarregar]);
  return { agendar, descarregar };
}

function Copiar({ texto, rotulo = "Copiar" }: { texto: string; rotulo?: string }) {
  const [ok, setOk] = useState("");
  return (
    <button type="button" className={BOTAO_SECUNDARIO} onClick={() => navigator.clipboard.writeText(texto).then(() => setOk("Copiado"), () => setOk("Use Ctrl+C")).finally(() => setTimeout(() => setOk(""), 1500))}>
      {ok || rotulo}
    </button>
  );
}

// Só grava ao sair do campo: um código pela metade poderia levar o resumo ao perfil de outro cliente.
function CampoCodigo({ valor, aoMudar }: { valor: string; aoMudar: (v: string) => void }) {
  const [v, setV] = useState(valor);
  return (
    <input inputMode="numeric" className={`${CAMPO} mt-1 w-36`} value={v} onChange={e => setV(e.target.value.replace(/\D/g, ""))}
      onBlur={() => { if (v !== valor) aoMudar(v); }} onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); }} />
  );
}

function Contador({ n, max }: { n: number; max?: number }) {
  return <span className={`text-xs tabular-nums ${max && n > max ? "text-red-600 font-medium" : "text-gray-400"}`}>{n}{max ? ` / ${max}` : ""} caracteres</span>;
}

export default function Resumos() {
  const router = useRouter();
  const [eu, setEu] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>("pendentes");
  const [resumos, setResumos] = useState<Resumo[]>([]);
  const [sugestoes, setSugestoes] = useState<Sugestao[]>([]);
  const [equipe, setEquipe] = useState<DaEquipe[]>([]);
  const [nomes, setNomes] = useState<Record<string, string>>({});
  const [pref, setPref] = useState<Preferencias>({ compartilhar: false, discord: "", link_tarefa: "" });
  const [regras, setRegras] = useState<Regra[]>([]);
  const [noPerfil, setNoPerfil] = useState<Record<string, string>>({}); // id do resumo → endereço do contato no perfil do cliente
  const [planilhaUrl, setPlanilhaUrl] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [precisaConectar, setPrecisaConectar] = useState(false);
  const [semAcesso, setSemAcesso] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [busca, setBusca] = useState("");
  const [mes, setMes] = useState("");

  // O banco leva cada resumo ao perfil do cliente (db/resumos_no_perfil.sql); aqui só lemos para onde foi.
  const carregarPerfis = useCallback(async () => {
    const { data } = await supabase.from("client_contacts").select("id, client_id, resumo_id")
      .not("resumo_id", "is", null).order("date", { ascending: false }).limit(1000);
    setNoPerfil(Object.fromEntries((data ?? []).map(c => [c.resumo_id, `/clients/${c.client_id}?contato=${c.id}`])));
  }, []);

  const carregarBanco = useCallback(async (userId: string) => {
    const [r, s, e, p, n] = await Promise.all([
      supabase.from("resumos_reunioes").select("*").order("data_reuniao", { ascending: false }).limit(1000),
      supabase.from("resumos_sugestoes").select("*").limit(2000),
      supabase.from("resumos_equipe").select("*").neq("user_id", userId).order("data_reuniao", { ascending: false }).limit(500),
      supabase.from("resumos_preferencias").select("compartilhar, discord, link_tarefa").eq("user_id", userId).maybeSingle(),
      supabase.from("profiles").select("id, full_name"),
      carregarPerfis(),
    ]);
    setResumos((r.data ?? []) as Resumo[]);
    setSugestoes((s.data ?? []) as Sugestao[]);
    setEquipe((e.data ?? []) as DaEquipe[]);
    if (p.data) setPref({ compartilhar: !!p.data.compartilhar, discord: p.data.discord ?? "", link_tarefa: p.data.link_tarefa ?? "" });
    setNomes(Object.fromEntries((n.data ?? []).map(x => [x.id, x.full_name ?? "Colega"])));
  }, [carregarPerfis]);

  const atualizar = useCallback(async (userId: string, silencioso = false) => {
    setAtualizando(true);
    const res = await fetchAdmin("/api/resumos/sincronizar", {}).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (res?.status === 409) { setPrecisaConectar(true); setSemAcesso(false); }
    else if (res?.status === 403 && j.semAcesso) { setSemAcesso(true); setPrecisaConectar(false); }
    else if (res?.ok) {
      setPrecisaConectar(false); setSemAcesso(false); setRegras(j.regras ?? []); setPlanilhaUrl(j.planilhaUrl ?? "");
      if (!silencioso) setAviso({ ok: true, texto: j.resumos ? `${j.resumos} resumo(s) novo(s).` : "Nenhum resumo novo." });
    } else if (!silencioso) setAviso({ ok: false, texto: j.error ?? "Não foi possível atualizar agora." });
    await carregarBanco(userId);
    setAtualizando(false);
  }, [carregarBanco]);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      setEu(user.id);
      const retorno = new URLSearchParams(window.location.search).get("agenda");
      if (retorno) {
        const textos: Record<string, { ok: boolean; texto: string }> = {
          ok: { ok: true, texto: "Google reconectado." },
          negado: { ok: false, texto: "O Google não foi autorizado. Na tela do Google, marque todas as permissões." },
          conta: { ok: false, texto: "Use a mesma conta Google do seu e-mail do CRM." },
          erro: { ok: false, texto: "Não foi possível reconectar o Google. Tente de novo." },
        };
        setAviso(textos[retorno] ?? null);
        window.history.replaceState(null, "", "/resumos");
      }
      await carregarBanco(user.id);
      setCarregando(false);
      atualizar(user.id, true);
    })();
  }, [router, carregarBanco, atualizar]);

  // As 3 tarefas agendadas são iguais; para gerar na hora basta pedir ao Claude que rode uma delas.
  function gerarAgora() {
    const pedido = "Execute agora a minha tarefa agendada \"Resumos CS - meia hora (:02)\".";
    navigator.clipboard.writeText(pedido).catch(() => {});
    window.open("https://claude.ai/new", "_blank", "noopener");
    setAviso({ ok: true, texto: "Pedido copiado. No Claude, cole (Ctrl+V) e envie. Em 1 ou 2 minutos, clique em Atualizar aqui." });
  }

  async function conectarGoogle() {
    const res = await fetchAdmin("/api/agenda/conectar", { voltar: "/resumos" }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (j.url) window.location.href = j.url;
    else setAviso({ ok: false, texto: j.error ?? "Não foi possível abrir o Google agora." });
  }

  const sugestoesDe = useCallback((id: string) => sugestoes.filter(s => s.resumo_id === id), [sugestoes]);
  const pendente = useCallback((r: Resumo) =>
    !r.no_pipe || !r.enviado_cliente_em || sugestoesDe(r.id).some(precisaOk), [sugestoesDe]);

  const listaPendentes = resumos.filter(pendente);
  const meses = useMemo(() => [...new Set(resumos.map(r => mesDe(r.data_reuniao)).filter(Boolean))].sort().reverse(), [resumos]);
  const q = busca.trim().toLowerCase();
  const listaHistorico = resumos.filter(r => (!mes || mesDe(r.data_reuniao) === mes)
    && (!q || `${r.cliente} ${r.titulo} ${r.codigo_central} ${r.pipe}`.toLowerCase().includes(q)));
  const listaEquipe = equipe.filter(r => !q || `${r.cliente} ${r.titulo} ${r.codigo_central} ${r.pipe} ${nomes[r.user_id]}`.toLowerCase().includes(q));
  const resumoAberto = resumos.find(r => r.id === aberto) ?? null;

  // ---- gravações (só os campos que o analista pode mudar) ----
  const gravarResumo = useCallback(async (id: string, campos: Partial<Resumo>) => {
    const { error } = await supabase.from("resumos_reunioes").update(campos).eq("id", id);
    if (error) setAviso({ ok: false, texto: "Não foi possível salvar a alteração. Recarregue a página e confira." });
  }, []);
  const gravarSugestao = useCallback(async (id: string, campos: Partial<Sugestao>) => {
    const { error } = await supabase.from("resumos_sugestoes").update(campos).eq("id", id);
    if (error) setAviso({ ok: false, texto: "Não foi possível salvar a sugestão. Recarregue a página e confira." });
  }, []);
  const filaResumo = useGravacaoAdiada(gravarResumo);
  const filaSugestao = useGravacaoAdiada(gravarSugestao);
  function mudarResumo(id: string, campos: Partial<Resumo>, adiar = true) {
    setResumos(rs => rs.map(r => (r.id === id ? { ...r, ...campos } : r)));
    filaResumo.agendar(id, campos);
    if (!adiar) filaResumo.descarregar();
  }
  async function mudarCodigo(id: string, codigo_central: string) {
    setResumos(rs => rs.map(r => (r.id === id ? { ...r, codigo_central, codigo_pelo_nome: false } : r)));
    filaResumo.descarregar();
    await gravarResumo(id, { codigo_central });
    await carregarPerfis();
  }
  function mudarSugestao(id: string, campos: Partial<Sugestao>) {
    setSugestoes(ss => ss.map(s => (s.id === id ? { ...s, ...campos } : s)));
    filaSugestao.agendar(id, campos);
  }
  async function salvarPref(nova: Preferencias) {
    setPref(nova);
    if (!eu) return;
    const { error } = await supabase.from("resumos_preferencias").upsert({ user_id: eu, ...nova });
    setAviso(error ? { ok: false, texto: "Não foi possível salvar as preferências." } : { ok: true, texto: "Preferências salvas." });
  }

  const [expandidas, setExpandidas] = useState<Set<string>>(new Set());
  const alternar = (id: string) => setExpandidas(e => { const n = new Set(e); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const [ignorando, setIgnorando] = useState<string | null>(null);
  async function ignorarSugestao(s: Sugestao, ignorar: boolean) {
    setIgnorando(s.id);
    filaSugestao.descarregar();
    const res = await fetchAdmin("/api/resumos/ignorar", { id: s.id, ignorar }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok) {
      setSugestoes(ss => ss.map(x => (x.id === s.id ? { ...x, status: j.status, erro: null } : x)));
      if (ignorar) setExpandidas(e => { const n = new Set(e); n.delete(s.id); return n; });
      setAviso({ ok: true, texto: ignorar ? "Sugestão ignorada. Ela não vai para o Produto." : "A sugestão voltou para os pendentes." });
    } else setAviso({ ok: false, texto: j.error ?? "Não foi possível salvar agora." });
    setIgnorando(null);
  }

  const [enviando, setEnviando] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<string | null>(null);
  async function enviarProduto(s: Sugestao) {
    if (confirmar !== s.id) { setConfirmar(s.id); setTimeout(() => setConfirmar(c => (c === s.id ? null : c)), 5000); return; }
    setConfirmar(null); setEnviando(s.id);
    filaSugestao.descarregar(); // grava a última edição antes de enviar
    await new Promise(r => setTimeout(r, 800));
    const res = await fetchAdmin("/api/resumos/produto", { id: s.id }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok) {
      setSugestoes(ss => ss.map(x => (x.id === s.id ? { ...x, status: "fila", na_fila_em: j.na_fila_em ?? new Date().toISOString(), erro: null } : x)));
      setAviso({ ok: true, texto: "Na fila do Produto. O envio ao formulário acontece na próxima rodada (até 30 minutos em horário comercial)." });
    } else {
      if (res?.status === 409 && j.conectar) setPrecisaConectar(true);
      setAviso({ ok: false, texto: j.error ?? "Não foi possível colocar na fila. A sugestão continua pendente." });
    }
    setEnviando(null);
  }

  // ---------------- telas ----------------
  function linha(r: Resumo) {
    const ss = sugestoesDe(r.id);
    return (
      <li key={r.id}>
        <button type="button" onClick={() => setAberto(r.id)} className="w-full grid grid-cols-[88px_minmax(0,1fr)] gap-3 py-3 text-left group">
          <span className="text-xs text-gray-500 tabular-nums pt-0.5">{fmtData(r.data_reuniao)}</span>
          <span className="min-w-0">
            <span className="block font-medium text-gray-900 group-hover:text-blue-600 truncate">{r.cliente || r.titulo}{r.codigo_central ? ` · ${r.codigo_central}` : ""}</span>
            <span className="block text-xs text-gray-500 truncate">{r.titulo}</span>
            <span className="flex flex-wrap gap-1.5 mt-1.5">
              {(!r.codigo_central || r.codigo_pelo_nome) && <Etiqueta ok={false} sim="" nao={r.codigo_central ? "Confira a central" : "Falta a central"} />}
              <Etiqueta ok={r.no_pipe} sim="No Pipe" nao="Falta o Pipe" />
              <Etiqueta ok={!!r.enviado_cliente_em} sim="Enviado ao cliente" nao="Falta enviar ao cliente" />
              {ss.some(s => s.status !== "descartada") && (() => {
                const ativas = ss.filter(s => s.status !== "descartada");
                return <Etiqueta ok={!ativas.some(precisaOk)} sim={ativas.every(s => s.status === "enviada") ? `${ativas.length} sugestão(ões) enviada(s)` : "Sugestões na fila do Produto"} nao={`${ativas.filter(precisaOk).length} sugestão(ões) para o Produto`} />;
              })()}
            </span>
          </span>
        </button>
      </li>
    );
  }

  function detalhe(r: Resumo) {
    const ss = sugestoesDe(r.id);
    return (
      <div className="space-y-5">
        <TituloPagina
          titulo={r.cliente || r.titulo || "Reunião"}
          voltar={{ rotulo: "Voltar", onClick: () => setAberto(null) }}
          descricao={<>{fmtData(r.data_reuniao)} · {r.titulo}{r.fonte === "resumo-gemini" && " · feito só com o resumo do Gemini (sem transcrição)"}{r.link_evento && <> · <a href={r.link_evento} target="_blank" rel="noopener noreferrer" className="text-blue-600 hover:underline">abrir na agenda</a></>}</>}
        />
        <div className="flex flex-wrap gap-3">
          <label className="text-sm text-gray-600">Cliente <input className={`${CAMPO} mt-1 w-64`} value={r.cliente ?? ""} onChange={e => mudarResumo(r.id, { cliente: e.target.value })} /></label>
          <label className="text-sm text-gray-600">Código da central <CampoCodigo key={`${r.id}-${r.codigo_central}`} valor={r.codigo_central ?? ""} aoMudar={v => mudarCodigo(r.id, v)} /></label>
        </div>
        {r.codigo_pelo_nome && (
          <div className="flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
            <span className="flex-1 min-w-[240px]">Central identificada pelo nome, porque o resumo veio sem código. Confira se é a {r.codigo_central} mesmo; se não for, corrija o código acima.</span>
            <button type="button" className={BOTAO_SECUNDARIO} onClick={() => mudarCodigo(r.id, r.codigo_central ?? "")}>Está certo</button>
          </div>
        )}
        {noPerfil[r.id]
          ? <p className="text-sm text-gray-600">O registro do Pipe está no perfil do cliente. <Link href={noPerfil[r.id]} className="text-blue-600 hover:underline">Ver no perfil</Link></p>
          : (
            <div className="space-y-3">
              <p className="text-sm text-amber-700">{r.codigo_central ? "Este resumo não está no perfil do cliente. Confira se o código da central está certo ou escolha a central abaixo." : "Escolha a central para levar este resumo ao perfil do cliente."}</p>
              <CentraisParecidas key={r.id} nome={r.cliente ?? ""} aoEscolher={codigo => mudarCodigo(r.id, codigo)} />
            </div>
          )}

        <section className="bg-cartao rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-3">
          <h2 className="font-medium text-gray-900">Registro do Pipe</h2>
          <textarea rows={11} className={CAMPO} value={r.pipe ?? ""} onChange={e => mudarResumo(r.id, { pipe: e.target.value })} />
          <div className="flex flex-wrap items-center gap-3">
            <Copiar texto={r.pipe ?? ""} />
            <Contador n={(r.pipe ?? "").length} />
            <label className="text-sm text-gray-700 flex items-center gap-2"><input type="checkbox" checked={r.no_pipe} onChange={e => mudarResumo(r.id, { no_pipe: e.target.checked }, false)} /> Registrado no Pipe</label>
          </div>
        </section>

        <section className="bg-cartao rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-3">
          <h2 className="font-medium text-gray-900">Mensagem para o cliente{r.contato ? ` (${r.contato})` : ""}</h2>
          <textarea rows={13} className={CAMPO} value={r.whatsapp ?? ""} onChange={e => mudarResumo(r.id, { whatsapp: e.target.value })} />
          <div className="flex flex-wrap items-center gap-3">
            <Copiar texto={r.whatsapp ?? ""} />
            <Contador n={(r.whatsapp ?? "").length} />
            <label className="text-sm text-gray-700 flex items-center gap-2"><input type="checkbox" checked={!!r.enviado_cliente_em} onChange={e => mudarResumo(r.id, { enviado_cliente_em: e.target.checked ? new Date().toISOString() : null }, false)} /> Enviada ao cliente</label>
            <span className="text-xs text-gray-400">Nada é enviado por aqui: copie e mande você mesmo.</span>
          </div>
        </section>

        <section className="bg-cartao rounded-2xl border border-slate-200/80 shadow-sm p-5 space-y-4">
          <h2 className="font-medium text-gray-900">Sugestões para o Produto ({ss.length})</h2>
          {ss.length === 0 && <p className="text-sm text-gray-500">Nenhum pedido do cliente nesta reunião.</p>}
          {ss.map((s, i) => {
            const travada = s.status !== "pendente" && s.status !== "falhou"; // inclui ignorada: volte a considerar para editar
            // "enviando" há mais de 2 min: a gravação na fila foi interrompida e pode ser repetida.
            const interrompida = s.status === "enviando" && (!s.na_fila_em || Date.now() - new Date(s.na_fila_em).getTime() > 120_000);
            // Na fila há mais de 2 horas: as tarefas de envio podem estar paradas.
            const filaParada = s.status === "fila" && !!s.na_fila_em && Date.now() - new Date(s.na_fila_em).getTime() > 2 * 3600_000;
            return (
              <div key={s.id} className={`rounded-xl border border-slate-200 ${s.status === "descartada" ? "opacity-70" : ""}`}>
                <button type="button" onClick={() => alternar(s.id)} aria-expanded={expandidas.has(s.id)}
                  className="w-full flex items-center gap-3 p-4 text-left">
                  <span className={`text-gray-400 transition-transform ${expandidas.has(s.id) ? "rotate-90" : ""}`} aria-hidden="true">▸</span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-xs text-gray-500">Sugestão {i + 1}{s.tipo ? ` · ${s.tipo}` : ""}</span>
                    <span className={`block text-sm font-medium text-gray-900 ${expandidas.has(s.id) ? "" : "truncate"}`}>{s.pedido || "Sem pedido"}</span>
                  </span>
                  <span className="shrink-0">
                  {s.status === "descartada"
                    ? <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">Ignorada</span>
                    : s.status === "enviada"
                    ? <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">Enviada ao Produto {s.enviada_em ? `em ${fmtData(s.enviada_em)}` : ""}</span>
                    : s.status === "fila"
                      ? <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium">Na fila do Produto {s.na_fila_em ? `desde ${fmtData(s.na_fila_em)}` : ""}</span>
                      : s.status === "falhou"
                        ? <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-medium">Falhou no envio</span>
                        : s.status === "enviando"
                          ? <span className="text-xs px-2 py-0.5 rounded-full bg-red-100 text-red-700 font-medium">{interrompida ? "Gravação interrompida" : "Colocando na fila..."}</span>
                          : <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">Aguardando seu OK</span>}
                  </span>
                </button>
                {expandidas.has(s.id) && (
                <div className="px-4 pb-4 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <label className="text-xs text-gray-500">Tipo<select disabled={travada} className={`${CAMPO} mt-1`} value={s.tipo ?? ""} onChange={e => mudarSugestao(s.id, { tipo: e.target.value })}>{TIPOS.map(t => <option key={t}>{t}</option>)}</select></label>
                  <label className="text-xs text-gray-500">Quem pede<select disabled={travada} className={`${CAMPO} mt-1`} value={s.quem_pede} onChange={e => mudarSugestao(s.id, { quem_pede: e.target.value })}>{QUEM.map(t => <option key={t}>{t}</option>)}</select></label>
                  <label className="text-xs text-gray-500">Operação<select disabled={travada} className={`${CAMPO} mt-1`} value={s.operacao ?? "Mobilidade"} onChange={e => mudarSugestao(s.id, { operacao: e.target.value })}><option>Mobilidade</option><option>Entregas</option></select></label>
                  <label className="text-xs text-gray-500">Código da central<input disabled={travada} inputMode="numeric" className={`${CAMPO} mt-1`} value={s.codigo_central ?? ""} onChange={e => mudarSugestao(s.id, { codigo_central: e.target.value.replace(/\D/g, "") })} /></label>
                </div>
                <label className="block text-xs text-gray-500">Pedido<textarea disabled={travada} rows={2} className={`${CAMPO} mt-1`} value={s.pedido ?? ""} onChange={e => mudarSugestao(s.id, { pedido: e.target.value })} /></label>
                <Contador n={(s.pedido ?? "").length} max={255} />
                <label className="block text-xs text-gray-500">Motivo<textarea disabled={travada} rows={5} className={`${CAMPO} mt-1`} value={s.motivo ?? ""} onChange={e => mudarSugestao(s.id, { motivo: e.target.value })} /></label>
                <Contador n={(s.motivo ?? "").length} max={2000} />
                <div className="flex flex-wrap gap-2">
                  {(!travada || interrompida) && (
                    <button type="button" className={BOTAO} disabled={enviando === s.id} onClick={() => enviarProduto(s)}>
                      {enviando === s.id ? "Colocando na fila..." : confirmar === s.id ? "Confirmar: colocar na fila"
                        : s.status === "pendente" ? "Colocar na fila do Produto" : "Tentar de novo"}
                    </button>
                  )}
                  <Copiar texto={`Pedido: ${s.pedido ?? ""}\n\nMotivo: ${s.motivo ?? ""}`} rotulo="Copiar pedido e motivo" />
                  {(s.status === "pendente" || s.status === "falhou") && (
                    <button type="button" className={BOTAO_SECUNDARIO} disabled={ignorando === s.id} onClick={() => ignorarSugestao(s, true)}
                      title="Não mandar ao Produto e tirar dos pendentes">{ignorando === s.id ? "Salvando..." : "Ignorar sugestão"}</button>
                  )}
                  {s.status === "descartada" && (
                    <button type="button" className={BOTAO_SECUNDARIO} disabled={ignorando === s.id} onClick={() => ignorarSugestao(s, false)}>
                      {ignorando === s.id ? "Salvando..." : "Voltar a considerar"}</button>
                  )}
                </div>
                {s.status === "falhou" && <p className="text-xs text-red-700">O formulário recusou: {s.erro || "sem detalhes"}. Corrija se precisar e clique em Tentar de novo.</p>}
                {filaParada && <p className="text-xs text-amber-700">Está na fila há mais de 2 horas. As tarefas de envio podem estar paradas: avise o Augusto.</p>}
                </div>
                )}
              </div>
            );
          })}
          {!pref.discord && ss.some(s => s.status === "pendente" || s.status === "falhou") && (
            <p className="text-xs text-amber-700">Para enviar ao Produto, informe seu nome no Discord na aba Configurações (o formulário exige).</p>
          )}
        </section>
      </div>
    );
  }

  return (
    <Pagina>
      {resumoAberto ? detalhe(resumoAberto) : (
        <>
          <TituloPagina
            titulo="Resumos de reuniões"
            descricao="O Claude resume suas reuniões de clientes a partir das anotações do Gemini, a cada 30 minutos em horário comercial. Revise, copie para o Pipe e para o cliente e envie as sugestões ao Produto."
            acoes={<>
              <button type="button" className={BOTAO_SECUNDARIO} onClick={gerarAgora} title="Copia o pedido e abre o Claude: é só colar e enviar">Gerar agora no Claude ↗</button>
              <button type="button" className={BOTAO} disabled={atualizando || !eu} onClick={() => eu && atualizar(eu)}>{atualizando ? "Atualizando..." : "Atualizar"}</button>
            </>}
          />
          {precisaConectar && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 flex flex-wrap items-center gap-3">
              <span className="flex-1 min-w-[240px]">Para trazer os resumos, o CRM precisa ler a planilha de resumos com a sua conta Google. Reconecte o Google uma vez (a autorização agora inclui ler planilhas).</span>
              <button type="button" className={BOTAO} onClick={conectarGoogle}>Reconectar Google</button>
            </div>
          )}
          {semAcesso && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
              Sua conta Google não tem acesso à planilha <b>Resumos CS (CRM)</b>. Peça a quem cuida dela para compartilhar com o seu e-mail da Gaudium e depois clique em Atualizar. Reconectar o Google não resolve este caso.
            </div>
          )}
          {aviso && <p className={`text-sm rounded-lg px-3 py-2 ${aviso.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>{aviso.texto}</p>}

          <Abas ativa={aba} aoMudar={a => { setAba(a); setBusca(""); }} abas={[
            { id: "pendentes", rotulo: `Pendentes (${listaPendentes.length})` },
            { id: "historico", rotulo: "Histórico" },
            { id: "equipe", rotulo: "Equipe" },
            { id: "regras", rotulo: "Regras" },
            { id: "config", rotulo: "Configurações" },
          ]} />

          {carregando ? <div className="h-60 animate-pulse rounded-2xl bg-cartao" /> : (
            <section className="bg-cartao rounded-2xl border border-slate-200/80 shadow-sm p-5">
              {aba === "pendentes" && (listaPendentes.length
                ? <ul className="divide-y divide-slate-100">{listaPendentes.map(linha)}</ul>
                : <Vazio texto={resumos.length ? "Tudo em dia: nenhum resumo esperando por você." : "Ainda não há resumos. Eles aparecem aqui depois que a sua tarefa no Claude rodar."} />)}

              {aba === "historico" && (<>
                <div className="flex flex-wrap gap-2 mb-3">
                  <input type="search" className={`${CAMPO} flex-1 min-w-[220px]`} placeholder="Buscar por cliente, central, título ou trecho do resumo" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar no histórico" />
                  <select className={`${CAMPO} w-40`} value={mes} onChange={e => setMes(e.target.value)} aria-label="Mês"><option value="">Todos os meses</option>{meses.map(m => <option key={m} value={m}>{rotuloMes(m)}</option>)}</select>
                </div>
                {listaHistorico.length ? <ul className="divide-y divide-slate-100">{listaHistorico.map(linha)}</ul> : <Vazio texto="Nada encontrado." />}
              </>)}

              {aba === "equipe" && (<>
                <p className="text-xs text-gray-500 mb-3">Registros do Pipe de quem escolheu compartilhar (Configurações). A mensagem ao cliente e as sugestões não aparecem aqui.</p>
                <input type="search" className={`${CAMPO} mb-3`} placeholder="Buscar por colega, cliente, central ou trecho" value={busca} onChange={e => setBusca(e.target.value)} aria-label="Buscar na equipe" />
                {listaEquipe.length ? (
                  <ul className="divide-y divide-slate-100">
                    {listaEquipe.map(r => (
                      <li key={r.id} className="py-3">
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <span className="text-xs text-gray-500 tabular-nums">{fmtData(r.data_reuniao)}</span>
                          {noPerfil[r.id]
                            ? <Link href={noPerfil[r.id]} title="Ver no perfil do cliente" className="font-medium text-gray-900 hover:text-blue-600 hover:underline">{r.cliente || r.titulo}{r.codigo_central ? ` · ${r.codigo_central}` : ""}</Link>
                            : <span className="font-medium text-gray-900">{r.cliente || r.titulo}{r.codigo_central ? ` · ${r.codigo_central}` : ""}</span>}
                          <span className="text-xs px-2 py-0.5 rounded-full bg-blue-50 text-blue-700">{nomes[r.user_id] ?? "Colega"}</span>
                        </div>
                        {r.pipe && <details className="mt-1"><summary className="text-sm text-blue-600 cursor-pointer">Ver registro do Pipe</summary><p className="mt-2 whitespace-pre-wrap text-sm text-gray-700 bg-fundo rounded-lg p-3">{r.pipe}</p></details>}
                      </li>
                    ))}
                  </ul>
                ) : <Vazio texto="Ainda ninguém da equipe compartilhou." />}
              </>)}

              {aba === "regras" && (
                <div className="space-y-4">
                  <p className="text-sm text-gray-600">O Claude segue estas regras ao escrever. Para mudar, edite a coluna <b>valor</b> da aba Regras na planilha: a próxima rodada já usa o texto novo.</p>
                  {planilhaUrl && <a href={planilhaUrl} target="_blank" rel="noopener noreferrer" className={BOTAO_SECUNDARIO}>Editar regras na planilha ↗</a>}
                  {regras.length ? regras.map(g => (
                    <div key={g.chave}>
                      <p className="text-sm font-medium text-gray-900">{g.descricao || g.chave}</p>
                      <p className="mt-1 whitespace-pre-wrap text-sm text-gray-700 bg-fundo rounded-lg p-3">{g.valor}</p>
                    </div>
                  )) : <Vazio texto={precisaConectar ? "Reconecte o Google para ver as regras." : semAcesso ? "Sem acesso à planilha: peça o compartilhamento para ver as regras." : "Carregando as regras da planilha..."} />}
                </div>
              )}

              {aba === "config" && <Configuracoes pref={pref} salvar={salvarPref} />}
            </section>
          )}
        </>
      )}
    </Pagina>
  );
}

function Etiqueta({ ok, sim, nao }: { ok: boolean; sim: string; nao: string }) {
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${ok ? "bg-green-100 text-green-700" : "bg-amber-100 text-amber-700"}`}>{ok ? sim : nao}</span>;
}

function Vazio({ texto }: { texto: string }) {
  return <p className="text-sm text-gray-500 py-8 text-center">{texto}</p>;
}

function Configuracoes({ pref, salvar }: { pref: Preferencias; salvar: (p: Preferencias) => void }) {
  const [p, setP] = useState(pref);
  return (
    <form className="space-y-4 max-w-xl" onSubmit={e => { e.preventDefault(); salvar(p); }}>
      <label className="block text-sm text-gray-700">Seu nome e sobrenome no Discord
        <input className={`${CAMPO} mt-1`} value={p.discord} onChange={e => setP({ ...p, discord: e.target.value })} />
        <span className="text-xs text-gray-400">O formulário do Produto exige.</span>
      </label>
      <label className="flex items-start gap-2 text-sm text-gray-700">
        <input type="checkbox" className="mt-1" checked={p.compartilhar} onChange={e => setP({ ...p, compartilhar: e.target.checked })} />
        <span>Mostrar minhas reuniões na aba Equipe (data, cliente, central e texto do Pipe). O registro do Pipe vai para o perfil do cliente mesmo com esta opção desligada. A mensagem ao cliente e as sugestões não são compartilhadas.</span>
      </label>
      <button type="submit" className={BOTAO}>Salvar</button>
    </form>
  );
}
