// Transforma a resposta da Amplifique.me na linha que o CRM guarda.
// Nome, e-mail e telefone de quem respondeu ficam de fora de propósito.

import type { RespostaPesquisa } from "@/lib/amplifique/api";

export type LinhaPesquisa = {
  id: string; pesquisa_id: string; pesquisa: string; tipo: string | null; nota: number | null; comentario: string | null;
  codigo: string | null; codigo_matriz: string | null; finalizada: boolean; respondida_em: string;
};

// A lista de respostas traz só o id da pesquisa. Pesquisa nova: acrescente o nome aqui.
const NOMES: Record<string, string> = {
  "6924a0ce9b3371d7070b7478": "NPS - Mobilidade",
  "6a0762634f558e9723bd281a": "NPS - Entregas",
  "693844a2ee182697ba6e59db": "Suporte",
  "693843255b608c0cd33fb2f6": "Estabilidade",
  "693846c25b608c0cd34134b0": "Novos clientes",
  "6b098d76a240857bcdda0f3a": "Plano Ultra",
  "6afee2162ffb36f502cd8ead": "Comunicação Desafios (passageiro)",
  "6ae39a7a761ec3c6e43ab704": "Comunicação Desafios",
  "6aea3334d540527d8ecfc4e5": "IA de atendimento do suporte",
  "6acf9ff77936ea7ba4ea94ef": "Pagamentos online",
  "6a76474c26905c20f3c0da24": "Pesquisa 99",
  "6967d18805e52e294aa2e625": "NPS Oficial - Teste B",
};

const texto = (v: unknown) => (typeof v === "string" || typeof v === "number" ? String(v).trim() : "") || null;

/** Devolve null quando a resposta não interessa: apagada, de teste ou sem nota e sem comentário. */
export function tratarResposta(r: RespostaPesquisa): LinhaPesquisa | null {
  const campo = (nome: string) => texto(r.custom_fields?.[nome]) ?? texto(r.customer?.custom_fields?.[nome]);
  const quando = r.answered_at ?? r.finalized_at ?? r.created_at;
  if (r.deleted || !quando || (campo("ambiente") ?? "producao") !== "producao") return null;

  const respostas = r.answers ?? [];
  const principal = respostas.find(a => a.isMainMetric) ?? respostas.find(a => a.type === "nps");
  const valor = texto(principal?.answer);
  const nota = valor != null && Number.isFinite(Number(valor)) ? Number(valor) : null;
  const comentario = respostas.filter(a => a.type === "text").map(a => texto(a.answer)).filter(Boolean).join("\n") || null;
  if (nota == null && !comentario) return null;

  const id = typeof r._survey === "string" ? r._survey : r._survey?._id ?? "";
  const nome = typeof r._survey === "object" ? texto(r._survey?.name) ?? texto(r._survey?.title) : null;
  return {
    id: r._id, pesquisa_id: id, pesquisa: nome ?? NOMES[id] ?? "Outra pesquisa", tipo: principal?.type ?? null, nota, comentario,
    codigo: campo("cod_bandeira"), codigo_matriz: campo("cod_matriz"), finalizada: r.finalized === true, respondida_em: quando,
  };
}
