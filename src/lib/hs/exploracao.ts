// Consultas de conferência do Health Score no Lakehouse. SÓ LEITURA e só totais por serviço:
// nenhuma central, pessoa, endereço ou conversa aparece no resultado.

import "server-only";
import { comFabric, type Linha } from "@/lib/fabric/client";
import { CENTRAL_EXTERNA } from "@/lib/kpis/conferencia";

const doMes = (coluna: string, mes: string) => {
  const [a, m] = mes.split("-").map(Number), fim = new Date(Date.UTC(a, m, 1)).toISOString().slice(0, 10);
  return `${coluna} >= '${mes}-01' and ${coluna} < '${fim}'`;
};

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
};

export const NOMES_DAS_CONSULTAS = Object.keys(CONSULTAS);

/** Uma consulta por vez, com o tempo que levou. O nome e o mês já chegam conferidos pela rota. */
export async function explorar(nome: string, mes: string): Promise<{ segundos: number; linhas: Linha[] }> {
  const inicio = Date.now();
  const linhas = await comFabric(consultar => consultar(CONSULTAS[nome](mes)));
  return { segundos: Math.round((Date.now() - inicio) / 1000), linhas };
}
