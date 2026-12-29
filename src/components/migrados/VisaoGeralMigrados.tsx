"use client";

import Link from "next/link";
import {
  SATISFACOES, corridasPorMes, fmtDias, fmtMes, fmtNum, fmtPct, indicadores, onboardingPorEtapa, perdas, porOrigem, porSafra,
  precisamDeAcao, satisfacaoDe, vigentes, type Corrida, type Migrado,
} from "@/lib/migrados";
import { Alerta, BarraPct, GraficoCorridas, Kpi, Quadro, Vazio, corPct } from "@/components/migrados/pecas";

const LINK = "text-sm font-medium text-blue-600 hover:text-blue-700";
const COR_SATISFACAO: Record<string, string> = { "Saudável": "bg-green-600", "Atenção": "bg-amber-600", Risco: "bg-red-600" };
const CORES_MOTIVO = ["#c2410c", "#7c3aed", "#0f93b8", "#b45309", "#be185d", "#4d7c0f"];

/** linkLista monta o endereço da aba Clientes mantendo os filtros atuais. */
export default function VisaoGeralMigrados({ casos, corridas, linkLista, linkCaso }: {
  casos: Migrado[]; corridas: Corrida[];
  linkLista: (extra?: Record<string, string>) => string;
  linkCaso: (id: string) => string;
}) {
  if (!casos.length) return <Quadro titulo="Visão geral"><Vazio>Nenhum cliente com esses filtros.</Vazio></Quadro>;

  const ind = indicadores(casos);
  const acao = precisamDeAcao(casos);
  const etapas = onboardingPorEtapa(casos);
  const maiorEtapa = Math.max(...etapas.map(e => e.n));
  const meses = corridasPorMes(casos, corridas);
  const vig = vigentes(casos);
  const satisfacao = SATISFACOES.map(s => ({ s, n: vig.filter(c => satisfacaoDe(c) === s).length })).filter(x => x.n);
  const porIa = vig.filter(c => c.satisfacao_fonte === "IA").length;
  const funil = [
    { rotulo: "Vendidos", n: ind.vendidos }, { rotulo: "Ativos", n: ind.ativos },
    { rotulo: "Com pelo menos um mês completo", n: ind.comMes }, { rotulo: "No ritmo da meta (80% ou mais)", n: ind.noRitmo },
  ];

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        <Kpi rotulo="Volume realizado x previsto" valor={fmtPct(ind.volume)} cor={corPct(ind.volume)}>
          {fmtNum(ind.real)} projetadas de {fmtNum(ind.previsto)} previstas no mês
        </Kpi>
        <Kpi rotulo="Clientes no ritmo da meta" valor={fmtPct(ind.taxa)} cor={corPct(ind.taxa)}>
          {ind.noRitmo} de {ind.ativos} ativos devem chegar a 80% do previsto
        </Kpi>
        <Kpi rotulo="Da venda à ativação" valor={fmtDias(ind.ciclo)}>mediana de {ind.nCiclo} clientes ativos</Kpi>
        <Kpi rotulo="Clientes vendidos" valor={ind.vendidos}>{ind.ativos} ativos · {ind.onboarding} ainda não ativados</Kpi>
        <Kpi rotulo="Perdidos" valor={ind.perdidos} cor={ind.perdidos ? "text-red-600" : undefined}>
          {fmtPct(ind.pctPerdidos)} dos vendidos · {fmtNum(ind.previstoPerdido)} corridas/mês previstas
        </Kpi>
      </div>

      <Quadro titulo="Precisam de ação" nota={`${acao.length} clientes com alerta, do mais grave para o menos grave.`}
        acao={<Link href={linkLista()} className={LINK}>Ver todos os clientes</Link>}>
        {acao.length === 0 ? <Vazio>Nenhum cliente com alerta neste filtro.</Vazio> : (
          <ul className="divide-y divide-slate-100">
            {acao.slice(0, 8).map(c => (
              <li key={c.id_caso}>
                <Link href={linkCaso(c.id_caso)} className="group flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <div className="min-w-48 flex-1">
                    <p className="text-sm font-medium text-gray-900 group-hover:text-blue-600">{c.nome ?? "Sem nome"}</p>
                    <p className="text-xs text-gray-400">Veio de {c.concorrente ?? "sistema não informado"}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">{c.alertas.map(a => <Alerta key={a} texto={a} />)}</div>
                  <span className={`w-14 text-right text-sm font-semibold ${corPct(c.atingimento_lista)}`} title="% do previsto">{fmtPct(c.atingimento_lista)}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {ind.semPrevisao > 0 && (
          <p className="mt-3 text-xs text-gray-500">
            {ind.semPrevisao} clientes sem previsão de corridas cadastrada. <Link href={linkLista({ previsto: "sem" })} className="font-medium text-blue-600 hover:text-blue-700">Ver na lista</Link>
          </p>
        )}
      </Quadro>

      <Quadro titulo="Corridas dos clientes migrados por mês" nota="Corridas e entregas de todos os clientes ativos, sem os perdidos.">
        {meses.length ? <GraficoCorridas dados={meses} /> : <Vazio>Nenhum cliente ativo neste filtro.</Vazio>}
      </Quadro>

      <div className="grid lg:grid-cols-2 gap-6">
        <Quadro titulo="Funil da migração">
          <div className="space-y-3">
            {funil.map(f => <Barra key={f.rotulo} rotulo={f.rotulo} n={f.n} total={ind.vendidos} />)}
            <div className="border-t border-slate-100 pt-3"><Barra rotulo="Perdidos" n={ind.perdidos} total={ind.vendidos} cor="bg-red-600" /></div>
          </div>
        </Quadro>

        <Quadro titulo="Onboarding em andamento" nota="Clique numa etapa para ver os clientes.">
          {etapas.length === 0 ? <Vazio>Nenhum cliente em onboarding neste filtro.</Vazio> : (
            <ul className="space-y-3">
              {etapas.map(e => (
                <li key={e.etapa}>
                  <Link href={linkLista({ etapa: e.etapa, lista: "onboarding" })} className="group block">
                    <span className="mb-1 flex justify-between gap-3 text-sm">
                      <span className="text-gray-700 group-hover:text-blue-600">{e.etapa}</span>
                      <span className="shrink-0 text-gray-500"><b className="text-gray-900">{e.n}</b>{e.dias != null && ` · parados há ${fmtDias(e.dias)}`}</span>
                    </span>
                    <span className="block h-2.5 overflow-hidden rounded-full bg-slate-100">
                      <span className="block h-full rounded-full bg-blue-500" style={{ width: `${(e.n / maiorEtapa) * 100}%` }} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Quadro>
      </div>

      <Quadro titulo="Satisfação dos clientes" nota="Vale o termômetro do CS. Sem ele, entra a leitura por IA das observações do CO."
        acao={<Link href={linkLista({ satisfacao: "Risco" })} className={LINK}>Ver clientes em risco</Link>}>
        <div className="flex h-4 gap-0.5 overflow-hidden rounded-full bg-slate-100">
          {satisfacao.map(x => <div key={x.s} className={COR_SATISFACAO[x.s] ?? "bg-slate-300"} style={{ flexGrow: x.n }} title={`${x.s}: ${x.n}`} />)}
        </div>
        <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-gray-700">
          {satisfacao.map(x => (
            <span key={x.s} className="flex items-center gap-2">
              <span className={`h-2.5 w-2.5 rounded-full ${COR_SATISFACAO[x.s] ?? "bg-slate-300"}`} />{x.s}: {x.n} ({fmtPct(x.n / vig.length)})
            </span>
          ))}
        </div>
        {porIa > 0 && <p className="mt-2 text-xs text-gray-500">{porIa} dessas leituras foram feitas por IA.</p>}
      </Quadro>

      {ind.perdidos > 0 && <OndePerdemos casos={casos} link={linkLista({ lista: "perdidos" })} />}

      <Quadro titulo="Por sistema de origem" nota="Clientes ainda na Machine, sem os perdidos.">
        <Tabela colunas={["Sistema", "Clientes", "Ativados", "Com mês completo", "No ritmo da meta", "% do previsto (mediana)", "Da venda à ativação"]}
          linhas={porOrigem(casos).map(o => [o.origem, o.clientes, o.ativados, o.comMes, fmtPct(o.taxa), <BarraPct key="b" valor={o.mediana} />, fmtDias(o.ciclo)])} />
      </Quadro>

      <Quadro titulo="Por mês de ativação" nota="O ritmo da meta usa o último mês fechado de cada cliente.">
        <Tabela colunas={["Mês", "Clientes", "Com mês completo", "Na meta"]}
          linhas={porSafra(casos).map(s => [fmtMes(s.mes), s.clientes, s.comMes, fmtPct(s.taxa)])} />
      </Quadro>
    </div>
  );
}

function Barra({ rotulo, n, total, cor = "bg-blue-500" }: { rotulo: string; n: number; total: number; cor?: string }) {
  return (
    <div>
      <div className="mb-1 flex justify-between gap-3 text-sm">
        <span className="text-gray-700">{rotulo}</span>
        <span className="text-gray-500"><b className="text-gray-900">{n}</b> · {fmtPct(n / total)}</span>
      </div>
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${cor}`} style={{ width: `${(n / total) * 100}%` }} />
      </div>
    </div>
  );
}

function OndePerdemos({ casos, link }: { casos: Migrado[]; link: string }) {
  const p = perdas(casos);
  const maior = Math.max(...p.etapas.map(e => e.n));
  const cor = (motivo: string) => CORES_MOTIVO[p.motivos.findIndex(m => m.motivo === motivo)] ?? "var(--color-slate-400)";
  return (
    <Quadro titulo="Onde perdemos" nota="Última etapa registrada antes da perda, com os motivos." acao={<Link href={link} className={LINK}>Ver perdidos</Link>}>
      <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-gray-700">
        {p.motivos.map(m => (
          <span key={m.motivo} className="flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: cor(m.motivo) }} />{m.motivo}: {m.n}
          </span>
        ))}
      </div>
      <ul className="space-y-2.5">
        {p.etapas.map(e => (
          <li key={e.etapa} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-sm sm:grid-cols-[13rem_1fr_2rem]">
            <span className="text-gray-700">{e.etapa}</span>
            <b className="text-right text-gray-900 sm:order-last">{e.n}</b>
            <div className="col-span-2 sm:col-span-1">
              <div className="flex h-2.5 gap-0.5 overflow-hidden rounded-full" style={{ width: `${(e.n / maior) * 100}%` }}>
                {e.motivos.map(m => <div key={m.motivo} title={`${m.motivo}: ${m.n}`} style={{ flexGrow: m.n, background: cor(m.motivo) }} />)}
              </div>
            </div>
          </li>
        ))}
      </ul>
      {p.semPrevisao > 0 && <p className="mt-3 text-xs text-gray-500">Perdidos sem previsão de corridas: {p.semPrevisao}.</p>}
    </Quadro>
  );
}

function Tabela({ colunas, linhas }: { colunas: string[]; linhas: React.ReactNode[][] }) {
  if (!linhas.length) return <Vazio>Nenhum cliente neste filtro.</Vazio>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left text-xs text-gray-500">
            {colunas.map(c => <th key={c} className="px-3 py-2 font-medium first:pl-0">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {linhas.map((l, i) => (
            <tr key={i} className="border-b border-slate-100 last:border-0">
              {l.map((v, j) => <td key={j} className="whitespace-nowrap px-3 py-2.5 text-gray-700 first:pl-0 first:font-medium first:text-gray-900">{v}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
