import { NextResponse } from "next/server";
import { supabaseAdmin, exigirAdmin, ehLimiteDeEmail } from "@/lib/adminApi";

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;

  try {
    const { user_id } = await request.json();

    if (!user_id) {
      return NextResponse.json({ error: "user_id obrigatório" }, { status: 400 });
    }

    const { data, error: getUserError } = await supabaseAdmin.auth.admin.getUserById(user_id);

    if (getUserError || !data?.user?.email) {
      return NextResponse.json({ error: "Usuário não encontrado" }, { status: 404 });
    }

    const email = data.user.email;

    // Usuário nunca confirmou o convite: reenvia o convite original.
    // Usuário já definiu senha alguma vez: manda um link de redefinição de senha.
    const { error } = data.user.email_confirmed_at
      ? await supabaseAdmin.auth.resetPasswordForEmail(email, {
          redirectTo: `${new URL(request.url).origin}/reset-password`,
        })
      : await supabaseAdmin.auth.admin.inviteUserByEmail(email);

    if (error) {
      if (ehLimiteDeEmail(error)) {
        return NextResponse.json(
          { error: "O limite de e-mails por hora foi atingido. Use \"Gerar senha provisória\" ou tente de novo mais tarde." },
          { status: 429 }
        );
      }
      return NextResponse.json({ error: error.message }, { status: 400 });
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro inesperado";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
