import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/adminApi";

// Só e-mails da empresa podem entrar com Google.
const DOMINIO_PERMITIDO = "@gaudium.com.br";

// Retorno do login com Google: troca o código pela sessão, confere o domínio
// e garante que a pessoa tenha um perfil no CRM.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const origem = url.origin;

  if (!code) {
    return NextResponse.redirect(`${origem}/login?erro=google`);
  }

  const cookieStore = await cookies();
  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return cookieStore.getAll(); },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        },
      },
    }
  );

  const { data, error } = await supabase.auth.exchangeCodeForSession(code);
  if (error || !data.user) {
    // Inclui o caso de o banco recusar a conta (e-mail fora do domínio).
    return NextResponse.redirect(`${origem}/login?erro=google`);
  }

  const user = data.user;
  const email = (user.email ?? "").toLowerCase();

  // Trava de domínio (a principal fica no banco; esta é a segunda camada).
  if (!email.endsWith(DOMINIO_PERMITIDO)) {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origem}/login?erro=dominio`);
  }

  // Primeiro acesso: cria o perfil (sem área; a pessoa escolhe na página inicial).
  const meta = user.user_metadata ?? {};
  const nome = (meta.full_name || meta.name || email.split("@")[0]) as string;
  await supabaseAdmin
    .from("profiles")
    .upsert({ id: user.id, full_name: nome }, { onConflict: "id", ignoreDuplicates: true });

  return NextResponse.redirect(`${origem}/dashboard`);
}
