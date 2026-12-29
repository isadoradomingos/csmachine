"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { entreAspas, norm, padraoSemAcento } from "@/lib/busca";

type Central = { id: string; marca: string; bandeira: string };

const MAXIMO = 6;
const consulta = () => supabase.from("clients").select("id, marca, bandeira").filter("bandeira", "imatch", "^\\s*\\d+\\s*$").order("marca").order("id");

async function procurar(termo: string): Promise<Central[] | null> {
  const p = entreAspas(padraoSemAcento(termo));
  const inteiro = await consulta().or(`marca.imatch.${p},bandeira.imatch.${p}`).limit(MAXIMO);
  if (inteiro.error) return null;
  if (inteiro.data.length > 0) return inteiro.data;
  // Nome escrito diferente: procura pelas palavras e mostra primeiro as que têm mais em comum.
  const palavras = [...new Set(norm(termo).split(/[^a-z0-9]+/).filter(x => x.length >= 4))].slice(0, 6);
  if (palavras.length === 0) return [];
  const { data, error } = await consulta().filter("marca", "imatch", palavras.map(padraoSemAcento).join("|")).limit(300);
  if (error) return null;
  const pontos = (c: Central) => palavras.filter(x => norm(c.marca).includes(x)).reduce((s, x) => s + x.length, 0);
  return data.map(c => ({ c, n: pontos(c) })).sort((a, b) => b.n - a.n).slice(0, MAXIMO).map(x => x.c);
}

// Resumo que não chegou ao perfil: o analista escolhe a central entre as de nome parecido, ou busca outra.
export default function CentraisParecidas({ nome, aoEscolher }: { nome: string; aoEscolher: (codigo: string) => void }) {
  const [busca, setBusca] = useState(nome);
  const [resposta, setResposta] = useState<{ termo: string; lista: Central[] | null } | null>(null); // lista null = erro
  const termo = busca.trim();

  useEffect(() => {
    if (!termo) return;
    let ativo = true;
    const espera = setTimeout(async () => {
      const lista = await procurar(termo);
      if (ativo) setResposta({ termo, lista });
    }, 300);
    return () => { ativo = false; clearTimeout(espera); };
  }, [termo]);

  const atual = termo && resposta?.termo === termo ? resposta : null;
  return (
    <div className="max-w-xl">
      <label className="block text-sm text-gray-600">Qual é a central?
        <input type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nome ou código"
          className="mt-1 w-full rounded-lg border border-slate-300 bg-cartao px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-200" />
      </label>
      {termo && (
        !atual ? <p className="mt-2 text-xs text-gray-400">Buscando...</p>
        : !atual.lista ? <p role="alert" className="mt-2 text-xs text-red-600">Não foi possível buscar as centrais. Tente de novo.</p>
        : atual.lista.length === 0 ? <p className="mt-2 text-xs text-gray-500">Nenhuma central parecida. Tente outra parte do nome.</p>
        : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {atual.lista.map(c => (
              <li key={c.id}>
                <button type="button" onClick={() => aoEscolher(c.bandeira.trim())} className="rounded-lg border border-slate-300 bg-cartao px-3 py-1.5 text-left text-sm text-gray-800 hover:bg-slate-100">
                  {c.marca} · {c.bandeira.trim()}
                </button>
              </li>
            ))}
          </ul>
        )
      )}
    </div>
  );
}
