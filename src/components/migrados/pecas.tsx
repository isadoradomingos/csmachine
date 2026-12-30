"use client";

// Partes usadas nas telas de Clientes migrados.
import { Bar, BarChart, LabelList, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { ETAPA_CS, META, fmtData, fmtNum, fmtPct, rotuloEtapa, type BarraMes, type Migrado } from "@/lib/migrados";

export function Quadro({ titulo, nota, acao, children }: {
  titulo: string; nota?: string; acao?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <section className="bg-cartao rounded-2xl border border-slate-200/80 shadow-sm p-6">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
        <div>
          <h2 className="font-medium text-gray-900">{titulo}</h2>
          {nota && <p className="text-xs text-gray-400 mt-0.5">{nota}</p>}
        </div>
        {acao}
      </div>
      {children}
    </section>
  );
}

/** Com aoClicar o card vira botão; ativo marca o que está escolhido. */
export function Kpi({ rotulo, valor, cor = "text-gray-900", ativo, aoClicar, children }: {
  rotulo: string; valor: React.ReactNode; cor?: string; ativo?: boolean; aoClicar?: () => void; children?: React.ReactNode;
}) {
  const conteudo = (
    <>
      <span className="block text-xs text-gray-500">{rotulo}</span>
      <span className={`block text-2xl font-semibold mt-1 ${cor}`}>{valor}</span>
      {children && <span className="block text-xs text-gray-500 mt-1">{children}</span>}
    </>
  );
  const caixa = "bg-cartao rounded-2xl border shadow-sm p-4";
  return aoClicar
    ? <button type="button" aria-pressed={Boolean(ativo)} onClick={aoClicar} className={`${caixa} text-left transition-colors ${ativo ? "border-blue-500 ring-1 ring-blue-500" : "border-slate-200/80 hover:border-blue-500"}`}>{conteudo}</button>
    : <div className={`${caixa} border-slate-200/80`}>{conteudo}</div>;
}

export const Vazio = ({ children }: { children: React.ReactNode }) => (
  <p className="text-sm text-gray-500 py-6 text-center">{children}</p>
);

const ETIQUETA = "inline-block text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap";

export const corPct = (r: number | null) =>
  r == null ? "text-gray-400" : r >= META ? "text-green-700" : r >= 0.5 ? "text-amber-700" : "text-red-600";

export function Alerta({ texto }: { texto: string }) {
  const cor = texto === "Central suspensa" || texto.startsWith("Satisfação em risco") ? "bg-red-100 text-red-700"
    : texto === "Sem previsão de corridas" ? "bg-slate-100 text-slate-600" : "bg-amber-100 text-amber-700";
  return <span className={`${ETIQUETA} ${cor}`}>{texto}</span>;
}

export function Etapa({ c }: { c: Migrado }) {
  const etapa = rotuloEtapa(c);
  const cor = c.fase === "Perdido" ? "bg-red-100 text-red-700" : etapa === ETAPA_CS ? "bg-green-100 text-green-700" : "bg-blue-100 text-blue-700";
  return <span className={`${ETIQUETA} ${cor}`}>{etapa}</span>;
}

const COR_SATISFACAO: Record<string, string> = {
  "Saudável": "bg-green-100 text-green-700", "Atenção": "bg-amber-100 text-amber-700", Risco: "bg-red-100 text-red-700",
};
export function Satisfacao({ c }: { c: Migrado }) {
  if (!c.satisfacao) return <span className="text-gray-400" title="Sem termômetro do CS nem leitura das observações do CO">—</span>;
  const ia = c.satisfacao_fonte === "IA";
  return (
    <span className="inline-flex flex-col items-start gap-0.5" title={ia ? `Leitura por IA das observações do CO, em ${fmtData(c.satisfacao_data)}` : "Termômetro marcado pelo CS no pipe"}>
      <span className={`${ETIQUETA} ${COR_SATISFACAO[c.satisfacao] ?? ""}`}>{c.satisfacao}</span>
      <span className="text-[11px] text-gray-400">{ia ? `por IA, ${fmtData(c.satisfacao_data).slice(0, 5)}` : "pelo CS"}</span>
    </span>
  );
}

/** De onde veio a previsão de corridas, com o texto original. */
export function origemPrevisao(c: Migrado): string {
  if (!c.fonte_previsao) return "";
  const original = c.fonte_previsao === "CS" ? c.previsao_cs_original : c.previsao_texto_original;
  return `Informado por ${c.fonte_previsao === "CS" ? "CS" : "Vendas"}${original ? `: "${original}"` : ""}`;
}

export const explicaProjecao = (c: Migrado) =>
  `${fmtNum(c.finalizadas_mes_atual)} corridas em ${c.dias_decorridos_mes ?? "—"} dias completos${c.dados_ate ? ` (até ${fmtData(c.dados_ate).slice(0, 5)})` : ""}, no mesmo ritmo até o fim dos ${c.dias_no_mes ?? "—"} dias do mês.`;

type PosBarra = { x?: number | string; y?: number | string; width?: number | string; value?: unknown };

export function GraficoCorridas({ dados, previsto }: { dados: BarraMes[]; previsto?: number | null }) {
  // O número fica em cima da barra inteira: na parte clara quando há projeção, na cheia quando não há.
  const rotulo = (p: PosBarra, projecao: boolean) => {
    const d = dados.find(x => x.mes === p.value);
    if (!d || d.extra > 0 !== projecao) return null;
    return (
      <text x={Number(p.x) + Number(p.width) / 2} y={Number(p.y) - 6} textAnchor="middle" fontSize={12} fill="var(--color-gray-700)">
        {fmtNum(d.real + d.extra)}
      </text>
    );
  };
  return (
    <>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-gray-500">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-blue-500" />Corridas finalizadas</span>
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-blue-200" />Projeção até o fim do mês</span>
        {previsto ? <span className="flex items-center gap-1.5"><span className="w-4 border-t-2 border-dashed border-amber-600" />Previsto: {fmtNum(previsto)}/mês</span> : null}
      </div>
      <div className="overflow-x-auto">
        <div className="h-72" style={{ minWidth: Math.max(dados.length * 80, 280) }}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={dados} margin={{ top: 28, right: 8, left: 8, bottom: 0 }}>
              <XAxis dataKey="mes" tickLine={false} axisLine={{ stroke: "var(--color-slate-200)" }} interval={0} height={44}
                tick={(p: { x?: number | string; y?: number | string; index?: number; payload?: { value: string } }) => (
                  <g transform={`translate(${p.x},${p.y})`}>
                    <text dy={14} textAnchor="middle" fontSize={12} fill="var(--color-gray-500)">{p.payload?.value}</text>
                    <text dy={29} textAnchor="middle" fontSize={11} fill="var(--color-gray-400)">{dados[p.index ?? -1]?.nota}</text>
                  </g>
                )} />
              <YAxis hide domain={[0, (max: number) => Math.max(max, previsto ?? 0) * 1.05]} />
              <Tooltip cursor={{ fill: "var(--color-slate-100)" }} content={({ active, payload }) => {
                const d = payload?.[0]?.payload as BarraMes | undefined;
                if (!active || !d) return null;
                return (
                  <div className="rounded-lg border border-slate-200 bg-cartao px-3 py-2 text-xs text-gray-700 shadow">
                    <p className="font-semibold text-gray-900">{d.mes}</p>
                    <p>{fmtNum(d.real)} finalizadas</p>
                    {d.extra > 0 && <p>{fmtNum(d.real + d.extra)} projetadas para o mês</p>}
                  </div>
                );
              }} />
              <Bar dataKey="real" stackId="c" fill="var(--color-blue-500)" maxBarSize={56} isAnimationActive={false}>
                <LabelList dataKey="mes" content={p => rotulo(p as PosBarra, false)} />
              </Bar>
              <Bar dataKey="extra" stackId="c" fill="var(--color-blue-200)" radius={[4, 4, 0, 0]} maxBarSize={56} isAnimationActive={false}>
                <LabelList dataKey="mes" content={p => rotulo(p as PosBarra, true)} />
              </Bar>
              {previsto ? <ReferenceLine y={previsto} stroke="var(--color-amber-600)" strokeDasharray="5 4" /> : null}
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>
    </>
  );
}

export function BarraPct({ valor }: { valor: number | null }) {
  const cor = valor == null ? "" : valor >= META ? "bg-green-600" : valor >= 0.5 ? "bg-amber-600" : "bg-red-600";
  return (
    <span className="flex items-center gap-2">
      <span className="h-1.5 w-16 shrink-0 overflow-hidden rounded-full bg-slate-200">
        <span className={`block h-full rounded-full ${cor}`} style={{ width: `${Math.min(100, (valor ?? 0) * 100)}%` }} />
      </span>
      <span className={`text-sm font-semibold ${corPct(valor)}`}>{fmtPct(valor)}</span>
    </span>
  );
}
