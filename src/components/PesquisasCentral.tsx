"use client";

// Aba "Pesquisas" do perfil da central: o que ela respondeu na Amplifique.me
// (e as filiais, quando é a principal da rede). Só leitura.

import { useEffect, useState } from "react";
import { formatarDataHora } from "@/lib/bugs";
import { carregarDaCentral, fmtDia, type Resposta } from "@/lib/pesquisas";
import { Comentario, Nota } from "@/components/Resposta";

const POR_VEZ = 15;

export default function PesquisasCentral({ bandeira }: { bandeira: string | null }) {
  const [respostas, setRespostas] = useState<Resposta[] | null>(null);
  const [erro, setErro] = useState(false);
  const [pesquisa, setPesquisa] = useState("");
  const [limite, setLimite] = useState(POR_VEZ);

  useEffect(() => {
    let ativo = true;
    carregarDaCentral(bandeira).then(r => { if (ativo) setRespostas(r); }, () => { if (ativo) setErro(true); });
    return () => { ativo = false; };
  }, [bandeira]);

  if (erro) return <p className="text-sm text-red-600">Não foi possível carregar as pesquisas agora.</p>;
  if (!respostas) return <div className="h-40 animate-pulse rounded-xl bg-slate-50" />;
  if (respostas.length === 0) return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-8 text-center">
      <p className="text-sm font-medium text-gray-500">Esta central ainda não respondeu nenhuma pesquisa</p>
      <p className="text-xs text-gray-400 mt-1">As respostas chegam da Amplifique.me uma vez por dia.</p>
    </div>
  );

  const codigo = (bandeira ?? "").trim();
  const nomes = [...new Set(respostas.map(r => r.pesquisa))].sort();
  const lista = respostas.filter(r => !pesquisa || r.pesquisa === pesquisa);
  const atualizado = respostas.reduce((m, r) => (r.sincronizado_em > m ? r.sincronizado_em : m), "");

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-gray-400">{respostas.length} {respostas.length === 1 ? "resposta" : "respostas"} · atualizado em {formatarDataHora(atualizado)}</p>
        {nomes.length > 1 && (
          <select aria-label="Pesquisa" value={pesquisa} onChange={e => { setPesquisa(e.target.value); setLimite(POR_VEZ); }}
            className="rounded-lg border border-slate-300 bg-cartao px-3 py-1.5 text-sm text-gray-700">
            <option value="">Todas as pesquisas</option>
            {nomes.map(n => <option key={n}>{n}</option>)}
          </select>
        )}
      </div>
      <ul className="mt-2 divide-y divide-slate-200/70">
        {lista.slice(0, limite).map(r => (
          <li key={r.id} className="py-4">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <span className="text-sm font-medium text-gray-900">{r.pesquisa}</span>
              <Nota r={r} />
              {r.codigo !== codigo && <span className="text-xs text-gray-500">Filial {r.codigo}</span>}
              <span className="ml-auto text-xs text-gray-400">{fmtDia(r.respondida_em)}</span>
            </div>
            <Comentario r={r} />
          </li>
        ))}
      </ul>
      {lista.length > limite && (
        <button onClick={() => setLimite(l => l + POR_VEZ)} className="text-sm font-medium text-blue-600 hover:text-blue-700">Ver mais ({lista.length - limite})</button>
      )}
    </div>
  );
}
