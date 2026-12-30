// Detratores do NPS (notas 0 a 6) e o contato do CS depois da resposta. Só contas, usadas na tela e no servidor.

export type RespostaDetrator = { id: string; nota: number | null; codigo: string | null; codigo_matriz: string | null; respondida_em: string };
export type ClienteDetrator = { id: string; bandeira: string | null; cluster: string | null; csm_id: string | null };
export type ContatoDetrator = { client_id: string; date: string; type: string };
export type Detrator<R, C> = { resposta: R; cliente: C | null; csm: string | null; dias: number | null };

/** Prazo do processo de detratores: dias até o primeiro contato. */
export const PRAZO_CONTATO = 7;

const diaDe = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });

/** Vale o primeiro contato com a central ou com a principal da rede, a partir do dia da resposta. Tentativa sem retorno não conta. */
export function acharDetratores<R extends RespostaDetrator, C extends ClienteDetrator>(respostas: R[], clientes: C[], contatos: ContatoDetrator[]): Detrator<R, C>[] {
  const porCodigo = new Map(clientes.filter(c => c.bandeira).map(c => [c.bandeira!.trim(), c]));
  const datas = new Map<string, string[]>();
  for (const c of contatos) if (c.type !== "tentativa") datas.set(c.client_id, [...(datas.get(c.client_id) ?? []), c.date.slice(0, 10)]);
  return respostas.filter(r => r.nota != null && r.nota <= 6).map(r => {
    const cliente = porCodigo.get(r.codigo ?? "") ?? null, principal = porCodigo.get(r.codigo_matriz ?? "") ?? null;
    const dia = diaDe(r.respondida_em);
    const primeiro = [cliente, principal].flatMap(c => (c ? datas.get(c.id) ?? [] : [])).filter(d => d >= dia).sort()[0];
    return {
      resposta: r, cliente, csm: cliente?.csm_id ?? principal?.csm_id ?? null,
      dias: primeiro ? Math.round((Date.parse(primeiro) - Date.parse(dia)) / 86_400_000) : null,
    };
  });
}
