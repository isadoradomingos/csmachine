// KPIs da área de CS: a lista de indicadores e as contas das telas. Os valores ficam em kpi_valores (db/kpis.sql).
// Para criar um indicador, inclua em INDICADORES. Os que têm "conta" saem de outros e não são gravados.

export const SERVICOS = ["Mobilidade", "Entregas"] as const;
export type ServicoKpi = (typeof SERVICOS)[number];
export type Origem = "manual" | "planilha" | "automatico";
export type Formato = "numero" | "percentual" | "reais" | "dias" | "nota";
export type ValorKpi = { mes: string; servico: ServicoKpi; indicador: string; origem: Origem; valor: number; atualizado_em: string };

export type Indicador = {
  id: string;
  nome: string;
  formato: Formato;
  /** Para que lado é bom ir. Sem isso, a variação aparece sem cor. */
  melhor?: "maior" | "menor";
  ajuda?: string;
  /** Calculado pelo sistema todo mês (src/lib/kpis/sync.ts). */
  automatico?: true;
  /** Divide um indicador pelo outro. Em percentual, vezes 100. */
  conta?: { de: string; por: string };
};

export const GRUPOS: { nome: string; soAdmin?: true; indicadores: Indicador[] }[] = [
  {
    nome: "Qualidade",
    indicadores: [
      { id: "nps", nome: "NPS", formato: "numero", melhor: "maior", automatico: true, ajuda: "% de promotores menos % de detratores. Vai de -100 a 100." },
      { id: "nps_respostas", nome: "Respostas", formato: "numero", melhor: "maior", automatico: true },
      { id: "detratores", nome: "Detratores", formato: "numero", melhor: "menor", automatico: true, ajuda: "Respostas com nota de 0 a 6." },
      { id: "detratores_pct", nome: "Detratores (%)", formato: "percentual", melhor: "menor", conta: { de: "detratores", por: "nps_respostas" } },
      { id: "detratores_a", nome: "Detratores de cluster A", formato: "numero", melhor: "menor", automatico: true },
      { id: "detratores_contatados", nome: "Detratores contatados", formato: "numero", automatico: true, ajuda: "Detratores que tiveram um contato registrado no CRM depois da resposta. Tentativa sem retorno não conta." },
      { id: "detratores_contatados_pct", nome: "Contatados (%)", formato: "percentual", melhor: "maior", conta: { de: "detratores_contatados", por: "detratores" } },
      { id: "detratores_fora_prazo", nome: "Contatos fora do prazo", formato: "numero", melhor: "menor", automatico: true, ajuda: "Primeiro contato mais de 7 dias depois da resposta." },
      { id: "detratores_fora_prazo_pct", nome: "Fora do prazo (%)", formato: "percentual", melhor: "menor", ajuda: "Sobre os detratores contatados.", conta: { de: "detratores_fora_prazo", por: "detratores_contatados" } },
    ],
  },
  {
    nome: "Reclame Aqui",
    indicadores: [
      { id: "ra_reclamacoes", nome: "Reclamações", formato: "numero", melhor: "menor" },
      { id: "ra_nota", nome: "Nota dos últimos 6 meses", formato: "nota", melhor: "maior" },
    ],
  },
  {
    nome: "Retenção e churn",
    indicadores: [
      { id: "churn_rate", nome: "Churn rate", formato: "percentual", melhor: "menor", ajuda: "Principais que saíram no mês sobre o total de principais." },
      { id: "revenue_churn", nome: "Revenue churn", formato: "percentual", melhor: "menor" },
      { id: "logo_churn", nome: "Logo churn", formato: "numero", melhor: "menor", ajuda: "Centrais principais que saíram no mês." },
      { id: "churn_pedido", nome: "Churn a pedido", formato: "numero", melhor: "menor" },
      { id: "churn_inadimplencia", nome: "Churn por inadimplência", formato: "numero", melhor: "menor" },
      { id: "early_churn", nome: "Early churn", formato: "numero", melhor: "menor", ajuda: "Centrais que saíram pouco tempo depois de entrar." },
      { id: "early_churn_pct", nome: "Early churn (%)", formato: "percentual", melhor: "menor", ajuda: "Sobre o logo churn.", conta: { de: "early_churn", por: "logo_churn" } },
      { id: "churn_ab", nome: "Churn de cluster A ou B", formato: "numero", melhor: "menor" },
      { id: "churn_concorrencia", nome: "Perdidos para a concorrência", formato: "numero", melhor: "menor" },
      { id: "cancel_solicitados", nome: "Solicitações de cancelamento", formato: "numero", melhor: "menor" },
      { id: "cancel_solicitados_ab", nome: "Solicitações de cluster A ou B", formato: "numero", melhor: "menor" },
      { id: "churn_saved", nome: "Churn saved", formato: "numero", melhor: "maior", ajuda: "Clientes que pediram para sair e ficaram." },
      { id: "save_rate", nome: "Save rate", formato: "percentual", melhor: "maior", ajuda: "Churn saved sobre as solicitações de cancelamento.", conta: { de: "churn_saved", por: "cancel_solicitados" } },
    ],
  },
  {
    nome: "Crescimento",
    indicadores: [
      { id: "novas_principais", nome: "Novas principais", formato: "numero", melhor: "maior" },
      { id: "novas_filiais", nome: "Filiais", formato: "numero", melhor: "maior" },
      { id: "licencas", nome: "Licenças", formato: "numero", melhor: "maior" },
      { id: "migracoes", nome: "Migrações", formato: "numero", melhor: "maior" },
      { id: "negociacoes", nome: "Negociações", formato: "numero" },
    ],
  },
  {
    nome: "Receita",
    soAdmin: true,
    indicadores: [
      { id: "receita_filiais", nome: "Receita de filiais", formato: "reais", melhor: "maior" },
      { id: "receita_licencas", nome: "Receita de licenças", formato: "reais", melhor: "maior" },
      { id: "receita_migracoes", nome: "Receita de migrações", formato: "reais", melhor: "maior" },
      { id: "abdicado_filiais", nome: "Abdicado em filiais", formato: "reais", melhor: "menor" },
      { id: "abdicado_licencas", nome: "Abdicado em licenças", formato: "reais", melhor: "menor" },
      { id: "abdicado_migracoes", nome: "Abdicado em migrações", formato: "reais", melhor: "menor" },
      { id: "abdicado_negociacoes", nome: "Abdicado em negociações", formato: "reais", melhor: "menor" },
    ],
  },
  {
    nome: "Operação",
    indicadores: [
      { id: "corridas_finalizadas", nome: "Solicitações finalizadas", formato: "numero", melhor: "maior" },
      { id: "corridas_perdidas_pct", nome: "Solicitações perdidas (%)", formato: "percentual", melhor: "menor" },
    ],
  },
  {
    nome: "Adoption",
    indicadores: [
      { id: "aptos_iniciar", nome: "Aptos a iniciar a operação", formato: "numero" },
      { id: "nao_iniciaram", nome: "Não iniciaram a operação", formato: "numero", melhor: "menor" },
      { id: "nao_iniciaram_pct", nome: "Não iniciaram (%)", formato: "percentual", melhor: "menor", conta: { de: "nao_iniciaram", por: "aptos_iniciar" } },
      { id: "dias_ate_iniciar", nome: "Tempo até iniciar a operação", formato: "dias", melhor: "menor" },
      { id: "parados_60_dias", nome: "Ativados sem operação há mais de 60 dias", formato: "numero", melhor: "menor" },
      { id: "adoption_clientes", nome: "Clientes em Adoption", formato: "numero" },
      { id: "adoption_reunioes", nome: "Reuniões de Adoption", formato: "numero", melhor: "maior" },
      { id: "adoption_iniciaram", nome: "Iniciaram a operação pelo Adoption", formato: "numero", melhor: "maior" },
      { id: "adoption_iniciaram_60", nome: "Iniciaram em até 60 dias da venda", formato: "numero", melhor: "maior" },
      { id: "adoption_dias", nome: "Tempo da venda até iniciar", formato: "dias", melhor: "menor", ajuda: "Só clientes que passaram pelo Adoption." },
    ],
  },
  {
    nome: "Scale",
    indicadores: [
      { id: "scale_clientes", nome: "Clientes em Scale", formato: "numero" },
      { id: "scale_reunioes", nome: "Reuniões de Scale", formato: "numero", melhor: "maior" },
      { id: "scale_marco", nome: "Atingiram o marco", formato: "numero", melhor: "maior" },
      { id: "scale_migracao", nome: "Clientes de migração", formato: "numero" },
      { id: "scale_contatos_migracao", nome: "Contatos de migração", formato: "numero", melhor: "maior" },
    ],
  },
];

export const INDICADORES = new Map(GRUPOS.flatMap(g => g.indicadores.map(i => [i.id, i] as const)));
/** Os que um admin preenche: sem conta e ainda sem cálculo automático. */
export const paraPreencher = (g: (typeof GRUPOS)[number]) => g.indicadores.filter(i => !i.conta && !i.automatico);
export const ehRestrito = (id: string) => GRUPOS.some(g => g.soAdmin && g.indicadores.some(i => i.id === id));

export type Ponto = { valor: number; origem: Origem };
const PESO: Record<Origem, number> = { manual: 3, planilha: 2, automatico: 1 };
const chave = (servico: string, indicador: string, mes: string) => `${servico}|${indicador}|${mes}`;

/** Junta os valores e devolve a consulta por serviço, indicador e mês ("2026-11"). */
export function montarKpis(valores: ValorKpi[]) {
  const mapa = new Map<string, Ponto>();
  const meses = new Set<string>();
  for (const v of valores) {
    const mes = v.mes.slice(0, 7), k = chave(v.servico, v.indicador, mes), atual = mapa.get(k);
    meses.add(mes);
    if (!atual || PESO[v.origem] > PESO[atual.origem]) mapa.set(k, { valor: Number(v.valor), origem: v.origem });
  }
  function ler(servico: ServicoKpi, id: string, mes: string): Ponto | null {
    const conta = INDICADORES.get(id)?.conta;
    if (!conta) return mapa.get(chave(servico, id, mes)) ?? null;
    const de = ler(servico, conta.de, mes), por = ler(servico, conta.por, mes);
    return de && por?.valor ? { valor: (de.valor / por.valor) * 100, origem: de.origem } : null;
  }
  return { meses: [...meses].sort(), ler };
}

export function mesAnterior(mes: string, quantos = 1): string {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 - quantos, 1)).toISOString().slice(0, 7);
}
export const mesDe = (iso: string | Date) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" }).slice(0, 7);

const partes = (mes: string, month: "short" | "long") => {
  const [a, m] = mes.split("-").map(Number);
  return { a, nome: new Date(a, m - 1, 1).toLocaleDateString("pt-BR", { month }).replace(".", "") };
};
export const nomeCurto = (mes: string) => { const { a, nome } = partes(mes, "short"); return `${nome}/${String(a).slice(2)}`; };
export const nomeMes = (mes: string) => { const { a, nome } = partes(mes, "long"); return `${nome[0].toUpperCase()}${nome.slice(1)} de ${a}`; };

const num = (v: number, casas: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: casas });
export function fmtKpi(v: number | null | undefined, f: Formato): string {
  if (v == null) return "—";
  if (f === "reais") return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  if (f === "percentual") return `${num(v, 2)}%`;
  if (f === "dias") return `${num(v, 0)} ${Math.round(v) === 1 ? "dia" : "dias"}`;
  return num(v, 1);
}

/** Diferença para o mês anterior. Percentual varia em pontos (p.p.). */
export function variacao(atual: Ponto | null, antes: Ponto | null, i: Indicador): { texto: string; bom: boolean | null } | null {
  if (!atual || !antes) return null;
  const dif = Math.round((atual.valor - antes.valor) * 100) / 100;
  if (!dif) return { texto: "igual", bom: null };
  const texto = i.formato === "percentual" ? `${num(Math.abs(dif), 2)} p.p.` : fmtKpi(Math.abs(dif), i.formato);
  return { texto: `${dif > 0 ? "▲" : "▼"} ${texto}`, bom: i.melhor ? (dif > 0) === (i.melhor === "maior") : null };
}

/** Lê o que a pessoa digitou: "1.234,5", "12,5%" ou "R$ 10,00". Vazio vira null; inválido, undefined. */
export function lerNumero(texto: string): number | null | undefined {
  const t = texto.replace(/R\$|%|\s/g, "");
  if (!t) return null;
  if (!/^-?(\d+|\d{1,3}(\.\d{3})+)(,\d+)?$/.test(t)) return undefined;
  return Number(t.replace(/\./g, "").replace(",", "."));
}
