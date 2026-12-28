// Almoço e intervalo não entram no planejamento, com ou sem acento e em qualquer parte do título.
export function ehPausa(titulo?: string): boolean {
  const semAcento = (titulo ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  return /\b(almocos?|intervalos?)\b/i.test(semAcento);
}
