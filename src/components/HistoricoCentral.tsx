"use client";

// Aba "Histórico" do perfil: tudo o que aconteceu com a central numa linha do tempo só.
// Contatos e alterações do cadastro já vêm da página; o resto é lido aqui. Se uma fonte falhar, as outras aparecem.

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { supabase } from "@/lib/supabase";
import { carregarBugsDaCentral } from "@/lib/bugs";
import { carregarEvolucao, maiorMudanca, ROTULO_BANDA, CORES_BANDA, rotuloMes, type NotaDoMes, type PontoEvolucao } from "@/lib/evolucaoHs";
import { carregarDaCentral, type Resposta } from "@/lib/pesquisas";
import { carregarTickets, type TicketsDaCentral } from "@/lib/tickets";
import { Nota } from "@/components/Resposta";
import { LinkTicket, StatusTicket } from "@/components/TicketsCentral";

type Tipo = "health" | "contatos" | "reunioes" | "tickets" | "pesquisas" | "bugs" | "cadastro";
const TIPOS: Record<Tipo, { rotulo: string; cor: string }> = {
  health: { rotulo: "Health score", cor: "#0d9488" },
  contatos: { rotulo: "Contatos e anotações", cor: "#2563eb" },
  reunioes: { rotulo: "Reuniões e tarefas", cor: "#7c3aed" },
  tickets: { rotulo: "Tickets", cor: "#ea580c" },
  pesquisas: { rotulo: "Pesquisas", cor: "#ca8a04" },
  bugs: { rotulo: "Bugs", cor: "#dc2626" },
  cadastro: { rotulo: "Cadastro", cor: "#64748b" },
};
type Evento = { id: string; tipo: Tipo; ordem: string; data: string; titulo: ReactNode; quem?: string | null; corpo?: ReactNode };

type Contato = { id: string; date: string; type: string; note: string; user_id?: string | null; resumo_id?: string | null };
type Alteracao = { id: string; action: string; entity: string; field: string | null; old_value: string | null; new_value: string | null; created_at: string; profiles: { full_name: string } };
type Planejado = { id: string; user_id: string; data: string; titulo: string; feito: boolean; hora: string | null; google_evento_id: string | null };

type Fontes = { evolucao: PontoEvolucao[]; tickets: TicketsDaCentral; pesquisas: Resposta[]; bugs: Awaited<ReturnType<typeof carregarBugsDaCentral>>["bugs"]; planejados: (Planejado & { quem: string | null })[] };
const VAZIO: Fontes = { evolucao: [], tickets: { tickets: [], total: 0, link: null, atualizadoEm: null }, pesquisas: [], bugs: [], planejados: [] };
const NOMES: Record<keyof Fontes, string> = { evolucao: "health score", tickets: "tickets", pesquisas: "pesquisas", bugs: "bugs", planejados: "reuniões" };

const POR_VEZ = 25;
const dia = (d: string) => d.slice(0, 10).split("-").reverse().join("/");
/** Dia de um horário completo, no Brasil (AAAA-MM-DD). */
const diaDe = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
const comHora = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short", timeZone: "America/Sao_Paulo" });
const n = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const primeiro = (nome: string | null | undefined) => nome?.split(" ")[0] ?? null;

/** Reuniões e tarefas do planejamento semanal ligadas a esta central. As particulares ficam de fora. */
async function carregarPlanejados(clienteId: string): Promise<Fontes["planejados"]> {
  const { data, error } = await supabase.from("planejamento_itens").select("id, user_id, data, titulo, feito, hora, google_evento_id")
    .contains("centrais", [clienteId]).eq("privado", false).eq("oculto", false).order("data", { ascending: false }).limit(500);
  if (error) throw new Error(error.message);
  const itens = (data ?? []) as Planejado[], ids = [...new Set(itens.map(i => i.user_id))];
  const { data: perfis } = ids.length ? await supabase.from("profiles").select("id, full_name").in("id", ids) : { data: [] };
  const nomes = new Map((perfis ?? []).map((p: { id: string; full_name: string }) => [p.id, p.full_name]));
  return itens.map(i => ({ ...i, quem: primeiro(nomes.get(i.user_id)) }));
}

const Banda = ({ x }: { x: NotaDoMes }) => (
  <span className="whitespace-nowrap"><span aria-hidden className="inline-block h-2 w-2 rounded-full mr-1" style={{ background: CORES_BANDA[x.banda] }} />{n(x.score)} <span className="text-gray-500">{ROTULO_BANDA[x.banda]}</span></span>
);

function eventosHealth(pontos: PontoEvolucao[], ehPrincipal: boolean): Evento[] {
  const notas = pontos.map(p => (ehPrincipal ? p.rede ?? p.central : p.central)).filter((x): x is NotaDoMes => x != null);
  return notas.slice(1).flatMap((atual, i): Evento[] => {
    const antes = notas[i], dif = Math.round((atual.score - antes.score) * 10) / 10;
    if (!dif && atual.banda === antes.banda) return [];
    const motivo = maiorMudanca(atual, antes);
    return [{
      id: `hs-${atual.mes}`, tipo: "health", ordem: `${atual.mes}T00:00`, data: rotuloMes(atual.mes, "long"),
      titulo: `Health score ${dif > 0 ? "subiu" : dif < 0 ? "caiu" : "mudou de situação"}${dif ? ` ${n(Math.abs(dif))} ${Math.abs(dif) < 2 ? "ponto" : "pontos"}` : ""}`,
      corpo: <p className="text-sm text-gray-900"><Banda x={antes} /> <span className="text-gray-400" aria-label="para">→</span> <Banda x={atual} />{motivo && <span className="block text-xs text-gray-500 mt-1">O que mais mudou: {motivo}</span>}</p>,
    }];
  });
}

export default function HistoricoCentral({ clienteId, bandeira, codigoRede, contatos, alteracoes, autores, rotuloTipo, anotacao }: {
  clienteId: string; bandeira: string | null; codigoRede: string | null;
  contatos: Contato[]; alteracoes: Alteracao[]; autores: Record<string, { nome: string; area: string | null }>;
  rotuloTipo: (chave: string) => string; anotacao: (nota: string) => ReactNode;
}) {
  const [fontes, setFontes] = useState<Fontes | null>(null);
  const [falhas, setFalhas] = useState<string[]>([]);
  const [filtro, setFiltro] = useState<Tipo | "">("");
  const [limite, setLimite] = useState(POR_VEZ);
  const codigo = (bandeira ?? "").trim(), rede = codigoRede?.trim() || codigo;

  useEffect(() => {
    let ativo = true;
    const pedidos: { [K in keyof Fontes]: Promise<Fontes[K]> } = {
      evolucao: codigo ? carregarEvolucao(codigo, rede) : Promise.resolve([]), tickets: carregarTickets(clienteId), pesquisas: carregarDaCentral(bandeira),
      bugs: carregarBugsDaCentral(codigo).then(b => b.bugs), planejados: carregarPlanejados(clienteId),
    };
    const chaves = Object.keys(pedidos) as (keyof Fontes)[];
    Promise.allSettled(chaves.map(c => pedidos[c])).then(rs => {
      if (!ativo) return;
      setFontes(Object.assign({}, VAZIO, ...rs.map((r, i) => (r.status === "fulfilled" ? { [chaves[i]]: r.value } : {}))) as Fontes);
      setFalhas(rs.flatMap((r, i) => (r.status === "rejected" ? [NOMES[chaves[i]]] : [])));
    });
    return () => { ativo = false; };
  }, [clienteId, bandeira, codigo, rede]);

  const eventos = useMemo(() => {
    if (!fontes) return [];
    const hoje = diaDe(new Date().toISOString()), filial = (c: string | null) => (c && c !== codigo ? <span className="text-xs text-gray-500">Filial {c}</span> : null);
    const lista: Evento[] = [
      ...eventosHealth(fontes.evolucao, rede === codigo),
      ...contatos.map((c): Evento => ({
        id: `c-${c.id}`, tipo: c.resumo_id ? "reunioes" : "contatos", ordem: `${c.date.slice(0, 10)}T12:00`, data: dia(c.date),
        titulo: c.resumo_id ? "Resumo de reunião" : rotuloTipo(c.type), quem: c.user_id ? autores[c.user_id]?.nome : null, corpo: anotacao(c.note),
      })),
      ...fontes.planejados.map((p): Evento => ({
        id: `p-${p.id}`, tipo: "reunioes", ordem: `${p.data}T${p.hora ?? "00:00"}`, data: `${dia(p.data)}${p.hora ? `, ${p.hora}` : ""}`, quem: p.quem,
        titulo: p.google_evento_id ? (p.data >= hoje ? "Reunião agendada" : "Reunião na agenda") : p.feito ? "Tarefa feita" : "Tarefa planejada",
        corpo: <p className="text-sm text-gray-700 break-words">{p.titulo}</p>,
      })),
      ...fontes.tickets.tickets.map((t): Evento => ({
        id: `t-${t.id}`, tipo: "tickets", ordem: `${diaDe(t.criado_em)}T${new Date(t.criado_em).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}`, data: comHora(t.criado_em), titulo: "Ticket aberto no suporte",
        corpo: <><p className="text-sm text-gray-700 break-words">{t.assunto || `Ticket ${t.id}`}</p><p className="flex flex-wrap items-center gap-3 mt-1.5"><StatusTicket t={t} />{filial(t.codigo)}<LinkTicket link={fontes.tickets.link} id={t.id} /></p></>,
      })),
      ...fontes.pesquisas.map((r): Evento => ({
        id: `r-${r.id}`, tipo: "pesquisas", ordem: `${diaDe(r.respondida_em)}T12:00`, data: dia(diaDe(r.respondida_em)), titulo: `Respondeu ${r.pesquisa}`,
        corpo: <><p className="flex flex-wrap items-center gap-3"><Nota r={r} />{filial(r.codigo)}</p>{r.comentario && <p className="mt-1.5 text-sm text-gray-700 whitespace-pre-wrap break-words">{r.comentario}</p>}</>,
      })),
      ...fontes.bugs.flatMap((b): Evento[] => ([["Bug registrado", b.data_insercao], ["Bug corrigido", b.data_correcao]] as const).flatMap(([titulo, d]) => (d ? [{
        id: `b-${b.item_id}-${titulo}`, tipo: "bugs" as const, ordem: `${d.slice(0, 10)}T12:00`, data: dia(d), titulo, corpo: <p className="text-sm text-gray-700 break-words">{b.nome}</p>,
      }] : []))),
      // O registro do contato já aparece como contato; aqui ficam as edições e exclusões
      ...alteracoes.filter(a => !(a.action === "registrou" && a.entity === "Contato")).map((a): Evento => ({
        id: `a-${a.id}`, tipo: "cadastro", ordem: `${diaDe(a.created_at)}T${new Date(a.created_at).toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo", hour: "2-digit", minute: "2-digit" })}`, data: comHora(a.created_at),
        titulo: `${a.profiles.full_name} ${a.action}${a.entity === "Contato" ? " um contato" : ""}${a.field ? `: ${a.field}` : ""}`,
        corpo: a.old_value || a.new_value ? <p className="text-sm text-gray-700 break-words line-clamp-5">{a.old_value && <span className="text-gray-500 line-through">{semTags(a.old_value)}</span>}{a.old_value && a.new_value && <span className="text-gray-400" aria-label="para"> → </span>}{a.new_value && semTags(a.new_value)}</p> : undefined,
      })),
    ];
    return lista.sort((a, b) => b.ordem.localeCompare(a.ordem) || a.id.localeCompare(b.id));
  }, [fontes, contatos, alteracoes, autores, rotuloTipo, anotacao, codigo, rede]);

  if (!fontes) return <div className="h-40 animate-pulse rounded-xl bg-slate-50" />;
  const quantos = (t: Tipo) => eventos.filter(e => e.tipo === t).length;
  const lista = eventos.filter(e => !filtro || e.tipo === filtro);
  const chip = (valor: Tipo | "", texto: string) => (
    <button key={valor} type="button" aria-pressed={filtro === valor} onClick={() => { setFiltro(valor); setLimite(POR_VEZ); }}
      className={`text-sm px-3 py-1 rounded-full border transition-colors ${filtro === valor ? "bg-marca text-white border-transparent" : "border-slate-200 text-gray-600 hover:bg-slate-100"}`}>{texto}</button>
  );
  return (
    <div>
      {falhas.length > 0 && <p role="alert" className="text-sm rounded-lg px-3 py-2 mb-4 bg-amber-50 text-amber-700">Não foi possível carregar agora: {falhas.join(", ")}. O resto do histórico está abaixo.</p>}
      {!eventos.length ? <p className="text-sm text-gray-500">Nada registrado ainda.</p> : (
        <>
          <div role="group" aria-label="Filtrar o histórico" className="flex flex-wrap gap-2 mb-6">
            {chip("", `Tudo (${eventos.length})`)}
            {(Object.keys(TIPOS) as Tipo[]).filter(t => quantos(t)).map(t => chip(t, `${TIPOS[t].rotulo} (${quantos(t)})`))}
          </div>
          <ol className="relative ml-1.5 border-l border-slate-200">
            {lista.slice(0, limite).map(e => (
              <li key={e.id} className="relative pl-6 pb-6 last:pb-0">
                <span aria-hidden className="absolute -left-[5.5px] top-1.5 h-2.5 w-2.5 rounded-full" style={{ background: TIPOS[e.tipo].cor }} />
                <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5 mb-1">
                  <p className="text-sm font-medium text-gray-900">{e.titulo}{e.quem && <span className="font-normal text-gray-500"> por {e.quem}</span>}</p>
                  <span className="text-xs text-gray-500">{TIPOS[e.tipo].rotulo} · {e.data}</span>
                </div>
                {e.corpo}
              </li>
            ))}
          </ol>
          {lista.length > limite && <button type="button" onClick={() => setLimite(l => l + POR_VEZ)} className="mt-4 text-sm font-medium text-blue-600 hover:text-blue-700">Ver mais ({lista.length - limite})</button>}
        </>
      )}
    </div>
  );
}

/** As anotações antigas guardam formatação; na comparação de antes e depois vai só o texto. */
function semTags(t: string) {
  return t.replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();
}
