import { NextResponse } from "next/server";
import { supabaseAdmin, exigirAdmin, gerarSenhaProvisoria } from "@/lib/adminApi";

// Gera uma nova senha provisória para um usuário existente, sem mandar e-mail.
// Serve para quem não recebeu o convite ou esqueceu a senha quando o limite de e-mails estourou.
export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;

  try {
    const { user_id } = await request.json();
    if (!user_id) {
      return NextResponse.json({ error: "user_id obrigatório" }, { status: 400 });
    }

    const senha = gerarSenhaProvisoria();
    const { error } = await supabaseAdmin.auth.admin.updateUserById(user_id, {
      password: senha,
      email_confirm: true,
    });

    if (error) {
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true, senha_provisoria: senha });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro inesperado";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
