// ÚNICA EXCEÇÃO à regra "o CRM só lê o Monday" (aprovada em 29/12/2026):
// registrar uma sugestão do cliente no quadro do formulário do Produto, depois do OK do analista.
//
// Este módulo só consegue fazer UMA coisa: criar um item no quadro do formulário do Produto
// (MONDAY_PRODUTO_BOARD_ID), com o token próprio MONDAY_PRODUTO_TOKEN. Não edita, não apaga
// e não escreve em nenhum outro quadro. Toda a leitura do Monday continua em client.ts,
// que segue recusando qualquer alteração.

import "server-only";

const MONDAY_URL = "https://api.monday.com/v2";

// Perguntas do formulário do Produto = colunas do quadro que ele alimenta.
const COLUNAS = {
  discord: "short_text55s1ng8h",
  tipo: "color_mkqsey4a",
  quem: "color_mkqs3ng",
  operacao: "dropdown_mm29nmat",
  central: "text_mm38rnj6",
  motivo: "long_text_mkqsm15e",
  area: "dropdown_mkqsh7mz", // "Área da Gaudium": obrigatória no formulário
  canal: "color_mkqskh4b", // coluna interna do Produto
} as const;

// Quadro "Requests - Geral" (o que o formulário alimenta) e o grupo onde o formulário põe os pedidos.
const GRUPO_FORMULARIO = "group_mkqc82s0";
const AREA_CS = 5; // CS/CO
const CANAL_FORMULARIO_INTERNO = 0;

export const TIPOS_PEDIDO: Record<string, number> = { "Sugestão de melhoria": 105, "Nova funcionalidade": 3 };
export const QUEM_PEDE: Record<string, number> = { Cliente: 0, Lead: 3, "Parceiros ou fornecedores": 1, "Interno (Gaudium)": 2 };
const OPERACOES: Record<string, number> = { Mobilidade: 4, Entregas: 1 };

const CRIAR_ITEM = `mutation ($board: ID!, $grupo: String!, $nome: String!, $valores: JSON!) {
  create_item(board_id: $board, group_id: $grupo, item_name: $nome, column_values: $valores) { id }
}`;

export type SugestaoProduto = {
  discord: string;
  tipo: string;
  quemPede: string;
  operacao: string;
  central: string;
  pedido: string;
  motivo: string;
};

export class ErroProduto extends Error {}

/** Confere tudo o que o formulário exige. Devolve a mensagem de erro, ou null se estiver ok. */
export function validarSugestao(s: SugestaoProduto): string | null {
  if (!s.discord.trim()) return "Informe seu nome no Discord nas preferências (o formulário exige).";
  if (!(s.tipo in TIPOS_PEDIDO)) return "Tipo de pedido inválido.";
  if (!(s.quemPede in QUEM_PEDE)) return "\"Quem pede\" inválido.";
  if (!(s.operacao in OPERACOES)) return "Operação inválida.";
  if (!/^\d+$/.test(s.central.trim())) return "O formulário exige o código da central (só números).";
  if (!s.pedido.trim() || s.pedido.length > 255) return "O pedido precisa ter de 1 a 255 caracteres.";
  if (!s.motivo.trim() || s.motivo.length > 2000) return "O motivo precisa ter de 1 a 2000 caracteres.";
  return null;
}

export async function enviarSugestaoProduto(s: SugestaoProduto): Promise<string> {
  const erro = validarSugestao(s);
  if (erro) throw new ErroProduto(erro);

  // Usa um token próprio se existir; senão, o mesmo token já cadastrado para o painel de bugs.
  const token = process.env.MONDAY_PRODUTO_TOKEN || process.env.MONDAY_API_TOKEN;
  const board = process.env.MONDAY_PRODUTO_BOARD_ID;
  if (!token || !board || !/^\d+$/.test(board)) throw new ErroProduto("O envio ao Produto ainda não está configurado.");

  const valores = {
    [COLUNAS.discord]: s.discord.trim(),
    [COLUNAS.tipo]: { index: TIPOS_PEDIDO[s.tipo] },
    [COLUNAS.quem]: { index: QUEM_PEDE[s.quemPede] },
    [COLUNAS.operacao]: { ids: [OPERACOES[s.operacao]] },
    [COLUNAS.central]: s.central.trim(),
    [COLUNAS.motivo]: { text: s.motivo.trim() },
    [COLUNAS.area]: { ids: [AREA_CS] },
    [COLUNAS.canal]: { index: CANAL_FORMULARIO_INTERNO },
  };

  const resposta = await fetch(MONDAY_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: token },
    body: JSON.stringify({ query: CRIAR_ITEM, variables: { board, grupo: GRUPO_FORMULARIO, nome: s.pedido.trim(), valores: JSON.stringify(valores) } }),
    signal: AbortSignal.timeout(20_000),
    cache: "no-store",
  });
  if (!resposta.ok) throw new ErroProduto(`O Monday respondeu ${resposta.status}.`);
  const corpo = (await resposta.json()) as { data?: { create_item?: { id?: string } }; errors?: { message?: string }[] };
  const id = corpo.data?.create_item?.id;
  if (corpo.errors?.length || !id) throw new ErroProduto(`O Monday recusou o envio: ${corpo.errors?.[0]?.message ?? "sem detalhes"}`);
  return id;
}
