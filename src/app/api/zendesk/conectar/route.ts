import { NextResponse } from "next/server";
import { exigirAdmin } from "@/lib/adminApi";
import { COOKIE_ZENDESK, iniciarAutorizacao } from "@/lib/zendesk/client";

// Botão "Conectar" (só admin): devolve o endereço da autorização no Zendesk.
export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;
  try {
    const origem = new URL(request.url).origin;
    const { url, cookie } = iniciarAutorizacao(`${origem}/api/zendesk/callback`);
    const r = NextResponse.json({ url });
    r.cookies.set(COOKIE_ZENDESK, cookie, { httpOnly: true, sameSite: "lax", secure: origem.startsWith("https"), path: "/api/zendesk", maxAge: 600 });
    return r;
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Não foi possível começar a conexão." }, { status: 500 });
  }
}
