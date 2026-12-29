"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { carregarClientes, type ClienteBase } from "@/lib/base";
import { buscarClientes, clientesNoTexto } from "@/lib/busca";
import { MAX_CENTRAIS, type Central } from "./tipos";

const RESULTADOS = 8;

// Escolhe as centrais ligadas à tarefa. Quando o título tem o código de uma central, ela é sugerida.
export default function CampoCentrais({ ids, conhecidas, titulo, editavel, aoMudar }: {
  ids: string[];
  conhecidas: Record<string, Central>; // as que a página já carregou
  titulo: string;
  editavel: boolean;
  aoMudar: (ids: string[]) => void;
}) {
  const [clientes, setClientes] = useState<ClienteBase[] | null>(null); // null = carregando
  const [erro, setErro] = useState(false);
  const [busca, setBusca] = useState("");

  useEffect(() => {
    if (!editavel) return;
    let ativo = true;
    carregarClientes().then(l => { if (ativo) setClientes(l); }, () => { if (ativo) setErro(true); });
    return () => { ativo = false; };
  }, [editavel]);

  const escolhidas = ids.map(id => clientes?.find(c => c.id === id) ?? conhecidas[id]).filter(c => !!c);
  const livres = (clientes ?? []).filter(c => !ids.includes(c.id));
  const achadas = buscarClientes(livres, busca);
  const sugeridas = busca.trim() ? [] : clientesNoTexto(livres, titulo).slice(0, RESULTADOS);
  const cheio = ids.length >= MAX_CENTRAIS;

  function incluir(...novas: string[]) {
    aoMudar([...ids, ...novas].slice(0, MAX_CENTRAIS));
    setBusca("");
  }

  const nome = (c: Central) => (
    <>{c.bandeira && <span className="font-semibold">{c.bandeira}</span>}{c.bandeira && " · "}{c.marca}</>
  );

  return (
    <div>
      <label htmlFor="busca-centrais" className="block text-xs font-medium text-gray-600 mb-1">Centrais</label>
      {escolhidas.length > 0 && (
        <ul className="mb-2 space-y-1">
          {escolhidas.map(c => (
            <li key={c.id} className="flex items-center gap-2 rounded-lg bg-blue-50 px-3 py-1.5 text-sm">
              {/* Em outra aba, para não perder o que está sendo escrito aqui. */}
              <Link href={`/clients/${c.id}`} target="_blank" title="Abrir o perfil em outra aba" className="min-w-0 flex-1 truncate text-blue-700 hover:underline">{nome(c)}</Link>
              {editavel && (
                <button type="button" onClick={() => aoMudar(ids.filter(id => id !== c.id))} aria-label={`Tirar ${c.marca}`} className="text-gray-400 hover:text-red-500 text-lg leading-none">×</button>
              )}
            </li>
          ))}
        </ul>
      )}
      {editavel && (
        <>
          {sugeridas.length > 0 && !cheio && (
            <div className="mb-2 flex flex-wrap items-center gap-1.5 text-xs text-gray-500">
              No título:
              {sugeridas.map(c => (
                <button key={c.id} type="button" onClick={() => incluir(c.id)} className="max-w-full truncate rounded-lg border border-blue-200 px-2 py-1 text-left text-blue-600 hover:bg-blue-50">+ {nome(c)}</button>
              ))}
              {sugeridas.length > 1 && (
                <button type="button" onClick={() => incluir(...sugeridas.map(c => c.id))} className="px-1 py-1 font-medium text-blue-600 hover:underline">Ligar todas</button>
              )}
            </div>
          )}
          <input
            id="busca-centrais"
            value={busca}
            onChange={e => setBusca(e.target.value)}
            onKeyDown={e => {
              if (e.key !== "Enter" || !busca.trim()) return;
              e.preventDefault(); // Enter aqui escolhe a central, não salva a tarefa
              if (achadas[0]) incluir(achadas[0].id);
            }}
            disabled={cheio || erro}
            autoComplete="off"
            placeholder={cheio ? `Máximo de ${MAX_CENTRAIS} centrais` : "Opcional: buscar por nome ou código"}
            className="w-full rounded-lg border border-gray-200 bg-cartao px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
          />
          {erro && <p role="alert" className="mt-1 text-xs text-red-600">Não foi possível carregar as centrais. Feche o quadro e abra de novo.</p>}
          {busca.trim() && !erro && (
            clientes === null ? <p className="mt-1 text-xs text-gray-400">Carregando centrais...</p>
            : achadas.length === 0 ? <p className="mt-1 text-xs text-gray-400">Nenhuma central encontrada.</p>
            : (
              <ul className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-200/60">
                {achadas.slice(0, RESULTADOS).map(c => (
                  <li key={c.id}>
                    <button type="button" onClick={() => incluir(c.id)} className="block w-full truncate px-3 py-2 text-left text-sm text-gray-800 hover:bg-slate-100">
                      {nome(c)}{c.status !== "ativo" && <span className="text-gray-400"> · {c.status}</span>}
                    </button>
                  </li>
                ))}
                {achadas.length > RESULTADOS && <li className="px-3 py-1.5 text-xs text-gray-400">Mais {achadas.length - RESULTADOS}. Refine a busca.</li>}
              </ul>
            )
          )}
        </>
      )}
    </div>
  );
}
