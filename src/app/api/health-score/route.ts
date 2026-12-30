// Conferência dos dados do Health Score no Lakehouse. Só admin, só leitura e só totais.
// POST { "consulta": "...", "mes": "2026-11" }

import { NextResponse } from "next/server";
import { exigirAdmin } from "@/lib/adminApi";
import { NOMES_DAS_CONSULTAS, explorar } from "@/lib/hs/exploracao";

export const maxDuration = 120;

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;
  const corpo = await request.json().catch(() => null);
  const consulta = String(corpo?.consulta ?? ""), mes = String(corpo?.mes ?? "");
  if (!NOMES_DAS_CONSULTAS.includes(consulta) || !/^20\d\d-(0[1-9]|1[0-2])$/.test(mes)) return NextResponse.json({ error: "Consulta ou mês inválido." }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, ...(await explorar(consulta, mes)) });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 400) : "Erro inesperado";
    console.error(`[health-score] ${consulta} falhou: ${msg}`);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
