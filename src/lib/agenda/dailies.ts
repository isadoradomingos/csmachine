import type { EventoGoogle } from "./google";

const DIAS_NA_SEMANA = 3; // a série que acontece em 3 dias ou mais da semana conta como de todo dia

const dia = (e: EventoGoogle) => (e.start?.dateTime ?? e.start?.date ?? "").slice(0, 10);
const semana = (d: string) => Math.floor((Date.parse(d) / 86_400_000 + 3) / 7); // começa na segunda

// Ids dos eventos de todo dia (daily, almoço...): os que se repetem e têm "daily" no título
// ou acontecem quase todo dia. Semanais e mensais não entram.
export function acharDailies(eventos: EventoGoogle[]): Set<string> {
  const dias = new Map<string, Set<string>>();
  const chave = (e: EventoGoogle) => `${e.recurringEventId}|${semana(dia(e))}`;
  const series = eventos.filter(e => e.recurringEventId && dia(e));
  for (const e of series) dias.set(chave(e), (dias.get(chave(e)) ?? new Set()).add(dia(e)));
  return new Set(
    series.filter(e => /\bdail(y|ies|ys)\b/i.test(e.summary ?? "") || dias.get(chave(e))!.size >= DIAS_NA_SEMANA).map(e => e.id)
  );
}
