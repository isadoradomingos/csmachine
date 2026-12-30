// Calcula os KPIs automáticos do CRM.
// GET: agendador da Vercel, 1x por dia (vercel.json). POST: botão "Atualizar agora", só admin;
// com { "modo": "conferencia" } no corpo, só compara totais do Lakehouse e não grava nada.

import { NextResponse } from "next/server";
import { chamadaDoAgendador, exigirAdmin } from "@/lib/adminApi";
import { conferirLakehouse } from "@/lib/kpis/conferencia";
import { sincronizarKpis } from "@/lib/kpis/sync";

export const maxDuration = 180;

async function executar(modo?: string) {
  try {
    if (modo === "conferencia") return NextResponse.json({ ok: true, conferencia: await conferirLakehouse() });
    const r = await sincronizarKpis();
    console.info(`[sync-kpis] ok ${JSON.stringify(r)}`);
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 300) : "Erro inesperado";
    console.error(`[sync-kpis] falhou: ${msg}`);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function GET(request: Request) {
  if (!chamadaDoAgendador(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  return executar();
}

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;
  const corpo = await request.json().catch(() => null);
  return executar(corpo?.modo);
}
