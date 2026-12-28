// Leitura dos bugs sincronizados do Monday (tabelas monday_*), pelo navegador.
// As tabelas são só leitura para usuários logados (RLS).

import { supabase } from "@/lib/supabase";
import { buscarTudo } from "@/lib/base";

export type Bug = {
  item_id: number;
  nome: string;
  grupo: string | null;
  status_correcao: string | null;
  impacto: string | null;
  modulo: string | null;
  prazo_dias: number | null;
  fora_do_prazo: boolean | null;
  dias_em_aberto: number | null;
  data_insercao: string | null;
  data_correcao: string | null;
  em_aberto: boolean;
};

export type VinculoBug = {
  bug_item_id: number;
  ticket_item_id: number;
  numero_ticket: string | null;
  bandeira: string;
  bandeira_matriz: string;
  cliente_notificado: boolean;
};

const CAMPOS_BUG =
  "item_id, nome, grupo, status_correcao, impacto, modulo, prazo_dias, fora_do_prazo, dias_em_aberto, data_insercao, data_correcao, em_aberto";
const CAMPOS_VINCULO = "bug_item_id, ticket_item_id, numero_ticket, bandeira, bandeira_matriz, cliente_notificado";

// Ordem de gravidade do campo Impacto do Monday (menor = mais grave)
const ORDEM_IMPACTO: Record<string, number> = {
  "Crítico (PME)": 0, "Grave (PME)": 1, Alto: 2, "Médio": 3, Baixo: 4, "Muito Baixo": 5,
};
export const ordemImpacto = (i: string | null) => ORDEM_IMPACTO[i ?? ""] ?? 9;
export const ehGrave = (i: string | null) => ordemImpacto(i) <= 1;

export function corImpacto(i: string | null): string {
  const o = ordemImpacto(i);
  if (o <= 1) return "bg-red-100 text-red-700";
  if (o === 2) return "bg-amber-100 text-amber-700";
  return "bg-slate-100 text-slate-600";
}

/** Já resolvidos para o cliente, mesmo sem "Em produção": correção só no backend ou por reversão. */
const STATUS_CORRIGIDOS = ["Corrigido sem deploy", "Corrigido com reversão"];

/** Separa os ids em partes de 200 (limite do endereço da consulta) e busca todas juntas. */
async function porPartes<T>(ids: number[], buscar: (parte: number[]) => Promise<T[]>): Promise<T[]> {
  const partes: number[][] = [];
  for (let i = 0; i < ids.length; i += 200) partes.push(ids.slice(i, i + 200));
  return (await Promise.all(partes.map(buscar))).flat();
}

export async function carregarBugsAbertos(): Promise<{ bugs: Bug[]; vinculos: VinculoBug[] }> {
  const bugs = await buscarTudo<Bug>((de, ate, contar) =>
    supabase.from("monday_bugs").select(CAMPOS_BUG, contar).eq("em_aberto", true)
      .not("status_correcao", "in", `(${STATUS_CORRIGIDOS.map(s => `"${s}"`).join(",")})`).order("item_id").range(de, ate));
  const vinculos = await porPartes(bugs.map(b => b.item_id), parte => buscarTudo<VinculoBug>((de, ate, contar) =>
    supabase.from("monday_bug_centrais").select(CAMPOS_VINCULO, contar).in("bug_item_id", parte)
      .order("bug_item_id").order("ticket_item_id").order("bandeira").range(de, ate)));
  return { bugs, vinculos };
}

/** Bugs de uma central (ou de toda a rede, quando o código é da matriz). */
export async function carregarBugsDaCentral(bandeira: string): Promise<{ bugs: Bug[]; vinculos: VinculoBug[] }> {
  const codigo = bandeira.trim();
  if (!/^\d+$/.test(codigo)) return { bugs: [], vinculos: [] };
  const vinculos = await buscarTudo<VinculoBug>((de, ate, contar) =>
    supabase.from("monday_bug_centrais").select(CAMPOS_VINCULO, contar)
      .or(`bandeira.eq.${codigo},bandeira_matriz.eq.${codigo}`)
      .order("bug_item_id").order("ticket_item_id").order("bandeira").range(de, ate));
  const bugs = await porPartes([...new Set(vinculos.map(v => v.bug_item_id))], async parte => {
    const { data, error } = await supabase.from("monday_bugs").select(CAMPOS_BUG).in("item_id", parte);
    if (error) throw new Error(error.message);
    return ((data ?? []) as Bug[]).map(b => ({ ...b, em_aberto: b.em_aberto && !STATUS_CORRIGIDOS.includes(b.status_correcao ?? "") }));
  });
  return { bugs, vinculos };
}

/** Quantas centrais (por matriz) cada bug afeta, entre todos os vínculos. */
export async function contarCentraisPorBug(ids: number[]): Promise<Map<number, number>> {
  const mapa = new Map<number, Set<string>>();
  const linhas = await porPartes(ids, parte => buscarTudo<{ bug_item_id: number; bandeira_matriz: string }>((de, ate, contar) =>
    supabase.from("monday_bug_centrais").select("bug_item_id, bandeira_matriz", contar).in("bug_item_id", parte)
      .order("bug_item_id").order("ticket_item_id").order("bandeira").range(de, ate)));
  for (const l of linhas) {
    if (!mapa.has(l.bug_item_id)) mapa.set(l.bug_item_id, new Set());
    mapa.get(l.bug_item_id)!.add(l.bandeira_matriz);
  }
  return new Map([...mapa].map(([k, v]) => [k, v.size]));
}

export async function ultimaSincronizacao(): Promise<string | null> {
  const { data } = await supabase
    .from("monday_sync_runs").select("terminado_em")
    .eq("ok", true).order("terminado_em", { ascending: false }).limit(1);
  return (data?.[0] as { terminado_em: string } | undefined)?.terminado_em ?? null;
}

/** Nome curto do squad (grupo do quadro no Monday): "Squad Entregas" → "Entregas". */
export function nomeSquad(grupo: string | null): string {
  return (grupo ?? "Sem squad").replace(/^squad\s+/i, "").trim() || "Sem squad";
}

/** Agrupa bugs por squad, squads com mais bugs primeiro; dentro, mais graves primeiro. */
export function agruparPorSquad(lista: Bug[]): { squad: string; bugs: Bug[] }[] {
  const grupos = new Map<string, Bug[]>();
  for (const b of lista) {
    const s = nomeSquad(b.grupo);
    if (!grupos.has(s)) grupos.set(s, []);
    grupos.get(s)!.push(b);
  }
  return [...grupos].map(([squad, bugs]) => ({
    squad,
    bugs: bugs.sort((a, b) => Number(b.fora_do_prazo) - Number(a.fora_do_prazo) || ordemImpacto(a.impacto) - ordemImpacto(b.impacto)),
  })).sort((a, b) => b.bugs.length - a.bugs.length || a.squad.localeCompare(b.squad));
}

/** Endereço base do item no Monday (para "Abrir no Monday"); null se não configurado. */
let cacheLink: Promise<string | null> | null = null;
export function carregarLinkMonday(): Promise<string | null> {
  if (!cacheLink) {
    cacheLink = fetch("/api/bugs-config")
      .then(r => (r.ok ? r.json() : { linkBase: null }))
      .then((j: { linkBase?: string | null }) => j.linkBase ?? null)
      .catch(() => { cacheLink = null; return null; });
  }
  return cacheLink;
}

export function formatarDataHora(iso: string | null): string {
  if (!iso) return "ainda não sincronizado";
  return new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
}

// ---------------------------------------------------------------------------
// Resumo de bugs em aberto por código de central, para o selo nas listas de
// clientes e o aviso no perfil. Carrega uma vez por página (cache em memória).

export type ResumoBugs = { abertos: number; foraPrazo: number; graves: number };

let cacheResumo: Promise<Map<string, ResumoBugs>> | null = null;

async function montarResumo(): Promise<Map<string, ResumoBugs>> {
  const { bugs, vinculos } = await carregarBugsAbertos();
  const bugPorId = new Map(bugs.map(b => [b.item_id, b]));
  // código (da própria central ou da matriz da rede) -> ids de bugs em aberto
  const porCodigo = new Map<string, Set<number>>();
  for (const v of vinculos) {
    if (!bugPorId.has(v.bug_item_id)) continue;
    for (const codigo of new Set([v.bandeira, v.bandeira_matriz])) {
      if (!porCodigo.has(codigo)) porCodigo.set(codigo, new Set());
      porCodigo.get(codigo)!.add(v.bug_item_id);
    }
  }
  const resumo = new Map<string, ResumoBugs>();
  for (const [codigo, ids] of porCodigo) {
    const lista = [...ids].map(id => bugPorId.get(id)!);
    resumo.set(codigo, {
      abertos: lista.length,
      foraPrazo: lista.filter(b => b.fora_do_prazo).length,
      graves: lista.filter(b => ehGrave(b.impacto)).length,
    });
  }
  return resumo;
}

export function carregarResumoBugs(): Promise<Map<string, ResumoBugs>> {
  if (!cacheResumo) {
    cacheResumo = montarResumo().catch(() => {
      cacheResumo = null; // tenta de novo na próxima vez
      return new Map<string, ResumoBugs>();
    });
  }
  return cacheResumo;
}

/** Apaga o cache (ex.: depois de "Sincronizar agora"). */
export function limparResumoBugs() {
  cacheResumo = null;
}

export function resumoDaCentral(mapa: Map<string, ResumoBugs>, bandeira: string | null | undefined): ResumoBugs | null {
  const codigo = (bandeira ?? "").trim();
  if (!codigo) return null;
  return mapa.get(codigo) ?? null;
}
