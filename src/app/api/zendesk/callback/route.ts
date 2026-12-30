import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { COOKIE_ZENDESK, EscopoAmplo, concluirAutorizacao, estadoConfere } from "@/lib/zendesk/client";

// Volta do Zendesk depois que a pessoa autoriza (ou não) a leitura.
export async function GET(request: Request) {
  const url = new URL(request.url);
  const voltar = (resultado: string) => {
    const r = NextResponse.redirect(`${url.origin}/admin/zendesk?conexao=${resultado}`);
    r.cookies.set(COOKIE_ZENDESK, "", { path: "/api/zendesk", maxAge: 0 });
    return r;
  };
  try {
    if (!estadoConfere((await cookies()).get(COOKIE_ZENDESK)?.value, url.searchParams.get("state"))) return voltar("erro");
    const code = url.searchParams.get("code");
    if (!code) return voltar("negado");
    await concluirAutorizacao(code, `${url.origin}/api/zendesk/callback`);
    return voltar("ok");
  } catch (err) {
    console.error(`[zendesk] callback: ${err instanceof Error ? err.message : err}`);
    return voltar(err instanceof EscopoAmplo ? "escopo" : "erro");
  }
}
