"use client";

import { useEffect, useState } from "react";
import { codigosNoTexto } from "@/lib/busca";
import { porOrdem, type Central, type Tarefa } from "./tipos";

// "Dúvida" ligada à central 7510 vira "Dúvida (7510)". O código que já está no título não se repete.
function comCentrais(t: Tarefa, centrais: Record<string, Central>) {
  const noTitulo = codigosNoTexto(t.titulo);
  const nomes = t.centrais.map(id => centrais[id]).filter(c => !!c)
    .map(c => c.bandeira?.trim() || c.marca).filter(n => !noTitulo.includes(n.toLowerCase()));
  return nomes.length ? `${t.titulo} (${nomes.join(", ")})` : t.titulo;
}

// Texto do checkout diário no Discord (lá, ** vira negrito e "- " vira tópico).
// Leva as concluídas e as reuniões; se nenhuma tarefa foi marcada no dia, leva todas.
// Reunião privada fica de fora: o texto vai para o canal da equipe.
function textoCheckout(dia: string, todas: Tarefa[], centrais: Record<string, Central>) {
  const tarefas = todas.filter(t => !t.privado);
  const feitas = tarefas.some(t => t.feito && !t.google_evento_id) ? tarefas.filter(t => t.feito || t.google_evento_id) : [];
  const lista = [...(feitas.length ? feitas : tarefas)].sort(porOrdem);
  const [, mes, d] = dia.split("-");
  return {
    texto: `**Checkout ${d}/${mes}:**\n${lista.map(t => `- ${comCentrais(t, centrais)}`).join("\n")}`,
    aviso: feitas.length
      ? `Copiado: ${feitas.length} de ${tarefas.length}`
      : `Copiado: ${lista.length === 1 ? "1 tarefa" : `todas as ${lista.length}`}`,
  };
}

export default function BotaoCheckout({ dia, tarefas, centrais }: { dia: string; tarefas: Tarefa[]; centrais: Record<string, Central> }) {
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    if (!aviso) return;
    const id = setTimeout(() => setAviso(""), 2500);
    return () => clearTimeout(id);
  }, [aviso]);

  async function copiar() {
    const { texto, aviso } = textoCheckout(dia, tarefas, centrais);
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
      title="Copia as tarefas concluídas e as reuniões do dia (ou tudo, se nenhuma tarefa estiver marcada)"
      className="mt-3 w-full rounded-lg border border-slate-200 bg-cartao px-2 py-2 text-xs font-medium text-gray-600 hover:border-blue-300 hover:text-blue-600 transition-colors"
    >
      <span aria-live="polite">{aviso || "Copiar para checkout"}</span>
    </button>
  );
}
