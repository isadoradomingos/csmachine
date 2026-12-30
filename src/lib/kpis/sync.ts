// Calcula os KPIs automáticos de cada mês e grava em kpi_valores com origem "automatico".
// Não mexe nos valores da planilha nem nos preenchidos à mão.

import "server-only";
import { supabaseAdmin } from "@/lib/adminApi";
import { PRAZO_CONTATO, acharDetratores, type ClienteDetrator, type ContatoDetrator, type RespostaDetrator } from "@/lib/detratores";
import { ehRestrito, mesDe, type ServicoKpi } from "@/lib/kpis";

const PESQUISAS: Record<ServicoKpi, string> = { Mobilidade: "NPS - Mobilidade", Entregas: "NPS - Entregas" };

type Pagina = PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>;
async function lerTudo<T>(oQue: string, montar: (de: number, ate: number) => Pagina): Promise<T[]> {
  const todos: T[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await montar(de, de + 999);
    if (error) throw new Error(`Falha ao ler ${oQue}: ${error.message}`);
    todos.push(...((data ?? []) as T[]));
    if ((data?.length ?? 0) < 1000) return todos;
  }
}

type Resposta = RespostaDetrator & { pesquisa: string };

export async function calcularQualidade() {
  const [respostas, clientes, contatos] = await Promise.all([
    lerTudo<Resposta>("as pesquisas", (de, ate) => supabaseAdmin.from("pesquisa_respostas").select("id, pesquisa, nota, codigo, codigo_matriz, respondida_em")
      .in("pesquisa", Object.values(PESQUISAS)).not("nota", "is", null).order("id").range(de, ate)),
    lerTudo<ClienteDetrator>("os clientes", (de, ate) => supabaseAdmin.from("clients").select("id, bandeira, cluster, csm_id").order("id").range(de, ate)),
    lerTudo<ContatoDetrator>("os contatos", (de, ate) => supabaseAdmin.from("client_contacts").select("client_id, date, type")
      .neq("type", "tentativa").eq("conta_cs", true).order("id").range(de, ate)),
  ]);
  const linhas: { mes: string; servico: ServicoKpi; indicador: string; valor: number }[] = [];
  for (const servico of Object.keys(PESQUISAS) as ServicoKpi[]) {
    const meses = new Map<string, Resposta[]>();
    for (const r of respostas) if (r.pesquisa === PESQUISAS[servico]) { const m = mesDe(r.respondida_em); meses.set(m, [...(meses.get(m) ?? []), r]); }
    for (const [mes, rs] of meses) {
      const detratores = acharDetratores(rs, clientes, contatos);
      const promotores = rs.filter(r => r.nota! >= 9).length;
      const valores = {
        nps: Math.round(((promotores - detratores.length) / rs.length) * 100),
        nps_respostas: rs.length,
        detratores: detratores.length,
        detratores_a: detratores.filter(d => d.cliente?.cluster === "A").length,
        detratores_contatados: detratores.filter(d => d.dias != null).length,
        detratores_fora_prazo: detratores.filter(d => d.dias != null && d.dias > PRAZO_CONTATO).length,
      };
      linhas.push(...Object.entries(valores).map(([indicador, valor]) => ({ mes: `${mes}-01`, servico, indicador, valor })));
    }
  }
  return linhas;
}

export async function sincronizarKpis() {
  const agora = new Date().toISOString();
  const linhas = (await calcularQualidade()).map(l => ({ ...l, origem: "automatico", restrito: ehRestrito(l.indicador), atualizado_em: agora }));
  for (let i = 0; i < linhas.length; i += 500) {
    const { error } = await supabaseAdmin.from("kpi_valores").upsert(linhas.slice(i, i + 500));
    if (error) throw new Error(`Falha ao gravar os KPIs: ${error.message}`);
  }
  return { valores: linhas.length, meses: new Set(linhas.map(l => l.mes)).size };
}
