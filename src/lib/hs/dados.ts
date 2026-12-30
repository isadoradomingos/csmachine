// Lê tudo o que o Health Score usa: Lakehouse, tickets do Zendesk, NPS e as regras. Não grava nada.
// Só totais por central: nenhum passageiro, motorista ou empresa aparece.

import "server-only";
import { supabaseAdmin } from "@/lib/adminApi";
import { comFabric } from "@/lib/fabric/client";
import { GRUPO_SUPORTE } from "@/lib/zendesk/sync";
import { codigoDe, janela, type DadosHS } from "./entrada";
import type { RegrasHS } from "./regras";

const PAGINA = 1000;
/** O Supabase entrega no máximo 1.000 linhas por vez. */
export async function lerTudo<T>(oQue: string, pagina: (de: number, ate: number) => PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const todos: T[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await pagina(de, de + PAGINA - 1);
    if (error) throw new Error(`Falha ao ler ${oQue}: ${error.message}`);
    const linhas = data as T[];
    todos.push(...linhas);
    if (linhas.length < PAGINA) return todos;
  }
}

export async function lerRegras(referencia: string): Promise<RegrasHS> {
  const { data, error } = await supabaseAdmin.from("hs_regras").select("regras").lte("vigente_desde", referencia).order("vigente_desde", { ascending: false }).limit(1).maybeSingle();
  if (error) throw new Error(`Falha ao ler as regras: ${error.message}`);
  if (!data) throw new Error("As regras do Health Score não estão no banco (tabela hs_regras).");
  return data.regras as RegrasHS;
}

async function lerLakehouse(referencia: string) {
  const meses = janela(referencia), de = `${meses[0]}-01`, ultimo = `${meses[2]}-01`;
  const noMes = (c: string) => `convert(varchar(7), ${c}, 126)`;
  const distintos = (c: string) => `count(distinct case when status_solicitacao = 'Finalizada' then ${c} end)`;
  return comFabric(async consultar => ({
    bandeiras: await consultar(`select id, cod_interno, nome, status_bandeira, bandeira_interna, bandeira_agrupadora_id, cidade_id, tipo_bandeira_servico, tipo_licenca, data_ativacao, reabrir_cancelamento_taxista from silver.bandeira`),
    cidades: await consultar("select id, populacao, densidade_demografica, tem_99, tem_uber from silver.cidade"),
    cobranca: await consultar(`select bandeira_id as id, concat(ano, '-', right(concat('0', mes), 2)) as mes, sum(quant_corridas_totais) as totais, sum(quant_corridas_finalizadas) as finalizadas,
        sum(quant_corridas_perdidas) as perdidas, sum(quant_paradas_adicionais) as paradas
      from silver.fin_cobranca_bandeira where ${meses.map(m => `(ano = ${Number(m.slice(0, 4))} and mes = ${Number(m.slice(5))})`).join(" or ")} group by bandeira_id, ano, mes`),
    pessoas: await consultar(`select bandeira_corrida_id as id, ${noMes("data_hora_solicitacao")} as mes, count(*) as totais, sum(case when status_solicitacao = 'Finalizada' then 1 else 0 end) as finalizadas,
        ${distintos("taxista_id")} as motoristas, ${distintos("cliente_id")} as passageiros, ${distintos("empresa_id")} as empresas
      from silver.solicitacao where data_hora_solicitacao >= '${de}' and data_hora_solicitacao < '${referencia}' group by bandeira_corrida_id, ${noMes("data_hora_solicitacao")}`),
    suspensoes: await consultar(`select bandeira_id as id, count(*) as n from silver.historico_status_bandeira where status_bandeira = 'Suspensa' and data_hora >= '${de}' and data_hora < '${referencia}' group by bandeira_id`),
    desativadas: await consultar(`select distinct bandeira_id as id from silver.historico_status_bandeira where status_bandeira = 'Desativada' and data_hora >= '${de}' and data_hora < '${referencia}'`),
    desafios: await consultar(`select distinct bandeira_id as id from silver.desafio_taxista where data_hora_inicio_desafio < '${referencia}' and data_hora_fim_desafio >= '${ultimo}'`),
    funcionalidades: await consultar(`select b.id, (select max(cast(c.permitir_redistribuir_pendente as int)) from silver.bandeira_configuracao c where c.bandeira_id = b.id) as redistribuir,
        (select string_agg(cast(p.tipo_pagamento_id as varchar(10)), ',') from silver.tipo_pagamento_bandeira p where p.bandeira_id = b.id and p.ativo = 1) as pagamentos
      from silver.bandeira b where b.status_bandeira <> 'Desativada'`),
  }));
}

const PESQUISAS: Record<string, string> = { "NPS - Mobilidade": "Corridas", "NPS - Entregas": "Entregas" };

export async function lerDados(referencia: string): Promise<DadosHS> {
  const de = `${janela(referencia)[0]}-01T03:00:00Z`, ate = `${referencia}T03:00:00Z`;
  const [lake, tickets, respostas, clientes] = await Promise.all([
    lerLakehouse(referencia),
    lerTudo<{ codigo: string; tickets: number }>("os tickets", (a, b) => supabaseAdmin.rpc("zendesk_tickets_por_central", { desde: de, ate, grupo: GRUPO_SUPORTE }).not("codigo", "is", null).order("codigo").range(a, b)),
    lerTudo<{ codigo: string; pesquisa: string; nota: number; respondida_em: string }>("o NPS", (a, b) => supabaseAdmin.from("pesquisa_respostas").select("codigo, pesquisa, nota, respondida_em")
      .in("pesquisa", Object.keys(PESQUISAS)).not("nota", "is", null).not("codigo", "is", null).lt("respondida_em", ate).order("respondida_em", { ascending: false }).order("id").range(a, b)),
    lerTudo<{ bandeira: string | null; cluster: string | null }>("os clientes", (a, b) => supabaseAdmin.from("clients").select("bandeira, cluster").order("id").range(a, b)),
  ]);
  const notas = new Map<string, { nota: number; em: string }[]>();
  for (const r of respostas) {
    const k = `${codigoDe(r.codigo)}|${PESQUISAS[r.pesquisa]}`;
    notas.set(k, [...(notas.get(k) ?? []), { nota: Number(r.nota), em: new Date(r.respondida_em).toISOString() }]);
  }
  return {
    ...lake, notas,
    tickets: new Map(tickets.map(t => [codigoDe(t.codigo), Number(t.tickets)])),
    clusters: new Map(clientes.flatMap(c => (c.bandeira && c.cluster ? [[codigoDe(c.bandeira), c.cluster] as const] : []))),
  };
}
