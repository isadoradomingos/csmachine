// Confere a leitura do Zendesk e descobre onde fica o código da central. Não grava nada.
// Só devolve totais e nomes de campos: nenhum assunto, conversa, nome, e-mail ou telefone.

import "server-only";
import { supabaseAdmin } from "@/lib/adminApi";
import { lerZendesk } from "@/lib/zendesk/client";

type Campos = Record<string, unknown> | null | undefined;
type Ticket = { subject: string | null; status: string; organization_id: number | null; requester_id: number; satisfaction_rating?: { score?: string } | null; custom_fields?: { id: number; value: unknown }[] };
type Organizacao = { id: number; name: string; external_id: string | null; organization_fields?: Campos };
type Pessoa = { id: number; name: string; external_id: string | null; organization_id: number | null; user_fields?: Campos };
export type Achado = { lugar: string; n: number };
export type Conferencia = { tickets: number | null; organizacoes: number | null; amostra: number; comOrganizacao: number; comNota: number; status: Achado[]; codigo: Achado[]; avisos: string[] };

async function codigosDoCrm(): Promise<Set<string>> {
  const codigos = new Set<string>();
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabaseAdmin.from("clients").select("bandeira").order("id").range(de, de + 999);
    if (error) throw new Error(`Falha ao ler os clientes: ${error.message}`);
    for (const c of data) if (c.bandeira) codigos.add(String(c.bandeira).trim());
    if (data.length < 1000) return codigos;
  }
}

export async function conferirZendesk(): Promise<Conferencia> {
  const avisos: string[] = [];
  const tentar = <T,>(oQue: string, p: Promise<T>) => p.catch((e: Error) => { avisos.push(`${oQue}: ${e.message}`); return null; });
  // A primeira leitura vem sozinha: se o acesso precisar ser renovado, renova uma vez só
  const { tickets } = await lerZendesk<{ tickets: Ticket[] }>("/api/v2/tickets.json?sort=-updated_at&page[size]=100");
  const ids = (l: (number | null)[]) => [...new Set(l.filter((x): x is number => x != null))].slice(0, 100).join(",");
  const orgs = ids(tickets.map(t => t.organization_id)), pessoas = ids(tickets.map(t => t.requester_id));
  const [codigos, campos, nTickets, nOrgs, o, p] = await Promise.all([
    codigosDoCrm(),
    tentar("Campos do ticket", lerZendesk<{ ticket_fields: { id: number; title: string }[] }>("/api/v2/ticket_fields.json")),
    tentar("Total de tickets", lerZendesk<{ count: { value: number } }>("/api/v2/tickets/count.json")),
    tentar("Total de organizações", lerZendesk<{ count: { value: number } }>("/api/v2/organizations/count.json")),
    orgs ? tentar("Organizações", lerZendesk<{ organizations: Organizacao[] }>(`/api/v2/organizations/show_many.json?ids=${orgs}`)) : null,
    pessoas ? tentar("Solicitantes", lerZendesk<{ users: Pessoa[] }>(`/api/v2/users/show_many.json?ids=${pessoas}`)) : null,
  ]);

  const nomes = new Map((campos?.ticket_fields ?? []).map(c => [c.id, c.title]));
  const org = new Map((o?.organizations ?? []).map(x => [x.id, x])), pessoa = new Map((p?.users ?? []).map(x => [x.id, x]));
  const inteiro = (v: unknown) => v != null && codigos.has(String(v).trim());
  const noTexto = (v: string | null | undefined) => (v?.match(/\d{2,6}/g) ?? []).some(x => codigos.has(x));
  const somar = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  const codigo = new Map<string, number>(), status = new Map<string, number>();
  for (const t of tickets) {
    somar(status, t.status);
    const org1 = t.organization_id ? org.get(t.organization_id) : undefined, quem = pessoa.get(t.requester_id);
    const lugares = new Set<string>();
    for (const c of t.custom_fields ?? []) if (inteiro(c.value)) lugares.add(`Ticket: campo "${nomes.get(c.id) ?? c.id}"`);
    if (noTexto(t.subject)) lugares.add("Ticket: assunto");
    if (inteiro(org1?.external_id)) lugares.add("Organização: ID externo");
    if (noTexto(org1?.name)) lugares.add("Organização: nome");
    for (const [k, v] of Object.entries(org1?.organization_fields ?? {})) if (inteiro(v)) lugares.add(`Organização: campo "${k}"`);
    if (inteiro(quem?.external_id)) lugares.add("Solicitante: ID externo");
    if (noTexto(quem?.name)) lugares.add("Solicitante: nome");
    for (const [k, v] of Object.entries(quem?.user_fields ?? {})) if (inteiro(v)) lugares.add(`Solicitante: campo "${k}"`);
    for (const l of lugares) somar(codigo, l);
  }
  const lista = (m: Map<string, number>) => [...m].map(([lugar, n]) => ({ lugar, n })).sort((a, b) => b.n - a.n);
  return {
    tickets: nTickets?.count.value ?? null, organizacoes: nOrgs?.count.value ?? null, amostra: tickets.length,
    comOrganizacao: tickets.filter(t => t.organization_id).length,
    comNota: tickets.filter(t => ["good", "bad"].includes(t.satisfaction_rating?.score ?? "")).length,
    status: lista(status), codigo: lista(codigo), avisos,
  };
}
