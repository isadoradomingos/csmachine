// Traz as respostas de pesquisa para o CRM. Na primeira vez busca tudo; depois, os últimos 45 dias,
// porque uma resposta começada pode ser terminada ou apagada mais tarde.

import { supabaseAdmin } from "@/lib/adminApi";
import { lerRespostas } from "@/lib/amplifique/api";
import { tratarResposta, type LinhaPesquisa } from "@/lib/amplifique/regras";

const PRIMEIRA = new Date("2025-11-01T12:00:00Z");
const DIAS = 45;

export async function sincronizarPesquisas() {
  const { count, error } = await supabaseAdmin.from("pesquisa_respostas").select("id", { count: "exact", head: true });
  if (error) throw new Error(`Falha ao ler o CRM: ${error.message}`);

  const agora = new Date();
  const { total, respostas } = await lerRespostas(count ? new Date(agora.getTime() - DIAS * 86_400_000) : PRIMEIRA, agora);
  if (respostas.length < total) throw new Error(`A leitura veio incompleta (${respostas.length} de ${total}) e nada foi gravado.`);

  const linhas = respostas.map(tratarResposta).filter((l): l is LinhaPesquisa => l !== null);
  for (let i = 0; i < linhas.length; i += 500) {
    const lote = linhas.slice(i, i + 500).map(l => ({ ...l, sincronizado_em: agora.toISOString() }));
    const { error } = await supabaseAdmin.from("pesquisa_respostas").upsert(lote);
    if (error) throw new Error(`Falha ao gravar as respostas: ${error.message}`);
  }
  const apagadas = respostas.filter(r => r.deleted).map(r => r._id);
  for (let i = 0; i < apagadas.length; i += 100) {
    const { error } = await supabaseAdmin.from("pesquisa_respostas").delete().in("id", apagadas.slice(i, i + 100));
    if (error) throw new Error(`Falha ao tirar as respostas apagadas: ${error.message}`);
  }
  return { lidas: respostas.length, gravadas: linhas.length, semCodigo: linhas.filter(l => !l.codigo).length, semNome: linhas.filter(l => l.pesquisa === "Outra pesquisa").length };
}
