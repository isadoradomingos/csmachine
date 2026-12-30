// Tickets do Zendesk no perfil do cliente. Quem monta a lista é o servidor (src/lib/zendesk/perfil.ts).

import { fetchAdmin } from "@/lib/fetchAdmin";

export type Ticket = { id: number; codigo: string; assunto: string | null; status: string; criado_em: string; atualizado_em: string };
export type TicketsDaCentral = { tickets: Ticket[]; total: number; link: string | null; atualizadoEm: string | null };

export async function carregarTickets(clienteId: string): Promise<TicketsDaCentral> {
  const r = await fetchAdmin("/api/zendesk/tickets", { cliente: clienteId });
  if (!r.ok) throw new Error(`tickets: ${r.status}`);
  return r.json();
}

const STATUS: Record<string, { rotulo: string; cor: string }> = {
  new: { rotulo: "Novo", cor: "bg-amber-100 text-amber-700" },
  open: { rotulo: "Aberto", cor: "bg-red-100 text-red-700" },
  pending: { rotulo: "Aguardando cliente", cor: "bg-blue-100 text-blue-700" },
  hold: { rotulo: "Em espera", cor: "bg-slate-100 text-slate-700" },
  solved: { rotulo: "Resolvido", cor: "bg-green-100 text-green-700" },
  closed: { rotulo: "Fechado", cor: "bg-slate-100 text-slate-600" },
};
export const statusTicket = (s: string) => STATUS[s] ?? { rotulo: s, cor: "bg-slate-100 text-slate-600" };
export const emAndamento = (t: Ticket) => !["solved", "closed"].includes(t.status);
