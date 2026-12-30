import { NextResponse } from "next/server";
import { exigirAdmin } from "@/lib/adminApi";
import { desconectarZendesk } from "@/lib/zendesk/client";

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;
  try {
    await desconectarZendesk();
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error(`[zendesk] desconectar: ${err instanceof Error ? err.message : err}`);
    return NextResponse.json({ error: "Não foi possível desconectar." }, { status: 500 });
  }
}
