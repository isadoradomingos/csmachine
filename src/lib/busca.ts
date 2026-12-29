/** Normaliza para busca (ignora acento e caixa). */
export const norm = (s: string | null | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

type Central = { marca: string; bandeira: string | null };

/** Clientes com o termo no nome ou no código da central. */
export function buscarClientes<T extends Central>(lista: T[], termo: string): T[] {
  const t = norm(termo.trim());
  return t ? lista.filter(c => norm([c.marca, c.bandeira].filter(Boolean).join(" ")).includes(t)) : [];
}

/** Clientes cujo código aparece no texto ("6510 - negociação"). */
export function clientesNoTexto<T extends Central>(lista: T[], texto: string): T[] {
  const palavras = new Set(norm(texto).split(/[^a-z0-9]+/).filter(p => /\d/.test(p) && p.length >= 2));
  return palavras.size ? lista.filter(c => palavras.has(norm(c.bandeira).trim())) : [];
}
