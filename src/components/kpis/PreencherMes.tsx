"use client";

import { useState } from "react";
import { supabase } from "@/lib/supabase";
import { GRUPOS, ehRestrito, fmtKpi, lerNumero, paraPreencher, type Ponto, type ServicoKpi } from "@/lib/kpis";
import { BOTAO, BOTAO_SECUNDARIO } from "@/components/Pagina";
import { Quadro } from "@/components/migrados/pecas";

/** Admin preenche os indicadores que ainda não são automáticos. Vazio volta para o valor da planilha, se houver. */
export default function PreencherMes({ mes, servico, nomeDoMes, valorDe, aoSalvar, aoFechar }: {
  mes: string; servico: ServicoKpi; nomeDoMes: string; valorDe: (id: string) => Ponto | null; aoSalvar: () => Promise<void>; aoFechar: () => void;
}) {
  const [campos, setCampos] = useState<Record<string, string>>({});
  const [erros, setErros] = useState<string[]>([]);
  const [salvando, setSalvando] = useState(false);
  const [falhou, setFalhou] = useState(false);
  const atual = (id: string) => { const p = valorDe(id); return p ? p.valor.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) : ""; };

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const mudados = Object.entries(campos).filter(([id, t]) => t.trim() !== atual(id)).map(([id, t]) => ({ id, valor: lerNumero(t) }));
    const invalidos = mudados.filter(m => m.valor === undefined).map(m => m.id);
    setErros(invalidos); setFalhou(false);
    if (invalidos.length) return;
    setSalvando(true);
    const base = { mes: `${mes}-01`, servico, origem: "manual" };
    const gravar = mudados.filter(m => m.valor != null).map(m => ({ ...base, indicador: m.id, valor: m.valor, restrito: ehRestrito(m.id), atualizado_em: new Date().toISOString() }));
    const apagar = mudados.filter(m => m.valor === null).map(m => m.id);
    const respostas = await Promise.all([
      gravar.length ? supabase.from("kpi_valores").upsert(gravar) : null,
      apagar.length ? supabase.from("kpi_valores").delete().match(base).in("indicador", apagar) : null,
    ]);
    if (respostas.some(r => r?.error)) { setFalhou(true); setSalvando(false); return; }
    await aoSalvar();
  }

  return (
    <Quadro titulo={`Preencher ${nomeDoMes}, ${servico}`} nota="Só os indicadores que o CRM ainda não calcula. Apagar um campo volta para o valor da planilha, se houver.">
      <form onSubmit={salvar} className="space-y-6">
        {GRUPOS.map(g => ({ nome: g.nome, itens: paraPreencher(g) })).filter(g => g.itens.length).map(g => (
          <fieldset key={g.nome}>
            <legend className="mb-3 text-sm font-medium text-gray-900">{g.nome}</legend>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.itens.map(i => (
                <label key={i.id} className="block text-xs text-gray-500">
                  {i.nome}{i.formato === "percentual" ? " (%)" : i.formato === "reais" ? " (R$)" : i.formato === "dias" ? " (dias)" : ""}
                  <input inputMode="decimal" value={campos[i.id] ?? atual(i.id)} placeholder={fmtKpi(null, i.formato)} aria-invalid={erros.includes(i.id)}
                    onChange={e => setCampos(c => ({ ...c, [i.id]: e.target.value }))}
                    className={`mt-1 w-full rounded-lg border bg-cartao px-3 py-2 text-sm text-gray-900 ${erros.includes(i.id) ? "border-red-500" : "border-slate-300"}`} />
                  {erros.includes(i.id) && <span className="mt-1 block text-red-600">Use só números, como 1.234,56</span>}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
        {falhou && <p role="alert" className="text-sm text-red-600">Não foi possível salvar. Tente de novo.</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={salvando} className={BOTAO}>{salvando ? "Salvando..." : "Salvar"}</button>
          <button type="button" onClick={aoFechar} disabled={salvando} className={BOTAO_SECUNDARIO}>Cancelar</button>
        </div>
      </form>
    </Quadro>
  );
}
