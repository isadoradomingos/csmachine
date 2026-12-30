// Rodagem automática do Health Score, todo dia às 7h (vercel.json; 10h UTC). Só o agendador da Vercel chama.
// Os tickets e o NPS são lidos na hora anterior, para a nota já sair com eles.

import { NextResponse } from "next/server";
import { chamadaDoAgendador } from "@/lib/adminApi";
import { rodarAutomatico } from "@/lib/hs/rodada";

export const maxDuration = 180;

export async function GET(request: Request) {
  if (!chamadaDoAgendador(request)) return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  try {
    const r = await rodarAutomatico();
    console.info(`[sync-health-score] ${JSON.stringify(r)}`);
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 300) : "Erro inesperado";
    console.error(`[sync-health-score] falhou: ${msg}`);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
