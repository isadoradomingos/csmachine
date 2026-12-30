// Conferência do Health Score automático. Só admin e só leitura: nenhuma nota do CRM muda.
// POST { "consulta": "...", "mes": "2026-11" }: totais do Lakehouse.
// POST { "comparar": "planilha" | "corrigido", "referencia": "2026-12-01" }: notas do motor com as da planilha importada.
// POST { "origem": true }: que tipos de ticket aparecem nas redes com e sem nota de suporte.

import { NextResponse } from "next/server";
import { exigirAdmin } from "@/lib/adminApi";
import { compararComPlanilha } from "@/lib/hs/comparacao";
import { NOMES_DAS_CONSULTAS, explorar } from "@/lib/hs/exploracao";
import { origemDosTickets } from "@/lib/zendesk/origem";

export const maxDuration = 180;

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;
  const corpo = await request.json().catch(() => null);
  const falhou = (oQue: string, err: unknown) => {
    const msg = err instanceof Error ? err.message.slice(0, 400) : "Erro inesperado";
    console.error(`[health-score] ${oQue} falhou: ${msg}`);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  };

  if (corpo?.comparar) {
    const modo = corpo.comparar, referencia = String(corpo.referencia ?? "");
    if ((modo !== "planilha" && modo !== "corrigido") || !/^20\d\d-(0[1-9]|1[0-2])-01$/.test(referencia)) return NextResponse.json({ error: "Modo ou referência inválida." }, { status: 400 });
    return compararComPlanilha(referencia, modo).then(r => NextResponse.json({ ok: true, ...r }), err => falhou("comparação", err));
  }

  if (corpo?.origem) return origemDosTickets("2026-09-01T03:00:00Z", "2026-12-01T03:00:00Z").then(r => NextResponse.json({ ok: true, ...r }), err => falhou("origem dos tickets", err));

  const consulta = String(corpo?.consulta ?? ""), mes = String(corpo?.mes ?? "");
  if (!NOMES_DAS_CONSULTAS.includes(consulta) || !/^20\d\d-(0[1-9]|1[0-2])$/.test(mes)) return NextResponse.json({ error: "Consulta ou mês inválido." }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, ...(await explorar(consulta, mes)) });
  } catch (err) {
    return falhou(consulta, err);
  }
}
