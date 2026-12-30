// Atualiza as pesquisas de satisfação com as respostas da Amplifique.me, só lendo de lá.
// GET: agendador da Vercel, 1x por dia (vercel.json). POST: botão "Atualizar agora", só admin.

import { NextResponse } from "next/server";
import { chamadaDoAgendador, exigirAdmin } from "@/lib/adminApi";
import { sincronizarPesquisas } from "@/lib/amplifique/sync";

export const maxDuration = 180;

async function executar() {
  try {
    const r = await sincronizarPesquisas();
    console.info(`[sync-pesquisas] ok ${JSON.stringify(r)}`);
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 300) : "Erro inesperado";
    console.error(`[sync-pesquisas] falhou: ${msg}`);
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
