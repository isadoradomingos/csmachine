"use client";

// Evolução do health score de uma central: a nota da rede e a da própria central, mês a mês.

import { useEffect, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { CORES_BANDA, ROTULO_BANDA, carregarEvolucao, rotuloMes, type NotaDoMes, type PontoEvolucao } from "@/lib/evolucaoHs";

const SERIES = [
  { id: "rede", rotulo: "Nota da rede", cor: "var(--color-blue-500)" },
  { id: "central", rotulo: "Nota desta central", cor: "#ea580c" },
] as const;
const n = (v: number | null | undefined) => (v == null ? "—" : v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }));

function ComBanda({ nota }: { nota: NotaDoMes | null }) {
  if (!nota) return <>—</>;
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap">{n(nota.score)}<span aria-hidden className="h-2 w-2 rounded-full" style={{ background: CORES_BANDA[nota.banda] }} />{ROTULO_BANDA[nota.banda] ?? nota.banda}</span>;
}

export default function EvolucaoCentral({ codigo, codigoRede }: { codigo: string; codigoRede?: string | null }) {
  const rede = codigoRede?.trim() || codigo, chave = `${codigo}|${rede}`;
  const [lido, setLido] = useState<{ chave: string; pontos: PontoEvolucao[] | null } | null>(null);

  useEffect(() => {
    let vivo = true;
    carregarEvolucao(codigo, rede).then(pontos => { if (vivo) setLido({ chave, pontos }); }, () => { if (vivo) setLido({ chave, pontos: null }); });
    return () => { vivo = false; };
  }, [codigo, rede, chave]);

  if (lido?.chave !== chave) return <div className="h-64 animate-pulse rounded-xl bg-slate-200" />;
  const pontos = lido.pontos;
  if (!pontos) return <p className="text-sm text-red-600 py-6">Não foi possível carregar a evolução agora.</p>;
  if (!pontos.length) return <p className="text-sm text-gray-500 py-6">Esta central ainda não tem nota guardada em nenhum mês.</p>;

  const series = SERIES.filter(s => pontos.some(p => p[s.id]));
  const dados = pontos.map(p => ({ ...p, rotulo: rotuloMes(p.mes), vRede: p.rede?.score ?? null, vCentral: p.central?.score ?? null }));
  return (
    <div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
        {series.map(s => <span key={s.id} className="flex items-center gap-1.5"><span aria-hidden className="h-0.5 w-4 rounded" style={{ background: s.cor }} />{s.rotulo}</span>)}
      </div>
      <div className="h-64 mt-3">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={dados} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-slate-200)" />
            <XAxis dataKey="rotulo" tickLine={false} axisLine={false} padding={{ left: 16, right: 16 }} tick={{ fontSize: 12, fill: "var(--color-gray-500)" }} />
            <YAxis domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--color-gray-500)" }} />
            <Tooltip cursor={{ stroke: "var(--color-slate-300)" }} content={({ active, payload }) => {
              const p = payload?.[0]?.payload as PontoEvolucao | undefined;
              if (!active || !p) return null;
              return (
                <div className="rounded-lg border border-slate-200 bg-cartao px-3 py-2 text-xs text-gray-700 shadow space-y-0.5">
                  <p className="font-semibold text-gray-900">{rotuloMes(p.mes, "long")}</p>
                  {series.map(s => <p key={s.id}>{s.rotulo}: <ComBanda nota={p[s.id]} /></p>)}
                  {p.rede && <p className="text-gray-500">Painel {n(p.rede.painel)} · NPS {n(p.rede.nps)} · Suporte {n(p.rede.suporte)}</p>}
                </div>
              );
            }} />
            {series.map(s => (
              <Line key={s.id} dataKey={s.id === "rede" ? "vRede" : "vCentral"} stroke={s.cor} strokeWidth={2} connectNulls={false} isAnimationActive={false}
                dot={{ r: 4, fill: s.cor, stroke: "var(--cartao)", strokeWidth: 2 }} activeDot={{ r: 5 }} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      {pontos.length === 1 && <p className="text-sm text-gray-500 mt-2">Só há um mês guardado. A linha aparece a partir do segundo.</p>}
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-gray-500 hover:text-gray-900">Ver em tabela</summary>
        <div className="overflow-x-auto">
          <table className="mt-2 w-full text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-xs text-gray-500">
              {["Mês", ...series.map(s => s.rotulo), "Painel da rede", "NPS", "Suporte", "Filiais"].map(t => <th key={t} scope="col" className="py-2 pr-4 font-medium">{t}</th>)}
            </tr></thead>
            <tbody>{[...pontos].reverse().map(p => (
              <tr key={p.mes} className="border-b border-slate-100 text-gray-600 tabular-nums">
                <td className="py-2 pr-4 text-gray-900 whitespace-nowrap">{rotuloMes(p.mes)}</td>
                {series.map(s => <td key={s.id} className="py-2 pr-4"><ComBanda nota={p[s.id]} /></td>)}
                {[p.rede?.painel, p.rede?.nps, p.rede?.suporte, p.rede?.saude_filiais].map((v, i) => <td key={i} className="py-2 pr-4">{n(v)}</td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
