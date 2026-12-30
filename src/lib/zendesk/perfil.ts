// Tickets do Suporte Técnico de uma central, lidos do que a rotina diária já guardou (sem chamar o Zendesk).

import "server-only";
import { supabaseAdmin } from "@/lib/adminApi";
import { GRUPO_SUPORTE } from "@/lib/zendesk/sync";
import type { TicketsDaCentral } from "@/lib/tickets";

const MAXIMO = 1000;
const limpo = (c: string | null) => (c ?? "").trim().replace(/^0+(?=\d)/, "");
const falha = (e: { message: string } | null) => { if (e) throw new Error(e.message); };

export async function ticketsDaCentral(clienteId: string): Promise<TicketsDaCentral> {
  const [{ data: c, error }, leitura] = await Promise.all([
    supabaseAdmin.from("clients").select("bandeira, rede, tipo_central").eq("id", clienteId).maybeSingle(),
    supabaseAdmin.from("zendesk_leitura").select("terminou_em").maybeSingle(),
  ]);
  falha(error); falha(leitura.error);
  const sub = process.env.ZENDESK_SUBDOMAIN?.trim().toLowerCase() ?? "";
  const vazio: TicketsDaCentral = {
    tickets: [], total: 0, atualizadoEm: leitura.data?.terminou_em ?? null,
    link: /^[a-z0-9-]+$/.test(sub) ? `https://${sub}.zendesk.com/agent/tickets/` : null,
  };
  const codigo = limpo(c?.bandeira ?? null);
  if (!/^\d+$/.test(codigo)) return vazio;

  // A principal mostra também os tickets das filiais, como nas abas Bugs e Pesquisas
  const codigos = new Set([codigo]);
  if (c?.tipo_central === "Principal" && c.rede?.trim()) {
    const filiais = await supabaseAdmin.from("clients").select("bandeira").eq("rede", c.rede).eq("tipo_central", "Filial").limit(500);
    falha(filiais.error);
    for (const f of filiais.data ?? []) if (/^\d+$/.test(limpo(f.bandeira))) codigos.add(limpo(f.bandeira));
  }
  const orgs = await supabaseAdmin.from("zendesk_organizacoes").select("id, codigo").in("codigo", [...codigos]);
  falha(orgs.error);
  if (!orgs.data?.length) return vazio;
  const codigoDaOrg = new Map(orgs.data.map(o => [Number(o.id), o.codigo as string]));
  const r = await supabaseAdmin.from("zendesk_tickets").select("id, organizacao_id, assunto, status, criado_em, atualizado_em", { count: "exact" })
    .in("organizacao_id", [...codigoDaOrg.keys()]).eq("grupo_id", GRUPO_SUPORTE).neq("status", "deleted").order("criado_em", { ascending: false }).order("id").limit(MAXIMO);
  falha(r.error);
  return {
    ...vazio, total: r.count ?? 0,
    tickets: (r.data ?? []).map(({ organizacao_id, ...t }) => ({ ...t, codigo: codigoDaOrg.get(Number(organizacao_id)) ?? codigo })),
  };
}
