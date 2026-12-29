// Clientes migrados: leitura e contas das telas. Os números de cada cliente (fase, projeção,
// % do previsto, alertas) já vêm prontos da view v_migrados (db/migrados.sql).

import { supabase } from "@/lib/supabase";
import { buscarTudo } from "@/lib/base";

export type Migrado = {
  id_caso: string;
  codigo_interno: string | null;
  grupo: number | null;
  nome: string | null;
  status_bandeira: string | null;
  plano: string | null;
  operacao: string | null;
  concorrente: string | null;
  previsao: number | null;
  fonte_previsao: "CS" | "Planilha" | "Pipe CO" | null;
  previsao_texto_original: string | null;
  previsao_cs_original: string | null;
  tipo_migracao: string | null;
  data_venda: string | null;
  data_inicio_onboarding: string | null;
  data_kickoff: string | null;
  data_abertura_n2: string | null;
  data_conclusao_n2: string | null;
  data_onboarding_tecnico: string | null;
  data_ativacao: string | null;
  etapa: string | null;
  ordem_etapa: number | null;
  fase: "Onboarding" | "CS" | "Perdido";
  tipo_perda: string | null;
  percepcao_cliente: string | null;
  responsavel_co: string | null;
  vendedor: string | null;
  cidade: string | null;
  csat_nota: number | null;
  sincronizado_em: string | null;
  motivo_cancelamento: string | null;
  data_cancelamento_aprox: string | null;
  ultima_etapa_alcancada: string | null;
  ia_motivos: string[] | null;
  ia_confianca: string | null;
  ultimo_mes_fechado: string | null;
  meses_fechados_operando: number;
  finalizadas_ultimo_mes: number | null;
  finalizadas_mes_atual: number | null;
  mes_atual_ref: string | null;
  dados_ate: string | null;
  dias_no_mes: number | null;
  dias_decorridos_mes: number | null;
  atingimento: number | null;
  projecao_mes_atual: number | null;
  atingimento_projetado: number | null;
  atingimento_lista: number | null;
  base_atingimento_lista: "projeção" | "mês fechado" | null;
  dias_venda_ativacao: number | null;
  ultimo_marco: string | null;
  data_ultimo_marco: string | null;
  dias_desde_ultimo_marco: number | null;
  satisfacao: string | null;
  satisfacao_fonte: "CS" | "IA" | null;
  satisfacao_data: string | null;
  alertas: string[];
};

export type Corrida = { grupo: number; mes_ref: string; finalizadas: number; mes_em_aberto: boolean; mes_ativacao: boolean };

const CAMPOS_CORRIDA = "grupo, mes_ref, finalizadas, mes_em_aberto, mes_ativacao";

export async function carregarMigrados(): Promise<{ casos: Migrado[]; corridas: Corrida[] }> {
  const [casos, corridas] = await Promise.all([
    buscarTudo<Migrado>((de, ate, contar) => supabase.from("v_migrados").select("*", contar).order("id_caso").range(de, ate)),
    buscarTudo<Corrida>((de, ate, contar) =>
      supabase.from("migrados_corridas").select(CAMPOS_CORRIDA, contar).order("grupo").order("mes_ref").range(de, ate)),
  ]);
  return { casos, corridas };
}

export async function carregarMigrado(id: string): Promise<{ caso: Migrado | null; corridas: Corrida[] }> {
  const { data, error } = await supabase.from("v_migrados").select("*").eq("id_caso", id).maybeSingle();
  if (error) throw new Error(error.message);
  const caso = data as Migrado | null;
  // Sem ativação as corridas não contam
  if (!caso?.grupo || !caso.data_ativacao) return { caso, corridas: [] };
  const r = await supabase.from("migrados_corridas").select(CAMPOS_CORRIDA).eq("grupo", caso.grupo).order("mes_ref");
  if (r.error) throw new Error(r.error.message);
  return { caso, corridas: r.data as Corrida[] };
}

// ---------- textos ----------
const MESES = ["Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez"];
export const fmtMes = (d: string | null) => (d ? `${MESES[Number(d.slice(5, 7)) - 1]}/${d.slice(2, 4)}` : "—");
export const fmtData = (d: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "—");
export const fmtNum = (n: number | null) => (n == null ? "—" : n.toLocaleString("pt-BR"));
export const fmtDias = (n: number | null) => (n == null ? "—" : `${fmtNum(Math.round(n))} dia${Math.round(n) === 1 ? "" : "s"}`);
/** Perto da meta mostra uma casa sem arredondar, para 79,9% não virar 80%. */
export function fmtPct(r: number | null): string {
  if (r == null) return "—";
  const p = r * 100;
  return p >= 75 && p < 85 ? `${(Math.floor(p * 10 + 1e-9) / 10).toFixed(1).replace(".", ",")}%` : `${Math.round(p)}%`;
}

export const META = 0.8;
export const ETAPA_CS = "Em acompanhamento CS";
export const NAO_INFORMADO = "Não informado";
/** "Aguardando app" é o nome antigo de uma fase do pipe. */
const nomeEtapa = (e: string) => (e === "Aguardando app" ? "Aguardando envio para CS" : e);
export const rotuloEtapa = (c: Migrado) => (c.fase === "CS" ? ETAPA_CS : c.etapa ? nomeEtapa(c.etapa) : "—");
export function rotuloTipo(v: string | null): string {
  const t = v?.trim();
  return !t ? NAO_INFORMADO : t.startsWith("Não defini") ? "Não definido" : t;
}

export const SEM_SATISFACAO = "Sem marcação";
export const SATISFACOES = ["Saudável", "Atenção", "Risco", SEM_SATISFACAO];
export const satisfacaoDe = (c: Migrado) => c.satisfacao ?? SEM_SATISFACAO;

export const MOTIVOS_IA: Record<string, string> = {
  sem_retorno: "Sem retorno", nao_compareceu: "Não compareceu", pendencia_cliente: "Pendência do cliente",
  dificuldade_tecnica: "Dificuldade técnica", atraso_prazo: "Atraso de prazo", duvida_ou_resistencia: "Dúvida ou resistência",
  insatisfacao: "Insatisfação", ameaca_cancelamento: "Ameaça de cancelamento", engajado: "Engajado",
  evolucao_normal: "Evolução normal", sem_dados_suficientes: "Sem dados suficientes",
};

// ---------- filtros (ficam no endereço da página) ----------
const FAIXAS: [string, string, (p: number | null) => boolean][] = [
  ["ate2", "Até 2 mil", p => p != null && p <= 2000],
  ["2a10", "2 a 10 mil", p => p != null && p > 2000 && p <= 10000],
  ["10a30", "10 a 30 mil", p => p != null && p > 10000 && p <= 30000],
  ["30mais", "Acima de 30 mil", p => p != null && p > 30000],
  ["sem", "Sem previsão", p => p == null],
];
const NAO_ATIVADO = "nao";

export type Filtro = { chave: string; rotulo: string; valor: (c: Migrado) => string; texto?: (v: string) => string; ordem?: string[] };
export const FILTROS: Filtro[] = [
  { chave: "origem", rotulo: "Sistema de origem", valor: c => c.concorrente ?? NAO_INFORMADO },
  { chave: "tipo", rotulo: "Tipo de migração", valor: c => rotuloTipo(c.tipo_migracao) },
  {
    chave: "mes", rotulo: "Mês de ativação", valor: c => c.data_ativacao?.slice(0, 7) ?? NAO_ATIVADO,
    texto: v => (v === NAO_ATIVADO ? "Ainda não ativado" : fmtMes(v)),
  },
  { chave: "etapa", rotulo: "Etapa", valor: rotuloEtapa },
  { chave: "operacao", rotulo: "Operação", valor: c => c.operacao ?? NAO_INFORMADO },
  { chave: "plano", rotulo: "Plano", valor: c => c.plano ?? NAO_INFORMADO },
  { chave: "resp", rotulo: "Responsável CO", valor: c => c.responsavel_co ?? NAO_INFORMADO },
  {
    chave: "previsto", rotulo: "Corridas previstas/mês", valor: c => FAIXAS.find(f => f[2](c.previsao))![0],
    texto: v => FAIXAS.find(f => f[0] === v)?.[1] ?? v, ordem: FAIXAS.map(f => f[0]),
  },
  { chave: "satisfacao", rotulo: "Satisfação", valor: satisfacaoDe, ordem: SATISFACOES },
];

/** Opções de um filtro, só com o que existe nos dados. */
export function opcoesDoFiltro(f: Filtro, casos: Migrado[]): { valor: string; texto: string }[] {
  const pos = (v: string) => (f.ordem ? f.ordem.indexOf(v) : Number(v === NAO_INFORMADO || v === NAO_ATIVADO || v === "—"));
  return [...new Set(casos.map(f.valor))]
    .sort((a, b) => pos(a) - pos(b) || a.localeCompare(b, "pt-BR"))
    .map(valor => ({ valor, texto: f.texto?.(valor) ?? valor }));
}

export const aplicarFiltros = (casos: Migrado[], escolhas: Record<string, string[]>) =>
  casos.filter(c => FILTROS.every(f => !escolhas[f.chave]?.length || escolhas[f.chave].includes(f.valor(c))));

// ---------- contas da visão geral ----------
export const ehPerdido = (c: Migrado) => c.fase === "Perdido";
export const vigentes = (casos: Migrado[]) => casos.filter(c => !ehPerdido(c));
const noRitmo = (c: Migrado) => (c.atingimento_lista ?? 0) >= META;
const divide = (a: number, b: number) => (b ? a / b : null);
const numeros = (vs: (number | null)[]) => vs.filter((v): v is number => v != null);
const soma = (vs: (number | null)[]) => vs.reduce<number>((s, v) => s + (v ?? 0), 0);

export function mediana(vs: number[]): number | null {
  if (!vs.length) return null;
  const s = [...vs].sort((a, b) => a - b), m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

export function agrupar<T>(itens: T[], chave: (i: T) => string): [string, T[]][] {
  const g = new Map<string, T[]>();
  for (const i of itens) g.set(chave(i), [...(g.get(chave(i)) ?? []), i]);
  return [...g];
}

export const temAlerta = (c: Migrado) => c.alertas.some(a => a !== "Sem previsão de corridas");

export function indicadores(todos: Migrado[]) {
  const vig = vigentes(todos), perdidos = todos.filter(ehPerdido);
  const ativos = vig.filter(c => c.data_ativacao);
  const medidos = vig.filter(c => c.atingimento_lista != null);
  const real = soma(medidos.map(c => (c.base_atingimento_lista === "projeção" ? c.projecao_mes_atual : c.finalizadas_ultimo_mes)));
  const previsto = soma(medidos.map(c => c.previsao));
  const ciclos = numeros(ativos.map(c => c.dias_venda_ativacao));
  return {
    vendidos: todos.length, ativos: ativos.length, onboarding: vig.length - ativos.length,
    comMes: vig.filter(c => c.meses_fechados_operando >= 1).length,
    noRitmo: ativos.filter(noRitmo).length, taxa: divide(ativos.filter(noRitmo).length, ativos.length),
    real, previsto, volume: divide(real, previsto),
    ciclo: mediana(ciclos), nCiclo: ciclos.length,
    perdidos: perdidos.length, pctPerdidos: divide(perdidos.length, todos.length), previstoPerdido: soma(perdidos.map(c => c.previsao)),
    comAlerta: vig.filter(temAlerta).length, semPrevisao: vig.filter(c => c.previsao == null).length,
  };
}

const taxaSucesso = (cs: Migrado[], campo: "atingimento" | "atingimento_lista") => {
  const vs = numeros(cs.map(c => c[campo]));
  return divide(vs.filter(v => v >= META).length, vs.length);
};

export const porOrigem = (casos: Migrado[]) =>
  agrupar(vigentes(casos), c => c.concorrente ?? NAO_INFORMADO).map(([origem, cs]) => ({
    origem, clientes: cs.length,
    ativados: cs.filter(c => c.data_ativacao).length,
    comMes: cs.filter(c => c.meses_fechados_operando >= 1).length,
    taxa: taxaSucesso(cs, "atingimento_lista"),
    mediana: mediana(numeros(cs.map(c => c.atingimento_lista))),
    ciclo: mediana(numeros(cs.map(c => c.dias_venda_ativacao))),
  })).sort((a, b) => b.clientes - a.clientes || a.origem.localeCompare(b.origem, "pt-BR"));

/** Por mês de ativação; a taxa usa só meses fechados. */
export const porSafra = (casos: Migrado[]) =>
  agrupar(vigentes(casos).filter(c => c.data_ativacao), c => c.data_ativacao!.slice(0, 7))
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([mes, cs]) => ({
      mes, clientes: cs.length, comMes: cs.filter(c => c.meses_fechados_operando >= 1).length, taxa: taxaSucesso(cs, "atingimento"),
    }));

export const onboardingPorEtapa = (casos: Migrado[]) =>
  agrupar(casos.filter(c => c.fase === "Onboarding"), rotuloEtapa)
    .map(([etapa, cs]) => ({
      etapa, n: cs.length, ordem: cs[0].ordem_etapa ?? 99, dias: mediana(numeros(cs.map(c => c.dias_desde_ultimo_marco))),
    })).sort((a, b) => a.ordem - b.ordem);

const PRIORIDADE = ["Central suspensa", "Satisfação em risco", "Sem corridas no último mês fechado", "Parado há mais de 30 dias", "Abaixo de 80% do previsto"];
/** Quem precisa de ação, do alerta mais grave para o menos grave; depois, o menor % do previsto. */
export function precisamDeAcao(casos: Migrado[]): Migrado[] {
  const grau = (c: Migrado) => { const i = PRIORIDADE.findIndex(p => c.alertas.some(a => a.startsWith(p))); return i < 0 ? 99 : i; };
  return vigentes(casos).filter(temAlerta)
    .sort((a, b) => grau(a) - grau(b) || (a.atingimento_lista ?? 99) - (b.atingimento_lista ?? 99));
}

const ETAPAS_PIPE = ["Antes do kick-off", "Boas-vindas", "Kick Off", "Aguardando formulário", "Validação de formulário",
  "Pré reunião", "Reunião de Onboarding", "Aguardando envio para CS", "CSAT"];
const DEPOIS_ATIVACAO = "Depois da ativação";
/** Onde e por que perdemos: motivos por etapa, do que mais aparece para o que menos aparece. */
export function perdas(casos: Migrado[]) {
  const ps = casos.filter(ehPerdido);
  const motivo = (c: Migrado) => (c.tipo_perda === "Inativa após ativação" ? "Central desativada" : c.motivo_cancelamento?.trim() || "Sem motivo informado");
  const etapa = (c: Migrado) => {
    if (c.tipo_perda === "Inativa após ativação") return DEPOIS_ATIVACAO;
    const e = nomeEtapa(c.ultima_etapa_alcancada ?? "");
    return ETAPAS_PIPE.includes(e) ? e : NAO_INFORMADO;
  };
  const contar = (cs: Migrado[]) => agrupar(cs, motivo).map(([m, l]) => ({ motivo: m, n: l.length })).sort((a, b) => b.n - a.n || a.motivo.localeCompare(b.motivo, "pt-BR"));
  const ordem = [...ETAPAS_PIPE, NAO_INFORMADO, DEPOIS_ATIVACAO];
  return {
    motivos: contar(ps),
    etapas: agrupar(ps, etapa).map(([e, cs]) => ({ etapa: e, n: cs.length, motivos: contar(cs) }))
      .sort((a, b) => ordem.indexOf(a.etapa) - ordem.indexOf(b.etapa)),
    semPrevisao: ps.filter(c => c.previsao == null).length,
  };
}

/** Uma barra do gráfico de corridas; "extra" é o que falta para a projeção do mês. */
export type BarraMes = { mes: string; real: number; extra: number; nota: string };

export function corridasPorMes(casos: Migrado[], corridas: Corrida[]): BarraMes[] {
  const porGrupo = new Map(vigentes(casos).filter(c => c.data_ativacao && c.grupo != null).map(c => [c.grupo!, c]));
  const meses = agrupar(corridas.filter(r => porGrupo.has(r.grupo)), r => r.mes_ref.slice(0, 7));
  return meses.sort((a, b) => a[0].localeCompare(b[0])).map(([mes, rs]) => ({
    mes: fmtMes(mes),
    real: soma(rs.map(r => r.finalizadas)),
    extra: soma(rs.map(r => {
      const proj = porGrupo.get(r.grupo)!.projecao_mes_atual;
      return r.mes_em_aberto && proj != null ? Math.max(proj - r.finalizadas, 0) : 0;
    })),
    nota: `${rs.length} cliente${rs.length > 1 ? "s" : ""}`,
  }));
}

// ---------- lista ----------
export type AbaLista = "todos" | "onboarding" | "cs" | "perdidos";
export const daAba = (casos: Migrado[], aba: AbaLista) =>
  aba === "todos" ? vigentes(casos) : casos.filter(c => c.fase === (aba === "cs" ? "CS" : aba === "perdidos" ? "Perdido" : "Onboarding"));

/** Ordena por qualquer coluna; quem não tem valor fica sempre no fim. */
export function ordenar(casos: Migrado[], valor: (c: Migrado) => string | number | null, sentido: 1 | -1): Migrado[] {
  return [...casos].sort((a, b) => {
    const x = valor(a), y = valor(b);
    if (x == null || y == null) return Number(x == null) - Number(y == null);
    return (typeof x === "string" ? x.localeCompare(String(y), "pt-BR") : x - Number(y)) * sentido;
  });
}
