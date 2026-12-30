// Atualiza a contagem de tickets do Zendesk usada no Health Score, só lendo de lá.
// GET: agendador da Vercel, 1x por dia (vercel.json). POST: só admin; continua de onde parou.

import { NextResponse } from "next/server";
import { chamadaDoAgendador, exigirAdmin } from "@/lib/adminApi";
import { sincronizarTickets } from "@/lib/zendesk/sync";

export const maxDuration = 180;

async function executar() {
  try {
    const r = await sincronizarTickets();
    console.info(`[sync-tickets] ok ${JSON.stringify(r)}`);
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 300) : "Erro inesperado";
    console.error(`[sync-tickets] falhou: ${msg}`);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function GET(request: Request) {
  if (!chamadaDoAgendador(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  return executar();
}

export async function POST(request: Request) {
  return (await exigirAdmin(request)) ?? executar();
}
