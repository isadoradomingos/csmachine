import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function proxy(request: NextRequest) {
  const response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() { return request.cookies.getAll(); },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value, options }) => {
            request.cookies.set(name, value);
            response.cookies.set(name, value, options);
          });
        },
      },
    }
  );

  // Confere a assinatura da sessão aqui mesmo, sem consultar o Supabase a cada página.
  const { data } = await supabase.auth.getClaims();
  const user = data?.claims;

  // Estas rotas /api são chamadas pelo agendador da Vercel (sem login); elas mesmas exigem o CRON_SECRET ou a sessão.
  const publicPaths = ["/login", "/auth/callback", "/api/sync-bugs", "/api/sync-migrados", "/api/sync-base", "/api/sync-pesquisas", "/api/sync-kpis", "/api/sync-tickets", "/api/sync-health-score", "/api/agenda/sincronizar"];
  const isPublic = publicPaths.some(p => request.nextUrl.pathname.startsWith(p));

  if (!user && !isPublic) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (user && request.nextUrl.pathname.startsWith("/login")) {
    return NextResponse.redirect(new URL("/dashboard", request.url));
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\.png|.*\.jpg|.*\.jpeg|.*\.svg|.*\.webp|.*\.ico|.*\.csv).*)"],
};
