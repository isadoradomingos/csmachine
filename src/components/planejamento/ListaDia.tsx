"use client";

import { useState } from "react";
import Link from "next/link";
import IconeAgenda from "./IconeAgenda";
import { CORES, horario, porOrdem, type Central, type Tarefa } from "./tipos";

// Tarefas de uma pessoa em um dia. Se for editável, aceita arrastar e soltar
// (entre dias ou para mudar a posição) e marcar como concluída.
// Reunião do Google Agenda só muda de posição dentro do dia: o dia e o horário vêm de lá.
export default function ListaDia({ dia, tarefas, centrais, editavel, arrastando, aoArrastar, aoSoltar, aoAbrir, aoMarcar, children, className = "" }: {
  dia: string;
  tarefas: Tarefa[];
  centrais: Record<string, Central>;
  editavel: boolean;
  arrastando: string | null;
  aoArrastar: (id: string | null) => void;
  aoSoltar: (dia: string, posicao: number) => void;
  aoAbrir: (t: Tarefa) => void;
  aoMarcar: (t: Tarefa) => void;
  children?: React.ReactNode;
  className?: string;
}) {
  const [posicao, setPosicao] = useState<number | null>(null);
  const lista = tarefas.filter(t => t.data === dia).sort(porOrdem);
  // A posição conta só as outras tarefas (sem a que está sendo arrastada).
  const outras = lista.filter(t => t.id !== arrastando);
  const movida = tarefas.find(t => t.id === arrastando);
  const aceita = editavel && !!movida && (!movida.google_evento_id || movida.data === dia);
  const mostrar = aceita ? posicao : null;

  function posicaoDoMouse(e: React.DragEvent<HTMLDivElement>) {
    const cartoes = [...e.currentTarget.querySelectorAll<HTMLElement>("[data-tarefa]")].filter(c => c.dataset.tarefa !== arrastando);
    const i = cartoes.findIndex(c => {
      const r = c.getBoundingClientRect();
      return e.clientY < r.top + r.height / 2;
    });
    return i < 0 ? cartoes.length : i;
  }

  const linha = <div className="h-0.5 rounded-full bg-blue-500" aria-hidden="true" />;

  return (
    <div
      data-dia={dia}
      className={`flex flex-col gap-2 rounded-xl transition-colors ${mostrar !== null ? "bg-blue-50" : ""} ${className}`}
      onDragOver={e => {
        if (!aceita) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = "move";
        setPosicao(posicaoDoMouse(e));
      }}
      onDragLeave={e => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setPosicao(null);
      }}
      onDrop={e => {
        if (!aceita) return;
        e.preventDefault();
        const p = posicaoDoMouse(e);
        setPosicao(null);
        aoSoltar(dia, p);
      }}
    >
      {lista.map(t => (
        <div key={t.id} className="contents">
          {mostrar !== null && outras[mostrar]?.id === t.id && linha}
          <div
            data-tarefa={t.id}
            draggable={editavel}
            onDragStart={e => {
              e.dataTransfer.setData("text/plain", t.titulo);
              e.dataTransfer.effectAllowed = "move";
              // Espera o navegador fotografar o cartão antes de deixá-lo apagado.
              setTimeout(() => aoArrastar(t.id), 0);
            }}
            onDragEnd={() => { setPosicao(null); aoArrastar(null); }}
            className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 shadow-sm transition ${t.cor ? `border-l-4 hover:shadow-md ${CORES[t.cor].cartao}` : "border-slate-200 bg-cartao hover:border-blue-300"} ${editavel ? "cursor-grab active:cursor-grabbing" : ""} ${arrastando === t.id ? "opacity-40" : ""}`}
          >
            {(editavel || t.feito) && (
              <input
                type="checkbox"
                checked={t.feito}
                disabled={!editavel}
                onChange={() => aoMarcar(t)}
                aria-label={`Concluída: ${t.titulo}`}
                className="mt-0.5 h-4 w-4 shrink-0 rounded cursor-pointer disabled:cursor-default"
              />
            )}
            <div className="min-w-0 flex-1">
              <button type="button" onClick={() => aoAbrir(t)} className="block w-full text-left cursor-pointer">
                {t.google_evento_id && <span className="mb-0.5 flex items-center gap-1.5 text-xs font-medium text-blue-600"><IconeAgenda />{horario(t)}</span>}
                <span className={`block text-sm break-words ${t.feito ? "line-through text-gray-500" : "text-gray-800"}`}>{t.titulo}</span>
                {t.descricao && <span className="block text-xs text-gray-500 mt-0.5 line-clamp-2 break-words">{t.descricao}</span>}
              </button>
              {t.centrais.some(id => centrais[id]) && (
                <ul className="mt-1 flex flex-wrap gap-1">
                  {t.centrais.map(id => centrais[id]).filter(c => !!c).map(c => (
                    <li key={c.id} className="max-w-full">
                      <Link href={`/clients/${c.id}`} draggable={false} title={`Abrir o perfil: ${[c.bandeira, c.marca].filter(Boolean).join(" · ")}`} className="block truncate rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 text-xs font-medium text-blue-700 hover:border-blue-400 hover:underline">
                        {c.bandeira || c.marca}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
              {t.link && (
                <a href={t.link} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-xs font-medium text-blue-600 hover:underline">
                  Entrar na reunião
                </a>
              )}
            </div>
            {editavel && (
              <span title="Arraste para mudar a ordem" aria-hidden="true" className="-mr-1 mt-0.5 shrink-0 text-gray-400">
                <svg viewBox="0 0 8 16" className="h-4 w-2" fill="currentColor">
                  {[3, 8, 13].map(y => <g key={y}><circle cx="2" cy={y} r="1.1" /><circle cx="6" cy={y} r="1.1" /></g>)}
                </svg>
              </span>
            )}
          </div>
        </div>
      ))}
      {mostrar !== null && mostrar >= outras.length && linha}
      {children}
    </div>
  );
}
