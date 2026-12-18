import { NextResponse } from "next/server";
import { supabaseAdmin, exigirAdmin, emailDaEmpresa } from "@/lib/adminApi";

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;

  try {
    const { user_id, email } = await request.json();

    if (!user_id || !email) {
      return NextResponse.json({ error: "Campos obrigatórios faltando" }, { status: 400 });
    }

    if (!emailDaEmpresa(String(email))) {
      return NextResponse.json({ error: "Use um e-mail @gaudium.com.br." }, { status: 400 });
    }

    const { error } = await supabaseAdmin.auth.admin.updateUserById(user_id, { email: String(email).trim(), email_confirm: true });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro inesperado";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
