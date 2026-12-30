// Pesquisas de satisfação (Amplifique.me): leitura e contas das telas. Dados em db/pesquisas.sql.

import { supabase } from "@/lib/supabase";
import { buscarTudo } from "@/lib/base";

export type Resposta = {
  id: string; pesquisa: string; tipo: string | null; nota: number | null; comentario: string | null;
  codigo: string | null; codigo_matriz: string | null; finalizada: boolean; respondida_em: string; sincronizado_em: string;
};
export const NPS = { Mobilidade: "NPS - Mobilidade", Entregas: "NPS - Entregas" } as const;
export type Servico = keyof typeof NPS;

const COLUNAS = "id, pesquisa, tipo, nota, comentario, codigo, codigo_matriz, finalizada, respondida_em, sincronizado_em";

/** Respostas das duas pesquisas de NPS que têm nota, da mais nova para a mais antiga. */
export const carregarNps = () => buscarTudo<Resposta>((de, ate, contar) =>
  supabase.from("pesquisa_respostas").select(COLUNAS, contar).in("pesquisa", Object.values(NPS)).not("nota", "is", null)
    .order("respondida_em", { ascending: false }).order("id").range(de, ate));

/** Todas as respostas da central e, se ela é a principal da rede, das filiais. */
export async function carregarDaCentral(bandeira: string | null): Promise<Resposta[]> {
  const codigo = (bandeira ?? "").trim();
  if (!/^[\w-]+$/.test(codigo)) return [];
  return buscarTudo<Resposta>((de, ate, contar) =>
    supabase.from("pesquisa_respostas").select(COLUNAS, contar).or(`codigo.eq.${codigo},codigo_matriz.eq.${codigo}`)
      .order("respondida_em", { ascending: false }).order("id").range(de, ate));
}

export type GrupoNps = "Promotor" | "Neutro" | "Detrator";
export const grupoNps = (nota: number): GrupoNps => (nota >= 9 ? "Promotor" : nota >= 7 ? "Neutro" : "Detrator");

export type ResumoNps = { n: number; nps: number | null } & Record<GrupoNps, number>;
/** NPS = % de promotores (9 e 10) menos % de detratores (0 a 6). Cada resposta conta uma vez. */
export function resumirNps(lista: Resposta[]): ResumoNps {
  const r: ResumoNps = { n: 0, nps: null, Promotor: 0, Neutro: 0, Detrator: 0 };
  for (const x of lista) if (x.nota != null) { r.n++; r[grupoNps(x.nota)]++; }
  if (r.n) r.nps = Math.round(((r.Promotor - r.Detrator) / r.n) * 100);
  return r;
}

const mesDe = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 7);
export type MesNps = { mes: string; parcial: boolean } & Record<Servico, number | null> & Record<`n${Servico}`, number>;
/** NPS de cada mês, dos últimos 12 com resposta. */
export function npsPorMes(lista: Resposta[]): MesNps[] {
  const meses = new Map<string, Resposta[]>();
  for (const r of lista) { const m = mesDe(r.respondida_em); meses.set(m, [...(meses.get(m) ?? []), r]); }
  const atual = mesDe(new Date().toISOString());
  return [...meses].sort(([a], [b]) => a.localeCompare(b)).slice(-12).map(([m, rs]) => {
    const [mob, ent] = [NPS.Mobilidade, NPS.Entregas].map(p => resumirNps(rs.filter(r => r.pesquisa === p)));
    const [ano, mes] = m.split("-").map(Number);
    const nome = new Date(ano, mes - 1, 1).toLocaleDateString("pt-BR", { month: "short" }).replace(".", "");
    return { mes: `${nome}/${String(ano).slice(2)}`, parcial: m === atual, Mobilidade: mob.nps, Entregas: ent.nps, nMobilidade: mob.n, nEntregas: ent.n };
  });
}

export const fmtDia = (iso: string) => new Date(iso).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });
