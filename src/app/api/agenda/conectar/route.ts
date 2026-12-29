import { NextResponse } from "next/server";
import { usuarioLogado } from "@/lib/adminApi";
import { COOKIE_ESTADO, COOKIE_VOLTAR, criarEstado, PAGINAS_RETORNO, urlAutorizacao } from "@/lib/agenda/google";

// Botão "Conectar Google Agenda": devolve o endereço da autorização no Google.
export async function POST(request: Request) {
  const user = await usuarioLogado(request);
  if (!user?.email) return NextResponse.json({ error: "Faça login novamente." }, { status: 401 });

  try {
    const { estado, cookie } = criarEstado(user.id);
    const retorno = `${new URL(request.url).origin}/api/agenda/retorno`;
    const resposta = NextResponse.json({ url: urlAutorizacao(retorno, estado, user.email) });
    const opcoes = { httpOnly: true, sameSite: "lax" as const, secure: retorno.startsWith("https"), path: "/api/agenda", maxAge: 600 };
    resposta.cookies.set(COOKIE_ESTADO, cookie, opcoes);
    // Página para onde voltar depois do Google (só as da lista; o padrão continua sendo o Planejamento).
    const { voltar } = await request.json().catch(() => ({}));
    if (typeof voltar === "string" && PAGINAS_RETORNO.includes(voltar)) resposta.cookies.set(COOKIE_VOLTAR, voltar, opcoes);
    return resposta;
  } catch (err) {
    console.error(`[agenda] conectar: ${err instanceof Error ? err.message : err}`);
    return NextResponse.json({ error: "A integração com o Google Agenda ainda não está configurada." }, { status: 500 });
  }
}
