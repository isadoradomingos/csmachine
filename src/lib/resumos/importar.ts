// Importa a planilha "Resumos CS (CRM)" para o banco. Só no servidor.
// A planilha é preenchida pela tarefa agendada do Claude de cada analista; aqui só lemos.
// Linhas já importadas não são sobrescritas: as edições feitas no CRM ficam valendo.

import "server-only";
import { supabaseAdmin } from "@/lib/adminApi";
import { lerPlanilha } from "@/lib/agenda/google";

const TIPOS = new Set(["Sugestão de melhoria", "Nova funcionalidade"]);

export type Regra = { chave: string; valor: string; descricao: string };

function porCabecalho(linhas: string[][]) {
  const [cab = [], ...resto] = linhas;
  const idx = Object.fromEntries(cab.map((c, i) => [c.trim(), i]));
  return resto
    .filter(l => l.some(c => c.trim()))
    .map(l => (col: string) => (idx[col] == null ? "" : (l[idx[col]] ?? "").trim()));
}

const data = (s: string) => (s && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : null);

/** E-mail (minúsculo) → id do usuário do CRM. */
async function usuariosPorEmail(): Promise<Map<string, string>> {
  const mapa = new Map<string, string>();
  for (let pagina = 1; pagina <= 20; pagina++) {
    const { data: lista, error } = await supabaseAdmin.auth.admin.listUsers({ page: pagina, perPage: 200 });
    if (error) throw new Error(error.message);
    for (const u of lista.users) if (u.email) mapa.set(u.email.toLowerCase(), u.id);
    if (lista.users.length < 200) break;
  }
  return mapa;
}

export async function importarResumos(tokenCifrado: string): Promise<{ resumos: number; sugestoes: number; enviadas: number; regras: Regra[] }> {
  const planilha = process.env.RESUMOS_PLANILHA_ID;
  if (!planilha) throw new Error("RESUMOS_PLANILHA_ID não configurado");

  const [linhasResumos, linhasSugestoes, linhasRegras, linhasEnviadas] = await Promise.all([
    lerPlanilha(tokenCifrado, planilha, "Resumos!A1:N"),
    lerPlanilha(tokenCifrado, planilha, "Sugestoes!A1:K"),
    lerPlanilha(tokenCifrado, planilha, "Regras!A1:C"),
    lerPlanilha(tokenCifrado, planilha, "ProdutoEnviadas!A1:E").catch(() => [] as string[][]),
  ]);
  const usuarios = await usuariosPorEmail();

  // 1) resumos novos (o par usuário + evento é único; os que já existem ficam como estão)
  const resumos = porCabecalho(linhasResumos).flatMap(c => {
    const userId = usuarios.get(c("analista_email").toLowerCase());
    if (!userId || !c("id_evento")) return [];
    return [{
      id_evento: c("id_evento"), user_id: userId, data_reuniao: data(c("data_reuniao")), titulo: c("titulo"),
      cliente: c("cliente"), contato: c("contato"), codigo_central: c("codigo_central").replace(/\D/g, ""),
      operacao: /entreg/i.test(c("operacao")) ? "Entregas" : "Mobilidade", fonte: c("fonte"),
      pipe: c("pipe"), whatsapp: c("whatsapp"), gerado_em: data(c("gerado_em")),
      link_evento: /^https:\/\/(www\.)?google\.com\/calendar\//.test(c("link_evento")) ? c("link_evento") : null,
    }];
  });
  let novosResumos = 0;
  for (let i = 0; i < resumos.length; i += 200) {
    const { data: ins, error } = await supabaseAdmin.from("resumos_reunioes")
      .upsert(resumos.slice(i, i + 200), { onConflict: "user_id,id_evento", ignoreDuplicates: true }).select("id");
    if (error) throw new Error(`Falha ao gravar resumos: ${error.message}`);
    novosResumos += ins?.length ?? 0;
  }

  // 2) sugestões novas, ligadas ao resumo do mesmo analista e evento
  const sugestoesPlanilha = porCabecalho(linhasSugestoes);
  let novasSugestoes = 0;
  if (sugestoesPlanilha.length) {
    const eventos = [...new Set(sugestoesPlanilha.map(c => c("id_evento")).filter(Boolean))];
    const existentes: { id: string; user_id: string; id_evento: string; codigo_central: string | null; operacao: string | null }[] = [];
    for (let i = 0; i < eventos.length; i += 100) {
      const { data: parte, error } = await supabaseAdmin.from("resumos_reunioes")
        .select("id, user_id, id_evento, codigo_central, operacao").in("id_evento", eventos.slice(i, i + 100));
      if (error) throw new Error(`Falha ao ler resumos: ${error.message}`);
      existentes.push(...(parte ?? []));
    }
    const resumoDe = new Map(existentes.map(r => [`${r.user_id}|${r.id_evento}`, r]));
    const sugestoes = sugestoesPlanilha.flatMap(c => {
      const userId = usuarios.get(c("analista_email").toLowerCase());
      const resumo = userId ? resumoDe.get(`${userId}|${c("id_evento")}`) : undefined;
      if (!resumo || !c("id")) return [];
      return [{
        id: `${userId}:${c("id")}`, resumo_id: resumo.id, user_id: userId,
        tipo: TIPOS.has(c("tipo")) ? c("tipo") : "Nova funcionalidade",
        pedido: c("pedido").slice(0, 255), motivo: c("motivo").slice(0, 2000),
        operacao: resumo.operacao, codigo_central: c("codigo_central").replace(/\D/g, "") || resumo.codigo_central,
      }];
    });
    for (let i = 0; i < sugestoes.length; i += 200) {
      const { data: ins, error } = await supabaseAdmin.from("resumos_sugestoes")
        .upsert(sugestoes.slice(i, i + 200), { onConflict: "id", ignoreDuplicates: true }).select("id");
      if (error) throw new Error(`Falha ao gravar sugestões: ${error.message}`);
      novasSugestoes += ins?.length ?? 0;
    }
  }

  // 3) resultado dos envios ao Produto feitos pela tarefa (só mexe em sugestões que estão "na fila" com aquele fila_id)
  let enviadas = 0;
  for (const c of porCabecalho(linhasEnviadas)) {
    const filaId = c("fila_id"), status = c("status");
    if (!/^[0-9a-f-]{36}$/i.test(filaId)) continue;
    const em = Date.parse(c("em"));
    const mudanca = status === "enviada"
      ? { status: "enviada", enviada_em: Number.isNaN(em) ? new Date().toISOString() : new Date(em).toISOString(), monday_item_id: c("submission_id").slice(0, 100) || null, erro: null }
      : status === "falhou" ? { status: "falhou", erro: (c("erro") || "O formulário recusou o envio.").slice(0, 500) } : null;
    if (!mudanca) continue;
    const { data: mudou } = await supabaseAdmin.from("resumos_sugestoes").update(mudanca).eq("fila_id", filaId).eq("status", "fila").select("id");
    enviadas += mudou?.length ?? 0;
  }

  const regras = porCabecalho(linhasRegras).map(c => ({ chave: c("chave"), valor: c("valor"), descricao: c("o que é") }));
  return { resumos: novosResumos, sugestoes: novasSugestoes, enviadas, regras };
}
