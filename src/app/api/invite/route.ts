import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import { supabaseAdmin, exigirAdmin, gerarSenhaProvisoria, ehLimiteDeEmail } from "@/lib/adminApi";

// Procura um usuário do Auth pelo e-mail (a equipe é pequena, então uma página basta).
async function buscarPorEmail(email: string): Promise<User | null> {
  const { data } = await supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 1000 });
  return data?.users.find(u => u.email?.toLowerCase() === email.toLowerCase()) ?? null;
}

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;

  try {
    const { email: emailBruto, full_name, role, roles: rolesBrutos, area_id, monthly_goal, modo } = await request.json();
    const email = String(emailBruto ?? "").trim();

    // Papéis de acesso: "csm" = tem carteira de clientes, "admin" = administrador.
    // Pode ser nenhum (usuário comum de outra área). Aceita o formato antigo (role único).
    const roles: string[] = (Array.isArray(rolesBrutos) ? rolesBrutos : role ? [role] : [])
      .filter((r: unknown): r is string => r === "csm" || r === "admin");

    if (!email || !full_name) {
      return NextResponse.json({ error: "Campos obrigatórios faltando" }, { status: 400 });
    }

    let userId: string;
    let senhaProvisoria: string | null = null;

    if (modo === "senha") {
      // Cria a conta já confirmada, com senha provisória, sem mandar e-mail nenhum.
      senhaProvisoria = gerarSenhaProvisoria();
      const { data, error } = await supabaseAdmin.auth.admin.createUser({
        email,
        password: senhaProvisoria,
        email_confirm: true,
        user_metadata: { full_name },
      });

      if (error) {
        // Pode ser que um convite anterior tenha criado a conta e o e-mail não chegou.
        // Só reaproveitamos se a pessoa nunca entrou no sistema.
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
        const { error: erroUpdate } = await supabaseAdmin.auth.admin.updateUserById(existente.id, {
          password: senhaProvisoria,
          email_confirm: true,
          user_metadata: { full_name },
        });
        if (erroUpdate) {
          return NextResponse.json({ error: erroUpdate.message }, { status: 400 });
        }
        userId = existente.id;
      } else {
        userId = data.user.id;
      }
    } else {
      // Convite por e-mail (fluxo original).
      const { data, error } = await supabaseAdmin.auth.admin.inviteUserByEmail(email, {
        data: { full_name },
      });

      if (error) {
        if (ehLimiteDeEmail(error)) {
          return NextResponse.json(
            {
              error: "O limite de e-mails por hora foi atingido. Você pode criar o acesso com senha provisória, sem e-mail.",
              limite_email: true,
            },
            { status: 429 }
          );
        }
        return NextResponse.json({ error: error.message }, { status: 400 });
      }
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

    return NextResponse.json({ success: true, senha_provisoria: senhaProvisoria });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Erro inesperado";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
