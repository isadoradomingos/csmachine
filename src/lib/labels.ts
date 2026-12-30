// Rótulos de exibição para valores gravados no banco — o valor em si continua
// igual, só o texto mostrado na tela muda. O cadastro usa os nomes da plataforma
// (Driver, Entrega); o health score usa Corridas e Entregas.
export const OPERACAO_LABEL: Record<string, string> = {
  Driver: "Mobilidade",
  Corridas: "Mobilidade",
  Entrega: "Entregas",
};

/** Serviços do cadastro, como estão gravados em clients.operacao. */
export const OPERACOES = ["Driver", "Entrega", "Mototáxi", "Táxi"];

export function operacaoLabel(value: string | null | undefined): string {
  if (!value) return "";
  return OPERACAO_LABEL[value] ?? value;
}
