// Traz os tickets do Zendesk para o Health Score e para o perfil do cliente. Só leitura, e só número, organização,
// grupo, situação, datas e, no Suporte Técnico, o assunto. Conversa e dados de quem abriu nunca são guardados.

import "server-only";
import { supabaseAdmin } from "@/lib/adminApi";
import { lerZendesk, ZendeskEmPausa } from "@/lib/zendesk/client";
import { varrer, type Leitura, type PaginaZendesk, type TicketZendesk } from "@/lib/zendesk/varredura";

const INICIO = "2026-09-01T03:00:00Z"; // três meses completos antes de dezembro
/** O grupo do Suporte Técnico. É o único que conta no Health Score: mensagens em massa, CS e jurídico ficam de fora. */
export const GRUPO_SUPORTE = 53435252801179;
const PRAZO_MS = 70_000;
/** Quanto a leitura espera se a conta do Zendesk estiver com muito uso, antes de deixar o resto para a próxima vez. */
const ESPERA_MS = 70_000;
const ORG_VALE_MS = 7 * 86_400_000;

type Organizacao = { id: number; external_id: string | null; organization_fields?: Record<string, unknown> | null };
const falha = (oQue: string, e: { message: string } | null) => { if (e) throw new Error(`Falha ao ${oQue}: ${e.message}`); };

/** Código da central: o campo próprio da organização; sem ele, o ID externo. */
function codigoDa(o: Organizacao): string | null {
  for (const v of [o.organization_fields?.org_codigo_central, o.external_id]) {
    const c = String(v ?? "").trim().replace(/^0+(?=\d)/, "");
    if (/^\d{1,8}$/.test(c)) return c;
  }
  return null;
}

/** Lê as organizações que ainda não conhece ou que leu há mais de 7 dias. */
async function atualizarOrganizacoes(ids: number[]) {
  if (!ids.length) return;
  const { data, error } = await supabaseAdmin.from("zendesk_organizacoes").select("id").in("id", ids).gte("lida_em", new Date(Date.now() - ORG_VALE_MS).toISOString());
  falha("ler as organizações", error);
  const conhecidas = new Set((data ?? []).map(o => Number(o.id))), faltam = ids.filter(i => !conhecidas.has(i));
  if (!faltam.length) return;
  const { organizations } = await lerZendesk<{ organizations: Organizacao[] }>(`/api/v2/organizations/show_many.json?ids=${faltam.join(",")}`, ESPERA_MS);
  const lida_em = new Date().toISOString();
  falha("gravar as organizações", (await supabaseAdmin.from("zendesk_organizacoes").upsert(organizations.map(o => ({ id: o.id, codigo: codigoDa(o), lida_em })))).error);
}

async function gravar(tickets: TicketZendesk[]) {
  await atualizarOrganizacoes([...new Set(tickets.map(t => t.organization_id).filter((i): i is number => i != null))]);
  falha("gravar os tickets", (await supabaseAdmin.from("zendesk_tickets").upsert(tickets.map(t => ({
    id: t.id, organizacao_id: t.organization_id, grupo_id: t.group_id, status: t.status, assunto: t.group_id === GRUPO_SUPORTE ? (t.subject ?? "").trim().slice(0, 300) : null, criado_em: t.created_at, atualizado_em: t.updated_at,
  })))).error);
}

/** Traz o assunto dos tickets de suporte guardados antes de o CRM mostrar a lista no perfil. Devolve quantos faltam. */
async function completarAssuntos(prazo: number): Promise<number> {
  const faltam = () => supabaseAdmin.from("zendesk_tickets").select("id", { count: "exact" }).eq("grupo_id", GRUPO_SUPORTE).is("assunto", null).order("criado_em", { ascending: false }).limit(100);
  for (;;) {
    const { data, count, error } = await faltam();
    falha("ver quais tickets estão sem assunto", error);
    const ids = (data ?? []).map(t => Number(t.id));
    if (!ids.length || Date.now() >= prazo) return count ?? 0;
    const { tickets } = await lerZendesk<{ tickets: TicketZendesk[] }>(`/api/v2/tickets/show_many.json?ids=${ids.join(",")}`, ESPERA_MS);
    if (tickets.length) await gravar(tickets);
    // Ticket que o Zendesk não devolve mais (apagado): fica sem assunto e não é pedido de novo
    const vieram = new Set(tickets.map(t => t.id)), sumiram = ids.filter(id => !vieram.has(id));
    if (sumiram.length) falha("marcar os tickets apagados", (await supabaseAdmin.from("zendesk_tickets").update({ assunto: "" }).in("id", sumiram)).error);
  }
}

export async function sincronizarTickets() {
  const prazo = Date.now() + PRAZO_MS;
  const { data, error } = await supabaseAdmin.from("zendesk_leitura").select("lido_ate, cursor, parar_em, comecou_em, terminou_em").maybeSingle();
  falha("ler a situação da leitura", error);
  const leitura: Leitura = data ?? { lido_ate: null, cursor: null, parar_em: null, comecou_em: null, terminou_em: null };
  let pausa: string | null = null;
  const r = await varrer(leitura, INICIO, prazo, {
    agora: Date.now,
    ler: cursor => lerZendesk<PaginaZendesk>(`/api/v2/tickets.json?sort=-updated_at&page[size]=100${cursor ? `&page[after]=${encodeURIComponent(cursor)}` : ""}`, ESPERA_MS),
    gravar,
    salvar: async l => falha("salvar a situação da leitura", (await supabaseAdmin.from("zendesk_leitura").upsert({ id: 1, ...l })).error),
  }).catch(err => {
    // Em pausa: o que já foi lido está gravado, e a próxima leitura continua da mesma página
    if (!(err instanceof ZendeskEmPausa)) throw err;
    pausa = err.message;
    return { lidos: 0, completo: false };
  });
  // O principal é a leitura de cima: se faltar assunto ou der erro aqui, a próxima vez completa
  let semAssunto: number | null = null;
  if (r.completo) semAssunto = await completarAssuntos(prazo).catch(err => {
    if (err instanceof ZendeskEmPausa) pausa = err.message;
    else console.error(`[sync-tickets] assuntos: ${err instanceof Error ? err.message : err}`);
    return null;
  });
  return { ...r, pausa, semAssunto, ...(await situacaoTickets()) };
}

/** Totais para conferir a leitura: nenhum ticket aparece. */
export async function situacaoTickets() {
  const tabela = (t: string) => supabaseAdmin.from(t).select("id", { count: "exact", head: true });
  const [tickets, orgs, semCodigo, leitura] = await Promise.all([
    tabela("zendesk_tickets"), tabela("zendesk_organizacoes"), tabela("zendesk_organizacoes").is("codigo", null),
    supabaseAdmin.from("zendesk_leitura").select("lido_ate, terminou_em").maybeSingle(),
  ]);
  for (const x of [tickets, orgs, semCodigo, leitura]) falha("contar os tickets", x.error);
  return { tickets: tickets.count ?? 0, organizacoes: orgs.count ?? 0, organizacoesSemCodigo: semCodigo.count ?? 0, atualizadoEm: leitura.data?.terminou_em ?? null };
}
