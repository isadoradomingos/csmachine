// Regras da atualização da base de clientes: comparam o CRM com o Lakehouse e dizem o que muda.
// Não leem nem gravam nada. CSM, carteira, percepções e contatos com o cliente são do CS e ficam fora.

import type { Linha } from "./client";

export type ClienteCrm = {
  id: string; bandeira: string | null; marca: string; status: string | null; situacao: string | null; operacao: string | null;
  plano: string | null; cluster: string | null; rede: string | null; tipo_central: string | null; cidade: string | null;
  representante_legal: string | null; telefone: string | null; email: string | null;
};
export type Campo = Exclude<keyof ClienteCrm, "id" | "bandeira">;
export type Mudanca = { id: string; codigo: string; marca: string; campo: Campo; de: string | null; para: string };
export type CentralNova = { bandeira: string } & Partial<Record<Campo, string>>;
export type Lakehouse = { bandeiras: Linha[]; cidades: Linha[]; curva: Linha[] };
export type Plano = { novas: CentralNova[]; mudancas: Mudanca[]; semCadastro: number; contatosDiferentes: number; fora: Fora[] };
/** Central que existe no Lakehouse e não entra no CRM, com o motivo. */
export type Fora = { codigo: string; marca: string; motivo: string };

const SITUACOES = ["Ativa", "Suspensa", "Desativada"];

const texto = (v: unknown) => String(v ?? "").trim();
export const codigoDe = (v: unknown) => texto(v).replace(/^0+(?=\d)/, "");
/** Para comparar: sem acento, maiúscula nem pontuação. */
const simples = (v: unknown) => texto(v).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9@]+/g, " ").trim();
const digitos = (v: unknown) => texto(v).replace(/\D/g, "");
const primeiro = (...vs: unknown[]) => vs.map(texto).find(Boolean) ?? "";
const sim = (v: unknown) => ["1", "true"].includes(texto(v).toLowerCase());

export function calcularBase(clientes: ClienteCrm[], lake: Lakehouse): Plano {
  const porId = new Map(lake.bandeiras.map(b => [texto(b.id), b]));
  const porCodigo = new Map<string, Linha>();
  for (const b of lake.bandeiras) {
    const cod = codigoDe(b.cod_interno), atual = porCodigo.get(cod);
    // Código repetido: vale a central que não foi desativada
    if (cod && (!atual || (atual.status_bandeira === "Desativada" && b.status_bandeira !== "Desativada"))) porCodigo.set(cod, b);
  }
  const cidades = new Map(lake.cidades.map(c => [texto(c.id), c]));
  const crmPorCodigo = new Map(clientes.filter(c => codigoDe(c.bandeira)).map(c => [codigoDe(c.bandeira), c]));

  /** Central principal da rede: sobe pelas agrupadoras até a última. */
  const matrizDe = (b: Linha): Linha => {
    let atual = b;
    for (let i = 0; i < 10; i++) {
      const mae = porId.get(texto(atual.bandeira_agrupadora_id));
      if (!mae || mae === atual || mae === b) break;
      atual = mae;
    }
    return atual;
  };

  // Cluster: a melhor nota (A, B ou C) entre mobilidade e entrega, somando todas as centrais da rede
  const clusterDaRede = new Map<Linha, string>();
  for (const c of lake.curva) {
    const b = porId.get(texto(c.bandeira_id));
    if (!b || b.status_bandeira === "Desativada") continue;
    const matriz = matrizDe(b);
    const notas = [clusterDaRede.get(matriz), texto(c.grupo_mobilidade), texto(c.grupo_entrega)].filter((n): n is string => /^[ABC]$/.test(n ?? ""));
    if (notas.length) clusterDaRede.set(matriz, notas.sort()[0]);
  }

  const cadastro = (b: Linha) => {
    const matriz = matrizDe(b), cidade = cidades.get(texto(b.cidade_id));
    const fone = digitos(primeiro(b.telefone_representante_legal, b.telefone_contato));
    return {
      marca: texto(b.nome),
      operacao: texto(b.tipo_bandeira_servico),
      plano: texto(b.tipo_licenca),
      cluster: clusterDaRede.get(matriz) ?? "",
      tipo_central: matriz === b ? "Principal" : "Filial",
      rede: primeiro(crmPorCodigo.get(codigoDe(matriz.cod_interno))?.rede, matriz.nome),
      cidade: primeiro(cidade?.cidade_estado, cidade?.nome_cidade),
      representante_legal: texto(b.nome_representante_legal),
      telefone: fone && fone.length <= 9 ? digitos(b.ddd) + fone : fone,
      email: primeiro(b.email_representante_legal, b.email_contato, b.email_administrador),
    };
  };

  const mudancas: Mudanca[] = [];
  let semCadastro = 0, contatosDiferentes = 0;
  for (const c of clientes) {
    const b = porCodigo.get(codigoDe(c.bandeira));
    if (!b) { semCadastro++; continue; }
    const mudar = (campo: Campo, para: string) =>
      mudancas.push({ id: c.id, codigo: codigoDe(c.bandeira), marca: c.marca, campo, de: texto(c[campo]) || null, para });

    const situacao = texto(b.status_bandeira);
    let status = c.status;
    if (SITUACOES.includes(situacao)) {
      if (c.situacao !== situacao) mudar("situacao", situacao);
      // Suspensa não muda o status: continua na carteira de quem já a tinha
      if (situacao === "Ativa") status = "ativo";
      if (situacao === "Desativada") status = "inativo";
      if (status && status !== c.status) mudar("status", status);
    }
    if (status !== "ativo") continue; // de quem está inativo só interessa a situação

    const novo = cadastro(b);
    for (const campo of ["marca", "operacao", "plano", "cluster", "tipo_central"] as const) {
      if (novo[campo] && simples(novo[campo]) !== simples(c[campo])) mudar(campo, novo[campo]);
    }
    const nomeCidade = simples(cidades.get(texto(b.cidade_id))?.nome_cidade);
    if (novo.cidade && ![nomeCidade, simples(novo.cidade)].includes(simples(c.cidade))) mudar("cidade", novo.cidade);
    // Rede e contatos podem ter sido ajustados pelo CS: só preenche o que está vazio
    for (const campo of ["rede", "representante_legal", "telefone", "email"] as const) {
      if (novo[campo] && !texto(c[campo])) mudar(campo, novo[campo]);
    }
    const emails = [b.email_representante_legal, b.email_contato, b.email_administrador].map(simples);
    const fones = [b.telefone_representante_legal, b.telefone_contato].map(f => digitos(f).slice(-8));
    if ((texto(c.email) && !emails.includes(simples(c.email))) || (digitos(c.telefone) && !fones.includes(digitos(c.telefone).slice(-8)))) contatosDiferentes++;
  }

  // Centrais novas: só as ativas que são de clientes (não as internas da Gaudium)
  const novas = [...porCodigo]
    .filter(([cod, b]) => !crmPorCodigo.has(cod) && b.status_bandeira === "Ativa" && !sim(b.bandeira_interna) && texto(b.nome))
    .map(([bandeira, b]): CentralNova => ({
      bandeira, status: "ativo", situacao: "Ativa", ...Object.fromEntries(Object.entries(cadastro(b)).filter(([, v]) => v)),
    }));

  const entram = new Set(novas.map(n => n.bandeira));
  const fora = [...porCodigo].filter(([cod]) => !crmPorCodigo.has(cod) && !entram.has(cod)).map(([codigo, b]): Fora => ({
    codigo, marca: texto(b.nome) || "Sem nome", motivo: [texto(b.status_bandeira) || "Sem situação", sim(b.bandeira_interna) && "marcada como interna"].filter(Boolean).join(", "),
  }));

  return { novas, mudancas, semCadastro, contatosDiferentes, fora };
}

/** Limites da atualização automática. Passou deles, não grava e espera um admin olhar. */
export function motivosParaParar(p: Plano, totalLakehouse: number, totalCrm: number): string[] {
  const trocas = (campo: Campo) => p.mudancas.filter(m => m.campo === campo && m.de).length;
  const motivos: string[] = [];
  if (totalLakehouse < totalCrm * 0.9) motivos.push(`o Lakehouse trouxe ${totalLakehouse} centrais e o CRM tem ${totalCrm}`);
  if (p.novas.length > 100) motivos.push(`${p.novas.length} centrais novas de uma vez`);
  if (trocas("status") > 60) motivos.push(`${trocas("status")} centrais mudariam de ativa/inativa`);
  for (const [campo, nome] of [["marca", "nome"], ["operacao", "serviço"], ["plano", "plano"], ["cluster", "cluster"], ["tipo_central", "tipo"], ["cidade", "cidade"]] as const) {
    if (trocas(campo) > 300) motivos.push(`${trocas(campo)} centrais mudariam de ${nome}`);
  }
  return motivos;
}
