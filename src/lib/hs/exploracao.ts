// Consultas de conferência do Health Score no Lakehouse. SÓ LEITURA e só totais, por serviço
// ou por central: nenhum passageiro, motorista, endereço ou conversa aparece no resultado.

import "server-only";
import { comFabric, type Linha } from "@/lib/fabric/client";
import { CENTRAL_EXTERNA } from "@/lib/kpis/conferencia";

const doMes = (coluna: string, mes: string) => {
  const [a, m] = mes.split("-").map(Number), fim = new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 10);
  return `${coluna} >= '${mes}-01' and ${coluna} < '${fim}'`;
};

const porCentral = (coluna: string, mes: string) => `select s.${coluna} as id, count_big(*) as total, sum(case when s.status_solicitacao = 'Finalizada' then 1 else 0 end) as finalizadas,
    sum(case when s.status_solicitacao = 'Finalizada' then cast(s.quantidade_paradas as bigint) else 0 end) as paradas,
    count(distinct s.taxista_id) as motoristas, count(distinct case when s.status_solicitacao = 'Finalizada' then s.taxista_id end) as motoristas_fim,
    count(distinct s.cliente_id) as passageiros, count(distinct case when s.status_solicitacao = 'Finalizada' then s.cliente_id end) as passageiros_fim,
    count(distinct s.empresa_id) as empresas, count(distinct case when s.status_solicitacao = 'Finalizada' then s.empresa_id end) as empresas_fim
  from silver.solicitacao s where ${doMes("s.data_hora_solicitacao", mes)} group by s.${coluna}`;

const CONSULTAS: Record<string, (mes: string) => string> = {
  situacoesDaSolicitacao: mes => `select b.tipo_bandeira_servico as servico, s.status_solicitacao as situacao, count_big(*) as n, count(distinct s.bandeira_corrida_id) as centrais,
      sum(cast(s.quantidade_paradas as bigint)) as paradas, sum(case when s.empresa_id is not null then 1 else 0 end) as de_empresa, sum(case when s.final_corrida is not null then 1 else 0 end) as com_final
    from silver.solicitacao s join silver.bandeira b on b.id = s.bandeira_corrida_id where ${doMes("s.data_hora_solicitacao", mes)} group by b.tipo_bandeira_servico, s.status_solicitacao`,
  // Soma do que cada central tem de pessoas e empresas diferentes no mês, com e sem corrida terminada
  distintosPorCentral: mes => `select servico, count(*) as centrais, sum(mot) as motoristas, sum(mot_fim) as motoristas_fim, sum(pas) as passageiros, sum(pas_fim) as passageiros_fim, sum(emp) as empresas, sum(emp_fim) as empresas_fim
    from (select b.tipo_bandeira_servico as servico, s.bandeira_corrida_id, count(distinct s.taxista_id) as mot, count(distinct case when s.final_corrida is not null then s.taxista_id end) as mot_fim,
        count(distinct s.cliente_id) as pas, count(distinct case when s.final_corrida is not null then s.cliente_id end) as pas_fim,
        count(distinct s.empresa_id) as emp, count(distinct case when s.final_corrida is not null then s.empresa_id end) as emp_fim
      from silver.solicitacao s join silver.bandeira b on b.id = s.bandeira_corrida_id where ${doMes("s.data_hora_solicitacao", mes)} group by b.tipo_bandeira_servico, s.bandeira_corrida_id) t group by servico`,
  tiposDePagamento: () => `select t.id, t.nome, t.tipo, p.ativo, count(distinct p.bandeira_id) as centrais, count(*) as linhas
    from silver.tipo_pagamento t left join silver.tipo_pagamento_bandeira p on p.tipo_pagamento_id = t.id group by t.id, t.nome, t.tipo, p.ativo`,
  historicoDeStatus: mes => `select b.tipo_bandeira_servico as servico, h.status_bandeira as situacao, count(*) as n, count(distinct h.bandeira_id) as centrais
    from silver.historico_status_bandeira h join silver.bandeira b on b.id = h.bandeira_id where ${CENTRAL_EXTERNA} and ${doMes("h.data_hora", mes)} group by b.tipo_bandeira_servico, h.status_bandeira`,
  desafiosDeMotorista: mes => `select b.tipo_bandeira_servico as servico, d.ativo, count(*) as n, count(distinct d.bandeira_id) as centrais,
      count(distinct case when ${doMes("d.data_hora_inicio_desafio", mes)} then d.bandeira_id end) as iniciados_no_mes
    from silver.desafio_taxista d join silver.bandeira b on b.id = d.bandeira_id where d.data_hora_fim_desafio >= '${mes}-01' group by b.tipo_bandeira_servico, d.ativo`,
  desafiosDePassageiro: mes => `select b.tipo_bandeira_servico as servico, d.ativo, count(*) as n, count(distinct d.bandeira_id) as centrais,
      count(distinct case when ${doMes("d.data_hora_inicio", mes)} then d.bandeira_id end) as iniciados_no_mes
    from silver.desafio_cliente d join silver.bandeira b on b.id = d.bandeira_id where d.data_hora_fim >= '${mes}-01' group by b.tipo_bandeira_servico, d.ativo`,
  configuracoes: () => `select b.status_bandeira as situacao, cast(b.reabrir_cancelamento_taxista as varchar(20)) as reabrir, cast(c.permitir_redistribuir_pendente as varchar(20)) as redistribuir,
      count(*) as n, count(distinct b.id) as centrais
    from silver.bandeira b left join silver.bandeira_configuracao c on c.bandeira_id = b.id where ${CENTRAL_EXTERNA} group by b.status_bandeira, cast(b.reabrir_cancelamento_taxista as varchar(20)), cast(c.permitir_redistribuir_pendente as varchar(20))`,
  cidades: () => `select cast(c.tem_99 as varchar(20)) as tem_99, cast(c.tem_uber as varchar(20)) as tem_uber, count(*) as cidades, sum(case when c.populacao is null then 1 else 0 end) as sem_populacao,
      max(cast(c.populacao as float)) as maior_populacao, max(cast(c.densidade_demografica as float)) as maior_densidade from silver.cidade c group by cast(c.tem_99 as varchar(20)), cast(c.tem_uber as varchar(20))`,
  planos: () => `select b.status_bandeira as situacao, b.tipo_bandeira_servico as servico, b.tipo_licenca as plano, count(*) as n from silver.bandeira b where ${CENTRAL_EXTERNA} and b.status_bandeira <> 'Desativada'
    group by b.status_bandeira, b.tipo_bandeira_servico, b.tipo_licenca`,
  cobranca: mes => `select b.tipo_bandeira_servico as servico, count(distinct f.bandeira_id) as centrais, count(*) as linhas, sum(cast(f.quant_corridas_totais as float)) as totais, sum(cast(f.quant_corridas_finalizadas as float)) as finalizadas,
      sum(cast(f.quant_corridas_perdidas as float)) as perdidas, sum(cast(f.quant_paradas_adicionais as float)) as paradas_adicionais, sum(cast(f.quant_taxistas as float)) as motoristas
    from silver.fin_cobranca_bandeira f join silver.bandeira b on b.id = f.bandeira_id where f.ano = ${Number(mes.slice(0, 4))} and f.mes = ${Number(mes.slice(5))} group by b.tipo_bandeira_servico`,
  // ── Por central (id da bandeira), para comparar com a planilha ──
  solicitacoesPorCentral: mes => porCentral("bandeira_corrida_id", mes),
  chamadasPorCentral: mes => porCentral("bandeira_chamada_id", mes),
  cobrancaPorCentral: mes => `select f.bandeira_id as id, f.quant_corridas_totais as totais, f.quant_corridas_finalizadas as finalizadas, f.quant_corridas_perdidas as perdidas,
      f.quant_paradas_adicionais as paradas, f.quant_taxistas as motoristas, f.quant_corridas_transbordo_finalizadas as transbordo
    from silver.fin_cobranca_bandeira f where f.ano = ${Number(mes.slice(0, 4))} and f.mes = ${Number(mes.slice(5))}`,
  suspensoesPorCentral: mes => `select h.bandeira_id as id, sum(case when h.status_bandeira = 'Suspensa' then 1 else 0 end) as suspensoes, count(*) as registros
    from silver.historico_status_bandeira h where ${doMes("h.data_hora", mes)} group by h.bandeira_id`,
  desafiosPorCentral: mes => {
    const [a, m] = mes.split("-").map(Number), fim = new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 10);
    return `select d.bandeira_id as id, count(*) as vigentes, sum(case when d.ativo = 1 then 1 else 0 end) as vigentes_ativos, sum(case when ${doMes("d.data_hora_inicio_desafio", mes)} then 1 else 0 end) as iniciados
      from silver.desafio_taxista d where d.data_hora_inicio_desafio < '${fim}' and d.data_hora_fim_desafio >= '${mes}-01' group by d.bandeira_id`;
  },
  funcionalidadesPorCentral: () => `select b.id, cast(b.reabrir_cancelamento_taxista as int) as reabrir, max(cast(c.permitir_redistribuir_pendente as int)) as redistribuir,
      string_agg(cast(case when p.ativo = 1 then p.tipo_pagamento_id end as varchar(10)), ',') as pagamentos
    from silver.bandeira b left join silver.bandeira_configuracao c on c.bandeira_id = b.id left join silver.tipo_pagamento_bandeira p on p.bandeira_id = b.id
    where b.status_bandeira <> 'Desativada' group by b.id, b.reabrir_cancelamento_taxista`,
};

export const NOMES_DAS_CONSULTAS = Object.keys(CONSULTAS);

/** Uma consulta por vez, com o tempo que levou. O nome e o mês já chegam conferidos pela rota. */
export async function explorar(nome: string, mes: string): Promise<{ segundos: number; linhas: Linha[] }> {
  const inicio = Date.now();
  const linhas = await comFabric(consultar => consultar(CONSULTAS[nome](mes)));
  return { segundos: Math.round((Date.now() - inicio) / 1000), linhas };
}
