"use client";

import { useEffect, useState } from "react";
import type { Tarefa } from "./tipos";

type Campos = Pick<Tarefa, "titulo" | "data" | "descricao" | "feito">;

// Detalhes de uma tarefa. Tarefa de outra pessoa abre só para leitura.
export default function ModalTarefa({ tarefa, dono, editavel, aoSalvar, aoExcluir, aoFechar }: {
  tarefa: Tarefa;
  dono: string;
  editavel: boolean;
  aoSalvar: (campos: Campos) => void;
  aoExcluir: () => void;
  aoFechar: () => void;
}) {
  const [titulo, setTitulo] = useState(tarefa.titulo);
  const [data, setData] = useState(tarefa.data);
  const [descricao, setDescricao] = useState(tarefa.descricao ?? "");
  const [feito, setFeito] = useState(tarefa.feito);
  const [confirmar, setConfirmar] = useState(false);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") aoFechar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aoFechar]);

  const campo = "w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50 disabled:text-gray-600";

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4" onClick={aoFechar}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-modal-tarefa"
        onClick={e => e.stopPropagation()}
        onSubmit={e => {
          e.preventDefault();
          if (!editavel || !titulo.trim() || !data) return;
          aoSalvar({ titulo: titulo.trim(), data, descricao: descricao.trim() || null, feito });
        }}
        className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="titulo-modal-tarefa" className="font-semibold text-gray-900">{editavel ? "Tarefa" : `Tarefa de ${dono}`}</h2>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
        </div>
        <label className="block">
          <span className="block text-xs font-medium text-gray-600 mb-1">Tarefa</span>
          <input value={titulo} onChange={e => setTitulo(e.target.value)} required maxLength={160} disabled={!editavel} className={campo} />
        </label>
        <label className="block">
          <span className="block text-xs font-medium text-gray-600 mb-1">Dia</span>
          <input type="date" value={data} onChange={e => setData(e.target.value)} required disabled={!editavel} className={campo} />
        </label>
        <label className="block">
          <span className="block text-xs font-medium text-gray-600 mb-1">Detalhes</span>
          <textarea value={descricao} onChange={e => setDescricao(e.target.value)} rows={4} maxLength={2000} disabled={!editavel} placeholder={editavel ? "Opcional" : ""} className={campo} />
        </label>
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={feito} onChange={e => setFeito(e.target.checked)} disabled={!editavel} className="h-4 w-4 rounded" />
          Concluída
        </label>
        {editavel && (
          <div className="flex items-center justify-between gap-3 pt-2">
            <button
              type="button"
              onClick={() => (confirmar ? aoExcluir() : setConfirmar(true))}
              className="text-sm text-red-500 hover:text-red-600 font-medium"
            >
              {confirmar ? "Clique de novo para excluir" : "Excluir"}
            </button>
            <button type="submit" className="rounded-lg bg-blue-600 text-white px-4 py-2 text-sm font-medium hover:bg-blue-700">Salvar</button>
          </div>
        )}
      </form>
    </div>
  );
}
