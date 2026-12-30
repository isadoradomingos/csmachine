// Conferência do Lakehouse para os KPIs de churn, crescimento e operação. SÓ LEITURA e só totais:
// não devolve nome, código nem contato de nenhuma central. Serve para comparar com a planilha antes de automatizar.

import "server-only";
import { comFabric, type Linha } from "@/lib/fabric/client";

export const PRINCIPAL = "(b.bandeira_agrupadora_id is null or b.bandeira_agrupadora_id = b.id)";
export const CENTRAL_EXTERNA = "coalesce(cast(b.bandeira_interna as varchar(10)), '0') not in ('1', 'true', 'True')";
export const mesSql = (coluna: string) => `convert(varchar(7), try_cast(${coluna} as date), 120)`;
const DESDE = "'2025-10'";

const CONSULTAS: Record<string, string> = {
  situacoes: `select b.status_bandeira, b.tipo_bandeira_servico, count(*) as n, count(b.data_ativacao) as com_ativacao, count(b.data_cancelamento) as com_cancelamento
    from silver.bandeira b where ${CENTRAL_EXTERNA} group by b.status_bandeira, b.tipo_bandeira_servico`,
  tiposDeCancelamento: `select b.tipo_cancelamento, b.motivo_cancelamento, count(*) as n
    from silver.bandeira b where ${CENTRAL_EXTERNA} and ${mesSql("b.data_cancelamento")} >= '2026-01' group by b.tipo_cancelamento, b.motivo_cancelamento`,
  cancelamentos: `select ${mesSql("b.data_cancelamento")} as mes, b.tipo_bandeira_servico as servico, case when ${PRINCIPAL} then 1 else 0 end as principal, b.tipo_cancelamento as tipo,
      count(*) as n, sum(case when datediff(day, try_cast(b.data_ativacao as date), try_cast(b.data_cancelamento as date)) <= 90 then 1 else 0 end) as ate_90,
      sum(case when datediff(day, try_cast(b.data_ativacao as date), try_cast(b.data_cancelamento as date)) <= 180 then 1 else 0 end) as ate_180,
      sum(case when datediff(day, try_cast(b.data_ativacao as date), try_cast(b.data_cancelamento as date)) <= 365 then 1 else 0 end) as ate_365,
      sum(case when b.status_bandeira = 'Desativada' then 1 else 0 end) as desativadas
    from silver.bandeira b where ${CENTRAL_EXTERNA} and ${mesSql("b.data_cancelamento")} >= ${DESDE}
    group by ${mesSql("b.data_cancelamento")}, b.tipo_bandeira_servico, case when ${PRINCIPAL} then 1 else 0 end, b.tipo_cancelamento`,
  ativacoes: `select ${mesSql("b.data_ativacao")} as mes, b.tipo_bandeira_servico as servico, case when ${PRINCIPAL} then 1 else 0 end as principal, count(*) as n
    from silver.bandeira b where ${CENTRAL_EXTERNA} and ${mesSql("b.data_ativacao")} >= ${DESDE}
    group by ${mesSql("b.data_ativacao")}, b.tipo_bandeira_servico, case when ${PRINCIPAL} then 1 else 0 end`,
  desativacoesNoHistorico: `select ${mesSql("h.data_hora")} as mes, b.tipo_bandeira_servico as servico, h.status_bandeira as situacao, count(distinct h.bandeira_id) as n
    from silver.historico_status_bandeira h join silver.bandeira b on b.id = h.bandeira_id
    where ${CENTRAL_EXTERNA} and ${PRINCIPAL} and ${mesSql("h.data_hora")} >= ${DESDE} group by ${mesSql("h.data_hora")}, b.tipo_bandeira_servico, h.status_bandeira`,
  corridas: `select f.ano, f.mes, b.tipo_bandeira_servico as servico, sum(cast(f.quant_corridas_finalizadas as float)) as finalizadas, sum(cast(f.quant_corridas_perdidas as float)) as perdidas,
      sum(cast(f.quant_corridas_totais as float)) as totais, count(distinct f.bandeira_id) as centrais
    from silver.fin_cobranca_bandeira f join silver.bandeira b on b.id = f.bandeira_id where f.ano >= 2026 group by f.ano, f.mes, b.tipo_bandeira_servico`,
  // Parte da cobrança do mês anterior que era das centrais canceladas no mês (só o percentual)
  receitaPerdida: `select f.ano, f.mes, b.tipo_bandeira_servico as servico,
      100 * sum(case when ${mesSql("b.data_cancelamento")} = convert(varchar(7), dateadd(month, 1, datefromparts(f.ano, f.mes, 1)), 120) then cast(f.vl_pagar as float) else 0 end)
        / nullif(sum(cast(f.vl_pagar as float)), 0) as pct
    from silver.fin_cobranca_bandeira f join silver.bandeira b on b.id = f.bandeira_id where f.ano >= 2026 group by f.ano, f.mes, b.tipo_bandeira_servico`,
  funilCs: `select phase as fase, ${mesSql("created_at")} as mes, count(*) as n from silver.bandeira_onboarding_cs_pipe where ${mesSql("created_at")} >= '2026-06' group by phase, ${mesSql("created_at")}`,
  funilCo: `select phase as fase, count(*) as n, count(formulario_abertura_data_da_venda) as com_venda, count(formulario_abertura_data_de_ativacao) as com_ativacao
    from silver.bandeira_onboarding_co_pipe group by phase`,
};

/** Uma consulta que falha não derruba as outras: o erro vem no lugar do resultado. */
export async function conferirLakehouse() {
  return comFabric(async consultar => {
    const saida: Record<string, Linha[] | { erro: string }> = {};
    for (const [nome, sql] of Object.entries(CONSULTAS)) {
      saida[nome] = await consultar(sql).catch((e: Error) => ({ erro: e.message.slice(0, 300) }));
    }
    return saida;
  });
}
