// Atualiza os clientes migrados com os dados do Lakehouse, só lendo de lá.
// GET: agendador da Vercel, 1x por dia (vercel.json). POST: botão "Atualizar agora", só admin.

import { NextResponse } from "next/server";
import { chamadaDoAgendador, exigirAdmin } from "@/lib/adminApi";
import { sincronizarMigrados } from "@/lib/fabric/sync";

export const maxDuration = 180;

async function executar() {
  try {
    const r = await sincronizarMigrados();
    console.info(`[sync-migrados] ok clientes=${r.clientes} corridas=${r.corridas} cs=${r.cardsCs}${r.aviso ? ` aviso=${r.aviso}` : ""}`);
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 400) : "Erro inesperado";
    console.error(`[sync-migrados] falhou: ${msg}`);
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
