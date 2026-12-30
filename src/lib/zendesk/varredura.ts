// Percorre os tickets do Zendesk do atualizado mais recente para o mais antigo, até onde a última leitura parou.
// Não conhece banco nem rede: recebe as funções prontas, para poder ser testado sozinho.

export type TicketZendesk = { id: number; organization_id: number | null; group_id: number | null; status: string; subject?: string | null; created_at: string; updated_at: string };
export type PaginaZendesk = { tickets: TicketZendesk[]; meta: { has_more: boolean; after_cursor: string | null } };
export type Leitura = { lido_ate: string | null; cursor: string | null; parar_em: string | null; comecou_em: string | null; terminou_em: string | null };

type Fontes = {
  ler: (cursor: string | null) => Promise<PaginaZendesk>;
  gravar: (tickets: TicketZendesk[]) => Promise<void>;
  salvar: (l: Leitura) => Promise<void>;
  agora: () => number;
};
/** Volta um pouco além da última leitura, para não perder o que mudou durante ela. */
const FOLGA_MS = 10 * 60_000;

/** Lê até terminar ou até o prazo. Se parar no meio, a próxima chamada continua da mesma página. */
export async function varrer(l: Leitura, inicio: string, prazo: number, { ler, gravar, salvar, agora }: Fontes) {
  let atual: Leitura = l.cursor ? l : {
    ...l, cursor: null, comecou_em: new Date(agora()).toISOString(),
    parar_em: l.lido_ate ? new Date(Date.parse(l.lido_ate) - FOLGA_MS).toISOString() : inicio,
  };
  const parar = Date.parse(atual.parar_em ?? inicio);
  let lidos = 0;
  while (agora() < prazo) {
    const { tickets, meta } = await ler(atual.cursor);
    const novos = tickets.filter(t => Date.parse(t.updated_at) >= parar);
    if (novos.length) await gravar(novos);
    lidos += novos.length;
    const acabou = novos.length < tickets.length || !meta.has_more || !meta.after_cursor;
    atual = acabou
      ? { lido_ate: atual.comecou_em, cursor: null, parar_em: null, comecou_em: null, terminou_em: new Date(agora()).toISOString() }
      : { ...atual, cursor: meta.after_cursor };
    await salvar(atual);
    if (acabou) return { lidos, completo: true };
  }
  return { lidos, completo: false };
}
