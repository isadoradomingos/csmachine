// Cliente da API do Monday — SOMENTE LEITURA.
//
// Regra do projeto: a integração com o Monday nunca altera nada lá.
// Por isso este é o único ponto do código que fala com a API, e ele recusa
// qualquer operação que não seja uma consulta (query) antes de enviar.
// Uso só no servidor: o token vem de MONDAY_API_TOKEN e nunca vai ao navegador.

import "server-only";

const MONDAY_URL = "https://api.monday.com/v2";
const TEMPO_LIMITE_MS = 25_000;

export class MondayErro extends Error {}

/**
 * Confere se o texto GraphQL é só leitura. Recusa mutations e subscriptions
 * em qualquer posição (inclusive em documentos com várias operações).
 * Exportada para teste.
 */
export function garantirSomenteLeitura(documento: string): void {
  // tira comentários (# até o fim da linha) para a checagem não ser enganada
  const semComentarios = documento.replace(/#[^\n]*/g, " ");
  if (/\b(mutation|subscription)\b/i.test(semComentarios)) {
    throw new MondayErro("Bloqueado: a integração com o Monday é somente leitura.");
  }
  const inicio = semComentarios.trimStart();
  if (!(inicio.startsWith("query") || inicio.startsWith("{"))) {
    throw new MondayErro("Bloqueado: só consultas (query) são permitidas.");
  }
}

/** Conta as chamadas feitas na sincronização, para o registro de uso. */
export type ContadorChamadas = { total: number };

export async function consultarMonday<T>(
  documento: string,
  variaveis: Record<string, unknown>,
  contador: ContadorChamadas,
): Promise<T> {
  garantirSomenteLeitura(documento);

  const token = process.env.MONDAY_API_TOKEN;
  if (!token) throw new MondayErro("MONDAY_API_TOKEN não configurado.");

  const cabecalhos: Record<string, string> = {
    "Content-Type": "application/json",
    Authorization: token,
  };
  if (process.env.MONDAY_API_VERSION) cabecalhos["API-Version"] = process.env.MONDAY_API_VERSION;

  // No máximo 2 tentativas: só repete em limite de uso (429) ou instabilidade (5xx).
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    contador.total++;
    const resposta = await fetch(MONDAY_URL, {
      method: "POST",
      headers: cabecalhos,
      body: JSON.stringify({ query: documento, variables: variaveis }),
      signal: AbortSignal.timeout(TEMPO_LIMITE_MS),
      cache: "no-store",
    });

    if ((resposta.status === 429 || resposta.status >= 500) && tentativa === 1) {
      const espera = Math.min(Number(resposta.headers.get("Retry-After")) || 5, 30);
      await new Promise(r => setTimeout(r, espera * 1000));
      continue;
    }
    if (!resposta.ok) {
      throw new MondayErro(`Monday respondeu ${resposta.status}.`);
    }

    const corpo = (await resposta.json()) as { data?: T; errors?: { message?: string }[] };
    if (corpo.errors?.length) {
      // mensagem curta, sem ecoar dados
      throw new MondayErro(`Erro na consulta ao Monday: ${corpo.errors[0]?.message ?? "desconhecido"}`);
    }
    if (!corpo.data) throw new MondayErro("Resposta do Monday sem dados.");
    return corpo.data;
  }
  throw new MondayErro("Monday indisponível após nova tentativa.");
}
