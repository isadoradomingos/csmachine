// Partes usadas onde aparece uma resposta de pesquisa (página NPS e perfil da central).
import { grupoNps, type Resposta } from "@/lib/pesquisas";

const COR_GRUPO = { Promotor: "bg-green-100 text-green-700", Neutro: "bg-amber-100 text-amber-700", Detrator: "bg-red-100 text-red-700" };

/** Nota da resposta. Só o NPS ganha cor e grupo: as outras pesquisas usam escalas diferentes. */
export function Nota({ r }: { r: Resposta }) {
  if (r.nota == null) return <span className="text-xs text-gray-500">Sem nota</span>;
  const grupo = r.tipo === "nps" ? grupoNps(r.nota) : null;
  return (
    <span className={`inline-block text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${grupo ? COR_GRUPO[grupo] : "bg-slate-100 text-slate-700"}`}>
      Nota {r.nota.toLocaleString("pt-BR")}{grupo && ` · ${grupo}`}
    </span>
  );
}

export function Comentario({ r }: { r: Resposta }) {
  return (
    <>
      {r.comentario
        ? <p className="mt-1.5 text-sm text-gray-700 whitespace-pre-wrap break-words">{r.comentario}</p>
        : <p className="mt-1.5 text-sm text-gray-400">Sem comentário</p>}
      {!r.finalizada && <p className="mt-1 text-xs text-gray-500">Não finalizada: a pessoa começou e não terminou a pesquisa.</p>}
    </>
  );
}
