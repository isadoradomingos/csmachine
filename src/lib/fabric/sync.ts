// Atualização diária dos clientes migrados: Lakehouse → tabelas migrados_* (db/migrados.sql).
// Lê tudo antes de gravar. Se a leitura vier incompleta, não grava nada e o CRM fica com os dados de antes.
// Não mexe em migrados_planilha, migrados_concorrentes nem migrados_leituras.

import "server-only";
import { supabaseAdmin } from "@/lib/adminApi";
import { comFabric, FabricErro, type Linha } from "./client";
import {
  COLUNAS_CASOS, COLUNAS_CORRIDAS, cardsPorCodigo, comoUtc, contar, motivosDeSuspeita, previsaoDoCs, termometro, tratarCaso, tratarCorrida,
} from "./regras";

const CASOS = "vw_migracao_casos";
const CORRIDAS = "vw_migracao_corridas";
const CARDS_CS = "bandeira_onboarding_cs_pipe";
const PREVISAO_CS = "em_andamento_migracao_volume_de_corridas_na_plataforma_anterior";

export type ResultadoMigrados = { clientes: number; corridas: number; cardsCs: number; aviso: string | null };

type Tabela = { nome: string; colunas: string[] };

/** Acha a tabela pelo nome, sem depender do schema. */
function acharTabela(catalogo: Linha[], tabela: string): Tabela {
  const colunas = catalogo.filter(l => l.tabela === tabela);
  const schemas = [...new Set(colunas.map(l => String(l.esquema)))];
  if (!schemas.length) throw new FabricErro(`O acesso não enxerga a tabela ${tabela} no Lakehouse.`);
  if (schemas.length > 1) throw new FabricErro(`A tabela ${tabela} existe em mais de um lugar no Lakehouse: ${schemas.join(", ")}.`);
  return { nome: `[${schemas[0]}].[${tabela}]`, colunas: colunas.map(l => String(l.coluna)) };
}

const select = (t: Tabela, colunas: string[]) => `select ${colunas.map(c => `[${c}]`).join(", ")} from ${t.nome}`;

async function lerLakehouse() {
  return comFabric(async consultar => {
    const catalogo = await consultar(
      `select TABLE_SCHEMA as esquema, TABLE_NAME as tabela, COLUMN_NAME as coluna from INFORMATION_SCHEMA.COLUMNS
       where TABLE_NAME in ('${CASOS}', '${CORRIDAS}', '${CARDS_CS}')`,
    );
    const casos = await consultar(select(acharTabela(catalogo, CASOS), COLUNAS_CASOS));
    const corridas = await consultar(select(acharTabela(catalogo, CORRIDAS), COLUNAS_CORRIDAS));

    // Sem os cards do CS o resto ainda vale: segue com um aviso
    try {
      const t = acharTabela(catalogo, CARDS_CS);
      const colTermometro = t.colunas.find(c => c.toLowerCase().includes("termometro"));
      if (!colTermometro || !t.colunas.includes(PREVISAO_CS)) throw new FabricErro(`Falta a coluna do termômetro ou da previsão em ${CARDS_CS}.`);
      const lidos = await consultar(select(t, ["id", "title", "phase", "updated_at", "formulario_abertura_bandeira", colTermometro, PREVISAO_CS]));
      const cards = lidos.map((c): Linha => ({ ...c, termometro: c[colTermometro], previsao: c[PREVISAO_CS] }));
      return { casos, corridas, cards, aviso: null };
    } catch (err) {
      return { casos, corridas, cards: null, aviso: err instanceof Error ? err.message : "Falha ao ler os cards do CS." };
    }
  });
}

/** Tabelas que o acesso enxerga, com os nomes das colunas (sem nenhum dado de cliente). */
export async function listarTabelas(): Promise<Record<string, string[]>> {
  const linhas = await comFabric(consultar => consultar(
    "select TABLE_SCHEMA as esquema, TABLE_NAME as tabela, COLUMN_NAME as coluna from INFORMATION_SCHEMA.COLUMNS",
  ));
  const tabelas: Record<string, string[]> = {};
  for (const l of linhas) (tabelas[`${l.esquema}.${l.tabela}`] ??= []).push(String(l.coluna));
  return tabelas;
}

async function contagemAtual() {
  const [casos, corridas, cs] = await Promise.all([
    supabaseAdmin.from("migrados_casos").select("origem, grupo, data_ativacao").limit(1000),
    supabaseAdmin.from("migrados_corridas").select("grupo", { count: "exact", head: true }),
    supabaseAdmin.from("migrados_cs").select("codigo_interno", { count: "exact", head: true }),
  ]);
  const erro = casos.error ?? corridas.error ?? cs.error;
  if (erro) throw new Error(`Falha ao ler o CRM: ${erro.message}`);
  return { atual: contar(casos.data ?? [], corridas.count ?? 0), cs: cs.count ?? 0 };
}

/** Grava as linhas e depois apaga as que não vieram nesta leitura. */
async function substituir(tabela: string, linhas: Linha[], chave: string, agora: string) {
  for (let i = 0; i < linhas.length; i += 500) {
    const lote = linhas.slice(i, i + 500).map(l => ({ ...l, sincronizado_em: agora }));
    const { error } = await supabaseAdmin.from(tabela).upsert(lote, { onConflict: chave });
    if (error) throw new Error(`Falha ao gravar ${tabela}: ${error.message}`);
  }
  const { error } = await supabaseAdmin.from(tabela).delete().lt("sincronizado_em", agora);
  if (error) throw new Error(`Falha ao limpar ${tabela}: ${error.message}`);
}

export async function sincronizarMigrados(): Promise<ResultadoMigrados> {
  const lido = await lerLakehouse();
  const casos = lido.casos.map(tratarCaso).filter(c => c.id_caso);
  const corridas = lido.corridas.map(tratarCorrida).filter(c => c.grupo != null && c.mes_ref);

  const { atual, cs: csAtuais } = await contagemAtual();
  const suspeitas = motivosDeSuspeita(contar(casos, corridas.length), atual);
  if (!casos.length) suspeitas.push("não veio nenhum cliente");
  if (suspeitas.length) throw new FabricErro(`Leitura incompleta do Lakehouse, nada foi gravado (${suspeitas.join("; ")}).`);

  const agora = new Date().toISOString();
  await substituir("migrados_corridas", corridas, "grupo,mes_ref", agora);
  await substituir("migrados_casos", casos, "id_caso", agora);

  let aviso = lido.aviso, cardsCs = 0;
  if (lido.cards) {
    const codigos = new Set(casos.map(c => String(c.codigo_interno ?? "")).filter(Boolean));
    const linhas = [...cardsPorCodigo(lido.cards, codigos)].map(([codigo_interno, c]) => ({
      codigo_interno,
      id_card_cs: c.id == null ? null : String(c.id),
      fase_cs: c.phase ?? null,
      termometro_original: String(c.termometro ?? "") || null,
      termometro_migracao: termometro(c.termometro),
      previsao_cs_original: String(c.previsao ?? "").trim() || null,
      previsao_cs: previsaoDoCs(c.previsao),
      atualizado_em: comoUtc(c.updated_at),
    }));
    if (linhas.length < csAtuais * 0.5) aviso = `Os cards do CS vieram incompletos (${linhas.length} de ${csAtuais}) e ficaram como estavam.`;
    else { await substituir("migrados_cs", linhas, "codigo_interno", agora); cardsCs = linhas.length; }
  }
  return { clientes: casos.length, corridas: corridas.length, cardsCs, aviso };
}
