// Verificação da conexão com a Amplifique.me (só admin, só leitura, nada é gravado).
// Devolve contagens e nomes de campos: nunca nome, e-mail, telefone ou comentário de quem respondeu.

import { NextResponse } from "next/server";
import { exigirAdmin } from "@/lib/adminApi";
import { lerRespostas } from "@/lib/amplifique/api";

export const maxDuration = 60;

const contar = (itens: string[]) => itens.reduce<Record<string, number>>((o, x) => ({ ...o, [x]: (o[x] ?? 0) + 1 }), {});

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;
  try {
    const fim = new Date();
    const { total, respostas } = await lerRespostas(new Date(fim.getTime() - 30 * 86_400_000), fim);
    const campo = (r: (typeof respostas)[number], nome: string) => String(r.custom_fields?.[nome] ?? r.customer?.custom_fields?.[nome] ?? "").trim();
    const pesquisa = (r: (typeof respostas)[number]) =>
      typeof r._survey === "object" && r._survey ? r._survey.name ?? r._survey.title ?? `sem nome (campos: ${Object.keys(r._survey).join(", ")})` : String(r._survey);
    const datas = respostas.map(r => r.answered_at ?? "").filter(Boolean).sort();
    return NextResponse.json({
      ok: true, total, lidas: respostas.length,
      primeira: datas[0] ?? null, ultima: datas.at(-1) ?? null,
      porPesquisa: contar(respostas.map(pesquisa)),
      semCodigoPorPesquisa: contar(respostas.filter(r => !campo(r, "cod_bandeira")).map(pesquisa)),
      finalizadas: respostas.filter(r => r.finalized).length,
      tipos: contar(respostas.flatMap(r => (r.answers ?? []).map(a => `${a.type}${a.isMainMetric ? " (principal)" : ""}`))),
      quemRespondeu: contar(respostas.map(r => campo(r, "tipo_usuario") || "não informado")),
      ambiente: contar(respostas.map(r => campo(r, "ambiente") || "não informado")),
      campos: [...new Set(respostas.flatMap(r => Object.keys(r)))],
      camposPersonalizados: [...new Set(respostas.flatMap(r => Object.keys(r.custom_fields ?? {})))],
      codigos: [...new Set(respostas.map(r => campo(r, "cod_bandeira")).filter(Boolean))],
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message.slice(0, 300) : "Erro inesperado";
    console.error(`[sync-pesquisas] falhou: ${msg}`);
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }
}
