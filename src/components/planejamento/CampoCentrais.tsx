"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabase";
import { codigosNoTexto, entreAspas, padraoSemAcento } from "@/lib/busca";
import { MAX_CENTRAIS, type Central } from "./tipos";

const RESULTADOS = 8;
const ESPERA = 200; // ms sem digitar antes de ir ao banco

type Achada = Central & { status: string };

// Só as centrais que combinam: a base inteira tem milhares e demora a chegar.
const consulta = () => supabase.from("clients").select("id, marca, bandeira, status").order("marca").order("id");
const porTermo = (termo: string, fora: string[]) => {
  const p = entreAspas(padraoSemAcento(termo));
  const q = consulta().or(`marca.imatch.${p},bandeira.imatch.${p}`).limit(RESULTADOS + 1); // uma a mais diz se há outras
  return fora.length ? q.not("id", "in", `(${fora.join()})`) : q;
};
const porCodigos = (codigos: string[]) =>
  consulta().filter("bandeira", "imatch", `^\\s*(${codigos.join("|")})\\s*$`).limit(MAX_CENTRAIS);

// Escolhe as centrais ligadas à tarefa. Quando o título tem o código de uma central, ela é sugerida.
export default function CampoCentrais({ ids, conhecidas, titulo, editavel, aoMudar }: {
  ids: string[];
  conhecidas: Record<string, Central>; // as que a página já carregou
  titulo: string;
  editavel: boolean;
  aoMudar: (ids: string[]) => void;
}) {
  const [busca, setBusca] = useState("");
  const [resposta, setResposta] = useState<{ termo: string; lista: Achada[] | null } | null>(null); // lista null = erro
  const [doTitulo, setDoTitulo] = useState<Achada[]>([]);
  const [incluidas, setIncluidas] = useState<Record<string, Central>>({});

  const termo = busca.trim();
  const fora = ids.join();
  const codigos = editavel ? codigosNoTexto(titulo).join() : "";

  useEffect(() => {
    if (!termo) return;
    let ativo = true;
    const espera = setTimeout(async () => {
      const { data, error } = await porTermo(termo, fora ? fora.split(",") : []);
      if (ativo) setResposta({ termo, lista: error ? null : data });
    }, ESPERA);
    return () => { ativo = false; clearTimeout(espera); };
  }, [termo, fora]);

  useEffect(() => {
    if (!codigos) return;
    let ativo = true;
    const espera = setTimeout(async () => {
      const { data } = await porCodigos(codigos.split(","));
      if (ativo && data) setDoTitulo(data);
    }, ESPERA);
    return () => { ativo = false; clearTimeout(espera); };
  }, [codigos]);

  const escolhidas = ids.map(id => incluidas[id] ?? conhecidas[id]).filter(c => !!c);
  const atual = termo && resposta?.termo === termo ? resposta : null; // null = ainda buscando
  const achadas = (atual?.lista ?? []).filter(c => !ids.includes(c.id));
  const noTitulo = codigos.split(",");
  const sugeridas = termo ? [] : doTitulo.filter(c => !ids.includes(c.id) && noTitulo.includes((c.bandeira ?? "").trim().toLowerCase()));
  const cheio = ids.length >= MAX_CENTRAIS;

  function incluir(...novas: Central[]) {
    setIncluidas(m => ({ ...m, ...Object.fromEntries(novas.map(c => [c.id, c])) }));
    aoMudar([...ids, ...novas.map(c => c.id)].slice(0, MAX_CENTRAIS));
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
                <button key={c.id} type="button" onClick={() => incluir(c)} className="max-w-full truncate rounded-lg border border-blue-200 px-2 py-1 text-left text-blue-600 hover:bg-blue-50">+ {nome(c)}</button>
              ))}
              {sugeridas.length > 1 && (
                <button type="button" onClick={() => incluir(...sugeridas)} className="px-1 py-1 font-medium text-blue-600 hover:underline">Ligar todas</button>
              )}
            </div>
          )}
          <input
            id="busca-centrais"
            value={busca}
            onChange={e => setBusca(e.target.value)}
            onKeyDown={e => {
              if (e.key !== "Enter" || !termo) return;
              e.preventDefault(); // Enter aqui escolhe a central, não salva a tarefa
              if (achadas[0]) incluir(achadas[0]);
            }}
            disabled={cheio}
            autoComplete="off"
            placeholder={cheio ? `Máximo de ${MAX_CENTRAIS} centrais` : "Opcional: buscar por nome ou código"}
            className="w-full rounded-lg border border-gray-200 bg-cartao px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50"
          />
          {termo && (
            !atual ? <p className="mt-1 text-xs text-gray-400">Buscando...</p>
            : !atual.lista ? <p role="alert" className="mt-1 text-xs text-red-600">Não foi possível buscar as centrais. Tente de novo.</p>
            : achadas.length === 0 ? <p className="mt-1 text-xs text-gray-400">Nenhuma central encontrada.</p>
            : (
              <ul className="mt-1 max-h-44 overflow-y-auto rounded-lg border border-slate-200 divide-y divide-slate-200/60">
                {achadas.slice(0, RESULTADOS).map(c => (
                  <li key={c.id}>
                    <button type="button" onClick={() => incluir(c)} className="block w-full truncate px-3 py-2 text-left text-sm text-gray-800 hover:bg-slate-100">
                      {nome(c)}{c.status !== "ativo" && <span className="text-gray-400"> · {c.status}</span>}
                    </button>
                  </li>
                ))}
                {achadas.length > RESULTADOS && <li className="px-3 py-1.5 text-xs text-gray-400">Há mais centrais. Refine a busca.</li>}
              </ul>
            )
          )}
        </>
      )}
    </div>
  );
}
