// Rota chamada pelo agendador da Vercel (vercel.json) 2x por dia, e 1x por semana
// em modo completo. Só lê o Monday e grava no banco do CRM.
// Proteção: exige o cabeçalho "Authorization: Bearer <CRON_SECRET>", que a Vercel
// envia sozinha nas chamadas agendadas quando CRON_SECRET está configurado.

import { timingSafeEqual } from "crypto";
import { NextResponse } from "next/server";
import { sincronizarBugs } from "@/lib/monday/sync";

export const maxDuration = 120;

function autorizado(request: Request): boolean {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || segredo.length < 16) return false;
  const recebido = request.headers.get("authorization") ?? "";
  const esperado = `Bearer ${segredo}`;
  const a = Buffer.from(recebido);
  const b = Buffer.from(esperado);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  if (!autorizado(request)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const completo = new URL(request.url).searchParams.get("modo") === "completo";

  try {
    const r = await sincronizarBugs(completo);
    console.info(`[sync-bugs] ok modo=${r.modo} bugs=${r.bugsLidos} tickets=${r.ticketsLidos} vinculos=${r.vinculos} chamadas=${r.chamadasApi}`);
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Erro inesperado";
    console.error(`[sync-bugs] falhou: ${msg}`);
    return NextResponse.json({ ok: false, error: "Falha na sincronização." }, { status: 500 });
  }
}
