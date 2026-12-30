// "Ignorar sugestão": o analista decide não mandar a sugestão ao Produto, e ela sai dos pendentes.
// Só muda o status entre pendente/falhou e descartada, e só da sugestão do próprio analista.
// Nada vai para a planilha nem para o Monday.

import { NextResponse } from "next/server";
import { supabaseAdmin, usuarioLogado } from "@/lib/adminApi";

export async function POST(request: Request) {
  const user = await usuarioLogado(request);
  if (!user) return NextResponse.json({ error: "Faça login novamente." }, { status: 401 });

  const { id, ignorar } = await request.json().catch(() => ({}));
  if (typeof id !== "string" || id.length > 300 || typeof ignorar !== "boolean")
    return NextResponse.json({ error: "Pedido inválido." }, { status: 400 });

  const { data: s } = await supabaseAdmin.from("resumos_sugestoes").select("status")
    .eq("id", id).eq("user_id", user.id).maybeSingle();
  if (!s) return NextResponse.json({ error: "Sugestão não encontrada." }, { status: 404 });

  const podeIgnorar = s.status === "pendente" || s.status === "falhou";
  if (ignorar && !podeIgnorar)
    return NextResponse.json({ error: "Só dá para ignorar sugestão que ainda não foi para a fila do Produto." }, { status: 409 });
  if (!ignorar && s.status !== "descartada")
    return NextResponse.json({ error: "Esta sugestão não está ignorada." }, { status: 409 });

  // Atualiza só se o status ainda é o lido acima: evita corrida com a fila ou com outra aba.
  const novo = ignorar ? "descartada" : "pendente";
  const { data: mudou, error } = await supabaseAdmin.from("resumos_sugestoes")
    .update({ status: novo, erro: null }).eq("id", id).eq("user_id", user.id).eq("status", s.status).select("id");
  if (error) return NextResponse.json({ error: "Não foi possível salvar agora." }, { status: 500 });
  if (!mudou?.length) return NextResponse.json({ error: "A sugestão mudou enquanto isso. Recarregue a página." }, { status: 409 });
  return NextResponse.json({ status: novo });
}
