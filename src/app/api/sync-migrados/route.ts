// Atualiza os clientes migrados com os dados do Lakehouse, só lendo de lá.
// GET: agendador da Vercel, 1x por dia (vercel.json). POST: botão "Atualizar agora", só admin;
// com { "tabelas": true } no corpo, só lista o que o acesso enxerga e não grava nada.

import { NextResponse } from "next/server";
import { chamadaDoAgendador, exigirAdmin } from "@/lib/adminApi";
import { listarTabelas, sincronizarMigrados } from "@/lib/fabric/sync";

export const maxDuration = 180;

async function executar(soListar = false) {
  try {
    if (soListar) return NextResponse.json({ ok: true, tabelas: await listarTabelas() });
    const r = await sincronizarMigrados();
    console.info(`[sync-migrados] ok clientes=${r.clientes} corridas=${r.corridas} cs=${r.cardsCs}${r.aviso ? ` aviso=${r.aviso}` : ""}`);
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 1000) : "Erro inesperado";
    console.error(`[sync-migrados] falhou: ${msg}`);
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
  return executar(corpo?.tabelas === true);
}
