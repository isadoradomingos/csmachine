// Regras de uso da API do Zendesk. O limite de lá é da conta inteira (a partir de 200 chamadas por minuto),
// dividido com o atendimento: o CRM usa só uma fração e para sozinho antes de faltar para os outros.
// Endereço que não está nesta lista não é chamado. Não conhece banco nem rede, para poder ser testado sozinho.

export type Regra = { nome: string; endereco: RegExp; intervaloMs: number; porDia: number };

/** Todas as chamadas somadas: no máximo 30 por minuto e 1.000 por dia, uma de cada vez. */
export const GERAL = { intervaloMs: 2_000, porDia: 1_000 };

export const REGRAS: Regra[] = [
  { nome: "tickets", endereco: /^\/api\/v2\/tickets\.json$/, intervaloMs: 3_000, porDia: 500 },              // 20 por minuto (o Zendesk aceita 100)
  { nome: "tickets-por-numero", endereco: /^\/api\/v2\/tickets\/show_many\.json$/, intervaloMs: 3_000, porDia: 300 }, // 20 por minuto
  { nome: "organizacoes", endereco: /^\/api\/v2\/organizations\/show_many\.json$/, intervaloMs: 3_000, porDia: 500 }, // 20 por minuto
  { nome: "pessoas", endereco: /^\/api\/v2\/users\/show_many\.json$/, intervaloMs: 6_000, porDia: 50 },
  { nome: "usuario", endereco: /^\/api\/v2\/users\/me\.json$/, intervaloMs: 6_000, porDia: 50 },
  { nome: "total-organizacoes", endereco: /^\/api\/v2\/organizations\/count\.json$/, intervaloMs: 6_000, porDia: 50 },
  { nome: "autorizacao", endereco: /^\/oauth\/tokens$/, intervaloMs: 6_000, porDia: 100 },
  { nome: "desconectar", endereco: /^\/api\/v2\/oauth\/tokens\/current\.json$/, intervaloMs: 6_000, porDia: 20 },
];

export function regraDe(caminho: string): Regra {
  const regra = REGRAS.find(r => r.endereco.test(caminho.split("?")[0]));
  if (!regra) throw new Error(`Endereço do Zendesk sem limite definido: ${caminho.split("?")[0]}`);
  return regra;
}

const MIN = 60_000;
/** Com menos que isto livre no limite da conta, o CRM sai da frente. */
export const FOLGA_MINIMA = 0.5;
const numero = (v: string | null | undefined) => (v != null && /^\s*\d+(\.\d+)?\s*$/.test(v) ? Number(v) : null);

/** Quanto falta para o limite zerar. O Zendesk manda segundos; se vier uma data em segundos, converte. */
function ateZerar(v: number | null, agora: number): number {
  const ms = v == null ? MIN : v > 1e9 ? v * 1000 - agora : v * 1000;
  return Math.min(Math.max(ms, MIN), 60 * MIN);
}

/** Olha cada resposta e diz se é hora de parar tudo, e por quanto tempo. */
export function pausaDaResposta(status: number, h: Pick<Headers, "get">, agora: number): { ms: number; motivo: string } | null {
  const pedido = h.get("retry-after"), segundos = numero(pedido), data = pedido && segundos == null ? Date.parse(pedido) - agora : NaN;
  const espera = Math.min(segundos != null ? segundos * 1000 : Number.isFinite(data) ? data : 0, 24 * 60 * MIN);
  if (status === 429) return { ms: Math.max(espera, 15 * MIN), motivo: "o Zendesk avisou que o limite foi atingido (429)" };
  if (status >= 500) return { ms: Math.max(espera, 5 * MIN), motivo: `o Zendesk está instável (${status})` };

  const conta = { total: numero(h.get("ratelimit-limit")) ?? numero(h.get("x-rate-limit")), livre: numero(h.get("ratelimit-remaining")) ?? numero(h.get("x-rate-limit-remaining")), zera: numero(h.get("ratelimit-reset")) };
  const lista = h.get("zendesk-ratelimit-tickets-index") ?? "", campo = (n: string) => numero(new RegExp(`${n}=(\\d+)`).exec(lista)?.[1]);
  const endpoint = { total: campo("total"), livre: campo("remaining"), zera: campo("resets") };
  const apertados = [conta, endpoint].filter(l => l.total && l.livre != null && l.livre / l.total < FOLGA_MINIMA);
  return apertados.length ? { ms: Math.max(...apertados.map(l => ateZerar(l.zera, agora))), motivo: "a conta do Zendesk está com muito uso agora" } : null;
}
