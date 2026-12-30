"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { ehRestrito, lerNumero, type Indicador, type Ponto, type ServicoKpi, type ValorKpi } from "@/lib/kpis";

const UNIDADE: Partial<Record<Indicador["formato"], string>> = { percentual: "%", reais: "R$", dias: "dias" };

/** Campo aberto do mês para o indicador que vem de fora. Salva ao sair do campo; vazio volta para o valor da planilha, se houver. */
export default function CampoKpi({ i, mes, nomeDoMes, servico, atual, aoSalvar }: {
  i: Indicador; mes: string; nomeDoMes: string; servico: ServicoKpi; atual: Ponto | null; aoSalvar: (v: Omit<ValorKpi, "valor"> & { valor: number | null }) => void;
}) {
  const [texto, setTexto] = useState<string | null>(null); // null = mostra o que está gravado
  const [situacao, setSituacao] = useState<"" | "salvando" | "salvo" | "invalido" | "falhou">("");
  const gravado = atual ? atual.valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : "";

  async function salvar() {
    if (texto === null || situacao === "salvando") return;
    if (texto.trim() === gravado) { setTexto(null); setSituacao(""); return; }
    const valor = lerNumero(texto);
    if (valor === undefined) { setSituacao("invalido"); return; }
    setSituacao("salvando");
    const linha = { mes: `${mes}-01`, servico, indicador: i.id, origem: "manual" as const };
    const atualizado_em = new Date().toISOString();
    const { error } = valor === null
      ? await supabase.from("kpi_valores").delete().match(linha)
      : await supabase.from("kpi_valores").upsert({ ...linha, valor, restrito: ehRestrito(i.id), atualizado_em });
    if (error) { setSituacao("falhou"); return; }
    aoSalvar({ ...linha, valor, atualizado_em });
    setTexto(null); setSituacao("salvo");
  }

  const ruim = situacao === "invalido" || situacao === "falhou";
  const recado = { "": "", salvando: "Salvando...", salvo: "Salvo", invalido: "Use só números, como 1.234,56", falhou: "Não salvou. Tente de novo." }[situacao];
  return (
    <div className="flex flex-col items-end">
      <div className="flex items-center gap-1.5">
        {UNIDADE[i.formato] && <span className="text-xs font-normal text-gray-500">{UNIDADE[i.formato]}</span>}
        <input inputMode="decimal" value={texto ?? gravado} placeholder="Preencher" aria-label={`${i.nome}, ${nomeDoMes}`} aria-invalid={ruim} readOnly={situacao === "salvando"}
          onChange={e => { setTexto(e.target.value); setSituacao(""); }} onBlur={salvar}
          onKeyDown={e => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { setTexto(null); setSituacao(""); } }}
          className={`w-28 rounded-lg border bg-cartao px-2.5 py-1.5 text-right text-sm font-medium tabular-nums text-gray-900 placeholder:font-normal placeholder:text-gray-400 ${ruim ? "border-red-500" : "border-slate-300"}`} />
      </div>
      <span role="status" className={`whitespace-normal text-xs font-normal ${recado ? "mt-1" : ""} ${ruim ? "text-red-600" : "text-gray-500"}`}>{recado}</span>
    </div>
  );
}
