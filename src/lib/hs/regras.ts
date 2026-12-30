// O formato das regras do Health Score. Os números (pesos, limites e faixas) ficam só no banco, na tabela
// hs_regras, que apenas o servidor lê: o repositório é público. Não colocar valores aqui.

export type OperacaoHS = "Corridas" | "Entregas";
export type Estagio = "Semente" | "Broto" | "Árvore" | "Floresta";
export const FUNCIONALIDADES = [
  "dinheiro", "debito_maquina", "credito_maquina", "eticket", "voucher", "cartao_app", "faturado", "pix",
  "desafios", "reabrir_cancelamento", "redistribuir_pendente",
] as const;
export type Funcionalidade = (typeof FUNCIONALIDADES)[number];

type Limites = { bom: number; limite: number };
type PesosRede = { painel: number; nps: number; suporte: number; filiais: number };
export type RegrasHS = {
  versao: string;
  bandas: { verde: number; amarelo: number };
  planosDeEntrada: string[];
  volume: { bom: number; medio: number };
  queda: Limites;
  /** minimo: abaixo dessas solicitações, a proporção vira ruído. */
  perdidas: { minimo: number } & Record<OperacaoHS, Limites>;
  clientes: { bom: number; medio: number };
  equilibrio: { folga: number; pequena: number; media: number; grande: number; populacaoMedia: number; populacaoGrande: number; densidadeGrande: number };
  nps: { respostas: number; bom: number; medio: number };
  suporte: { porMes: number };
  filiais: { limite: number };
  colapso: number;
  suspensoesDaTrava: number;
  /** Meses desde a ativação em que cada estágio começa. */
  estagios: { broto: number; arvore: number; floresta: number };
  uso: Record<OperacaoHS, { volume: number; queda: number; perdidas: number; clientes: number }>;
  painel: Record<OperacaoHS, { uso: number; equilibrio: number; competitivo: number; financeiro: number; funcionalidades: number }>;
  rede: { comFiliais: PesosRede; semFiliais: PesosRede };
  /** [quando ativa, pontos]: true = pontua se a funcionalidade está ativa; false = pontua se está inativa. */
  funcionalidades: Record<OperacaoHS, Record<Exclude<Estagio, "Semente">, Partial<Record<Funcionalidade, [boolean, number]>>>>;
};
