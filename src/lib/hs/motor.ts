// Motor do Health Score, igual ao Playbook. Só contas: não lê nem grava nada, e recebe os números de fora (regras.ts).
// Cada central recebe um painel de 0 a 100; as centrais formam a rede, que recebe o score final e a banda.

import type { Estagio, Funcionalidade, OperacaoHS, RegrasHS } from "./regras";

export type BandaHS = "Verde" | "Amarelo" | "Vermelho";
/** Um mês da janela. null = sem dado no mês. Sem solicitadas, valem finalizadas + canceladas. */
export type MesHS = { finalizadas: number | null; canceladas: number | null; solicitadas?: number | null; motoristas: number | null; passageiros: number | null };

export type EntradaCentral = {
  codigo: string;
  nome: string;
  rede: string;
  operacao: OperacaoHS;
  plano: string;
  matriz: boolean;
  ativa: boolean;
  ativacao: string | null;
  cluster: string | null;
  /** Os 3 meses da janela, do mais antigo ao mais recente. */
  meses: MesHS[];
  /** Média de empresas distintas atendidas na janela (só Entregas). */
  empresas: number | null;
  suspensoes: number;
  concorrente: boolean;
  populacao: number | null;
  densidade: number | null;
  funcionalidades: Partial<Record<Funcionalidade, boolean>>;
  /** Tickets abertos na janela. */
  tickets: number;
  /** Notas de NPS, da mais recente para a mais antiga. */
  notas: number[];
};

export type NotaCentral = {
  codigo: string; nome: string; rede: string; operacao: OperacaoHS; plano: string; matriz: boolean;
  volumeMedio: number; volume: number; queda: number; perdidas: number;
  equilibrio: number | null; competitivo: number | null; clientes: number | null;
  financeiro: number; funcionalidades: number; estagio: Estagio; uso: number; painel: number;
  pesoNaRede: number; colapso: boolean; banda: BandaHS;
};

export type NotaRede = {
  rede: string; operacao: OperacaoHS; codigoMatriz: string | null; plano: string; centrais: number; filiais: number;
  painel: number; nps: number; npsMedia: number | null; suporte: number; saudeFiliais: number | null;
  score: number; travaSuspensoes: boolean; travaColapso: boolean; banda: BandaHS;
};

/** A planilha classifica a nota já arredondada em uma casa. */
const arredondar = (n: number) => Math.round(n * 10) / 10;
export const bandaDe = (nota: number, { bandas }: RegrasHS): BandaHS => (arredondar(nota) >= bandas.verde ? "Verde" : arredondar(nota) >= bandas.amarelo ? "Amarelo" : "Vermelho");

const soma = (ns: number[]) => ns.reduce((s, n) => s + n, 0);
const media = (ns: number[]) => (ns.length ? soma(ns) / ns.length : 0);

export function mediana(ns: number[]): number {
  const o = [...ns].sort((a, b) => a - b), m = Math.floor(o.length / 2);
  return o.length % 2 ? o[m] : (o[m - 1] + o[m]) / 2;
}

/** Finalizadas dos meses com dado. Mês com zero conta; mês sem dado, não. */
const finalizadas = (c: EntradaCentral) => c.meses.flatMap(m => m.finalizadas ?? []);
const volumeMedio = (c: EntradaCentral) => media(finalizadas(c));

/** O que é normal em cada operação e plano: mediana da média mensal das ativas com ao menos um mês de dado. */
export function medianasPorPlano(centrais: EntradaCentral[]): Map<string, number> {
  const grupos = new Map<string, number[]>();
  for (const c of centrais) {
    if (!c.ativa || !finalizadas(c).length) continue;
    const k = `${c.operacao}|${c.plano}`;
    grupos.set(k, [...(grupos.get(k) ?? []), volumeMedio(c)]);
  }
  return new Map([...grupos].map(([k, ns]) => [k, mediana(ns)]));
}

export function estagioDe(ativacao: string | null, referencia: string, { estagios }: RegrasHS): Estagio {
  if (!ativacao) return "Semente";
  const [a, m, d] = ativacao.slice(0, 10).split("-").map(Number), [ra, rm, rd] = referencia.slice(0, 10).split("-").map(Number);
  const meses = (ra - a) * 12 + (rm - m) - (rd < d ? 1 : 0);
  return meses < estagios.broto ? "Semente" : meses < estagios.arvore ? "Broto" : meses < estagios.floresta ? "Árvore" : "Floresta";
}

function notaVolume(c: EntradaCentral, medianas: Map<string, number>, { volume }: RegrasHS) {
  const indice = volumeMedio(c) / (medianas.get(`${c.operacao}|${c.plano}`) || Infinity);
  return indice > volume.bom ? 100 : indice >= volume.medio ? 50 : 0;
}

/** Do primeiro ao último mês com dado. Quem não tinha volume no primeiro não tem do que cair. */
function notaQueda(c: EntradaCentral, { queda }: RegrasHS) {
  const ms = finalizadas(c), primeiro = ms[0], ultimo = ms[ms.length - 1];
  if (!primeiro) return 100;
  const caiu = (primeiro - ultimo) / primeiro;
  return caiu < queda.bom ? 100 : caiu <= queda.limite ? 50 : 0;
}

function notaPerdidas(c: EntradaCentral, { perdidas }: RegrasHS) {
  const canceladas = soma(c.meses.map(m => m.canceladas ?? 0));
  const solicitadas = soma(c.meses.map(m => m.solicitadas ?? (m.finalizadas ?? 0) + (m.canceladas ?? 0)));
  if (solicitadas < perdidas.minimo) return 100;
  const taxa = canceladas / solicitadas, { bom, limite } = perdidas[c.operacao];
  return taxa < bom ? 100 : taxa <= limite ? 50 : 0;
}

/** Motoristas por passageiro, conforme o porte da cidade. */
function notaEquilibrio(c: EntradaCentral, { equilibrio: r }: RegrasHS) {
  const mot = media(c.meses.flatMap(m => m.motoristas ?? [])), pas = media(c.meses.flatMap(m => m.passageiros ?? []));
  if (!pas) return mot ? 0 : 100;
  const pop = c.populacao ?? 0, limite = pop > r.populacaoGrande || (c.densidade ?? 0) > r.densidadeGrande ? r.grande : pop > r.populacaoMedia ? r.media : r.pequena;
  const razao = mot / pas;
  return razao < limite * r.folga ? 100 : razao <= limite ? 50 : 0;
}

function notaFuncionalidades(c: EntradaCentral, estagio: Estagio, { funcionalidades }: RegrasHS) {
  if (estagio === "Semente") return 100;
  return soma(Object.entries(funcionalidades[c.operacao][estagio]).map(([f, [ativa, pontos]]) => (Boolean(c.funcionalidades[f as Funcionalidade]) === ativa ? pontos : 0)));
}

export function calcularCentral(c: EntradaCentral, medianas: Map<string, number>, referencia: string, regras: RegrasHS): Omit<NotaCentral, "pesoNaRede" | "colapso" | "banda"> {
  const volume = notaVolume(c, medianas, regras), queda = notaQueda(c, regras), perdidas = notaPerdidas(c, regras);
  const financeiro = c.suspensoes >= 2 ? 0 : c.suspensoes === 1 ? 50 : 100;
  const estagio = estagioDe(c.ativacao, referencia, regras), funcionalidades = notaFuncionalidades(c, estagio, regras);
  const corridas = c.operacao === "Corridas", empresas = c.empresas ?? 0;
  const clientes = corridas ? null : empresas >= regras.clientes.bom ? 100 : empresas >= regras.clientes.medio ? 50 : 0;
  const equilibrio = corridas ? notaEquilibrio(c, regras) : null;
  const competitivo = !corridas ? null : c.concorrente && regras.planosDeEntrada.includes(c.plano) ? (volume === 100 ? 50 : 0) : 100;
  const u = regras.uso[c.operacao], p = regras.painel[c.operacao];
  const uso = u.volume * volume + u.queda * queda + u.perdidas * perdidas + u.clientes * (clientes ?? 0);
  const painel = p.uso * uso + p.equilibrio * (equilibrio ?? 0) + p.competitivo * (competitivo ?? 0) + p.financeiro * financeiro + p.funcionalidades * funcionalidades;
  return { codigo: c.codigo, nome: c.nome, rede: c.rede, operacao: c.operacao, plano: c.plano, matriz: c.matriz, volumeMedio: volumeMedio(c), volume, queda, perdidas, equilibrio, competitivo, clientes, financeiro, funcionalidades, estagio, uso, painel };
}

/**
 * Calcula tudo de uma vez: a mediana dos planos e o peso na rede dependem do conjunto.
 * filiaisDesativadas: quantas filiais de cada rede ("rede|operação") saíram na janela.
 */
export function calcularHealthScore(centrais: EntradaCentral[], regras: RegrasHS, opcoes: { referencia: string; filiaisDesativadas?: Map<string, number>; travaDeColapso?: boolean }) {
  const medianas = medianasPorPlano(centrais);
  const redes = new Map<string, EntradaCentral[]>();
  for (const c of centrais) { const k = `${c.rede}|${c.operacao}`; redes.set(k, [...(redes.get(k) ?? []), c]); }

  const notasCentrais: NotaCentral[] = [], notasRedes: NotaRede[] = [];
  for (const [chave, membros] of redes) {
    const matriz = membros.find(c => c.matriz) ?? null, grupoA = membros.some(c => c.cluster === "A");
    const volumes = membros.map(c => soma(c.meses.map(m => m.finalizadas ?? 0))), total = soma(volumes);
    const notas = membros.map((c, i): NotaCentral => {
      const n = calcularCentral(c, medianas, opcoes.referencia, regras), pesoNaRede = total ? volumes[i] / total : 0;
      const colapso = Boolean(opcoes.travaDeColapso) && c.cluster === "A" && n.queda === 0 && pesoNaRede > regras.colapso;
      return { ...n, pesoNaRede, colapso, banda: colapso || c.suspensoes >= regras.suspensoesDaTrava ? "Vermelho" : bandaDe(n.painel, regras) };
    });
    notasCentrais.push(...notas);

    const painel = total ? soma(notas.map((n, i) => n.painel * volumes[i])) / total : media(notas.map(n => n.painel));
    const ultimas = matriz?.notas.slice(0, regras.nps.respostas) ?? [], npsMedia = ultimas.length ? media(ultimas) : null;
    const nps = npsMedia == null || npsMedia >= regras.nps.bom ? 100 : npsMedia >= regras.nps.medio ? 50 : 0;
    const plano = matriz?.plano ?? membros[0].plano;
    const tickets = matriz?.tickets ?? 0, mesesAtivos = (matriz && finalizadas(matriz).length) || 3;
    const suporte = (regras.planosDeEntrada.includes(plano) ? tickets > 0 : tickets / mesesAtivos > regras.suporte.porMes) ? 100 : 0;
    const filiais = membros.filter(c => !c.matriz).length, sairam = opcoes.filiaisDesativadas?.get(chave) ?? 0;
    const parteQueSaiu = filiais + sairam ? sairam / (filiais + sairam) : 0;
    const saudeFiliais = filiais + sairam ? (parteQueSaiu === 1 ? 0 : parteQueSaiu > regras.filiais.limite ? 50 : 100) : null;
    const p = saudeFiliais == null ? regras.rede.semFiliais : regras.rede.comFiliais;
    const score = p.painel * painel + p.nps * nps + p.suporte * suporte + p.filiais * (saudeFiliais ?? 0);
    const travaSuspensoes = (matriz?.suspensoes ?? 0) >= regras.suspensoesDaTrava;
    const travaColapso = Boolean(opcoes.travaDeColapso) && grupoA && soma(notas.map(n => (n.queda === 0 ? n.pesoNaRede : 0))) > regras.colapso;
    notasRedes.push({
      rede: membros[0].rede, operacao: membros[0].operacao, codigoMatriz: matriz?.codigo ?? null, plano, centrais: membros.length, filiais,
      painel, nps, npsMedia, suporte, saudeFiliais, score, travaSuspensoes, travaColapso, banda: travaSuspensoes || travaColapso ? "Vermelho" : bandaDe(score, regras),
    });
  }
  return { centrais: notasCentrais, redes: notasRedes, medianas };
}
