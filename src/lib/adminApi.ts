import { timingSafeEqual } from "crypto";
import { createClient, type User } from "@supabase/supabase-js";
import { NextResponse } from "next/server";

// Uso só no servidor (rotas em /api): usa a service role, que ignora RLS.
export const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
);

// Quem chamou a rota, pelo token da sessão (ver fetchAdmin); null se não estiver logado.
export async function usuarioLogado(request: Request): Promise<User | null> {
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return null;
  const { data, error } = await supabaseAdmin.auth.getUser(token);
  return error ? null : data.user;
}

// Chamada agendada da Vercel: ela manda "Authorization: Bearer <CRON_SECRET>" sozinha.
export function chamadaDoAgendador(request: Request): boolean {
  const segredo = process.env.CRON_SECRET;
  if (!segredo || segredo.length < 16) return false;
  const a = Buffer.from(request.headers.get("authorization") ?? "");
  const b = Buffer.from(`Bearer ${segredo}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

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
