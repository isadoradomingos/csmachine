import { NextResponse } from "next/server";
import { supabaseAdmin, usuarioLogado } from "@/lib/adminApi";
import { revogar } from "@/lib/agenda/google";

// Apaga a autorização e tira do planejamento o que veio da agenda.
export async function POST(request: Request) {
  const user = await usuarioLogado(request);
  if (!user) return NextResponse.json({ error: "Faça login novamente." }, { status: 401 });

  const { data } = await supabaseAdmin.from("agenda_tokens").select("token").eq("user_id", user.id).maybeSingle();
  // Se o Google não responder, desconecta do CRM do mesmo jeito.
  if (data) await revogar(data.token).catch(() => {});

  const conexao = await supabaseAdmin.from("agenda_conexoes").delete().eq("user_id", user.id);
  const itens = await supabaseAdmin.from("planejamento_itens").delete().eq("user_id", user.id).not("google_evento_id", "is", null);
  if (conexao.error || itens.error) return NextResponse.json({ error: "Não foi possível desconectar." }, { status: 500 });
  return NextResponse.json({ ok: true });
}
