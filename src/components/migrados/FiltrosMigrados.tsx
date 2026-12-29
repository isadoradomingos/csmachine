"use client";

import { useEffect, useRef, useState } from "react";
import { FILTROS, opcoesDoFiltro, type Filtro, type Migrado } from "@/lib/migrados";
import { norm } from "@/lib/busca";

export default function FiltrosMigrados({ casos, escolhas, aoMudar, aoLimpar }: {
  casos: Migrado[];
  escolhas: Record<string, string[]>;
  aoMudar: (chave: string, valores: string[]) => void;
  aoLimpar: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {FILTROS.map(f => <Escolha key={f.chave} filtro={f} casos={casos} valores={escolhas[f.chave] ?? []} aoMudar={v => aoMudar(f.chave, v)} />)}
      {FILTROS.some(f => escolhas[f.chave]?.length) && (
        <button type="button" onClick={aoLimpar} className="px-2 py-2 text-sm font-medium text-blue-600 hover:text-blue-700">Limpar filtros</button>
      )}
    </div>
  );
}

function Escolha({ filtro, casos, valores, aoMudar }: { filtro: Filtro; casos: Migrado[]; valores: string[]; aoMudar: (v: string[]) => void }) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  const opcoes = opcoesDoFiltro(filtro, casos);
  const visiveis = opcoes.filter(o => norm(o.texto).includes(norm(busca.trim())));
  const resumo = valores.length === 1 ? opcoes.find(o => o.valor === valores[0])?.texto ?? valores[0] : `${valores.length} escolhidos`;

  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setAberto(false); };
    document.addEventListener("mousedown", fora);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", fora); document.removeEventListener("keydown", esc); };
  }, [aberto]);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={aberto}
        onClick={() => { setAberto(!aberto); setBusca(""); }}
        className={`max-w-64 truncate rounded-lg border px-3 py-2 text-sm transition-colors ${valores.length ? "border-blue-300 bg-blue-50 text-blue-700 font-medium" : "border-slate-300 bg-cartao text-gray-700 hover:bg-slate-100"}`}
      >
        {filtro.rotulo}{valores.length > 0 && `: ${resumo}`} <span aria-hidden="true" className="text-xs">▾</span>
      </button>
      {aberto && (
        <div className="absolute left-0 z-20 mt-1 w-64 max-w-[80vw] rounded-xl border border-slate-200 bg-cartao p-2 shadow-lg">
          {opcoes.length > 8 && (
            <input
              autoFocus value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar..." aria-label={`Buscar em ${filtro.rotulo}`}
              className="mb-1 w-full rounded-lg border border-slate-300 bg-cartao px-3 py-1.5 text-sm text-gray-900"
            />
          )}
          <div className="max-h-64 overflow-y-auto">
            {visiveis.map(o => (
              <label key={o.valor} className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-gray-700 hover:bg-slate-100">
                <input
                  type="checkbox" checked={valores.includes(o.valor)}
                  onChange={e => aoMudar(e.target.checked ? [...valores, o.valor] : valores.filter(v => v !== o.valor))}
                />
                <span className="min-w-0 break-words">{o.texto}</span>
              </label>
            ))}
            {visiveis.length === 0 && <p className="px-2 py-2 text-sm text-gray-500">Nada encontrado.</p>}
          </div>
        </div>
      )}
    </div>
  );
}
