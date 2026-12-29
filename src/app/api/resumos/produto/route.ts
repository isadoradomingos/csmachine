// "Enviar ao Produto": registra no formulário do Produto (Monday) uma sugestão que o analista revisou.
// Só a própria pessoa envia as suas sugestões, e cada sugestão vai uma vez só.

import { NextResponse } from "next/server";
import { supabaseAdmin, usuarioLogado } from "@/lib/adminApi";
import { enviarSugestaoProduto, ErroProduto } from "@/lib/monday/produto";

const TRAVA_MS = 2 * 60_000;

export async function POST(request: Request) {
  const user = await usuarioLogado(request);
  if (!user) return NextResponse.json({ error: "Faça login novamente." }, { status: 401 });

  const { id } = await request.json().catch(() => ({}));
  if (typeof id !== "string" || id.length > 300) return NextResponse.json({ error: "Sugestão inválida." }, { status: 400 });

  const [{ data: s }, { data: pref }] = await Promise.all([
    supabaseAdmin.from("resumos_sugestoes").select("*").eq("id", id).eq("user_id", user.id).maybeSingle(),
    supabaseAdmin.from("resumos_preferencias").select("discord").eq("user_id", user.id).maybeSingle(),
  ]);
  if (!s) return NextResponse.json({ error: "Sugestão não encontrada." }, { status: 404 });
  // "enviando" há mais de 2 min = envio interrompido no meio (queda, aba fechada): pode tentar de novo.
  const interrompida = s.status === "enviando" && (!s.enviada_em || Date.now() - new Date(s.enviada_em).getTime() > TRAVA_MS);
  if (s.status === "enviada") return NextResponse.json({ error: "Esta sugestão já foi enviada." }, { status: 409 });
  if (s.status !== "pendente" && !interrompida) return NextResponse.json({ error: "Esta sugestão já está sendo enviada." }, { status: 409 });

  // Trava antes de enviar: evita registro duplicado com dois cliques ou duas abas.
  // Enquanto "enviando", enviada_em guarda a hora da trava.
  let trava = supabaseAdmin.from("resumos_sugestoes")
    .update({ status: "enviando", enviada_em: new Date().toISOString() }).eq("id", id).eq("status", s.status);
  if (interrompida) trava = s.enviada_em ? trava.eq("enviada_em", s.enviada_em) : trava.is("enviada_em", null);
  const { data: travada } = await trava.select("id");
  if (!travada?.length) return NextResponse.json({ error: "Esta sugestão já está sendo enviada." }, { status: 409 });

  try {
    const itemId = await enviarSugestaoProduto({
      discord: pref?.discord ?? "", tipo: s.tipo ?? "", quemPede: s.quem_pede ?? "Cliente", operacao: s.operacao ?? "",
      central: s.codigo_central ?? "", pedido: s.pedido ?? "", motivo: s.motivo ?? "",
    });
    await supabaseAdmin.from("resumos_sugestoes")
      .update({ status: "enviada", enviada_em: new Date().toISOString(), monday_item_id: itemId }).eq("id", id);
    console.info(`[resumos] sugestão enviada ao Produto (item ${itemId})`);
    return NextResponse.json({ ok: true });
  } catch (err) {
    await supabaseAdmin.from("resumos_sugestoes").update({ status: "pendente", enviada_em: null }).eq("id", id);
    if (err instanceof ErroProduto) return NextResponse.json({ error: err.message }, { status: 400 });
    console.error(`[resumos] envio ao Produto: ${err instanceof Error ? err.message : err}`);
    return NextResponse.json({ error: "Não foi possível enviar ao Produto agora." }, { status: 502 });
  }
}
