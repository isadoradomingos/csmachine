// Rodadas do Health Score: calcular guarda para conferência; só publicar muda as notas do CRM.

import "server-only";
import { supabaseAdmin } from "@/lib/adminApi";
import { lerDados, lerRegras, lerTudo } from "./dados";
import { janela, montarEntrada } from "./entrada";
import { calcularHealthScore } from "./motor";
import { montarRodada, type NotaAtual } from "./rodadaRegras";

const LOTE = 500;
/** Menos que isto, a leitura do Lakehouse falhou no meio: não dá para confiar na rodada. */
const MINIMO_DE_REDES = 0.8;
const CAMPOS = "id, referencia, origem, regras, centrais, redes, nota_media, calculada_em, publicada_em";

/** Sempre o mês corrente: cadastro e situação das centrais são os de hoje, então mês passado não dá para refazer. */
export function referenciaDeHoje(agora = new Date()): string {
  return `${agora.toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }).slice(0, 7)}-01`;
}

export async function estadoDasRodadas() {
  const [rascunho, publicadas, atual] = await Promise.all([
    supabaseAdmin.from("hs_rodadas").select(`${CAMPOS}, resumo`).is("publicada_em", null).order("id", { ascending: false }).limit(1).maybeSingle(),
    supabaseAdmin.from("hs_rodadas").select(CAMPOS).not("publicada_em", "is", null).order("publicada_em", { ascending: false }).limit(24),
    supabaseAdmin.from("hs_scores").select("importado_em").order("importado_em", { ascending: false }).limit(1).maybeSingle(),
  ]);
  const erro = rascunho.error ?? publicadas.error ?? atual.error;
  if (erro) throw new Error(`Falha ao ler as rodadas: ${erro.message}`);
  return { referencia: referenciaDeHoje(), rascunho: rascunho.data, publicadas: publicadas.data ?? [], noArDesde: atual.data?.importado_em ?? null };
}

export async function calcularRodada(usuario: string) {
  const referencia = referenciaDeHoje();
  const [regras, dados, atuais, leitura] = await Promise.all([
    lerRegras(referencia), lerDados(referencia),
    lerTudo<NotaAtual>("as notas atuais", (a, b) => supabaseAdmin.from("hs_scores").select("codigo_matriz, nome, operacao, banda, score, painel, nps, suporte, saude_filiais").eq("tipo", "rede").order("id").range(a, b)),
    supabaseAdmin.from("zendesk_leitura").select("lido_ate").eq("id", 1).maybeSingle(),
  ]);
  const entrada = montarEntrada(dados, referencia, "corrigido");
  const notas = calcularHealthScore(entrada.centrais, regras, { referencia, filiaisDesativadas: entrada.filiaisDesativadas, travaDeColapso: true });
  if (!notas.redes.length || notas.redes.length < atuais.length * MINIMO_DE_REDES) throw new Error(`O Lakehouse trouxe só ${notas.redes.length} redes, contra ${atuais.length} com nota hoje. Tente de novo mais tarde.`);

  const somar = (ns: Iterable<number>) => [...ns].reduce((s, n) => s + n, 0);
  const { linhas, resumo, media } = montarRodada({
    entrada, notas, regras, atuais, referencia, meses: janela(referencia), tickets: somar(dados.tickets.values()),
    respostas: somar([...dados.notas.values()].map(n => n.length)), ticketsLidosAte: leitura.data?.lido_ate ?? null,
  });

  const { data: antigas, error: e0 } = await supabaseAdmin.from("hs_rodadas").select("id").is("publicada_em", null);
  if (e0) throw new Error(`Falha ao ler as rodadas: ${e0.message}`);
  const { data: nova, error } = await supabaseAdmin.from("hs_rodadas")
    .insert({ referencia, regras: regras.versao, centrais: notas.centrais.length, redes: notas.redes.length, nota_media: media, calculada_por: usuario }).select("id").single();
  if (error) throw new Error(`Falha ao guardar a rodada: ${error.message}`);
  const lotes = Array.from({ length: Math.ceil(linhas.length / LOTE) }, (_, i) => linhas.slice(i * LOTE, (i + 1) * LOTE));
  const gravados = await Promise.all(lotes.map(l => supabaseAdmin.from("hs_rodada_notas").insert(l.map(nota => ({ rodada_id: nova.id, nota })))));
  const falha = gravados.find(g => g.error)?.error;
  // O resumo entra por último: rodada sem resumo ficou pela metade e não pode ser publicada
  const fim = falha ? { error: falha } : await supabaseAdmin.from("hs_rodadas").update({ resumo }).eq("id", nova.id);
  if (fim.error) {
    await supabaseAdmin.from("hs_rodadas").delete().eq("id", nova.id);
    throw new Error(`Falha ao guardar as notas: ${fim.error.message}`);
  }
  // Só existe um rascunho por vez
  if (antigas.length) await supabaseAdmin.from("hs_rodadas").delete().in("id", antigas.map(a => a.id)).is("publicada_em", null);
}

export async function publicarRodada(id: number, usuario: string) {
  const { data, error } = await supabaseAdmin.from("hs_rodadas").select("resumo, publicada_em").eq("id", id).maybeSingle();
  if (error) throw new Error(`Falha ao ler a rodada: ${error.message}`);
  if (!data || (!data.publicada_em && !data.resumo)) throw new Error("Esta rodada não existe mais. Calcule de novo.");
  const { error: erro } = await supabaseAdmin.rpc("hs_publicar", { p_rodada: id, p_usuario: usuario });
  if (erro) throw new Error(erro.message);
}
