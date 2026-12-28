"use client";

import { useEffect, useState } from "react";
import { porOrdem, type Tarefa } from "./tipos";

// Texto do checkout diário no Discord ("* " vira tópico lá).
// Leva as concluídas; se nenhuma foi marcada no dia, leva todas.
function textoCheckout(dia: string, tarefas: Tarefa[]) {
  const feitas = tarefas.filter(t => t.feito);
  const lista = [...(feitas.length ? feitas : tarefas)].sort(porOrdem);
  const [, mes, d] = dia.split("-");
  return {
    texto: `Checkout ${d}/${mes}:\n\n${lista.map(t => `* ${t.titulo}`).join("\n")}`,
    aviso: feitas.length
      ? `Copiado: ${feitas.length} ${feitas.length === 1 ? "concluída" : "concluídas"}`
      : `Copiado: ${lista.length === 1 ? "1 tarefa" : `todas as ${lista.length}`}`,
  };
}

export default function BotaoCheckout({ dia, tarefas }: { dia: string; tarefas: Tarefa[] }) {
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    if (!aviso) return;
    const id = setTimeout(() => setAviso(""), 2500);
    return () => clearTimeout(id);
  }, [aviso]);

  async function copiar() {
    const { texto, aviso } = textoCheckout(dia, tarefas);
    try {
      await navigator.clipboard.writeText(texto);
      setAviso(aviso);
    } catch {
      setAviso("Não foi possível copiar");
    }
  }

  return (
    <button
      type="button"
      onClick={copiar}
      title="Copia as tarefas concluídas do dia (ou todas, se nenhuma estiver marcada)"
      className="mt-3 w-full rounded-lg border border-slate-200 bg-white px-2 py-2 text-xs font-medium text-gray-600 hover:border-blue-300 hover:text-blue-600 transition-colors"
    >
      <span aria-live="polite">{aviso || "Copiar para checkout"}</span>
    </button>
  );
}
