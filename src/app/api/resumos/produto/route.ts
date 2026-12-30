// "Colocar na fila do Produto": depois do OK do analista, a sugestão vai para a aba FilaProduto da planilha.
// A tarefa agendada do Claude do responsável envia como resposta do formulário do Produto e registra o
// resultado na aba ProdutoEnviadas; a sincronização da página traz o status de volta.
// O CRM não escreve no Monday.

import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { supabaseAdmin, usuarioLogado } from "@/lib/adminApi";
import { acrescentarLinha, ReconectarAgenda, SemAcessoPlanilha, SemPermissaoPlanilha } from "@/lib/agenda/google";
import { validarSugestao } from "@/lib/resumos/produto";

const TRAVA_MS = 2 * 60_000;
// Evita que o conteúdo vire fórmula se alguém abrir a planilha e editar a linha.
const texto = (v: string | null | undefined) => (v ?? "").replace(/^[=+\-@]/, "\u2019$&");

export async function POST(request: Request) {
  const user = await usuarioLogado(request);
  if (!user) return NextResponse.json({ error: "Faça login novamente." }, { status: 401 });

  const { id } = await request.json().catch(() => ({}));
  if (typeof id !== "string" || id.length > 300) return NextResponse.json({ error: "Sugestão inválida." }, { status: 400 });

  const planilha = process.env.RESUMOS_PLANILHA_ID;
  if (!planilha) return NextResponse.json({ error: "A planilha de resumos ainda não está configurada." }, { status: 500 });

  const [{ data: s }, { data: pref }, { data: guardado }] = await Promise.all([
    supabaseAdmin.from("resumos_sugestoes").select("*, resumos_reunioes(cliente, titulo)").eq("id", id).eq("user_id", user.id).maybeSingle(),
    supabaseAdmin.from("resumos_preferencias").select("discord").eq("user_id", user.id).maybeSingle(),
    supabaseAdmin.from("agenda_tokens").select("token").eq("user_id", user.id).maybeSingle(),
  ]);
  if (!s) return NextResponse.json({ error: "Sugestão não encontrada." }, { status: 404 });
  if (!guardado?.token) return NextResponse.json({ conectar: true, error: "Reconecte o Google para colocar na fila." }, { status: 409 });

  // "enviando" há mais de 2 min = gravação interrompida no meio: pode tentar de novo.
  const interrompida = s.status === "enviando" && (!s.na_fila_em || Date.now() - new Date(s.na_fila_em).getTime() > TRAVA_MS);
  if (s.status === "enviada") return NextResponse.json({ error: "Esta sugestão já foi enviada." }, { status: 409 });
  if (s.status === "fila") return NextResponse.json({ error: "Esta sugestão já está na fila do Produto." }, { status: 409 });
  if (!["pendente", "falhou"].includes(s.status) && !interrompida) return NextResponse.json({ error: "Esta sugestão já está sendo colocada na fila." }, { status: 409 });

  const dados = {
    discord: pref?.discord ?? "", tipo: s.tipo ?? "", quemPede: s.quem_pede ?? "Cliente", operacao: s.operacao ?? "",
    central: s.codigo_central ?? "", pedido: s.pedido ?? "", motivo: s.motivo ?? "",
  };
  const erro = validarSugestao(dados);
  if (erro) return NextResponse.json({ error: erro }, { status: 400 });

  // Trava antes de gravar: evita duas linhas na fila com dois cliques ou duas abas.
  const agora = new Date().toISOString();
  let trava = supabaseAdmin.from("resumos_sugestoes").update({ status: "enviando", na_fila_em: agora }).eq("id", id).eq("status", s.status);
  if (interrompida) trava = s.na_fila_em ? trava.eq("na_fila_em", s.na_fila_em) : trava.is("na_fila_em", null);
  const { data: travada } = await trava.select("id");
  if (!travada?.length) return NextResponse.json({ error: "Esta sugestão já está sendo colocada na fila." }, { status: 409 });

  const filaId = randomUUID();
  const reuniao = (s as { resumos_reunioes?: { cliente?: string | null; titulo?: string | null } }).resumos_reunioes;
  try {
    await acrescentarLinha(guardado.token, planilha, "FilaProduto", [
      filaId, id, (user.email ?? "").toLowerCase(), texto(dados.discord.trim()), dados.tipo, dados.quemPede,
      dados.quemPede === "Cliente" ? dados.operacao : "", dados.quemPede === "Cliente" ? dados.central.trim() : "",
      texto(dados.pedido.trim()), texto(dados.motivo.trim()), texto(reuniao?.cliente), texto(reuniao?.titulo), agora,
    ]);
    await supabaseAdmin.from("resumos_sugestoes").update({ status: "fila", fila_id: filaId, na_fila_em: agora, erro: null }).eq("id", id);
    return NextResponse.json({ ok: true, fila_id: filaId, na_fila_em: agora });
  } catch (err) {
    await supabaseAdmin.from("resumos_sugestoes").update({ status: s.status === "falhou" ? "falhou" : "pendente", na_fila_em: null }).eq("id", id);
    if (err instanceof ReconectarAgenda || err instanceof SemPermissaoPlanilha) {
      return NextResponse.json({ conectar: true, error: "Reconecte o Google (a autorização agora inclui gravar na planilha de resumos) e tente de novo." }, { status: 409 });
    }
    if (err instanceof SemAcessoPlanilha) return NextResponse.json({ semAcesso: true, error: "Sua conta não tem acesso de edição à planilha de resumos." }, { status: 403 });
    console.error(`[resumos] fila do Produto: ${err instanceof Error ? err.message : err}`);
    return NextResponse.json({ error: "Não foi possível colocar na fila agora. A sugestão continua pendente." }, { status: 502 });
  }
}
