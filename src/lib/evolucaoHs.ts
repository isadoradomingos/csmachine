// A nota de health score de cada central e de cada rede, mês a mês (tabela hs_evolucao, em db/hs_rodadas.sql).

import { supabase } from "@/lib/supabase";
import { buscarTudo } from "@/lib/base";

export type NotaDoMes = {
  mes: string; tipo: "central" | "rede"; codigo: string; operacao: string; score: number; banda: string;
  painel: number | null; nps: number | null; suporte: number | null; saude_filiais: number | null;
};
const CAMPOS = "mes, tipo, codigo, operacao, score, banda, painel, nps, suporte, saude_filiais";

export const CORES_BANDA: Record<string, string> = { Verde: "#16a34a", Amarelo: "#f59e0b", Vermelho: "#dc2626" };
export const ROTULO_BANDA: Record<string, string> = { Verde: "Saudável", Amarelo: "Em risco", Vermelho: "Crítico" };
/** Quantos pontos a nota precisa mudar de um mês para o outro para virar alerta (queda) ou destaque (subida). */
export const QUEDA_ALERTA = 10;

export const rotuloMes = (mes: string, month: "short" | "long" = "short") =>
  new Date(`${mes.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("pt-BR", month === "short" ? { month, year: "2-digit", timeZone: "UTC" } : { month, year: "numeric", timeZone: "UTC" }).replace(/\. de |\./g, m => (m.length > 1 ? "/" : ""));

/** O mês anterior, no formato AAAA-MM-01. */
export function mesAnterior(mes: string): string {
  const d = new Date(`${mes.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 10);
}

/** As notas das redes no último mês guardado e no mês antes dele. */
export async function carregarDoisMeses(): Promise<{ mes: string | null; notas: NotaDoMes[] }> {
  const { data, error } = await supabase.from("hs_evolucao").select("mes").eq("tipo", "rede").order("mes", { ascending: false }).limit(1);
  if (error) throw new Error(error.message);
  const mes: string | null = data?.[0]?.mes ?? null;
  if (!mes) return { mes, notas: [] };
  const notas = await buscarTudo<NotaDoMes>((de, ate, contar) => supabase.from("hs_evolucao").select(CAMPOS, contar)
    .eq("tipo", "rede").gte("mes", mesAnterior(mes)).order("mes").order("codigo").order("operacao").range(de, ate));
  return { mes, notas };
}

const casas = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
/** O que mais puxou a nota da rede de um mês para o outro, na direção em que ela foi. */
export function maiorMudanca(atual: NotaDoMes, antes: NotaDoMes): string | null {
  const sentido = Math.sign(atual.score - antes.score);
  const partes = ([["Painel", "painel"], ["NPS", "nps"], ["Suporte", "suporte"], ["Filiais", "saude_filiais"]] as const)
    .map(([rotulo, campo]) => ({ rotulo, de: antes[campo], para: atual[campo] }))
    .filter((p): p is { rotulo: "Painel" | "NPS" | "Suporte" | "Filiais"; de: number; para: number } => p.de != null && p.para != null && (p.para - p.de) * sentido > 0)
    .sort((a, b) => Math.abs(b.para - b.de) - Math.abs(a.para - a.de));
  return partes[0] ? `${partes[0].rotulo}: ${casas(partes[0].de)} → ${casas(partes[0].para)}` : null;
}

export type PontoEvolucao = { mes: string; rede: NotaDoMes | null; central: NotaDoMes | null };

/** A linha do tempo de uma central, com os meses sem nota no meio. codigoRede é o código da principal. */
export async function carregarEvolucao(codigo: string, codigoRede: string): Promise<PontoEvolucao[]> {
  const { data, error } = await supabase.from("hs_evolucao").select(CAMPOS).in("codigo", [...new Set([codigo, codigoRede])]).order("mes").limit(1000);
  if (error) throw new Error(error.message);
  const notas = ((data ?? []) as NotaDoMes[]).filter(n => (n.tipo === "rede" ? n.codigo === codigoRede : n.codigo === codigo));
  const pontos: PontoEvolucao[] = [];
  if (!notas.length) return pontos;
  for (let mes = notas[notas.length - 1].mes; mes >= notas[0].mes; mes = mesAnterior(mes)) {
    const doMes = (tipo: string) => notas.find(n => n.mes === mes && n.tipo === tipo) ?? null;
    pontos.unshift({ mes, rede: doMes("rede"), central: doMes("central") });
  }
  return pontos;
}

type LinhaPlanilha = {
  tipo: string; codigo?: string | null; codigo_matriz?: string | null; operacao: string | null; score: number | null; banda: string | null;
  painel?: number | null; nps?: number | null; suporte?: number | null; saude_filiais?: number | null;
};

/** Guarda as notas de uma planilha no mês escolhido (só admin). Importar o mesmo mês de novo substitui. */
export async function gravarEvolucao(mes: string, linhas: LinhaPlanilha[]): Promise<number> {
  const porChave = new Map<string, NotaDoMes>();
  for (const l of linhas) {
    const codigo = (l.codigo_matriz ?? l.codigo ?? "").trim();
    if (!codigo || l.score == null || !l.banda || !(l.banda in CORES_BANDA)) continue;
    const operacao = l.operacao ?? "", chave = `${l.tipo}|${codigo}|${operacao}`;
    if (!porChave.has(chave)) porChave.set(chave, {
      mes, tipo: l.tipo as NotaDoMes["tipo"], codigo, operacao, score: l.score, banda: l.banda,
      painel: l.painel ?? null, nps: l.nps ?? null, suporte: l.suporte ?? null, saude_filiais: l.saude_filiais ?? null,
    });
  }
  const notas = [...porChave.values()];
  if (!notas.length) throw new Error("A planilha não tem nenhuma nota.");
  const apagar = await supabase.from("hs_evolucao").delete().eq("mes", mes);
  if (apagar.error) throw apagar.error;
  for (let i = 0; i < notas.length; i += 500) {
    const { error } = await supabase.from("hs_evolucao").insert(notas.slice(i, i + 500));
    if (error) throw error;
  }
  return notas.length;
}
