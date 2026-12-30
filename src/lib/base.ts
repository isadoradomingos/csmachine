// Leituras grandes do banco, pelo navegador. O Supabase devolve no máximo 1000 linhas por
// vez: aqui a primeira página diz o total e as outras são pedidas todas juntas.

import { supabase } from "@/lib/supabase";

const POR_PAGINA = 1000;
type Contar = { count: "exact" } | undefined;
type Resposta<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null; count?: number | null }>;

/** Busca todas as linhas. A consulta precisa ter uma ordem sem empates (termine com o id). */
export async function buscarTudo<T>(montar: (de: number, ate: number, contar: Contar) => Resposta<T>): Promise<T[]> {
  const primeira = await montar(0, POR_PAGINA - 1, { count: "exact" });
  if (primeira.error) throw new Error(primeira.error.message);
  const linhas = primeira.data ?? [];
  const inicios: number[] = [];
  for (let de = POR_PAGINA; de < (primeira.count ?? 0); de += POR_PAGINA) inicios.push(de);
  const outras = await Promise.all(inicios.map(de => montar(de, de + POR_PAGINA - 1, undefined)));
  for (const { data, error } of outras) {
    if (error) throw new Error(error.message);
    linhas.push(...(data ?? []));
  }
  return linhas;
}

export type ClienteBase = {
  id: string; marca: string; bandeira: string | null; operacao: string | null;
  cluster: string | null; plano: string | null; status: string; csm_id: string | null;
  rede: string | null; tipo_central: string | null;
};

export type ScoreBase = {
  tipo: string; rede: string; operacao: string; score: number | null; banda: string;
  codigo: string | null; codigo_matriz: string | null; tipo_central: string | null; importado_em: string;
};

// Os quadros da mesma tela dividem uma leitura só. Dura pouco, para não mostrar dado velho.
const VALIDADE = 20_000;
function compartilhar<T>(buscar: () => Promise<T>) {
  let atual: { em: number; dados: Promise<T> } | null = null;
  return {
    ler(): Promise<T> {
      if (!atual || Date.now() - atual.em > VALIDADE) {
        const novo = { em: Date.now(), dados: buscar() };
        novo.dados.catch(() => { if (atual === novo) atual = null; }); // deu erro: tenta de novo na próxima
        atual = novo;
      }
      return atual.dados;
    },
    limpar() { atual = null; },
  };
}

const clientes = compartilhar(() => buscarTudo<ClienteBase>((de, ate, contar) =>
  supabase.from("clients").select("id, marca, bandeira, operacao, cluster, plano, status, csm_id, rede, tipo_central", contar)
    .order("marca").order("id").range(de, ate)));

const scores = compartilhar(() => buscarTudo<ScoreBase>((de, ate, contar) =>
  supabase.from("hs_scores").select("tipo, rede, operacao, score, banda, codigo, codigo_matriz, tipo_central, importado_em", contar)
    .order("id").range(de, ate)));

/** Todos os clientes, por nome. Não altere a lista recebida: ela é a mesma para todos. */
export const carregarClientes = clientes.ler;
/** Todas as notas de health score (redes e centrais). Não altere a lista recebida. */
export const carregarScores = scores.ler;

/** Junta as centrais da mesma rede (pelo nome dela). Central sem rede conta sozinha. */
export function agruparPorRede(lista: ClienteBase[]): ClienteBase[][] {
  const redes = new Map<string, ClienteBase[]>();
  for (const c of lista) {
    const nome = c.rede?.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().replace(/\s+/g, " ").toLowerCase();
    const chave = nome ? `rede:${nome}` : c.id;
    const centrais = redes.get(chave);
    if (centrais) centrais.push(c); else redes.set(chave, [c]);
  }
  return [...redes.values()];
}

/** Chame depois de gravar clientes ou health score. */
export function limparBase() { clientes.limpar(); scores.limpar(); }

/** Nota por código da central; a nota da rede (código da matriz) vale mais que a da central. */
export function scorePorCodigo(lista: ScoreBase[]): Map<string, ScoreBase> {
  const mapa = new Map<string, ScoreBase>();
  for (const r of lista) if (r.tipo === "central" && r.codigo && !mapa.has(r.codigo.trim())) mapa.set(r.codigo.trim(), r);
  for (const r of lista) if (r.tipo === "rede" && r.codigo_matriz) mapa.set(r.codigo_matriz.trim(), r);
  return mapa;
}
