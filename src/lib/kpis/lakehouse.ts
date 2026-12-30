// KPIs de churn e de corridas que saem do Lakehouse. Só os que bateram com a planilha da área na conferência
// de jan a nov de 2026 (ver conferencia.ts). Lê só totais por mês, de nenhuma central em particular.

import "server-only";
import { comFabric, type Linha } from "@/lib/fabric/client";
import { mesAnterior, type ServicoKpi } from "@/lib/kpis";
import { CENTRAL_EXTERNA, PRINCIPAL, mesSql } from "@/lib/kpis/conferencia";

const DESDE = "2026-01";
const servicoDe = (tipo: unknown): ServicoKpi => (tipo === "Entrega" ? "Entregas" : "Mobilidade");
type LinhaKpi = { mes: string; servico: ServicoKpi; indicador: string; valor: number };

export async function calcularLakehouse(mesAtual: string): Promise<LinhaKpi[]> {
  const [cancelamentos, corridas] = await comFabric(async consultar => [
    await consultar(`select ${mesSql("b.data_cancelamento")} as mes, b.tipo_bandeira_servico as servico, b.tipo_cancelamento as tipo, count(*) as n
      from silver.bandeira b where ${CENTRAL_EXTERNA} and ${PRINCIPAL} and ${mesSql("b.data_cancelamento")} >= '${DESDE}'
      group by ${mesSql("b.data_cancelamento")}, b.tipo_bandeira_servico, b.tipo_cancelamento`),
    await consultar(`select f.ano, f.mes, sum(cast(f.quant_corridas_finalizadas as float)) as finalizadas, sum(cast(f.quant_corridas_perdidas as float)) as perdidas
      from silver.fin_cobranca_bandeira f join silver.bandeira b on b.id = f.bandeira_id
      where f.ano >= ${DESDE.slice(0, 4)} and b.tipo_bandeira_servico <> 'Entrega' group by f.ano, f.mes`),
  ]);
  // Lakehouse vazio é falha de carga lá, não mês sem cancelamento
  if (!cancelamentos.length || !corridas.length) throw new Error("O Lakehouse não devolveu os dados de churn ou de corridas.");
  return [...linhasDeChurn(cancelamentos, mesAtual), ...linhasDeCorridas(corridas, mesAtual)];
}

/** Todo mês e serviço ganha valor, mesmo zero, para um cancelamento desfeito não deixar número antigo. */
function linhasDeChurn(cancelamentos: Linha[], mesAtual: string): LinhaKpi[] {
  const linhas: LinhaKpi[] = [];
  for (let mes = mesAtual; mes >= DESDE; mes = mesAnterior(mes)) {
    for (const servico of ["Mobilidade", "Entregas"] as const) {
      const doMes = cancelamentos.filter(c => c.mes === mes && servicoDe(c.servico) === servico);
      const contar = (tipo?: RegExp) => doMes.reduce((s, c) => s + (!tipo || tipo.test(String(c.tipo ?? "")) ? Number(c.n) : 0), 0);
      const valores = { logo_churn: contar(), churn_pedido: contar(/a pedido/i), churn_inadimplencia: contar(/inadimpl/i) };
      linhas.push(...Object.entries(valores).map(([indicador, valor]) => ({ mes: `${mes}-01`, servico, indicador, valor })));
    }
  }
  return linhas;
}

/** O mês só entra depois de fechado: a cobrança do mês atual ainda não tem as corridas. */
function linhasDeCorridas(corridas: Linha[], mesAtual: string): LinhaKpi[] {
  return corridas.flatMap(c => {
    const mes = `${c.ano}-${String(c.mes).padStart(2, "0")}`, finalizadas = Number(c.finalizadas), perdidas = Number(c.perdidas);
    if (mes >= mesAtual || !finalizadas) return [];
    const base = { mes: `${mes}-01`, servico: "Mobilidade" as const };
    return [
      { ...base, indicador: "corridas_finalizadas", valor: finalizadas },
      { ...base, indicador: "corridas_perdidas_pct", valor: Math.round((perdidas / (finalizadas + perdidas)) * 10_000) / 100 },
    ];
  });
}
