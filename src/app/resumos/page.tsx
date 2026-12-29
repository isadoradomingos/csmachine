"use client";

// Ferramentas do CS → Resumos de reuniões.
// A tarefa agendada do Claude de cada analista escreve os resumos na planilha "Resumos CS (CRM)";
// esta página importa a planilha e mostra a fila, o histórico, a equipe e as regras.
// O analista revisa, copia o registro do Pipe e a mensagem do cliente e envia as sugestões ao Produto.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { fetchAdmin } from "@/lib/fetchAdmin";
import Pagina, { Abas, BOTAO, BOTAO_SECUNDARIO, TituloPagina } from "@/components/Pagina";

type Resumo = {
  id: string; id_evento: string; data_reuniao: string | null; titulo: string | null; cliente: string | null;
  contato: string | null; codigo_central: string | null; operacao: string | null; fonte: string | null;
  pipe: string | null; whatsapp: string | null; link_evento: string | null; no_pipe: boolean; enviado_cliente_em: string | null;
};
type Sugestao = {
  id: string; resumo_id: string; tipo: string | null; pedido: string | null; motivo: string | null; operacao: string | null;
  codigo_central: string | null; quem_pede: string; status: string; enviada_em: string | null;
};
type DaEquipe = { id: string; user_id: string; data_reuniao: string | null; titulo: string | null; cliente: string | null; codigo_central: string | null; pipe: string | null };
type Preferencias = { compartilhar: boolean; discord: string; link_tarefa: string };
type Regra = { chave: string; valor: string; descricao: string };
type Aba = "pendentes" | "historico" | "equipe" | "regras" | "config";

const TIPOS = ["Sugestão de melhoria", "Nova funcionalidade"];
const QUEM = ["Cliente", "Lead", "Parceiros ou fornecedores", "Interno (Gaudium)"];
const CAMPO = "w-full rounded-lg border border-slate-300 bg-cartao px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-200";

const fmtData = (iso: string | null) => iso ? new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
const mesDe = (iso: string | null) => (iso ? iso.slice(0, 7) : "");
const rotuloMes = (m: string) => { const [a, n] = m.split("-"); return `${["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"][+n - 1]}/${a}`; };

function useAdiado<T extends unknown[]>(fn: (...a: T) => void, ms = 700) {
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  return useCallback((...a: T) => { if (t.current) clearTimeout(t.current); t.current = setTimeout(() => fn(...a), ms); }, [fn, ms]);
}

function Copiar({ texto, rotulo = "Copiar" }: { texto: string; rotulo?: string }) {
  const [ok, setOk] = useState("");
  return (
    <button type="button" className={BOTAO_SECUNDARIO} onClick={() => navigator.clipboard.writeText(texto).then(() => setOk("Copiado"), () => setOk("Use Ctrl+C")).finally(() => setTimeout(() => setOk(""), 1500))}>
      {ok || rotulo}
    </button>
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
  const [planilhaUrl, setPlanilhaUrl] = useState("");
  const [aberto, setAberto] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [precisaConectar, setPrecisaConectar] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [busca, setBusca] = useState("");
  const [mes, setMes] = useState("");

  const carregarBanco = useCallback(async (userId: string) => {
    const [r, s, e, p, n] = await Promise.all([
      supabase.from("resumos_reunioes").select("*").order("data_reuniao", { ascending: false }).limit(1000),
      supabase.from("resumos_sugestoes").select("*").limit(2000),
      supabase.from("resumos_equipe").select("*").neq("user_id", userId).order("data_reuniao", { ascending: false }).limit(500),
      supabase.from("resumos_preferencias").select("compartilhar, discord, link_tarefa").eq("user_id", userId).maybeSingle(),
      supabase.from("profiles").select("id, full_name"),
    ]);
    setResumos((r.data ?? []) as Resumo[]);
    setSugestoes((s.data ?? []) as Sugestao[]);
    setEquipe((e.data ?? []) as DaEquipe[]);
    if (p.data) setPref({ compartilhar: !!p.data.compartilhar, discord: p.data.discord ?? "", link_tarefa: p.data.link_tarefa ?? "" });
    setNomes(Object.fromEntries((n.data ?? []).map(x => [x.id, x.full_name ?? "Colega"])));
  }, []);

  const atualizar = useCallback(async (userId: string, silencioso = false) => {
    setAtualizando(true);
    const res = await fetchAdmin("/api/resumos/sincronizar", {}).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (res?.status === 409) setPrecisaConectar(true);
    else if (res?.ok) {
      setPrecisaConectar(false); setRegras(j.regras ?? []); setPlanilhaUrl(j.planilhaUrl ?? "");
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
      await carregarBanco(user.id);
      setCarregando(false);
      atualizar(user.id, true);
    })();
  }, [router, carregarBanco, atualizar]);

  async function conectarGoogle() {
    const res = await fetchAdmin("/api/agenda/conectar", {}).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (j.url) window.location.href = j.url;
    else setAviso({ ok: false, texto: j.error ?? "Não foi possível abrir o Google agora." });
  }

  const sugestoesDe = useCallback((id: string) => sugestoes.filter(s => s.resumo_id === id), [sugestoes]);
  const pendente = useCallback((r: Resumo) =>
    !r.no_pipe || !r.enviado_cliente_em || sugestoesDe(r.id).some(s => s.status === "pendente"), [sugestoesDe]);

  const listaPendentes = resumos.filter(pendente);
  const meses = useMemo(() => [...new Set(resumos.map(r => mesDe(r.data_reuniao)).filter(Boolean))].sort().reverse(), [resumos]);
  const q = busca.trim().toLowerCase();
  const listaHistorico = resumos.filter(r => (!mes || mesDe(r.data_reuniao) === mes)
    && (!q || `${r.cliente} ${r.titulo} ${r.codigo_central} ${r.pipe}`.toLowerCase().includes(q)));
  const listaEquipe = equipe.filter(r => !q || `${r.cliente} ${r.titulo} ${r.codigo_central} ${r.pipe} ${nomes[r.user_id]}`.toLowerCase().includes(q));
  const resumoAberto = resumos.find(r => r.id === aberto) ?? null;

  // ---- gravações (só os campos que o analista pode mudar) ----
  const salvarResumo = useAdiado(async (id: string, campos: Partial<Resumo>) => {
    const { error } = await supabase.from("resumos_reunioes").update(campos).eq("id", id);
    if (error) setAviso({ ok: false, texto: "Não foi possível salvar a alteração." });
  });
  const salvarSugestao = useAdiado(async (id: string, campos: Partial<Sugestao>) => {
    const { error } = await supabase.from("resumos_sugestoes").update(campos).eq("id", id);
    if (error) setAviso({ ok: false, texto: "Não foi possível salvar a sugestão." });
  });
  function mudarResumo(id: string, campos: Partial<Resumo>, adiar = true) {
    setResumos(rs => rs.map(r => (r.id === id ? { ...r, ...campos } : r)));
    if (adiar) salvarResumo(id, campos);
    else supabase.from("resumos_reunioes").update(campos).eq("id", id).then(({ error }) => error && setAviso({ ok: false, texto: "Não foi possível salvar a alteração." }));
  }
  function mudarSugestao(id: string, campos: Partial<Sugestao>) {
    setSugestoes(ss => ss.map(s => (s.id === id ? { ...s, ...campos } : s)));
    salvarSugestao(id, campos);
  }
  async function salvarPref(nova: Preferencias) {
    setPref(nova);
    if (!eu) return;
    const { error } = await supabase.from("resumos_preferencias").upsert({ user_id: eu, ...nova });
    setAviso(error ? { ok: false, texto: "Não foi possível salvar as preferências." } : { ok: true, texto: "Preferências salvas." });
  }

  const [enviando, setEnviando] = useState<string | null>(null);
  const [confirmar, setConfirmar] = useState<string | null>(null);
  async function enviarProduto(s: Sugestao) {
    if (confirmar !== s.id) { setConfirmar(s.id); setTimeout(() => setConfirmar(c => (c === s.id ? null : c)), 5000); return; }
    setConfirmar(null); setEnviando(s.id);
    await new Promise(r => setTimeout(r, 800)); // dá tempo da última edição ser salva
    const res = await fetchAdmin("/api/resumos/produto", { id: s.id }).catch(() => null);
    const j = res ? await res.json().catch(() => ({})) : {};
    if (res?.ok) { setSugestoes(ss => ss.map(x => (x.id === s.id ? { ...x, status: "enviada", enviada_em: new Date().toISOString() } : x))); setAviso({ ok: true, texto: "Sugestão registrada no formulário do Produto." }); }
    else setAviso({ ok: false, texto: j.error ?? "Não foi possível enviar ao Produto." });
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
              <Etiqueta ok={r.no_pipe} sim="No Pipe" nao="Falta o Pipe" />
              <Etiqueta ok={!!r.enviado_cliente_em} sim="Enviado ao cliente" nao="Falta enviar ao cliente" />
              {ss.length > 0 && <Etiqueta ok={!ss.some(s => s.status === "pendente")} sim={`${ss.length} sugestão(ões) enviada(s)`} nao={`${ss.filter(s => s.status === "pendente").length} sugestão(ões) para o Produto`} />}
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
          <label className="text-sm text-gray-600">Código da central <input inputMode="numeric" className={`${CAMPO} mt-1 w-36`} value={r.codigo_central ?? ""} onChange={e => mudarResumo(r.id, { codigo_central: e.target.value.replace(/\D/g, "") })} /></label>
        </div>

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
            const travada = s.status !== "pendente";
            return (
              <div key={s.id} className="rounded-xl border border-slate-200 p-4 space-y-3">
                <div className="flex flex-wrap items-center gap-2">
                  <strong className="text-sm text-gray-900">Sugestão {i + 1}</strong>
                  {s.status === "enviada"
                    ? <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">Enviada ao Produto {s.enviada_em ? `em ${fmtData(s.enviada_em)}` : ""}</span>
                    : <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700 font-medium">Aguardando seu OK</span>}
                </div>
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
                  {!travada && (
                    <button type="button" className={BOTAO} disabled={enviando === s.id} onClick={() => enviarProduto(s)}>
                      {enviando === s.id ? "Enviando..." : confirmar === s.id ? "Confirmar envio ao Produto" : "Enviar ao Produto"}
                    </button>
                  )}
                  <Copiar texto={`Pedido: ${s.pedido ?? ""}\n\nMotivo: ${s.motivo ?? ""}`} rotulo="Copiar pedido e motivo" />
                </div>
              </div>
            );
          })}
          {!pref.discord && ss.some(s => s.status === "pendente") && (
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
              {pref.link_tarefa
                ? <a href={pref.link_tarefa} target="_blank" rel="noopener noreferrer" className={BOTAO_SECUNDARIO} title="Abre sua tarefa no Claude: clique em executar agora">Gerar agora no Claude ↗</a>
                : <button type="button" className={BOTAO_SECUNDARIO} onClick={() => setAba("config")}>Gerar agora no Claude</button>}
              <button type="button" className={BOTAO} disabled={atualizando || !eu} onClick={() => eu && atualizar(eu)}>{atualizando ? "Atualizando..." : "Atualizar"}</button>
            </>}
          />
          {precisaConectar && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800 flex flex-wrap items-center gap-3">
              <span className="flex-1 min-w-[240px]">Para trazer os resumos, o CRM precisa ler a planilha de resumos com a sua conta Google. Reconecte o Google uma vez (a autorização agora inclui ler planilhas).</span>
              <button type="button" className={BOTAO} onClick={conectarGoogle}>Reconectar Google</button>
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
                          <span className="font-medium text-gray-900">{r.cliente || r.titulo}{r.codigo_central ? ` · ${r.codigo_central}` : ""}</span>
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
                  )) : <Vazio texto={precisaConectar ? "Reconecte o Google para ver as regras." : "Carregando as regras da planilha..."} />}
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
  const linkValido = !p.link_tarefa || /^https:\/\/claude\.ai\//.test(p.link_tarefa);
  return (
    <form className="space-y-4 max-w-xl" onSubmit={e => { e.preventDefault(); if (linkValido) salvar(p); }}>
      <label className="block text-sm text-gray-700">Seu nome e sobrenome no Discord
        <input className={`${CAMPO} mt-1`} value={p.discord} onChange={e => setP({ ...p, discord: e.target.value })} />
        <span className="text-xs text-gray-400">O formulário do Produto exige.</span>
      </label>
      <label className="block text-sm text-gray-700">Link da sua tarefa de resumos no Claude
        <input className={`${CAMPO} mt-1`} placeholder="https://claude.ai/..." value={p.link_tarefa} onChange={e => setP({ ...p, link_tarefa: e.target.value.trim() })} />
        <span className={`text-xs ${linkValido ? "text-gray-400" : "text-red-600"}`}>{linkValido ? "Usado no botão \"Gerar agora no Claude\": ele abre a tarefa, e lá você clica em executar agora." : "O link precisa começar com https://claude.ai/"}</span>
      </label>
      <label className="flex items-start gap-2 text-sm text-gray-700">
        <input type="checkbox" className="mt-1" checked={p.compartilhar} onChange={e => setP({ ...p, compartilhar: e.target.checked })} />
        <span>Compartilhar com a equipe o registro do Pipe das minhas reuniões (data, cliente, central e texto do Pipe). A mensagem ao cliente e as sugestões não são compartilhadas.</span>
      </label>
      <button type="submit" className={BOTAO} disabled={!linkValido}>Salvar</button>
    </form>
  );
}
