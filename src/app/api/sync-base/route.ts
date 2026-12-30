// Atualização da base de clientes pelo Lakehouse, só lendo de lá.
// GET: agendador da Vercel, 1x por dia (vercel.json); só grava depois da primeira aprovação de um admin.
// POST (só admin): sem "assinatura" devolve a prévia; com ela, aplica exatamente o que a prévia mostrou.

import { NextResponse } from "next/server";
import { chamadaDoAgendador, exigirAdmin, usuarioLogado } from "@/lib/adminApi";
import { aplicarBase, atualizarBaseSozinha, previaDaBase } from "@/lib/fabric/base";

export const maxDuration = 180;

async function responder(fazer: () => Promise<object>) {
  try {
    return NextResponse.json({ ok: true, ...(await fazer()) });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 1000) : "Erro inesperado";
    console.error(`[sync-base] falhou: ${msg}`);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}

export async function GET(request: Request) {
  if (!chamadaDoAgendador(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  return responder(async () => {
    const r = await atualizarBaseSozinha();
    console.info(`[sync-base] ${JSON.stringify(r)}`);
    return r;
  });
}

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;
  const corpo = await request.json().catch(() => null);
  const assinatura = corpo?.assinatura;
  if (typeof assinatura !== "string") return responder(previaDaBase);
  const quem = await usuarioLogado(request);
  if (!quem) return NextResponse.json({ error: "Faça login novamente." }, { status: 401 });
  return responder(() => aplicarBase(quem.id, assinatura));
}
