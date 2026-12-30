// Transforma o que vem do Lakehouse, do Zendesk e das pesquisas na entrada do motor. Só contas: não lê nem grava nada.

import type { Linha } from "@/lib/fabric/client";
import type { EntradaCentral, MesHS } from "./motor";
import type { Funcionalidade, OperacaoHS } from "./regras";

export type DadosHS = {
  bandeiras: Linha[]; cidades: Linha[]; cobranca: Linha[]; pessoas: Linha[]; suspensoes: Linha[]; desafios: Linha[]; desativadas: Linha[]; funcionalidades: Linha[];
  /** Por código da central. */
  tickets: Map<string, number>; clusters: Map<string, string>;
  /** Por código e operação ("123|Corridas"), da nota mais recente para a mais antiga. */
  notas: Map<string, number[]>;
};
/** Central que entrou dentro da janela e ainda não rodou. */
export type SemNota = Pick<EntradaCentral, "codigo" | "nome" | "rede" | "operacao" | "plano" | "matriz" | "ativa">;
/**
 * "planilha" repete as contas de hoje, para conferir: em Entregas as paradas entram só nas finalizadas, e a central
 * suspensa aparece sem corridas e sem suspensões.
 * "corrigido" são as regras confirmadas em 30/12/2026: perdidas do Lakehouse, e corridas e suspensões
 * reais das suspensas. Nos dois, o NPS são as últimas notas respondidas dentro da janela.
 */
export type ModoHS = "planilha" | "corrigido";

const PAGAMENTOS: Record<string, Funcionalidade> = {
  1: "dinheiro", 2: "debito_maquina", 3: "credito_maquina", 4: "eticket", 5: "voucher", 7: "cartao_app", 8: "faturado", 9: "pix",
};
const texto = (v: unknown) => String(v ?? "").trim();
const numero = (v: unknown) => (v == null || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const sim = (v: unknown) => ["1", "true"].includes(texto(v).toLowerCase());
export const codigoDe = (v: unknown) => texto(v).replace(/^0+(?=\d)/, "");
export const operacaoDe = (servico: unknown): OperacaoHS => (texto(servico) === "Entrega" ? "Entregas" : "Corridas");

/** Os 3 meses fechados antes da referência: "2026-12-01" → ["2026-09", "2026-10", "2026-11"]. */
export function janela(referencia: string): string[] {
  const [a, m] = referencia.split("-").map(Number);
  return [3, 2, 1].map(n => new Date(Date.UTC(a, m - 1 - n, 1)).toISOString().slice(0, 7));
}

export function montarEntrada(d: DadosHS, referencia: string, modo: ModoHS) {
  const meses = janela(referencia);
  const porId = new Map(d.bandeiras.map(b => [texto(b.id), b]));
  const matrizDe = (b: Linha): Linha => {
    let atual = b;
    for (let i = 0; i < 10; i++) {
      const mae = porId.get(texto(atual.bandeira_agrupadora_id));
      if (!mae || mae === atual || mae === b) break;
      atual = mae;
    }
    return atual;
  };
  const indice = (ls: Linha[], chave: (l: Linha) => string) => new Map(ls.map(l => [chave(l), l]));
  const id = (l: Linha) => texto(l.id), idMes = (l: Linha) => `${texto(l.id)}|${texto(l.mes)}`;
  const cobranca = indice(d.cobranca, idMes), pessoas = indice(d.pessoas, idMes), cidades = indice(d.cidades, id);
  const suspensoes = indice(d.suspensoes, id), funcoes = indice(d.funcionalidades, id), comDesafio = new Set(d.desafios.map(id));

  const centrais: EntradaCentral[] = [];
  const naoAvaliadas: SemNota[] = [], nomesDasRedes = new Map<string, string>();
  for (const b of d.bandeiras) {
    const codigo = codigoDe(b.cod_interno), chave = texto(b.id);
    if (!codigo || sim(b.bandeira_interna) || !["Ativa", "Suspensa"].includes(texto(b.status_bandeira))) continue;
    const semDados = modo === "planilha" && texto(b.status_bandeira) === "Suspensa";
    const operacao = operacaoDe(b.tipo_bandeira_servico), empresas: number[] = [];
    const mensal = meses.map((mes): MesHS => {
      const c = cobranca.get(`${chave}|${mes}`), p = pessoas.get(`${chave}|${mes}`), daCobranca = numero(c?.totais);
      // Central que não é cobrada direto vem zerada na cobrança: vale a contagem das solicitações
      const v = daCobranca ? c : p, solicitadas = numero(v?.totais);
      if (semDados || !v || !solicitadas) return { finalizadas: null, canceladas: null, motoristas: null, passageiros: null };
      // Em Entregas, cada parada adicional conta como uma entrega feita
      const finalizadas = (numero(v.finalizadas) ?? 0) + (operacao === "Entregas" ? numero(v.paradas) ?? 0 : 0);
      empresas.push(numero(p?.empresas) ?? 0);
      return {
        finalizadas, motoristas: numero(p?.motoristas) ?? 0, passageiros: numero(p?.passageiros) ?? 0,
        ...(modo === "planilha" ? { canceladas: solicitadas - finalizadas } : { canceladas: numero(v.perdidas) ?? solicitadas - finalizadas, solicitadas }),
      };
    });
    const ativacao = texto(b.data_ativacao).slice(0, 10) || null;
    const matriz = matrizDe(b);
    nomesDasRedes.set(texto(matriz.id), texto(matriz.nome));
    // Entrou dentro da janela e ainda não rodou: não dá para avaliar
    if (mensal.every(m => m.finalizadas == null) && (!ativacao || ativacao >= `${meses[0]}-01`)) {
      naoAvaliadas.push({ codigo, nome: texto(b.nome), rede: texto(matriz.id), operacao, plano: texto(b.tipo_licenca), matriz: matriz === b, ativa: texto(b.status_bandeira) === "Ativa" });
      continue;
    }

    const cidade = cidades.get(texto(b.cidade_id)), f = funcoes.get(chave);
    const pagamentos = new Set(texto(f?.pagamentos).split(","));
    centrais.push({
      codigo, nome: texto(b.nome), rede: texto(matriz.id), operacao, plano: texto(b.tipo_licenca), matriz: matriz === b,
      ativa: texto(b.status_bandeira) === "Ativa", ativacao, cluster: d.clusters.get(codigo) ?? null, meses: mensal,
      empresas: empresas.length ? empresas.reduce((s, n) => s + n, 0) / empresas.length : null,
      suspensoes: semDados ? 0 : numero(suspensoes.get(chave)?.n) ?? 0,
      concorrente: sim(cidade?.tem_99) || sim(cidade?.tem_uber), populacao: numero(cidade?.populacao), densidade: numero(cidade?.densidade_demografica),
      funcionalidades: {
        ...Object.fromEntries(Object.entries(PAGAMENTOS).map(([tipo, nome]) => [nome, pagamentos.has(tipo)])),
        desafios: comDesafio.has(chave), reabrir_cancelamento: sim(b.reabrir_cancelamento_taxista), redistribuir_pendente: sim(f?.redistribuir),
      },
      tickets: d.tickets.get(codigo) ?? 0, notas: d.notas.get(`${codigo}|${operacao}`) ?? [],
    });
  }

  const filiaisDesativadas = new Map<string, number>();
  for (const l of d.desativadas) {
    const b = porId.get(id(l));
    if (!b || texto(b.status_bandeira) !== "Desativada") continue;
    const matriz = matrizDe(b), k = `${texto(matriz.id)}|${operacaoDe(b.tipo_bandeira_servico)}`;
    if (matriz !== b) filiaisDesativadas.set(k, (filiaisDesativadas.get(k) ?? 0) + 1);
  }
  return { centrais, filiaisDesativadas, naoAvaliadas, nomesDasRedes };
}
