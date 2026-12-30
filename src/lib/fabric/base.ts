// Atualização da base de clientes pelo Lakehouse: prévia, aplicação aprovada e rotina diária.
// As regras do que muda estão em baseRegras.ts; o banco, em db/base_lakehouse.sql.

import "server-only";
import { createHash } from "crypto";
import { supabaseAdmin } from "@/lib/adminApi";
import { comFabric, FabricErro } from "./client";
import { calcularBase, motivosParaParar, type Campo, type ClienteCrm, type Mudanca, type Plano } from "./baseRegras";

const COLUNAS_CLIENTE = "id, bandeira, marca, status, situacao, operacao, plano, cluster, rede, tipo_central, cidade, representante_legal, telefone, email";
const COLUNAS_BANDEIRA = [
  "id", "cod_interno", "nome", "status_bandeira", "bandeira_interna", "bandeira_agrupadora_id", "cidade_id", "tipo_bandeira_servico", "tipo_licenca",
  "nome_representante_legal", "ddd", "telefone_representante_legal", "telefone_contato", "email_representante_legal", "email_contato", "email_administrador",
];
const NOMES: Record<Campo, string> = {
  marca: "Nome", status: "Status", situacao: "Situação", operacao: "Serviço", plano: "Plano", cluster: "Cluster", rede: "Rede",
  tipo_central: "Tipo de central", cidade: "Cidade", representante_legal: "Representante legal", telefone: "Telefone", email: "E-mail",
};

async function lerClientes(): Promise<ClienteCrm[]> {
  const todos: ClienteCrm[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabaseAdmin.from("clients").select(COLUNAS_CLIENTE).order("id").range(de, de + 999);
    if (error) throw new Error(`Falha ao ler os clientes do CRM: ${error.message}`);
    todos.push(...(data as ClienteCrm[]));
    if (data.length < 1000) return todos;
  }
}

async function montar() {
  const [clientes, lake] = await Promise.all([
    lerClientes(),
    comFabric(async consultar => ({
      bandeiras: await consultar(`select ${COLUNAS_BANDEIRA.join(", ")} from silver.bandeira order by id`),
      cidades: await consultar("select id, nome_cidade, cidade_estado from silver.cidade"),
      curva: await consultar("select bandeira_id, grupo_mobilidade, grupo_entrega from silver.bandeira_curva_abc"),
    })),
  ]);
  if (!lake.bandeiras.length) throw new FabricErro("O Lakehouse não trouxe nenhuma central.");
  const plano = calcularBase(clientes, lake);
  // Identifica a prévia: só se aplica exatamente o que foi mostrado
  const linhas = [...plano.novas.map(n => JSON.stringify(n)), ...plano.mudancas.map(m => JSON.stringify([m.id, m.campo, m.de, m.para]))].sort();
  return { plano, totais: [lake.bandeiras.length, clientes.length] as const, assinatura: createHash("sha256").update(linhas.join("\n")).digest("hex") };
}

export async function previaDaBase() {
  const { plano, assinatura } = await montar();
  return { ...plano, assinatura };
}

/** Executa as tarefas, no máximo 15 ao mesmo tempo. */
async function emParalelo(tarefas: (() => Promise<void>)[]) {
  const fila = [...tarefas];
  await Promise.all(Array.from({ length: 15 }, async () => {
    for (let t = fila.shift(); t; t = fila.shift()) await t();
  }));
}

const lotes = <T,>(xs: T[], n: number) => Array.from({ length: Math.ceil(xs.length / n) }, (_, i) => xs.slice(i * n, i * n + n));

async function gravar({ novas, mudancas }: Plano, quem: string | null) {
  // Histórico do cliente antes da mudança, só quando troca um valor que já existia
  const historico = mudancas.filter(m => m.de).map(m => ({
    client_id: m.id, user_id: quem, action: "editou", entity: "Cliente", field: `${NOMES[m.campo]} (Lakehouse)`, old_value: m.de, new_value: m.para,
  }));
  for (const l of lotes(historico, 500)) {
    const { error } = await supabaseAdmin.from("client_audit").insert(l);
    if (error) throw new Error(`Falha ao registrar o histórico: ${error.message}`);
  }

  // Quem recebe o mesmo valor no mesmo campo vai na mesma gravação
  const grupos = new Map<string, Mudanca[]>();
  for (const m of mudancas) {
    const chave = `${m.campo}|${m.para}`;
    grupos.set(chave, [...(grupos.get(chave) ?? []), m]);
  }
  await emParalelo([...grupos.values()].flatMap(g => lotes(g, 200)).map(l => async () => {
    const { error } = await supabaseAdmin.from("clients").update({ [l[0].campo]: l[0].para }).in("id", l.map(m => m.id));
    if (error) throw new Error(`Falha ao gravar ${NOMES[l[0].campo].toLowerCase()}: ${error.message}`);
  }));

  for (const l of lotes(novas, 200)) {
    // Todas com as mesmas colunas; nome e serviço são obrigatórios
    const { error } = await supabaseAdmin.from("clients").insert(l.map(n => ({
      bandeira: n.bandeira, marca: n.marca, status: n.status, situacao: n.situacao, operacao: n.operacao ?? "", plano: n.plano ?? null,
      cluster: n.cluster ?? null, rede: n.rede ?? null, tipo_central: n.tipo_central ?? null, cidade: n.cidade ?? null,
      representante_legal: n.representante_legal ?? null, telefone: n.telefone ?? null, email: n.email ?? null,
    })));
    if (error) throw new Error(`Falha ao incluir as centrais novas: ${error.message}`);
  }
}

/** Grava e registra em base_sync_runs, dando certo ou não. */
async function executar(quem: string | null, conferir: (m: Awaited<ReturnType<typeof montar>>) => string | null) {
  const { data: run, error } = await supabaseAdmin.from("base_sync_runs").insert({ automatica: !quem, feita_por: quem }).select("id").single();
  if (error) throw new Error(`Falha ao registrar a atualização: ${error.message}`);
  const terminar = (r: object) => supabaseAdmin.from("base_sync_runs").update({ terminado_em: new Date().toISOString(), ...r }).eq("id", run.id);
  try {
    const montado = await montar();
    const recusa = conferir(montado);
    if (recusa) throw new FabricErro(recusa);
    await gravar(montado.plano, quem);
    const r = { novas: montado.plano.novas.length, alteradas: new Set(montado.plano.mudancas.map(m => m.id)).size };
    await terminar({ ok: true, ...r });
    return r;
  } catch (err) {
    await terminar({ ok: false, erro: err instanceof Error ? err.message.slice(0, 500) : "Erro inesperado" });
    throw err;
  }
}

/** Aplica a prévia que o admin aprovou. */
export const aplicarBase = (quem: string, assinatura: string) =>
  executar(quem, m => (m.assinatura === assinatura ? null : "Os dados mudaram depois da prévia e nada foi gravado. Veja a prévia de novo."));

/** Rotina diária: só depois da primeira aplicação aprovada, e com limites. */
export async function atualizarBaseSozinha() {
  const { data, error } = await supabaseAdmin.from("base_sync_runs").select("id").eq("ok", true).eq("automatica", false).limit(1);
  if (error) throw new Error(`Falha ao ler as atualizações anteriores: ${error.message}`);
  if (!data.length) return { pulou: "Ainda não houve uma atualização aprovada em Admin > Base de clientes." };
  return executar(null, m => {
    const motivos = motivosParaParar(m.plano, ...m.totais);
    return motivos.length ? `Mudança grande demais, nada foi gravado (${motivos.join("; ")}). Confira a prévia em Admin > Base de clientes.` : null;
  });
}
