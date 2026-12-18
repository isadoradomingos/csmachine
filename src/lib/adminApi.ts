import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

// Uso só no servidor (rotas em /api): usa a service role, que ignora RLS.
export const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// Confere se quem chamou a rota está logado e é admin.
// O navegador manda o token da sessão no cabeçalho Authorization (ver fetchAdmin).
// Retorna uma resposta de erro, ou null se estiver tudo certo.
export async function exigirAdmin(request: Request): Promise<NextResponse | null> {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) {
    return NextResponse.json({ error: "Faça login novamente." }, { status: 401 });
  }

  const { data, error } = await supabaseAdmin.auth.getUser(token);
  if (error || !data.user) {
    return NextResponse.json({ error: "Sessão expirada. Faça login novamente." }, { status: 401 });
  }

  const { data: roles } = await supabaseAdmin
    .from("user_roles")
    .select("role")
    .eq("user_id", data.user.id)
    .eq("role", "admin");

  if (!roles || roles.length === 0) {
    return NextResponse.json({ error: "Apenas administradores podem fazer isso." }, { status: 403 });
  }

  return null;
}

// Só e-mails da empresa entram no CRM (o login é só com Google).
export const DOMINIO_PERMITIDO = "@gaudium.com.br";

export function emailDaEmpresa(email: string): boolean {
  return email.trim().toLowerCase().endsWith(DOMINIO_PERMITIDO);
}
