/** Normaliza para busca (ignora acento e caixa). */
export const norm = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

type Central = { marca: string; bandeira: string | null };

/** Clientes com o termo no nome ou no código da central. */
export function buscarClientes<T extends Central>(lista: T[], termo: string): T[] {
  const t = norm(termo.trim());
  return t ? lista.filter(c => norm([c.marca, c.bandeira].filter(Boolean).join(" ")).includes(t)) : [];
}

/** Possíveis códigos de central no texto ("6510 - negociação" → 6510). */
export const codigosNoTexto = (texto: string) =>
  [...new Set(norm(texto).split(/[^a-z0-9]+/).filter(p => /\d/.test(p) && p.length >= 2))];

const COM_ACENTO: Record<string, string> = { a: "aáàâãä", e: "eéèêë", i: "iíìîï", o: "oóòôõö", u: "uúùûü", c: "cç", n: "nñ" };

/** Expressão para o banco procurar o termo sem diferenciar acento (use com imatch, que ignora caixa). */
export const padraoSemAcento = (termo: string) =>
  norm(termo.trim()).replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/[aeioucn]/g, l => `[${COM_ACENTO[l]}]`);

/** Valor entre aspas para usar dentro de .or() do Supabase. */
export const entreAspas = (v: string) => `"${v.replace(/[\\"]/g, "\\$&")}"`;
