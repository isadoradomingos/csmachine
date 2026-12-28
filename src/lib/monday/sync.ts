// Sincronização Monday → Supabase (painel de bugs).
//
// Lê dois quadros do Monday, SÓ LEITURA, e grava uma cópia enxuta no banco do CRM:
// - "Bugs em produção": status da correção, impacto, prazo etc. (sem descrições/evidências)
// - "Tickets suporte": liga cada bug às centrais pelo "Código da bandeira"
//
// Modo incremental (padrão, 2x por dia): pede só os itens atualizados hoje ou ontem.
// Modo completo (semanal e na primeira vez): relê tudo e apaga o que sumiu do Monday.

import "server-only";
import { supabaseAdmin } from "@/lib/adminApi";
import { consultarMonday, MondayErro, type ContadorChamadas } from "./client";

// Títulos das colunas nos quadros do Monday. Os ids são descobertos pelo título,
// então renomear uma coluna lá exige atualizar aqui.
const COL_BUGS = {
  status: "Status da correção",
  impacto: "Impacto",
  modulo: "Módulo",
  prazo: "Prazo",
  resultado: "Resultado",
  dias: "Dias em aberto",
  insercao: "Data da inserção",
  correcao: "Data da correção",
} as const;

const COL_TICKETS = {
  numero: "Número do ticket",
  bandeira: "Código da bandeira",
  bugs: "Bugs em produção",
  notificado: "Cliente notificado",
} as const;

// Status em que o bug já não está em aberto para a central.
// "Corrigido sem deploy" = corrigido no backend, já vale sem publicar nada.
// "Corrigido com reversão" também já está resolvido para o cliente.
const STATUS_FECHADOS = new Set(["Em produção", "Corrigido sem deploy", "Corrigido com reversão", "Arquivado", "Não é bug"]);

const POR_PAGINA = 500;

type ValorColuna = {
  id: string;
  type: string;
  text: string | null;
  display_value?: string | null;
  linked_item_ids?: string[] | null;
  checked?: boolean | null;
};

type ItemMonday = {
  id: string;
  name: string;
  updated_at: string | null;
  group: { title: string } | null;
  column_values: ValorColuna[];
};

type Pagina = { cursor: string | null; items: ItemMonday[] };

const CAMPOS_ITEM = `
  id name updated_at group { title }
  column_values(ids: $cols) {
    id type text
    ... on FormulaValue { display_value }
    ... on MirrorValue { display_value }
    ... on BoardRelationValue { linked_item_ids }
    ... on CheckboxValue { checked }
  }`;

const Q_COLUNAS = `query ($ids: [ID!]) { boards(ids: $ids) { id columns { id title } } }`;

const Q_PRIMEIRA_TODOS = `query ($board: [ID!], $cols: [String!]) {
  boards(ids: $board) { items_page(limit: ${POR_PAGINA}) { cursor items { ${CAMPOS_ITEM} } } }
}`;

const Q_PRIMEIRA_RECENTES = `query ($board: [ID!], $cols: [String!]) {
  boards(ids: $board) {
    items_page(limit: ${POR_PAGINA}, query_params: { rules: [{
      column_id: "__last_updated__", compare_value: ["TODAY", "YESTERDAY"],
      operator: any_of, compare_attribute: "UPDATED_AT"
    }] }) { cursor items { ${CAMPOS_ITEM} } }
  }
}`;

const Q_PROXIMA = `query ($cursor: String!, $cols: [String!]) {
  next_items_page(limit: ${POR_PAGINA}, cursor: $cursor) { cursor items { ${CAMPOS_ITEM} } }
}`;

export type ResultadoSync = {
  modo: "incremental" | "completo";
  bugsLidos: number;
  ticketsLidos: number;
  vinculos: number;
  chamadasApi: number;
};

// ---------------------------------------------------------------------------

function valor(v: ValorColuna | undefined): string {
  if (!v) return "";
  return (v.display_value ?? v.text ?? "").trim();
}

function inteiro(s: string): number | null {
  const m = s.match(/-?\d+/);
  return m ? Number(m[0]) : null;
}

function data(s: string): string | null {
  const m = s.match(/\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : null;
}

/** "3281 / 1583 / 2084" → ["3281","1583","2084"]. Exportada para teste. */
export function separarBandeiras(s: string): string[] {
  return [...new Set((s.match(/\d+/g) ?? []).map(c => c.replace(/^0+(?=\d)/, "")))];
}

function idsPorTitulo(colunas: { id: string; title: string }[], titulos: Record<string, string>) {
  const ids: Record<string, string> = {};
  for (const [chave, titulo] of Object.entries(titulos)) {
    const col = colunas.find(c => c.title.trim().toLowerCase() === titulo.toLowerCase());
    if (!col) throw new MondayErro(`Coluna "${titulo}" não encontrada no quadro.`);
    ids[chave] = col.id;
  }
  return ids;
}

async function lerQuadro(
  boardId: string,
  cols: string[],
  somenteRecentes: boolean,
  contador: ContadorChamadas,
): Promise<ItemMonday[]> {
  const primeira = await consultarMonday<{ boards: { items_page: Pagina }[] }>(
    somenteRecentes ? Q_PRIMEIRA_RECENTES : Q_PRIMEIRA_TODOS,
    { board: [boardId], cols },
    contador,
  );
  const itens = [...(primeira.boards[0]?.items_page.items ?? [])];
  let cursor = primeira.boards[0]?.items_page.cursor ?? null;
  // trava de segurança: no máximo 40 páginas (20 mil itens) por quadro
  for (let i = 0; cursor && i < 40; i++) {
    const prox = await consultarMonday<{ next_items_page: Pagina }>(Q_PROXIMA, { cursor, cols }, contador);
    itens.push(...prox.next_items_page.items);
    cursor = prox.next_items_page.cursor;
  }
  return itens;
}

/** Código da bandeira → código da matriz da rede, pelo Health Score (hs_scores). */
async function mapearMatrizes(codigos: string[]): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  const redePorCodigo = new Map<string, string>();
  for (let i = 0; i < codigos.length; i += 200) {
    const { data } = await supabaseAdmin
      .from("hs_scores").select("codigo, rede")
      .eq("tipo", "central").in("codigo", codigos.slice(i, i + 200));
    for (const r of (data ?? []) as { codigo: string; rede: string | null }[]) {
      if (r.rede) redePorCodigo.set(String(r.codigo), r.rede);
    }
  }
  const redes = [...new Set(redePorCodigo.values())];
  const matrizPorRede = new Map<string, string>();
  for (let i = 0; i < redes.length; i += 200) {
    const { data } = await supabaseAdmin
      .from("hs_scores").select("rede, codigo_matriz")
      .eq("tipo", "rede").in("rede", redes.slice(i, i + 200));
    for (const r of (data ?? []) as { rede: string; codigo_matriz: string | null }[]) {
      if (r.codigo_matriz) matrizPorRede.set(r.rede, String(r.codigo_matriz));
    }
  }
  for (const c of codigos) {
    const rede = redePorCodigo.get(c);
    mapa.set(c, (rede && matrizPorRede.get(rede)) || c);
  }
  return mapa;
}

async function gravarEmLotes(tabela: string, linhas: object[], conflito: string) {
  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await supabaseAdmin.from(tabela).upsert(linhas.slice(i, i + 500), { onConflict: conflito });
    if (error) throw new Error(`Falha ao gravar ${tabela}: ${error.message}`);
  }
}

// ---------------------------------------------------------------------------

export async function sincronizarBugs(forcarCompleto = false): Promise<ResultadoSync> {
  const boardBugs = process.env.MONDAY_BOARD_BUGS_ID;
  const boardTickets = process.env.MONDAY_BOARD_TICKETS_ID;
  if (!boardBugs || !boardTickets) throw new MondayErro("IDs dos quadros do Monday não configurados.");

  // Primeira vez (nenhuma sincronização completa com sucesso) → completo.
  let modo: ResultadoSync["modo"] = forcarCompleto ? "completo" : "incremental";
  if (!forcarCompleto) {
    const { count } = await supabaseAdmin
      .from("monday_sync_runs").select("id", { count: "exact", head: true })
      .eq("modo", "completo").eq("ok", true);
    if (!count) modo = "completo";
  }

  const inicio = new Date().toISOString();
  const { data: run } = await supabaseAdmin
    .from("monday_sync_runs").insert({ modo, iniciado_em: inicio }).select("id").single();
  const contador: ContadorChamadas = { total: 0 };

  try {
    // 1) descobre os ids das colunas pelos títulos (1 chamada para os 2 quadros)
    const quadros = await consultarMonday<{ boards: { id: string; columns: { id: string; title: string }[] }[] }>(
      Q_COLUNAS, { ids: [boardBugs, boardTickets] }, contador,
    );
    const colunasDe = (id: string) => quadros.boards.find(b => String(b.id) === String(id))?.columns ?? [];
    const cb = idsPorTitulo(colunasDe(boardBugs), COL_BUGS);
    const ct = idsPorTitulo(colunasDe(boardTickets), COL_TICKETS);

    const recentes = modo === "incremental";

    // 2) bugs
    const itensBugs = await lerQuadro(boardBugs, Object.values(cb), recentes, contador);
    const linhasBugs = itensBugs.map(it => {
      const v = (chave: keyof typeof COL_BUGS) => valor(it.column_values.find(c => c.id === cb[chave]));
      const status = v("status");
      const resultado = v("resultado");
      return {
        item_id: Number(it.id),
        nome: it.name,
        grupo: it.group?.title ?? null,
        status_correcao: status || null,
        impacto: v("impacto") || null,
        modulo: v("modulo") || null,
        prazo_dias: inteiro(v("prazo")),
        fora_do_prazo: resultado ? /fora/i.test(resultado) : null,
        dias_em_aberto: inteiro(v("dias")),
        data_insercao: data(v("insercao")),
        data_correcao: data(v("correcao")),
        em_aberto: Boolean(status) && !STATUS_FECHADOS.has(status),
        atualizado_monday: it.updated_at,
        sincronizado_em: inicio,
      };
    });
    await gravarEmLotes("monday_bugs", linhasBugs, "item_id");

    // 3) tickets → vínculos bug × central
    const itensTickets = await lerQuadro(boardTickets, Object.values(ct), recentes, contador);
    const brutos: { bug: number; ticket: number; numero: string | null; bandeira: string; notificado: boolean }[] = [];
    for (const it of itensTickets) {
      const col = (chave: keyof typeof COL_TICKETS) => it.column_values.find(c => c.id === ct[chave]);
      const bugs = col("bugs")?.linked_item_ids ?? [];
      const bandeiras = separarBandeiras(valor(col("bandeira")));
      if (!bugs.length || !bandeiras.length) continue;
      const notif = col("notificado");
      const notificado = Boolean(notif?.checked) || /^(v|true|sim)$/i.test(valor(notif));
      for (const bug of bugs) for (const bandeira of bandeiras) {
        brutos.push({ bug: Number(bug), ticket: Number(it.id), numero: valor(col("numero")) || null, bandeira, notificado });
      }
    }

    const matrizes = await mapearMatrizes([...new Set(brutos.map(b => b.bandeira))]);
    const linhasVinculos = brutos.map(b => ({
      bug_item_id: b.bug,
      ticket_item_id: b.ticket,
      numero_ticket: b.numero,
      bandeira: b.bandeira,
      bandeira_matriz: matrizes.get(b.bandeira) ?? b.bandeira,
      cliente_notificado: b.notificado,
      sincronizado_em: inicio,
    }));

    // tickets lidos têm seus vínculos substituídos (um ticket pode ter trocado de bug)
    const ticketsLidos = [...new Set(itensTickets.map(t => Number(t.id)))];
    if (recentes) {
      for (let i = 0; i < ticketsLidos.length; i += 200) {
        await supabaseAdmin.from("monday_bug_centrais").delete().in("ticket_item_id", ticketsLidos.slice(i, i + 200));
      }
    }
    await gravarEmLotes("monday_bug_centrais", linhasVinculos, "bug_item_id,ticket_item_id,bandeira");

    // 4) no modo completo, apaga o que não existe mais no Monday
    if (!recentes) {
      await supabaseAdmin.from("monday_bug_centrais").delete().lt("sincronizado_em", inicio);
      await supabaseAdmin.from("monday_bugs").delete().lt("sincronizado_em", inicio);
    }

    const resultado: ResultadoSync = {
      modo,
      bugsLidos: linhasBugs.length,
      ticketsLidos: ticketsLidos.length,
      vinculos: linhasVinculos.length,
      chamadasApi: contador.total,
    };
    if (run) {
      await supabaseAdmin.from("monday_sync_runs").update({
        terminado_em: new Date().toISOString(), ok: true,
        bugs_lidos: resultado.bugsLidos, tickets_lidos: resultado.ticketsLidos, chamadas_api: contador.total,
      }).eq("id", run.id);
    }
    return resultado;
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 300) : "Erro inesperado";
    if (run) {
      await supabaseAdmin.from("monday_sync_runs").update({
        terminado_em: new Date().toISOString(), ok: false, erro: msg, chamadas_api: contador.total,
      }).eq("id", run.id);
    }
    throw err;
  }
}
