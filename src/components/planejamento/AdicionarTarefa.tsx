"use client";

import { useState } from "react";

// "+ Adicionar" no fim de cada dia: digita, Enter cria, e o campo continua aberto para a próxima.
export default function AdicionarTarefa({ rotulo, aoCriar }: { rotulo: string; aoCriar: (titulo: string) => Promise<boolean> }) {
  const [aberto, setAberto] = useState(false);
  const [titulo, setTitulo] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function criar() {
    const t = titulo.trim();
    if (!t || salvando) return;
    setSalvando(true);
    const ok = await aoCriar(t);
    setSalvando(false);
    if (ok) setTitulo("");
  }

  if (!aberto) return (
    <button
      type="button"
      onClick={() => setAberto(true)}
      aria-label={`Adicionar tarefa em ${rotulo}`}
      className="w-full rounded-lg px-2.5 py-2 text-left text-sm text-gray-400 hover:bg-slate-100 hover:text-gray-700 transition-colors"
    >
      + Adicionar
    </button>
  );

  return (
    <form onSubmit={e => { e.preventDefault(); criar(); }}>
      <input
        autoFocus
        value={titulo}
        maxLength={160}
        onChange={e => setTitulo(e.target.value)}
        onKeyDown={e => { if (e.key === "Escape") { setTitulo(""); setAberto(false); } }}
        onBlur={() => { if (!titulo.trim()) setAberto(false); }}
        aria-label={`Nova tarefa em ${rotulo}`}
        placeholder="O que você vai fazer?"
        className="w-full rounded-lg border border-blue-300 bg-white px-2.5 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500"
      />
      {titulo.trim() && (
        <button type="submit" disabled={salvando} className="mt-1.5 w-full rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-60">
          {salvando ? "Salvando..." : "Adicionar"}
        </button>
      )}
    </form>
  );
}
