import { NextResponse } from "next/server";
import { chamadaDoAgendador, supabaseAdmin, usuarioLogado } from "@/lib/adminApi";
import { ReconectarAgenda } from "@/lib/agenda/google";
import { sincronizarAgenda } from "@/lib/agenda/sync";
import { segundaDaSemana } from "@/lib/semana";

export const maxDuration = 120;

// A página do planejamento chama ao abrir: atualiza a semana na tela, só de quem está logado.
export async function POST(request: Request) {
  const user = await usuarioLogado(request);
  if (!user) return NextResponse.json({ error: "Faça login novamente." }, { status: 401 });

  const { semana } = await request.json().catch(() => ({}));
  if (typeof semana !== "string" || !/^20\d\d-\d\d-\d\d$/.test(semana) || segundaDaSemana(semana) !== semana) {
    return NextResponse.json({ error: "Semana inválida." }, { status: 400 });
  }

  try {
    return NextResponse.json({ ok: await sincronizarAgenda(user.id, semana) });
  } catch (err) {
    if (err instanceof ReconectarAgenda) return NextResponse.json({ reconectar: true }, { status: 409 });
    console.error(`[agenda] sincronizar: ${err instanceof Error ? err.message : err}`);
    return NextResponse.json({ error: "Não foi possível ler a agenda." }, { status: 502 });
  }
}

// Agendador da Vercel (vercel.json), todo dia cedo: esta semana e a próxima, de todo mundo
// que conectou, para a visão da equipe estar em dia mesmo de quem ainda não abriu o CRM.
export async function GET(request: Request) {
  if (!chamadaDoAgendador(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });

  const [{ data: conexoes, error }, { data: inativos }] = await Promise.all([
    supabaseAdmin.from("agenda_conexoes").select("user_id").eq("precisa_reconectar", false),
    supabaseAdmin.from("profiles").select("id").eq("ativo", false),
  ]);
  if (error) return NextResponse.json({ error: "Falha ao ler as conexões." }, { status: 500 });

  const fora = new Set((inativos ?? []).map(p => p.id));
  const ids = conexoes.map(c => c.user_id as string).filter(id => !fora.has(id));
  const hoje = new Date(Date.now() - 3 * 3_600_000).toISOString().slice(0, 10); // horário de Brasília
  let falhas = 0;
  for (let i = 0; i < ids.length; i += 5) {
    const lote = await Promise.allSettled(ids.slice(i, i + 5).map(id => sincronizarAgenda(id, segundaDaSemana(hoje), 2)));
    falhas += lote.filter(r => r.status === "rejected").length;
  }
  console.info(`[agenda] agendador: ${ids.length} agendas, ${falhas} falhas`);
  return NextResponse.json({ ok: true, agendas: ids.length, falhas });
}
