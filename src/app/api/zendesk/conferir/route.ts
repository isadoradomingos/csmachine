import { NextResponse } from "next/server";
import { exigirAdmin } from "@/lib/adminApi";
import { situacaoZendesk, usoDoZendesk } from "@/lib/zendesk/client";
import { conferirZendesk } from "@/lib/zendesk/conferencia";

export const maxDuration = 60;

// Só admin. Sem corpo, diz se está conectado; com { "ler": true }, testa a leitura. Não grava dados do Zendesk.
export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;
  const corpo = await request.json().catch(() => null);
  try {
    return NextResponse.json(corpo?.ler ? { conferencia: await conferirZendesk() } : { conexao: await situacaoZendesk(), uso: await usoDoZendesk() });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 300) : "Erro inesperado";
    console.error(`[zendesk] conferir: ${msg}`);
    return NextResponse.json({ error: msg }, { status: 502 });
  }
}
