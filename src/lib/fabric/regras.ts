// Regras da atualização dos clientes migrados: tratam o que vem do Lakehouse antes de gravar.
// São as mesmas do Painel de Migração feito no Lovable, para os dois mostrarem os mesmos números.

import type { Linha } from "./client";

export const COLUNAS_CASOS = [
  "origem", "id_caso", "id_card", "bandeira_id", "grupo", "status_plataforma", "codigo_interno", "nome",
  "plano", "operacao", "servico", "concorrente_origem", "previsao_corridas_entregas", "previsao_texto_original",
  "data_venda", "venda_data_status", "data_onboarding", "data_ativacao", "etapa", "ordem_etapa",
  "percepcao_cliente", "status_bandeira", "responsavel_co", "vendedor", "cidade", "tipo_migracao", "migrafrota",
  "downloads_pre_migracao", "data_kickoff", "data_abertura_n2", "data_conclusao_n2", "data_onboarding_tecnico",
  "csat_nota", "motivo_cancelamento", "data_cancelamento_aprox", "ultima_etapa_alcancada", "atualizado_em",
];
export const COLUNAS_CORRIDAS = ["grupo", "mes_ref", "finalizadas", "mes_em_aberto", "mes_ativacao", "atualizado_em", "dados_ate", "fonte_mes"];

const texto = (v: unknown) => (v == null || v === "" ? null : String(v));

export function soData(v: unknown): string | null {
  const s = String(v ?? "").trim();
  return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
}
/** Horário sem fuso vem em UTC. */
export function comoUtc(v: unknown): string | null {
  const s = String(v ?? "").trim().replace(" ", "T");
  return !s ? null : /(Z|[+-]\d{2}:?\d{2})$/.test(s) ? s : `${s}Z`;
}
export const comoBool = (v: unknown) => ["1", "true", "t", "sim"].includes(String(v ?? "").trim().toLowerCase());

export function tratarCaso(r: Linha): Linha {
  return Object.fromEntries(COLUNAS_CASOS.map(c => {
    const v = r[c];
    if (c === "atualizado_em") return [c, comoUtc(v)];
    if (c.startsWith("data_")) return [c, soData(v)];
    if (c === "migrafrota" || c === "downloads_pre_migracao") return [c, v == null ? null : String(v)];
    return [c, v ?? null];
  }));
}

export const tratarCorrida = (r: Linha) => ({
  grupo: r.grupo,
  mes_ref: soData(r.mes_ref),
  finalizadas: Number(r.finalizadas ?? 0),
  mes_em_aberto: comoBool(r.mes_em_aberto),
  mes_ativacao: comoBool(r.mes_ativacao),
  atualizado_em: comoUtc(r.atualizado_em),
  dados_ate: soData(r.dados_ate),
  fonte_mes: texto(r.fonte_mes),
});

// ---------- trava contra leitura incompleta ----------
export type Contagem = { casos: number; legado: number; comGrupo: number; comAtivacao: number; corridas: number };

export const contar = (casos: Linha[], corridas: number): Contagem => ({
  casos: casos.length,
  legado: casos.filter(c => String(c.origem ?? "").toLowerCase() === "legado").length,
  comGrupo: casos.filter(c => c.grupo != null).length,
  comAtivacao: casos.filter(c => c.data_ativacao).length,
  corridas,
});

/** Compara o que foi lido com o que já está no CRM. Lista vazia = pode gravar. */
export function motivosDeSuspeita(lido: Contagem, atual: Contagem): string[] {
  const minimo: [keyof Contagem, string, number][] = [
    ["corridas", "corridas", 0.5], ["casos", "clientes", 0.7], ["comGrupo", "clientes com grupo", 0.5], ["comAtivacao", "clientes ativados", 0.5],
  ];
  const motivos = minimo.filter(([k, , parte]) => lido[k] < atual[k] * parte).map(([k, nome]) => `${nome}: vieram ${lido[k]}, o CRM tem ${atual[k]}`);
  if (atual.legado && !lido.legado) motivos.push(`clientes da planilha antiga: não veio nenhum, o CRM tem ${atual.legado}`);
  return motivos;
}

// ---------- cards do CS (termômetro e previsão) ----------
export function termometro(v: unknown): "Saudável" | "Atenção" | "Risco" | null {
  const s = String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  if (s.includes("saud")) return "Saudável";
  if (s.includes("aten")) return "Atenção";
  return s.includes("risc") || s.includes("crit") ? "Risco" : null;
}

function codigoDoCard(card: Linha): string {
  const titulo = String(card.title ?? "").trim();
  return /^\d+$/.test(titulo) ? titulo : String(card.formulario_abertura_bandeira ?? "").trim();
}

/** Um card por central (o mexido por último), só das centrais que são migradas. */
export function cardsPorCodigo(cards: Linha[], codigos: Set<string>): Map<string, Linha> {
  const m = new Map<string, Linha>();
  for (const c of cards) {
    const cod = codigoDoCard(c), atual = m.get(cod);
    if (cod && codigos.has(cod) && (!atual || String(c.updated_at ?? "") > String(atual.updated_at ?? ""))) m.set(cod, c);
  }
  return m;
}

function numeroBR(t: string): number {
  return Number((/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(t) ? t.replace(/\./g, "") : t).replace(",", "."));
}
const previsaoValida = (v: number) => (Number.isFinite(v) && v > 0 && v <= 2_000_000_000 ? Math.round(v) : null);

/** Texto livre do CS ("10 a 15 mil", "300 por dia") → corridas por mês; na faixa, vale o menor. */
export function previsaoDoCs(v: unknown): number | null {
  const s = String(v ?? "").trim().toLowerCase();
  if (!/\d/.test(s) || /cadastro|confirmar|n[aã]o identificado/.test(s)) return null;
  const numero = /(\d[\d.]*(?:,\d+)?)\s*(k|mil)?(?![a-zà-ú])/gi;
  const igual = s.lastIndexOf("=");
  if (igual >= 0) {
    const m = new RegExp(numero.source, "i").exec(s.slice(igual + 1));
    if (m) return previsaoValida(numeroBR(m[1]) * (m[2] ? 1000 : 1));
  }
  const [a, b] = [...s.matchAll(numero)];
  if (!a) return null;
  const n = numeroBR(a[1]);
  if (n === 0) return null;
  let total = n * (a[2] ? 1000 : 1);
  if (b && /^\s*(e|a|-|–|até)\s*$/.test(s.slice(a.index + a[0].length, b.index))) {
    if (!a[2] && b[2]) total = n * 1000;
    total = Math.min(total, numeroBR(b[1]) * (b[2] ? 1000 : 1));
  }
  if (/por dia|\/dia|ao dia|di[aá]ri/.test(s)) total *= 30;
  else if (/por semana|\/semana/.test(s)) total *= 4;
  return previsaoValida(total);
}
