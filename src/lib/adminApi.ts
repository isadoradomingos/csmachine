import { createClient } from "@supabase/supabase-js";
import { NextResponse } from "next/server";
import { randomInt } from "crypto";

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

// Senha provisória legível: sem caracteres parecidos (0/O, 1/l/I), com letras e números.
export function gerarSenhaProvisoria(tamanho = 10): string {
  const letras = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ";
  const numeros = "23456789";
  const todos = letras + numeros;
  const chars = [letras[randomInt(letras.length)], numeros[randomInt(numeros.length)]];
  while (chars.length < tamanho) chars.push(todos[randomInt(todos.length)]);
  // embaralha
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

// O Supabase devolve esse erro quando o limite de e-mails por hora estoura.
export function ehLimiteDeEmail(error: { message?: string; code?: string; status?: number }): boolean {
  return (
    error.code === "over_email_send_rate_limit" ||
    error.status === 429 ||
    /rate limit/i.test(error.message ?? "")
  );
}
