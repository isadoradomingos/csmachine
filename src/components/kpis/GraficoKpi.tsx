"use client";

import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtKpi, nomeCurto, nomeMes, type Formato } from "@/lib/kpis";

export type PontoGrafico = { mes: string; valor: number | null };

const compacto = (v: number, f: Formato) =>
  `${f === "reais" ? "R$ " : ""}${v.toLocaleString("pt-BR", { notation: "compact", maximumFractionDigits: 1 })}${f === "percentual" ? "%" : ""}`;

/** Evolução completa de um indicador. */
export default function GraficoKpi({ nome, pontos, formato }: { nome: string; pontos: PontoGrafico[]; formato: Formato }) {
  return (
    <div className="h-52" role="img" aria-label={`Evolução de ${nome}, de ${nomeMes(pontos[0].mes)} a ${nomeMes(pontos[pontos.length - 1].mes)}`}>
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={pontos} margin={{ top: 8, right: 16, left: 0, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke="var(--color-slate-200)" />
          <XAxis dataKey="mes" tickFormatter={nomeCurto} tickLine={false} axisLine={false} minTickGap={24} tick={{ fontSize: 12, fill: "var(--color-gray-500)" }} />
          <YAxis width={64} tickFormatter={v => compacto(v, formato)} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "var(--color-gray-500)" }} />
          <Tooltip cursor={{ stroke: "var(--color-slate-300)" }} content={({ active, payload }) => {
            const p = payload?.[0]?.payload as PontoGrafico | undefined;
            if (!active || !p) return null;
            return (
              <div className="rounded-lg border border-slate-200 bg-cartao px-3 py-2 text-xs text-gray-700 shadow">
                <p className="font-semibold text-gray-900">{nomeMes(p.mes)}</p>
                <p>{nome}: {fmtKpi(p.valor, formato)}</p>
              </div>
            );
          }} />
          <Area dataKey="valor" stroke="var(--color-blue-500)" strokeWidth={2} fill="var(--color-blue-500)" fillOpacity={0.08} connectNulls={false}
            dot={pontos.length <= 14 ? { r: 3, fill: "var(--color-blue-500)", fillOpacity: 1, strokeWidth: 0 } : false} activeDot={{ r: 5 }} isAnimationActive={false} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Linha pequena dos últimos meses, sem eixos: o gráfico completo abre ao clicar. */
export function MiniLinha({ valores }: { valores: (number | null)[] }) {
  const reais = valores.filter((v): v is number => v != null);
  if (reais.length < 2) return <span className="text-gray-400">—</span>;
  const [min, max] = [Math.min(...reais), Math.max(...reais)];
  const x = (i: number) => 3 + (i / (valores.length - 1)) * 90;
  const y = (v: number) => (max === min ? 12 : 21 - ((v - min) / (max - min)) * 18);
  let caminho = "", solto = true;
  valores.forEach((v, i) => { if (v == null) { solto = true; return; } caminho += `${solto ? "M" : "L"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`; solto = false; });
  const fim = valores.findLastIndex(v => v != null);
  return (
    <svg viewBox="0 0 96 24" className="h-6 w-24" aria-hidden="true">
      <path d={caminho} fill="none" stroke="var(--color-blue-500)" strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(fim)} cy={y(valores[fim]!)} r="2.5" fill="var(--color-blue-500)" />
    </svg>
  );
}
