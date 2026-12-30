// Compara a base de clientes do CRM com o cadastro das centrais no Lakehouse. NÃO GRAVA NADA.
// Devolve só contagens e códigos de central: nenhum nome, telefone ou e-mail sai daqui.

import "server-only";
import { supabaseAdmin } from "@/lib/adminApi";
import { comFabric, type Linha } from "./client";

const COLUNAS_BANDEIRA = [
  "id", "cod_interno", "nome", "status_bandeira", "cidade_id", "tipo_operacao", "tipo_nova_operacao", "tipo_bandeira", "tipo_bandeira_servico",
  "tipo_licenca", "faz_entregas", "faz_transporte_passageiro", "bandeira_interna", "atuacao_cs", "bandeira_agrupadora_id", "bandeira_agregadora_id",
  "nome_representante_legal", "ddd", "telefone_representante_legal", "telefone_contato", "email_representante_legal", "email_contato", "email_administrador",
];
const COLUNAS_CLIENTE = "bandeira, marca, status, operacao, plano, cluster, rede, cidade, tipo_central, representante_legal, telefone, email";

const texto = (v: unknown) => String(v ?? "").trim();
const codigo = (v: unknown) => texto(v).replace(/^0+(?=\d)/, "");
const simples = (v: unknown) => texto(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9@]+/g, " ").trim();
/** Telefone sem código do país e sem o nono dígito, que nem sempre está nos dois lados. */
const fone = (v: unknown) => texto(v).replace(/\D/g, "").slice(-8);

function contarValores(valores: string[]): Record<string, number> {
  const m = new Map<string, number>();
  for (const v of valores) m.set(v, (m.get(v) ?? 0) + 1);
  return Object.fromEntries([...m].sort((a, b) => b[1] - a[1]).slice(0, 40));
}

async function lerClientes(): Promise<Linha[]> {
  const todos: Linha[] = [];
  for (let de = 0; ; de += 1000) {
    const { data, error } = await supabaseAdmin.from("clients").select(COLUNAS_CLIENTE).order("id").range(de, de + 999);
    if (error) throw new Error(`Falha ao ler os clientes do CRM: ${error.message}`);
    todos.push(...data);
    if (data.length < 1000) return todos;
  }
}

export async function compararBase() {
  const [clientes, lido] = await Promise.all([
    lerClientes(),
    comFabric(async consultar => ({
      bandeiras: await consultar(`select ${COLUNAS_BANDEIRA.join(", ")} from silver.bandeira`),
      cidades: await consultar("select * from silver.cidade"),
      curva: await consultar("select bandeira_id, grupo_entrega, grupo_mobilidade, grupo_tamanho_metal, grupo_tracao from silver.bandeira_curva_abc"),
      tabelas: await consultar("select bandeira_id, nome from silver.fin_tabela_bandeira where datafim is null or datafim >= cast(getdate() as date)"),
    })),
  ]);

  // Qual coluna do Lakehouse é o "código da central" do CRM?
  const ativos = clientes.filter(c => c.status === "ativo");
  const porColuna = (col: string) => new Map(lido.bandeiras.filter(b => codigo(b[col])).map(b => [codigo(b[col]), b]));
  const candidatas = { id: porColuna("id"), cod_interno: porColuna("cod_interno") };
  const batem = (m: Map<string, Linha>) => ativos.filter(c => m.has(codigo(c.bandeira))).length;
  // O mesmo número pode existir nas duas colunas em centrais diferentes: o nome igual desempata
  const nomesIguais = (m: Map<string, Linha>) => ativos.filter(c => simples(m.get(codigo(c.bandeira))?.nome) === simples(c.marca)).length;
  const chave = nomesIguais(candidatas.id) >= nomesIguais(candidatas.cod_interno) ? "id" : "cod_interno";
  const lake = candidatas[chave];

  const porId = porColuna("id");
  const colunaNome = Object.keys(lido.cidades[0] ?? {}).find(c => /^(nome|cidade|nome_cidade)$/.test(c)) ?? "nome";
  const cidades = new Map(lido.cidades.map(c => [texto(c.id), c[colunaNome]]));
  const curva = new Map(lido.curva.map(c => [texto(c.bandeira_id), c]));
  const planos = new Map(lido.tabelas.map(t => [texto(t.bandeira_id), t.nome]));

  const pares = ativos.flatMap(c => { const b = lake.get(codigo(c.bandeira)); return b ? [{ c, b }] : []; });
  const comparar = (doCrm: (c: Linha) => string, doLake: (b: Linha) => string[]) => {
    const r = { iguais: 0, diferentes: 0, soNoLakehouse: 0, soNoCrm: 0, vazioNosDois: 0 };
    for (const { c, b } of pares) {
      const a = doCrm(c), opcoes = doLake(b).filter(Boolean);
      r[a ? (!opcoes.length ? "soNoCrm" : opcoes.includes(a) ? "iguais" : "diferentes") : opcoes.length ? "soNoLakehouse" : "vazioNosDois"]++;
    }
    return r;
  };
  const cruzar = (doCrm: string, doLake: (b: Linha) => unknown) =>
    contarValores(pares.map(({ c, b }) => `${texto(c[doCrm]) || "(vazio)"} | ${texto(doLake(b)) || "(vazio)"}`));
  const mae = (b: Linha, col: string) => porId.get(codigo(b[col]))?.nome;
  const daCurva = (b: Linha, col: string) => curva.get(texto(b.id))?.[col];

  const codigosCrm = new Set(clientes.map(c => codigo(c.bandeira)).filter(Boolean));
  const foraDoCrm = [...lake].filter(([cod]) => !codigosCrm.has(cod)).map(([, b]) => b);

  return {
    crm: { total: clientes.length, ativos: ativos.length, semCodigo: ativos.filter(c => !codigo(c.bandeira)).length, status: contarValores(clientes.map(c => texto(c.status))) },
    lakehouse: { total: lido.bandeiras.length, status: contarValores(lido.bandeiras.map(b => texto(b.status_bandeira))) },
    chave: {
      escolhida: chave,
      id: { batem: batem(candidatas.id), nomesIguais: nomesIguais(candidatas.id) },
      cod_interno: { batem: batem(candidatas.cod_interno), nomesIguais: nomesIguais(candidatas.cod_interno) },
    },
    ativosNosDois: pares.length,
    ativosSoNoCrm: ativos.map(c => codigo(c.bandeira)).filter(cod => cod && !lake.has(cod)).slice(0, 100),
    foraDoCrm: contarValores(foraDoCrm.map(b => `${texto(b.status_bandeira)} | interna ${texto(b.bandeira_interna)}`)),
    campos: {
      nome: comparar(c => simples(c.marca), b => [simples(b.nome)]),
      cidade: comparar(c => simples(c.cidade).replace(/ [a-z]{2}$/, ""), b => [simples(cidades.get(texto(b.cidade_id)))]),
      representante: comparar(c => simples(c.representante_legal), b => [simples(b.nome_representante_legal)]),
      telefone: comparar(c => fone(c.telefone), b => [fone(b.telefone_representante_legal), fone(b.telefone_contato)]),
      email: comparar(c => simples(c.email), b => [b.email_representante_legal, b.email_contato, b.email_administrador].map(simples)),
      redePelaAgrupadora: comparar(c => simples(c.rede), b => [simples(mae(b, "bandeira_agrupadora_id"))]),
      redePelaAgregadora: comparar(c => simples(c.rede), b => [simples(mae(b, "bandeira_agregadora_id"))]),
    },
    colunasCidade: Object.keys(lido.cidades[0] ?? {}),
    cruzamentos: {
      status: contarValores(clientes.flatMap(c => { const b = lake.get(codigo(c.bandeira)); return b ? [`${texto(c.status)} | ${texto(b.status_bandeira)}`] : []; })),
      operacao_tipo_operacao: cruzar("operacao", b => b.tipo_operacao),
      operacao_tipo_nova_operacao: cruzar("operacao", b => b.tipo_nova_operacao),
      operacao_servico: cruzar("operacao", b => b.tipo_bandeira_servico),
      operacao_faz: cruzar("operacao", b => `entrega ${texto(b.faz_entregas)}, passageiro ${texto(b.faz_transporte_passageiro)}`),
      tipo_central_tipo_bandeira: cruzar("tipo_central", b => b.tipo_bandeira),
      plano_licenca: cruzar("plano", b => b.tipo_licenca),
      plano_tabela: cruzar("plano", b => planos.get(texto(b.id))),
      cluster_atuacao_cs: cruzar("cluster", b => b.atuacao_cs),
      cluster_mobilidade: cruzar("cluster", b => daCurva(b, "grupo_mobilidade")),
      cluster_entrega: cruzar("cluster", b => daCurva(b, "grupo_entrega")),
      cluster_metal: cruzar("cluster", b => daCurva(b, "grupo_tamanho_metal")),
    },
  };
}
