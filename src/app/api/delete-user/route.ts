import { NextResponse } from "next/server";
import { supabaseAdmin, exigirAdmin } from "@/lib/adminApi";

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;

  try {
    const { user_id } = await request.json();

    if (!user_id) {
      return NextResponse.json({ error: "user_id obrigatório" }, { status: 400 });
    }

    const { error } = await supabaseAdmin.auth.admin.deleteUser(user_id);

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    // Limpa o que ficaria órfão: papéis, atribuição de clientes e o perfil.
    await supabaseAdmin.from("user_roles").delete().eq("user_id", user_id);
    await supabaseAdmin.from("clients").update({ csm_id: null }).eq("csm_id", user_id);
    await supabaseAdmin.from("profiles").delete().eq("id", user_id);

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro inesperado";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
