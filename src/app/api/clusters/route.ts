// Atualização em massa do cluster (A, B ou C) das centrais, a partir de uma planilha
// com "Código" e "Cluster". Só administradores. Altera SOMENTE o campo cluster.
// simular: true → só calcula o que mudaria, sem gravar (prévia).
// Cada mudança gravada entra no histórico do cliente (client_audit).

import { NextResponse } from "next/server";
import { exigirAdmin, supabaseAdmin } from "@/lib/adminApi";

const CLUSTERS = new Set(["A", "B", "C"]);
const MAX_LINHAS = 20_000;

type Entrada = { linhas?: unknown; deParaC?: unknown; simular?: unknown };
type Cliente = { id: string; marca: string; bandeira: string | null; cluster: string | null };
type Mudanca = { id: string; marca: string; bandeira: string; de: string | null; para: string };

export async function POST(request: Request) {
  const negado = await exigirAdmin(request);
  if (negado) return negado;

  const token = request.headers.get("authorization")!.replace(/^Bearer\s+/i, "");
  const { data: quem } = await supabaseAdmin.auth.getUser(token);

  const corpo = (await request.json().catch(() => ({}))) as Entrada;
  if (!Array.isArray(corpo.linhas) || corpo.linhas.length === 0 || corpo.linhas.length > MAX_LINHAS) {
    return NextResponse.json({ error: "Planilha vazia ou grande demais." }, { status: 400 });
  }

  // código → cluster (só códigos numéricos e clusters A/B/C)
  const novo = new Map<string, string>();
  let invalidas = 0;
  for (const l of corpo.linhas as { bandeira?: unknown; cluster?: unknown }[]) {
    const bandeira = String(l?.bandeira ?? "").trim().replace(/\.0$/, "");
    const cluster = String(l?.cluster ?? "").trim().toUpperCase();
    if (!/^\d+$/.test(bandeira) || !CLUSTERS.has(cluster)) { invalidas++; continue; }
    novo.set(bandeira, cluster);
  }
  const deParaC = corpo.deParaC === true;

  // clientes do CRM
  const clientes: Cliente[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabaseAdmin.from("clients")
      .select("id, marca, bandeira, cluster").order("id").range(de, de + 999);
    if (error) return NextResponse.json({ error: "Não foi possível ler os clientes." }, { status: 500 });
    clientes.push(...((data ?? []) as Cliente[]));
    if (!data || data.length < 1000) break;
  }

  const mudancas: Mudanca[] = [];
  const encontrados = new Set<string>();
  let iguais = 0;
  for (const c of clientes) {
    const codigo = (c.bandeira ?? "").trim();
    let para = novo.get(codigo);
    if (para) encontrados.add(codigo);
    if (!para && deParaC && c.cluster === "D") para = "C"; // a categoria D deixou de existir
    if (para && para === c.cluster) iguais++;
    if (para && para !== c.cluster) mudancas.push({ id: c.id, marca: c.marca, bandeira: codigo, de: c.cluster, para });
  }

  const resumo = {
    mudancas: mudancas.length,
    porCluster: Object.fromEntries(["A", "B", "C"].map(k => [k, mudancas.filter(m => m.para === k).length])),
    iguais,
    semCadastro: [...novo.keys()].filter(k => !encontrados.has(k)).length,
    invalidas,
  };

  if (corpo.simular === true) {
    return NextResponse.json({ ok: true, ...resumo, lista: mudancas.map(({ marca, bandeira, de, para }) => ({ marca, bandeira, de, para })) });
  }

  // grava: histórico primeiro, depois o cluster, em lotes
  for (let i = 0; i < mudancas.length; i += 500) {
    const { error } = await supabaseAdmin.from("client_audit").insert(mudancas.slice(i, i + 500).map(m => ({
      client_id: m.id, user_id: quem.user?.id ?? null, action: "editou", entity: "Cliente",
      field: "Cluster", old_value: m.de ?? "(vazio)", new_value: m.para,
    })));
    if (error) return NextResponse.json({ error: "Falha ao registrar o histórico. Nada foi alterado neste lote." }, { status: 500 });
  }
  for (const k of ["A", "B", "C"]) {
    const ids = mudancas.filter(m => m.para === k).map(m => m.id);
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabaseAdmin.from("clients").update({ cluster: k }).in("id", ids.slice(i, i + 200));
      if (error) return NextResponse.json({ error: "Falha ao gravar parte das mudanças. Rode de novo: o que já mudou é ignorado." }, { status: 500 });
    }
  }
  console.info(`[clusters] ${mudancas.length} clientes atualizados`);
  return NextResponse.json({ ok: true, ...resumo });
}
