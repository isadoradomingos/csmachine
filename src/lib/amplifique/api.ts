// Leitura das respostas de pesquisa (NPS, suporte etc.) na Amplifique.me.
// O token também consegue disparar pesquisas para clientes: aqui só se usa a lista de respostas.
// Doc: https://ajuda.amplifique.me/api-reference/listar-respostas

const LISTAR = "https://api.amplifique.me/partners/cf/answers";
const POR_PAGINA = 500;

export type RespostaPesquisa = {
  _id: string;
  _survey?: string | { _id?: string; name?: string; title?: string } | null;
  answered_at?: string | null; finalized_at?: string | null; created_at?: string | null; finalized?: boolean; deleted?: boolean;
  answers?: { type?: string; answer?: unknown; isMainMetric?: boolean; internal_name?: string }[];
  custom_fields?: Record<string, unknown> | null;
  customer?: { custom_fields?: Record<string, unknown> | null } | null;
};
type Pagina = { data?: RespostaPesquisa[]; total?: number };

const dataBr = (d: Date) => d.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" });

/** Aceita o token puro, com "Bearer" na frente ou dentro do endereço que a tela da Amplifique.me mostra. */
function lerToken(): string {
  const colado = process.env.AMPLIFIQUE_TOKEN?.trim().replace(/^["']|["']$/g, "");
  if (!colado) throw new Error("Falta a variável AMPLIFIQUE_TOKEN no Vercel.");
  const token = (/access_token=([^&\s]+)/.exec(colado)?.[1] ?? colado).replace(/^Bearer(\s|\+|%20)+/i, "");
  if (/\.\.\.|…|\*|•/.test(token)) throw new Error("O token salvo no Vercel está cortado (tem \"...\" ou \"*\" no meio). Copie o valor inteiro e salve de novo.");
  if (!/^[\x21-\x7e]+$/.test(token)) throw new Error("O token salvo no Vercel tem espaço ou caractere estranho no meio. Copie e salve de novo.");
  return token;
}

/** Todas as respostas entre as duas datas. */
export async function lerRespostas(inicio: Date, fim: Date): Promise<{ total: number; respostas: RespostaPesquisa[] }> {
  const token = lerToken();
  let autorizacao = token;

  const respostas = new Map<string, RespostaPesquisa>();
  let total = 0;
  for (let page = 0; page < 100; page++) {
    const url = new URL(LISTAR);
    url.search = new URLSearchParams({
      start: dataBr(inicio), end: dataBr(fim), limit: String(POR_PAGINA), page: String(page),
      only_finalized: "all", include_survey: "true",
    }).toString();
    const pedir = () => fetch(url, { method: "POST", headers: { Authorization: autorizacao }, cache: "no-store", signal: AbortSignal.timeout(20_000) });
    let r = await pedir();
    // A documentação mostra o token puro e também com "Bearer".
    if (r.status === 401 && autorizacao === token) {
      autorizacao = `Bearer ${token}`;
      r = await pedir();
    }
    if (!r.ok) throw new Error(`A Amplifique.me respondeu ${r.status}${r.status === 401 || r.status === 403 ? `: o token não foi aceito (o valor salvo tem ${token.length} caracteres)` : ""}.`);
    const lida = (await r.json()) as Pagina;
    if (!Array.isArray(lida.data)) throw new Error(`Resposta inesperada da Amplifique.me (campos: ${Object.keys(lida).join(", ")}).`);
    lida.data.forEach(x => respostas.set(x._id, x));
    total = lida.total ?? respostas.size;
    // O campo "pages" deles não conta a última página; por isso a parada é pelo tamanho da página.
    if (lida.data.length < POR_PAGINA) break;
  }
  return { total, respostas: [...respostas.values()] };
}
