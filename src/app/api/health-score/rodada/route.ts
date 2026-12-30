// Motor de rodagem do Health Score. Só admin.
// POST { "acao": "ver" }: rodada em conferência e as já publicadas.
// POST { "acao": "calcular" }: calcula o mês e guarda para conferência. Nenhuma nota do CRM muda.
// POST { "acao": "publicar", "id": 12 }: troca as notas do CRM pelas da rodada.

import { NextResponse } from "next/server";
import { exigirAdmin, usuarioLogado } from "@/lib/adminApi";
import { calcularRodada, estadoDasRodadas, publicarRodada } from "@/lib/hs/rodada";

export const maxDuration = 180;

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;
  const corpo = await request.json().catch(() => null), acao = corpo?.acao, id = Number(corpo?.id);
  if (!["ver", "calcular", "publicar"].includes(acao) || (acao === "publicar" && !(Number.isSafeInteger(id) && id > 0))) return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });
  try {
    if (acao !== "ver") {
      const usuario = await usuarioLogado(request);
      if (!usuario) return NextResponse.json({ error: "Faça login novamente." }, { status: 401 });
      if (acao === "calcular") await calcularRodada(usuario.id);
      else await publicarRodada(id, usuario.id);
    }
    return NextResponse.json({ ok: true, ...(await estadoDasRodadas()) });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 400) : "Erro inesperado";
    console.error(`[health-score] rodada (${acao}) falhou: ${msg}`);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
