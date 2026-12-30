// Descobre que tipos de ticket a planilha do Health Score conta. Não grava nada e só devolve totais:
// canal, grupo, formulário, tipo e etiquetas. Nenhum assunto, conversa ou pessoa aparece.

import "server-only";
import { supabaseAdmin } from "@/lib/adminApi";
import { lerZendesk } from "@/lib/zendesk/client";

type Ticket = { created_at: string; type: string | null; group_id: number | null; ticket_form_id?: number | null; brand_id?: number | null; tags?: string[]; via?: { channel?: string }; submitter_id: number; requester_id: number };
const CENTRAIS = 60;

export async function origemDosTickets(de: string, ate: string) {
  const { data: redes, error } = await supabaseAdmin.from("hs_scores").select("codigo_matriz, suporte").eq("tipo", "rede").in("plano", ["Start", "Essencial"]).not("codigo_matriz", "is", null).order("codigo_matriz");
  if (error) throw new Error(`Falha ao ler as redes: ${error.message}`);
  const amostra = [0, 100].flatMap(nota => redes.filter(r => Number(r.suporte) === nota).slice(0, CENTRAIS));
  const { data: orgs, error: e2 } = await supabaseAdmin.from("zendesk_organizacoes").select("id, codigo").in("codigo", amostra.map(r => String(r.codigo_matriz)));
  if (e2) throw new Error(`Falha ao ler as organizações: ${e2.message}`);

  // De cada tipo: [centrais com nota 0 que têm, centrais com nota 100 que têm, tickets nas de nota 0, tickets nas de nota 100]
  const tipos = new Map<string, [number, number, number, number]>();
  const lidas = [0, 0];
  const fila = [...orgs];
  await lerZendesk("/api/v2/users/me.json"); // renova o acesso uma vez só, se precisar
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let o = fila.shift(); o; o = fila.shift()) {
      const codigo = o.codigo, lado = Number(amostra.find(r => String(r.codigo_matriz) === codigo)?.suporte) === 0 ? 0 : 1;
      const { tickets } = await lerZendesk<{ tickets: Ticket[] }>(`/api/v2/organizations/${o.id}/tickets.json?page[size]=100`);
      lidas[lado]++;
      const daqui = new Map<string, number>();
      for (const t of tickets.filter(t => t.created_at >= de && t.created_at < ate)) {
        const chaves = [`canal ${t.via?.channel}`, `grupo ${t.group_id}`, `formulário ${t.ticket_form_id}`, `marca ${t.brand_id}`, `tipo ${t.type}`, `aberto ${t.submitter_id === t.requester_id ? "pelo cliente" : "por outra pessoa"}`,
          `canal ${t.via?.channel} + grupo ${t.group_id}`, ...(t.tags ?? []).map(x => `etiqueta ${x}`)];
        for (const k of new Set(chaves)) daqui.set(k, (daqui.get(k) ?? 0) + 1);
      }
      for (const [k, n] of daqui) {
        const v = tipos.get(k) ?? [0, 0, 0, 0];
        v[lado]++; v[2 + lado] += n;
        tipos.set(k, v);
      }
    }
  }));
  return { lidas, tipos: [...tipos].filter(([, v]) => v[0] + v[1] >= 3).sort((a, b) => b[1][2] + b[1][3] - a[1][2] - a[1][3]).slice(0, 150) };
}
