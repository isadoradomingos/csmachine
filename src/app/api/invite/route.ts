import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { supabaseAdmin, exigirAdmin, emailDaEmpresa } from "@/lib/adminApi";

// Procura um usuário do Auth pelo e-mail (a equipe é pequena, então uma página basta).
async function buscarPorEmail(email: string): Promise<User | null> {
  const { data } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  return data?.users.find(u => u.email?.toLowerCase() === email.toLowerCase()) ?? null;
}

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;

  try {
    const { email: emailBruto, full_name, role, roles: rolesBrutos, area_id, monthly_goal } = await request.json();
    const email = String(emailBruto ?? "").trim();

    // Papéis de acesso: "csm" = tem carteira de clientes, "admin" = administrador.
    // Pode ser nenhum (usuário comum de outra área). Aceita o formato antigo (role único).
    const roles: string[] = (Array.isArray(rolesBrutos) ? rolesBrutos : role ? [role] : [])
      .filter((r: unknown): r is string => r === "csm" || r === "admin");

    if (!email || !full_name) {
      return NextResponse.json({ error: "Campos obrigatórios faltando" }, { status: 400 });
    }

    if (!emailDaEmpresa(email)) {
      return NextResponse.json({ error: "Use um e-mail @gaudium.com.br. O acesso ao CRM é só com a conta Google da Gaudium." }, { status: 400 });
    }

    // Cria a conta já confirmada, sem senha e sem mandar e-mail.
    // No primeiro "Entrar com Google", o Supabase liga a conta Google a este usuário pelo e-mail.
    let userId: string;
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      email_confirm: true,
      user_metadata: { full_name },
    });

    if (error) {
      // A conta pode já existir (ex.: criada antes e nunca usada). Só reaproveitamos se nunca entrou.
      const existente = await buscarPorEmail(email);
      if (!existente) {
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
      if (existente.last_sign_in_at) {
        return NextResponse.json(
          { error: "Já existe um usuário com esse e-mail que já usa o sistema. Edite-o na lista de usuários." },
          { status: 400 }
        );
      }
      userId = existente.id;
    } else {
      userId = data.user.id;
    }

    // Perfil
    const { error: erroPerfil } = await supabaseAdmin.from("profiles").upsert({
      id: userId,
      full_name,
      monthly_goal: roles.includes("csm") ? (monthly_goal ?? 49) : null,
      ...(area_id ? { area_id } : {}),
    });
    if (erroPerfil) {
      return NextResponse.json({ error: `Conta criada, mas falhou ao salvar o perfil: ${erroPerfil.message}` }, { status: 500 });
    }

    // Papéis (apaga antes para não duplicar caso a conta já existisse)
    await supabaseAdmin.from("user_roles").delete().eq("user_id", userId);
    if (roles.length > 0) {
      const { error: erroRole } = await supabaseAdmin
        .from("user_roles")
        .insert(roles.map(r => ({ user_id: userId, role: r })));
      if (erroRole) {
        return NextResponse.json({ error: `Conta criada, mas falhou ao salvar o perfil de acesso: ${erroRole.message}` }, { status: 500 });
      }
    }

    return NextResponse.json({ success: true });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro inesperado";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
