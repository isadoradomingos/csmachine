// Da nota calculada à conferência: monta as linhas que vão para hs_scores, o que muda e os avisos.
// Só contas: não lê nem grava nada.

import type { montarEntrada } from "./entrada";
import type { BandaHS, NotaRede, calcularHealthScore } from "./motor";
import type { Estagio, RegrasHS } from "./regras";

export type NotaAtual = { codigo_matriz: string | null; nome: string | null; operacao: string | null; banda: string | null; score: number | null; painel: number | null; nps: number | null; suporte: number | null; saude_filiais: number | null };
export type ItemAviso = { codigo: string; nome: string; detalhe: string };
export type Aviso = { id: string; rotulo: string; grave: boolean; itens: ItemAviso[] };
export type Mudanca = { codigo: string; nome: string; operacao: string; bandaAntes: string; scoreAntes: number | null; banda: BandaHS; score: number; motivos: string[] };
export type Bandas = Record<BandaHS, number>;
export type ResumoRodada = {
  base: { centrais: number; tickets: number; respostas: number; meses: string[] };
  bandasAntes: Bandas; bandasDepois: Bandas; comparadas: number;
  mudancas: Mudanca[]; avisos: Aviso[];
};
export type LinhaHS = Record<string, string | number | null>;

/** Diferença de pontos, de um mês para o outro, que merece ser olhada. */
export const VARIACAO_GRANDE = 30;
/** Último mês com menos que isto do anterior: os dados do mês ainda não chegaram todos. */
const MES_INCOMPLETO = 0.7;

export const casa = (n: number | null) => (n == null ? null : Math.round(n * 10) / 10);
const chave = (codigo: string | null, operacao: string | null) => `${codigo}|${operacao}`;
const mostrar = (n: number | null) => (n == null ? "sem nota" : n.toLocaleString("pt-BR"));

function rotuloEstagio(e: Estagio, { estagios: r }: RegrasHS) {
  return { Semente: "Semente", Broto: `Broto (${r.broto}-${r.arvore}m)`, "Árvore": `Árvore (${r.arvore}-${r.floresta}m)`, Floresta: `Floresta (>${r.floresta}m)` }[e];
}

const contarBandas = (bs: (string | null)[]): Bandas => ({ Verde: bs.filter(b => b === "Verde").length, Amarelo: bs.filter(b => b === "Amarelo").length, Vermelho: bs.filter(b => b === "Vermelho").length });

/** O que mudou na nota da rede, em palavras. */
function motivosDe(a: NotaAtual, n: NotaRede): string[] {
  const partes: [string, number | null, number | null][] = [["Painel", a.painel, n.painel], ["NPS", a.nps, n.nps], ["Suporte", a.suporte, n.suporte], ["Filiais", a.saude_filiais, n.saudeFiliais]];
  const lista = partes.filter(([, antes, agora]) => (antes == null) !== (agora == null) || Math.abs((antes ?? 0) - (agora ?? 0)) >= 1).map(([nome, antes, agora]) => `${nome}: ${mostrar(casa(antes))} → ${mostrar(casa(agora))}`);
  if (n.travaSuspensoes) lista.push("Vermelho por suspensões");
  if (n.travaColapso) lista.push("Vermelho por queda forte de volume");
  return lista;
}

export function montarRodada({ entrada, notas, regras, atuais, meses, tickets, respostas, ticketsLidosAte, referencia }: {
  entrada: ReturnType<typeof montarEntrada>; notas: ReturnType<typeof calcularHealthScore>; regras: RegrasHS; atuais: NotaAtual[];
  meses: string[]; tickets: number; respostas: number; ticketsLidosAte: string | null; referencia: string;
}) {
  // O perfil junta a rede pelo nome: duas redes com o mesmo nome precisam de nomes diferentes
  const nomes = new Map<string, string>(), usados = new Set<string>();
  for (const r of notas.redes) {
    const nome = entrada.nomesDasRedes.get(r.rede) || `Rede ${r.rede}`;
    const unico = !usados.has(nome) ? nome : `${nome} (${r.codigoMatriz ?? `${r.rede}, ${r.operacao}`})`;
    usados.add(unico);
    nomes.set(chave(r.rede, r.operacao), unico);
  }
  const nomeDaRede = (rede: string, operacao: string) => nomes.get(chave(rede, operacao)) ?? entrada.nomesDasRedes.get(rede) ?? null;
  const daEntrada = new Map(entrada.centrais.map(c => [chave(c.codigo, c.operacao), c]));

  const linhas: LinhaHS[] = [
    ...notas.redes.map((r): LinhaHS => ({
      tipo: "rede", codigo_matriz: r.codigoMatriz, nome: entrada.nomesDasRedes.get(r.rede) ?? null, rede: nomeDaRede(r.rede, r.operacao), operacao: r.operacao, plano: r.plano,
      banda: r.banda, score: casa(r.score), painel: casa(r.painel), nps: r.nps, suporte: r.suporte, saude_filiais: r.saudeFiliais, n_centrais: r.centrais, n_filiais: r.filiais,
    })),
    ...notas.centrais.map((c): LinhaHS => {
      const e = daEntrada.get(chave(c.codigo, c.operacao));
      return {
        tipo: "central", codigo: c.codigo, nome: c.nome, rede: nomeDaRede(c.rede, c.operacao), operacao: c.operacao, plano: c.plano, banda: c.banda, score: casa(c.painel), painel: casa(c.painel),
        sub_volume: c.volume, sub_queda: c.queda, sub_perdidas: c.perdidas, sub_equilibrio: c.equilibrio, sub_competitivo: c.competitivo, sub_financeiro: c.financeiro,
        sub_funcionalidades: casa(c.funcionalidades), sub_uso: casa(c.uso), tipo_central: c.matriz ? "Matriz" : "Filial", status: e?.ativa ? "ATIVA" : "SUSPENSA",
        estagio: rotuloEstagio(c.estagio, regras), volume_medio: casa(c.volumeMedio), suspensoes: e?.suspensoes ?? 0,
      };
    }),
    ...entrada.naoAvaliadas.map((c): LinhaHS => ({
      tipo: "central", codigo: c.codigo, nome: c.nome, rede: nomeDaRede(c.rede, c.operacao), operacao: c.operacao, plano: c.plano, banda: "N/A", score: null,
      tipo_central: c.matriz ? "Matriz" : "Filial", status: c.ativa ? "ATIVA" : "SUSPENSA",
    })),
  ];

  const antes = new Map(atuais.filter(a => a.codigo_matriz).map(a => [chave(a.codigo_matriz, a.operacao), a]));
  const pares = notas.redes.flatMap(n => { const a = n.codigoMatriz ? antes.get(chave(n.codigoMatriz, n.operacao)) : undefined; return a ? [{ n, a }] : []; });
  const mudanca = ({ n, a }: (typeof pares)[number]): Mudanca => ({
    codigo: n.codigoMatriz ?? "", nome: entrada.nomesDasRedes.get(n.rede) ?? "", operacao: n.operacao, bandaAntes: a.banda ?? "N/A", scoreAntes: a.score, banda: n.banda, score: casa(n.score) ?? 0, motivos: motivosDe(a, n),
  });
  const avaliadas = new Set(notas.redes.map(n => chave(n.codigoMatriz, n.operacao)));

  const avisos: Aviso[] = [];
  const avisar = (id: string, rotulo: string, itens: ItemAviso[], grave = false) => { if (itens.length) avisos.push({ id, rotulo, grave, itens }); };
  for (const operacao of ["Corridas", "Entregas"]) {
    const total = (i: number) => entrada.centrais.filter(c => c.operacao === operacao).reduce((s, c) => s + (c.meses[i].finalizadas ?? 0), 0);
    const ultimo = total(2), anterior = total(1);
    if (anterior && ultimo < anterior * MES_INCOMPLETO) avisar(`incompleto-${operacao}`, `O último mês parece incompleto em ${operacao === "Corridas" ? "Mobilidade" : "Entregas"}`, [{ codigo: "", nome: meses[2], detalhe: `${mostrar(ultimo)} finalizadas, contra ${mostrar(anterior)} no mês anterior` }], true);
  }
  if (!ticketsLidosAte || ticketsLidosAte < `${referencia}T03:00:00`) avisar("tickets", "Os tickets do Zendesk ainda não cobrem o período todo", [{ codigo: "", nome: "Zendesk", detalhe: ticketsLidosAte ? `Lidos até ${ticketsLidosAte.slice(0, 10)}` : "A leitura não terminou" }], true);
  avisar("variacao", `Variação maior que ${VARIACAO_GRANDE} pontos`, pares.filter(({ n, a }) => a.score != null && Math.abs(n.score - a.score) > VARIACAO_GRANDE)
    .map(p => { const m = mudanca(p); return { codigo: m.codigo, nome: m.nome, detalhe: [`${mostrar(m.scoreAntes)} → ${mostrar(m.score)}`, ...m.motivos].join(" · ") }; }));
  avisar("sai", "Redes que deixam de ter nota", atuais.filter(a => a.codigo_matriz && !avaliadas.has(chave(a.codigo_matriz, a.operacao))).map(a => ({ codigo: a.codigo_matriz ?? "", nome: a.nome ?? "", detalhe: `Hoje: ${a.banda}, ${mostrar(a.score)}` })));
  avisar("sem-dados", "Centrais novas, ainda sem corridas para avaliar", entrada.naoAvaliadas.map(c => ({ codigo: c.codigo, nome: c.nome, detalhe: c.matriz ? "Principal" : "Filial" })));
  avisar("sem-principal", "Filiais avaliadas sem a principal", notas.redes.filter(r => !r.codigoMatriz).flatMap(r => notas.centrais.filter(c => c.rede === r.rede && c.operacao === r.operacao).map(c => ({ codigo: c.codigo, nome: c.nome, detalhe: `Rede ${entrada.nomesDasRedes.get(r.rede) ?? ""}` }))));
  avisar("sem-cluster", "Centrais principais sem cluster", entrada.centrais.filter(c => c.matriz && c.ativa && !c.cluster).map(c => ({ codigo: c.codigo, nome: c.nome, detalhe: c.plano })));

  const resumo: ResumoRodada = {
    base: { centrais: entrada.centrais.length + entrada.naoAvaliadas.length, tickets, respostas, meses },
    bandasAntes: contarBandas(atuais.map(a => a.banda)), bandasDepois: contarBandas(notas.redes.map(r => r.banda)), comparadas: pares.length,
    mudancas: pares.filter(({ n, a }) => a.banda !== n.banda).map(mudanca).sort((a, b) => (a.score - (a.scoreAntes ?? 0)) - (b.score - (b.scoreAntes ?? 0))), avisos,
  };
  const media = notas.redes.length ? casa(notas.redes.reduce((s, r) => s + r.score, 0) / notas.redes.length) : null;
  return { linhas, resumo, media };
}
