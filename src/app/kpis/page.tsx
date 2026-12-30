"use client";

// KPIs e metas da área. A lista de indicadores fica em src/lib/kpis.ts e os valores em db/kpis.sql.
// Os filtros ficam no endereço da página.

import { Fragment, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase, usuarioAtual } from "@/lib/supabase";
import { buscarTudo } from "@/lib/base";
import { fetchAdmin } from "@/lib/fetchAdmin";
import { GRUPOS, INDICADORES, SERVICOS, fmtKpi, mesAnterior, mesDe, montarKpis, nomeCurto, nomeMes, variacao, type Indicador, type ValorKpi } from "@/lib/kpis";
import Pagina, { Abas, BOTAO_SECUNDARIO, Segmentos, TituloPagina } from "@/components/Pagina";
import { Kpi, Quadro } from "@/components/migrados/pecas";
import GraficoKpi, { MiniLinha } from "@/components/kpis/GraficoKpi";
import DetratoresPorCsm from "@/components/kpis/DetratoresPorCsm";
import PreencherMes from "@/components/kpis/PreencherMes";

const DESTAQUES = ["nps", "churn_rate", "save_rate", "novas_principais"];
const ORIGEM = { manual: "Preenchido no CRM", planilha: "Histórico da planilha", automatico: "Calculado pelo CRM" };

const carregar = () => buscarTudo<ValorKpi>((de, ate, contar) =>
  supabase.from("kpi_valores").select("mes, servico, indicador, origem, valor, atualizado_em", contar)
    .order("mes").order("servico").order("indicador").order("origem").range(de, ate));

export default function PaginaKpis() {
  return <Suspense fallback={<Pagina><div className="h-60 animate-pulse rounded-2xl bg-cartao" /></Pagina>}><Kpis /></Suspense>;
}

function Kpis() {
  const router = useRouter();
  const params = useSearchParams();
  const [valores, setValores] = useState<ValorKpi[] | null>(null);
  const [erro, setErro] = useState(false);
  const [ehAdmin, setEhAdmin] = useState(false);
  const [aberto, setAberto] = useState<string | null>(null);
  const [preenchendo, setPreenchendo] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    (async () => {
      const user = await usuarioAtual();
      if (!user) { router.push("/login"); return; }
      supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").then(({ data }) => setEhAdmin(Boolean(data?.length)));
      carregar().then(setValores, () => setErro(true));
    })();
  }, [router]);

  const { meses, ler } = useMemo(() => montarKpis(valores ?? []), [valores]);
  const mesAtual = mesDe(new Date());
  const aba = params.get("aba") === "metas" ? "metas" : "kpis";
  const servico = SERVICOS.find(s => s === params.get("servico")) ?? "Mobilidade";
  // Começa no último mês fechado, que dá para comparar com o anterior
  const padrao = meses.filter(m => m < mesAtual).at(-1) ?? mesAtual;
  const opcoes = useMemo(() => [...new Set([...meses, mesAnterior(mesAtual), mesAtual])].sort().reverse(), [meses, mesAtual]);
  const mes = opcoes.find(m => m === params.get("mes")) ?? padrao;
  const parcial = mes === mesAtual;

  const mudar = useCallback((chave: string, valor: string, semNada: string) => {
    const p = new URLSearchParams(window.location.search);
    if (valor === semNada) p.delete(chave); else p.set(chave, valor);
    setPreenchendo(false);
    window.history.replaceState(null, "", p.size ? `/kpis?${p}` : "/kpis");
  }, []);

  async function atualizarAgora() {
    setAtualizando(true); setAviso(null);
    try {
      const res = await fetchAdmin("/api/sync-kpis", {});
      const r = await res.json().catch(() => ({}));
      if (!res.ok || !r.ok) { setAviso({ ok: false, texto: r.error ?? "Não foi possível atualizar agora." }); return; }
      setValores(await carregar());
      setAviso({ ok: true, texto: "Indicadores automáticos atualizados." });
    } catch {
      setAviso({ ok: false, texto: "Não foi possível atualizar agora." });
    } finally {
      setAtualizando(false);
    }
  }

  const ultimos = Array.from({ length: 12 }, (_, i) => mesAnterior(mes, 11 - i));
  const comparar = (i: Indicador) => (parcial ? null : variacao(ler(servico, i.id, mes), ler(servico, i.id, mesAnterior(mes)), i));

  return (
    <Pagina>
      <TituloPagina titulo="KPIs e metas" descricao="Os números da área de CS, mês a mês."
        acoes={ehAdmin && aba === "kpis" && valores && !preenchendo && (
          <>
            <button onClick={atualizarAgora} disabled={atualizando} className={BOTAO_SECUNDARIO}>{atualizando ? "Atualizando..." : "Atualizar agora"}</button>
            <button onClick={() => setPreenchendo(true)} className={BOTAO_SECUNDARIO}>Preencher o mês</button>
          </>
        )} />
      <Abas abas={[{ id: "kpis", rotulo: "KPIs" }, { id: "metas", rotulo: "Metas" }]} ativa={aba} aoMudar={v => mudar("aba", v, "kpis")} />
      {aviso && <p role="status" className={`text-sm rounded-lg px-3 py-2 ${aviso.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>{aviso.texto}</p>}

      {aba === "metas" ? (
        <section className="rounded-2xl border border-dashed border-slate-300 bg-cartao px-6 py-14 text-center">
          <h2 className="font-medium text-gray-900">Metas em definição</h2>
          <p className="mx-auto mt-2 max-w-md text-sm text-gray-500">Quando as metas da área estiverem fechadas, esta aba vai mostrar o alvo de cada indicador e quanto falta para chegar lá.</p>
        </section>
      ) : erro ? <p className="text-sm text-red-600">Não foi possível carregar os KPIs agora.</p>
        : !valores ? <div className="h-60 animate-pulse rounded-2xl bg-cartao" />
        : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Segmentos rotulo="Serviço" valor={servico} opcoes={SERVICOS.map(s => ({ valor: s, texto: s }))} aoMudar={v => mudar("servico", v, "Mobilidade")} />
              <select aria-label="Mês" value={mes} onChange={e => mudar("mes", e.target.value, padrao)} className="rounded-xl border border-slate-200 bg-cartao px-3 py-2.5 text-sm text-gray-900">
                {opcoes.map(m => <option key={m} value={m}>{nomeMes(m)}{m === mesAtual ? " (até agora)" : ""}</option>)}
              </select>
              {parcial && <p className="text-xs text-gray-500">O mês ainda não fechou, por isso não há comparação.</p>}
            </div>

            {preenchendo ? (
              <PreencherMes key={`${mes}|${servico}`} mes={mes} servico={servico} nomeDoMes={nomeMes(mes).toLowerCase()} valorDe={id => ler(servico, id, mes)} aoFechar={() => setPreenchendo(false)}
                aoSalvar={async () => { setValores(await carregar()); setPreenchendo(false); setAviso({ ok: true, texto: `${nomeMes(mes)} salvo.` }); }} />
            ) : (
              <>
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                  {DESTAQUES.map(id => {
                    const i = INDICADORES.get(id)!;
                    return <Kpi key={id} rotulo={i.nome} valor={fmtKpi(ler(servico, id, mes)?.valor, i.formato)}><Variacao v={comparar(i)} /></Kpi>;
                  })}
                </div>

                {GRUPOS.filter(g => !g.soAdmin || ehAdmin).map(g => {
                  // Indicador que nunca teve valor neste serviço não aparece (ex.: Reclame Aqui em Entregas)
                  const itens = g.indicadores.filter(i => meses.some(m => ler(servico, i.id, m)));
                  if (!itens.length) return null;
                  return (
                    <Fragment key={g.nome}>
                      <Quadro titulo={g.nome} nota={g.soAdmin ? "Só admin vê estes valores." : undefined}>
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead><tr className="border-b border-slate-200 text-left text-xs text-gray-500">
                              <th className="py-2 pr-4 font-medium">Indicador</th>
                              <th className="py-2 pr-4 text-right font-medium">{nomeCurto(mes)}</th>
                              <th className="py-2 pr-4 text-right font-medium">{nomeCurto(mesAnterior(mes))}</th>
                              <th className="hidden py-2 pr-4 text-right font-medium sm:table-cell">Variação</th>
                              <th className="hidden py-2 font-medium md:table-cell">Últimos 12 meses</th>
                            </tr></thead>
                            <tbody>
                              {itens.map(i => {
                                const atual = ler(servico, i.id, mes), estaAberto = aberto === i.id;
                                return (
                                  <Fragment key={i.id}>
                                    <tr className="border-b border-slate-100 text-gray-600">
                                      <td className="py-2.5 pr-4">
                                        <button type="button" aria-expanded={estaAberto} onClick={() => setAberto(estaAberto ? null : i.id)} className="flex items-center gap-1.5 text-left text-gray-900 hover:text-blue-600">
                                          <span aria-hidden="true" className={`text-[10px] text-gray-400 transition-transform ${estaAberto ? "rotate-90" : ""}`}>▶</span>{i.nome}
                                        </button>
                                      </td>
                                      <td className="whitespace-nowrap py-2.5 pr-4 text-right font-medium tabular-nums text-gray-900">{fmtKpi(atual?.valor, i.formato)}</td>
                                      <td className="whitespace-nowrap py-2.5 pr-4 text-right tabular-nums">{fmtKpi(ler(servico, i.id, mesAnterior(mes))?.valor, i.formato)}</td>
                                      <td className="hidden whitespace-nowrap py-2.5 pr-4 text-right sm:table-cell"><Variacao v={comparar(i)} /></td>
                                      <td className="hidden py-2.5 md:table-cell"><MiniLinha valores={ultimos.map(m => ler(servico, i.id, m)?.valor ?? null)} /></td>
                                    </tr>
                                    {estaAberto && (
                                      <tr className="border-b border-slate-100"><td colSpan={5} className="py-4">
                                        <Evolucao i={i} pontos={meses.map(m => ({ mes: m, valor: ler(servico, i.id, m)?.valor ?? null }))} />
                                        <p className="mt-2 text-xs text-gray-500">{[i.ajuda, atual && `${nomeMes(mes)}: ${ORIGEM[atual.origem].toLowerCase()}.`].filter(Boolean).join(" ")}</p>
                                      </td></tr>
                                    )}
                                  </Fragment>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </Quadro>
                      {g.nome === "Qualidade" && <DetratoresPorCsm mes={mes} servico={servico} nomeDoMes={nomeMes(mes)} />}
                    </Fragment>
                  );
                })}
              </>
            )}
          </>
        )}
    </Pagina>
  );
}

function Variacao({ v }: { v: ReturnType<typeof variacao> }) {
  if (!v) return <span className="text-gray-400">—</span>;
  return <span className={v.bom == null ? "text-gray-500" : v.bom ? "text-green-700" : "text-red-600"} title="Em relação ao mês anterior">{v.texto}</span>;
}

/** Do primeiro ao último mês com valor. */
function Evolucao({ i, pontos }: { i: Indicador; pontos: { mes: string; valor: number | null }[] }) {
  const primeiro = pontos.findIndex(p => p.valor != null), ultimo = pontos.findLastIndex(p => p.valor != null);
  return <GraficoKpi nome={i.nome} formato={i.formato} pontos={pontos.slice(primeiro, ultimo + 1)} />;
}
