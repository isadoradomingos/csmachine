// Compara as notas do motor com as da última planilha importada (hs_scores). Só leitura: nenhuma nota do CRM muda.

import "server-only";
import { supabaseAdmin } from "@/lib/adminApi";
import { lerDados, lerRegras, lerTudo } from "./dados";
import { codigoDe, montarEntrada, type ModoHS } from "./entrada";
import { calcularHealthScore, type BandaHS } from "./motor";

type Planilha = Record<string, string | number | null>;
const CRITERIOS_CENTRAL = {
  sub_volume: "volume", sub_queda: "queda", sub_perdidas: "perdidas", sub_equilibrio: "equilibrio", sub_competitivo: "competitivo",
  sub_financeiro: "financeiro", sub_funcionalidades: "funcionalidades", sub_uso: "uso", painel: "painel", volume_medio: "volumeMedio",
} as const;
const CRITERIOS_REDE = { painel: "painel", nps: "nps", suporte: "suporte", saude_filiais: "saudeFiliais", score: "score" } as const;
const casa = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);

/** Quantas batem em cada critério e, das que não batem, até 15 exemplos: [código, planilha, motor]. */
function comparar<T extends { banda: BandaHS }>(notas: T[], planilha: Map<string, Planilha>, chave: (n: T) => string, criterios: Record<string, keyof T>) {
  const pares = notas.flatMap(n => { const p = planilha.get(chave(n)); return p ? [[n, p] as const] : []; });
  const criterio = (coluna: string, campo: keyof T) => {
    const difs: [string, number | null, number | null][] = [];
    for (const [n, p] of pares) {
      const a = p[coluna] == null ? null : Number(p[coluna]), b = casa(n[campo] as number | null);
      const folga = coluna === "volume_medio" ? Math.max(1, (a ?? 0) * 0.01) : 0.11;
      if (a !== b && (a == null || b == null || Math.abs(a - b) > folga)) difs.push([chave(n), a, b]);
    }
    return { iguais: pares.length - difs.length, exemplos: difs.slice(0, 15) };
  };
  const bandas: Record<string, number> = {};
  for (const [n, p] of pares) { const k = `${p.banda} > ${n.banda}`; bandas[k] = (bandas[k] ?? 0) + 1; }
  const trocaram = pares.filter(([n, p]) => p.banda !== n.banda).map(([n, p]) => [chave(n), p.banda, n.banda]);
  return { trocaram, comparadas: pares.length, soNoMotor: notas.length - pares.length, soNaPlanilha: planilha.size - pares.length, bandas, criterios: Object.fromEntries(Object.entries(criterios).map(([c, f]) => [c, criterio(c, f)])) };
}

export async function compararComPlanilha(referencia: string, modo: ModoHS) {
  const inicio = Date.now();
  const [regras, dados, linhas] = await Promise.all([
    lerRegras(referencia), lerDados(referencia),
    lerTudo<Planilha>("as notas da planilha", (a, b) => supabaseAdmin.from("hs_scores").select(["tipo", "codigo", "codigo_matriz", "operacao", "banda", ...new Set([...Object.keys(CRITERIOS_CENTRAL), ...Object.keys(CRITERIOS_REDE)])].join(", ")).order("id").range(a, b)),
  ]);
  const { centrais, filiaisDesativadas, naoAvaliadas } = montarEntrada(dados, referencia, modo);
  const r = calcularHealthScore(centrais, regras, { referencia, filiaisDesativadas, travaDeColapso: true });
  const daPlanilha = (tipo: string, coluna: string) => new Map(linhas.filter(l => l.tipo === tipo && l.banda !== "N/A" && l[coluna]).map(l => [`${codigoDe(l[coluna])}|${l.operacao}`, l]));
  return {
    regras: regras.versao, segundos: Math.round((Date.now() - inicio) / 1000), naoAvaliadas: naoAvaliadas.length,
    centrais: comparar(r.centrais, daPlanilha("central", "codigo"), n => `${n.codigo}|${n.operacao}`, CRITERIOS_CENTRAL),
    redes: comparar(r.redes, daPlanilha("rede", "codigo_matriz"), n => `${n.codigoMatriz}|${n.operacao}`, CRITERIOS_REDE),
    // A rede é de uma operação só: filial de operação diferente da principal é erro de cadastro
    operacaoDiferente: r.redes.filter(n => !n.codigoMatriz).flatMap(n => r.centrais.filter(c => c.rede === n.rede && c.operacao === n.operacao).map(c => c.codigo)),
    travaColapso: r.redes.filter(n => n.travaColapso).length,
  };
}
