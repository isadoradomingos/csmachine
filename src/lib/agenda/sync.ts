// Só no servidor: copia as reuniões confirmadas da agenda para o planejamento.
import { supabaseAdmin } from "@/lib/adminApi";
import { somarDias } from "@/lib/semana";
import { acharDailies } from "./dailies";
import { lerEventos, ReconectarAgenda, type EventoGoogle } from "./google";
import { ehPausa } from "./pausas";

// Confirmado = a pessoa aceitou o convite, ou o evento é dela.
function confirmado(e: EventoGoogle): boolean {
  if (e.status === "cancelled") return false;
  const eu = e.attendees?.find(a => a.self);
  return eu ? eu.responseStatus === "accepted" : !e.attendees?.length || e.organizer?.self === true;
}

type Novo = {
  titulo: string; // o verdadeiro, mesmo nas privadas
  link: string | null; // para entrar na chamada
  item: {
    user_id: string; google_evento_id: string; titulo: string; recorrente: boolean; privado: boolean;
    data: string; hora: string | null; hora_fim: string | null; ordem: number;
  };
};

function linkDaChamada(e: EventoGoogle): string | null {
  const link = e.hangoutLink ?? e.conferenceData?.entryPoints?.find(p => p.entryPointType === "video")?.uri;
  return link?.startsWith("https://") ? link : null;
}

function paraItens(e: EventoGoogle, daily: boolean, userId: string, de: string, ate: string): Novo[] {
  const privado = e.visibility === "private" || e.visibility === "confidential";
  const titulo = (e.summary?.trim() || "(sem título)").slice(0, 160).trim();
  const base = { user_id: userId, titulo: privado ? "Ocupado" : titulo, recorrente: daily, privado };
  const link = linkDaChamada(e);
  const noPeriodo = (dia: string) => dia >= de && dia < ate;

  if (e.start?.dateTime) {
    const data = e.start.dateTime.slice(0, 10);
    const hora = e.start.dateTime.slice(11, 16);
    const [h, m] = hora.split(":").map(Number);
    if (!noPeriodo(data)) return [];
    // A ordem negativa deixa as reuniões antes das tarefas, por horário.
    return [{ item: { ...base, google_evento_id: e.id, data, hora, hora_fim: e.end?.dateTime?.slice(11, 16) ?? null, ordem: h * 60 + m - 10_000 }, titulo, link }];
  }

  // Dia inteiro: um item por dia (o fim do Google não entra na conta).
  const itens: Novo[] = [];
  if (e.start?.date) {
    const fim = e.end?.date ?? somarDias(e.start.date, 1);
    for (let data = e.start.date < de ? de : e.start.date; data < fim && data < ate; data = somarDias(data, 1)) {
      itens.push({ item: { ...base, google_evento_id: `${e.id}:${data}`, data, hora: null, hora_fim: null, ordem: -10_001 }, titulo, link });
    }
  }
  return itens;
}

function conferir<T>({ data, error }: { data: T; error: { message: string } | null }): T {
  if (error) throw new Error(`Banco: ${error.message}`);
  return data;
}

// Deixa o planejamento da pessoa igual à agenda dela nas semanas pedidas.
// Marcação de concluída, cor e detalhes não são tocados. false = agenda não conectada.
export async function sincronizarAgenda(userId: string, segunda: string, semanas = 1): Promise<boolean> {
  const guardado = conferir(await supabaseAdmin.from("agenda_tokens").select("token").eq("user_id", userId).maybeSingle());
  if (!guardado) return false;

  const ate = somarDias(segunda, 7 * semanas);
  let eventos: EventoGoogle[];
  try {
    eventos = await lerEventos(guardado.token, segunda, ate);
  } catch (err) {
    if (err instanceof ReconectarAgenda) {
      await supabaseAdmin.from("agenda_conexoes").update({ precisa_reconectar: true }).eq("user_id", userId);
    }
    throw err;
  }

  const dailies = acharDailies(eventos);
  const novos = new Map(
    eventos.filter(e => confirmado(e) && !ehPausa(e.summary)).flatMap(e => paraItens(e, dailies.has(e.id), userId, segunda, ate)).map(n => [n.item.google_evento_id, n] as const)
  );

  // A posição que a pessoa escolheu no dia vale enquanto o dia e o horário da reunião não mudarem.
  const existentes = conferir(await supabaseAdmin.from("planejamento_itens").select("id, google_evento_id, data, hora, ordem")
    .eq("user_id", userId).not("google_evento_id", "is", null).gte("data", segunda).lt("data", ate)) ?? [];
  for (const x of existentes) {
    const item = novos.get(x.google_evento_id)?.item;
    if (item && item.data === x.data && item.hora === x.hora) item.ordem = x.ordem;
  }

  const gravados = novos.size
    ? conferir(await supabaseAdmin.from("planejamento_itens")
        .upsert([...novos.values()].map(n => n.item), { onConflict: "user_id,google_evento_id" })
        .select("id, google_evento_id, privado")) ?? []
    : [];

  // Título verdadeiro das privadas e link da chamada (só a própria pessoa lê).
  const privados = gravados.map(g => ({ g, novo: novos.get(g.google_evento_id)! }))
    .filter(({ g, novo }) => g.privado || novo.link)
    .map(({ g, novo }) => ({ item_id: g.id, user_id: userId, titulo: novo.titulo, link: novo.link }));
  if (privados.length) conferir(await supabaseAdmin.from("planejamento_privado").upsert(privados));

  const comPrivado = new Set(privados.map(p => p.item_id));
  const abertos = new Set(gravados.map(g => g.id).filter(id => !comPrivado.has(id)));
  const antigos = (conferir(await supabaseAdmin.from("planejamento_privado").select("item_id").eq("user_id", userId)) ?? [])
    .map(p => p.item_id).filter(id => abertos.has(id));
  if (antigos.length) conferir(await supabaseAdmin.from("planejamento_privado").delete().in("item_id", antigos));

  // Canceladas, recusadas, pausas (almoço, intervalo) ou movidas para fora do período saem do planejamento.
  const sobrando = existentes.filter(x => !novos.has(x.google_evento_id)).map(x => x.id);
  if (sobrando.length) conferir(await supabaseAdmin.from("planejamento_itens").delete().in("id", sobrando));

  return true;
}
