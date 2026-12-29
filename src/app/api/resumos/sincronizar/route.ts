import { NextResponse } from "next/server";
import { supabaseAdmin, usuarioLogado } from "@/lib/adminApi";
import { ReconectarAgenda, SemAcessoPlanilha, SemPermissaoPlanilha } from "@/lib/agenda/google";
import { importarResumos } from "@/lib/resumos/importar";

export const maxDuration = 60;

// A página Resumos de reuniões chama ao abrir e no botão "Atualizar":
// lê a planilha com a autorização do Google de quem está logado e traz o que é novo.
export async function POST(request: Request) {
  const user = await usuarioLogado(request);
  if (!user) return NextResponse.json({ error: "Faça login novamente." }, { status: 401 });

  const { data: guardado } = await supabaseAdmin.from("agenda_tokens").select("token").eq("user_id", user.id).maybeSingle();
  if (!guardado?.token) return NextResponse.json({ conectar: true }, { status: 409 });

  try {
    const r = await importarResumos(guardado.token);
    const planilhaUrl = `https://docs.google.com/spreadsheets/d/${process.env.RESUMOS_PLANILHA_ID}/edit`;
    return NextResponse.json({ ok: true, ...r, planilhaUrl });
  } catch (err) {
    if (err instanceof ReconectarAgenda || err instanceof SemPermissaoPlanilha) {
      return NextResponse.json({ conectar: true }, { status: 409 });
    }
    if (err instanceof SemAcessoPlanilha) {
      console.warn(`[resumos] sem acesso à planilha: ${err.message}`);
      return NextResponse.json({ semAcesso: true }, { status: 403 });
    }
    console.error(`[resumos] sincronizar: ${err instanceof Error ? err.message : err}`);
    return NextResponse.json({ error: "Não foi possível ler a planilha de resumos agora." }, { status: 502 });
  }
}
