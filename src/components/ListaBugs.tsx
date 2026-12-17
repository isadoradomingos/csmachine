"use client";

// Lista de bugs do painel: agrupada por squad (grupo do quadro no Monday),
// com etiqueta discreta do squad, impacto, prazo, tickets, centrais e link para o Monday.

import { agruparPorSquad, corImpacto, nomeSquad, type Bug } from "@/lib/bugs";

export type CentralCurta = { id: string; marca: string };

/** Centrais e tickets de cada bug, já resolvidos pela página. */
export type InfoBug = { crm: CentralCurta[]; foraCrm: string[]; tickets: string[] };

export function EtiquetaSquad({ grupo }: { grupo: string | null }) {
  return (
    <span className="text-[11px] px-1.5 py-0.5 rounded border border-slate-200 text-slate-500 whitespace-nowrap">
      {nomeSquad(grupo)}
    </span>
  );
}

export function LinkMonday({ base, id }: { base: string | null; id: number }) {
  if (!base) return null;
  return (
    <a href={`${base}${id}`} target="_blank" rel="noopener noreferrer" className="text-xs text-blue-600 hover:text-blue-700 whitespace-nowrap">
      Abrir no Monday ↗
    </a>
  );
}

function ItemBug({ bug, info, linkBase, abrirCentral, extra }: {
  bug: Bug; info?: InfoBug; linkBase: string | null; abrirCentral: (id: string) => void; extra?: string;
}) {
  return (
    <li className="py-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-medium text-gray-900">{bug.nome}</p>
        <EtiquetaSquad grupo={bug.grupo} />
        <span className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${corImpacto(bug.impacto)}`}>{bug.impacto ?? "Sem impacto"}</span>
        {bug.fora_do_prazo && <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-red-100 text-red-700 whitespace-nowrap">Fora do prazo</span>}
      </div>
      <p className="text-xs text-gray-500 mt-1">
        {bug.status_correcao ?? "Sem status"}
        {bug.dias_em_aberto != null && ` · aberto há ${bug.dias_em_aberto} dias`}
        {info?.tickets.length ? ` · ticket ${info.tickets.join(", ")}` : ""}
        {extra ? ` · ${extra}` : ""}
      </p>
      <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
        {info?.crm.map(c => (
          <button key={c.id} onClick={() => abrirCentral(c.id)} className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 hover:bg-blue-100 hover:text-blue-700">
            {c.marca}
          </button>
        ))}
        {info?.foraCrm.map(cod => (
          <span key={cod} title="Central fora do CRM" className="text-xs px-2 py-0.5 rounded-full border border-dashed border-slate-300 text-slate-500">
            cód. {cod}
          </span>
        ))}
        <span className="ml-auto"><LinkMonday base={linkBase} id={bug.item_id} /></span>
      </div>
    </li>
  );
}

/** Lista de bugs. Por padrão agrupa por squad; `agrupar={false}` mantém a ordem recebida. */
export default function ListaBugs({ bugs, info, linkBase, abrirCentral, agrupar = true, extra }: {
  bugs: Bug[];
  info: Map<number, InfoBug>;
  linkBase: string | null;
  abrirCentral: (id: string) => void;
  agrupar?: boolean;
  extra?: (b: Bug) => string | undefined;
}) {
  if (bugs.length === 0) return <p className="text-sm text-gray-500 py-4 text-center">Nada para mostrar neste filtro.</p>;
  const item = (b: Bug) => (
    <ItemBug key={b.item_id} bug={b} info={info.get(b.item_id)} linkBase={linkBase} abrirCentral={abrirCentral} extra={extra?.(b)} />
  );
  if (!agrupar) return <ul className="divide-y divide-slate-100 max-h-[560px] overflow-y-auto">{bugs.map(item)}</ul>;
  return (
    <div className="max-h-[560px] overflow-y-auto space-y-4">
      {agruparPorSquad(bugs).map(g => (
        <div key={g.squad}>
          <p className="sticky top-0 bg-white dark:bg-slate-50 py-1 text-xs font-semibold text-gray-700">
            {g.squad} <span className="font-normal text-gray-400">· {g.bugs.length} bug{g.bugs.length > 1 ? "s" : ""}</span>
          </p>
          <ul className="divide-y divide-slate-100">{g.bugs.map(item)}</ul>
        </div>
      ))}
    </div>
  );
}
