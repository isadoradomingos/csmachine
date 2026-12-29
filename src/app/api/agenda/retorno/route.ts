import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/adminApi";
import { cifrar, COOKIE_ESTADO, COOKIE_VOLTAR, PAGINAS_RETORNO, trocarCodigo, usuarioDoEstado } from "@/lib/agenda/google";

// Volta do Google depois que a pessoa autoriza (ou não) a leitura da agenda.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const guardada = (await cookies()).get(COOKIE_VOLTAR)?.value ?? "";
  const pagina = PAGINAS_RETORNO.includes(guardada) ? guardada : "/planejamento";
  const voltar = (agenda: string) => {
    const r = NextResponse.redirect(`${url.origin}${pagina}?agenda=${agenda}`);
    r.cookies.set(COOKIE_ESTADO, "", { path: "/api/agenda", maxAge: 0 });
    r.cookies.set(COOKIE_VOLTAR, "", { path: "/api/agenda", maxAge: 0 });
    return r;
  };

  try {
    const userId = usuarioDoEstado((await cookies()).get(COOKIE_ESTADO)?.value, url.searchParams.get("state"));
    if (!userId) return voltar("erro");
    const code = url.searchParams.get("code");
    if (!code) return voltar("negado");

    const { refresh, email, autorizouAgenda } = await trocarCodigo(code, `${url.origin}/api/agenda/retorno`);
    if (!autorizouAgenda) return voltar("negado");

    // Só a agenda do próprio e-mail do CRM: evita expor uma agenda pessoal à equipe.
    const { data } = await supabaseAdmin.auth.admin.getUserById(userId);
    if (!email || email !== data.user?.email?.toLowerCase()) return voltar("conta");
    if (!refresh) return voltar("erro");

    const conexao = await supabaseAdmin.from("agenda_conexoes").upsert({ user_id: userId, precisa_reconectar: false });
    const token = conexao.error ? conexao : await supabaseAdmin.from("agenda_tokens").upsert({ user_id: userId, token: cifrar(refresh) });
    if (token.error) throw new Error(token.error.message);
    return voltar("ok");
  } catch (err) {
    console.error(`[agenda] retorno: ${err instanceof Error ? err.message : err}`);
    return voltar("erro");
  }
}
