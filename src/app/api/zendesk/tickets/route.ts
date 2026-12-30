import { NextResponse } from "next/server";
import { supabaseAdmin, usuarioLogado } from "@/lib/adminApi";
import { ticketsDaCentral } from "@/lib/zendesk/perfil";

// Tickets de uma central, para o perfil do cliente. Qualquer pessoa com o usuário ativo lê.
// Vem do que já está guardado no CRM: abrir um perfil não chama o Zendesk.
export async function POST(request: Request) {
  const user = await usuarioLogado(request);
  if (!user) return NextResponse.json({ error: "Faça login novamente." }, { status: 401 });
  const { data: perfil } = await supabaseAdmin.from("profiles").select("ativo").eq("id", user.id).maybeSingle();
  if (!perfil || perfil.ativo === false) return NextResponse.json({ error: "Usuário sem acesso." }, { status: 403 });

  const { cliente } = await request.json().catch(() => ({}));
  if (typeof cliente !== "string" || !/^[0-9a-f-]{36}$/i.test(cliente)) return NextResponse.json({ error: "Central inválida." }, { status: 400 });
  try {
    return NextResponse.json(await ticketsDaCentral(cliente));
  } catch (err) {
    console.error(`[zendesk] tickets do perfil: ${err instanceof Error ? err.message : err}`);
    return NextResponse.json({ error: "Não foi possível carregar os tickets agora." }, { status: 500 });
  }
}
