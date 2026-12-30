// Regras do formulário "Sugestões para o Produto" (Monday WorkForms).
// O CRM NÃO escreve no Monday: ele só coloca a sugestão na fila (aba FilaProduto da planilha)
// e a tarefa agendada do Claude do responsável envia como resposta do formulário.

export const TIPOS_PEDIDO = ["Sugestão de melhoria", "Nova funcionalidade"];
export const QUEM_PEDE = ["Cliente", "Lead", "Parceiros ou fornecedores", "Interno (Gaudium)"];
export const OPERACOES = ["Mobilidade", "Entregas"];

export type SugestaoProduto = {
  discord: string;
  tipo: string;
  quemPede: string;
  operacao: string;
  central: string;
  pedido: string;
  motivo: string;
};

/** Confere o que o formulário exige. Devolve a mensagem de erro, ou null se estiver ok.
 *  No formulário, Operação e Código da central só aparecem (e são obrigatórios) quando quem pede é Cliente. */
export function validarSugestao(s: SugestaoProduto): string | null {
  if (!s.discord.trim()) return "Informe seu nome no Discord nas Configurações (o formulário exige).";
  if (!TIPOS_PEDIDO.includes(s.tipo)) return "Tipo de pedido inválido.";
  if (!QUEM_PEDE.includes(s.quemPede)) return "\"Quem pede\" inválido.";
  if (s.quemPede === "Cliente") {
    if (!OPERACOES.includes(s.operacao)) return "Operação inválida.";
    if (!/^\d+$/.test(s.central.trim())) return "O formulário exige o código da central (só números) quando quem pede é Cliente.";
  }
  if (!s.pedido.trim() || s.pedido.length > 255) return "O pedido precisa ter de 1 a 255 caracteres.";
  if (!s.motivo.trim() || s.motivo.length > 2000) return "O motivo precisa ter de 1 a 2000 caracteres.";
  return null;
}
