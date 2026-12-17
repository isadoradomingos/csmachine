import { NextResponse } from "next/server";
import { supabaseAdmin, exigirAdmin } from "@/lib/adminApi";

// Troca os papéis (carteira/admin) de um usuário. Roda no servidor com a chave de serviço,
// porque a gravação direto do navegador pode ser barrada pelas regras do banco.
const VALIDOS = ["csm", "admin"];

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;

  try {
    const { user_id, roles } = await request.json();
    if (!user_id || !Array.isArray(roles) || roles.some((r: unknown) => !VALIDOS.includes(String(r)))) {
      return NextResponse.json({ error: "Dados inválidos" }, { status: 400 });
    }

    const { data: atuais, error: erroLer } = await supabaseAdmin.from("user_roles").select("role").eq("user_id", user_id);
    if (erroLer) return NextResponse.json({ error: erroLer.message }, { status: 500 });
    const tem = (atuais ?? []).map((r: { role: string }) => r.role);

    // Acrescenta primeiro e só depois remove: um admin editando a si mesmo não perde o admin no meio.
    const adicionar = (roles as string[]).filter(r => !tem.includes(r));
    const remover = tem.filter(r => !(roles as string[]).includes(r));
    if (adicionar.length > 0) {
      const { error } = await supabaseAdmin.from("user_roles").insert(adicionar.map(role => ({ user_id, role })));
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    if (remover.length > 0) {
      const { error } = await supabaseAdmin.from("user_roles").delete().eq("user_id", user_id).in("role", remover);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro inesperado";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
