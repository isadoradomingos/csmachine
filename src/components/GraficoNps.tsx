"use client";

import { CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { MesNps, Servico } from "@/lib/pesquisas";

const COR: Record<Servico, string> = { Mobilidade: "var(--color-blue-500)", Entregas: "#ea580c" };
const SERVICOS = Object.keys(COR) as Servico[];

export default function GraficoNps({ meses }: { meses: MesNps[] }) {
  return (
    <>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
        {SERVICOS.map(s => <span key={s} className="flex items-center gap-1.5"><span className="h-0.5 w-4 rounded" style={{ background: COR[s] }} />{s}</span>)}
      </div>
      <div className="h-64 mt-3">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={meses} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--color-slate-200)" />
            <XAxis dataKey="mes" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--color-gray-500)" }} />
            <YAxis domain={[-100, 100]} ticks={[-100, -50, 0, 50, 100]} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--color-gray-500)" }} />
            <ReferenceLine y={0} stroke="var(--color-slate-300)" />
            <Tooltip cursor={{ stroke: "var(--color-slate-300)" }} content={({ active, payload }) => {
              const m = payload?.[0]?.payload as MesNps | undefined;
              if (!active || !m) return null;
              return (
                <div className="rounded-lg border border-slate-200 bg-cartao px-3 py-2 text-xs text-gray-700 shadow">
                  <p className="font-semibold text-gray-900">{m.mes}{m.parcial && " (até agora)"}</p>
                  {SERVICOS.map(s => <p key={s}>{s}: {m[s] ?? "—"} · {m[`n${s}`]} respostas</p>)}
                </div>
              );
            }} />
            {SERVICOS.map(s => (
              <Line key={s} dataKey={s} stroke={COR[s]} strokeWidth={2} dot={{ r: 4, fill: COR[s], stroke: "var(--cartao)", strokeWidth: 2 }}
                activeDot={{ r: 5 }} connectNulls={false} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-gray-500 hover:text-gray-900">Ver em tabela</summary>
        <div className="overflow-x-auto">
          <table className="mt-2 w-full text-sm">
            <thead><tr className="border-b border-slate-200 text-left text-xs text-gray-500">
              <th className="py-2 pr-4 font-medium">Mês</th>{SERVICOS.map(s => <th key={s} className="py-2 pr-4 font-medium">{s}</th>)}
            </tr></thead>
            <tbody>{meses.map(m => (
              <tr key={m.mes} className="border-b border-slate-100 text-gray-600">
                <td className="py-2 pr-4 text-gray-900">{m.mes}{m.parcial && " (até agora)"}</td>
                {SERVICOS.map(s => <td key={s} className="py-2 pr-4 tabular-nums">{m[s] ?? "—"} <span className="text-gray-400">({m[`n${s}`]} respostas)</span></td>)}
              </tr>
            ))}</tbody>
          </table>
        </div>
      </details>
    </>
  );
}
