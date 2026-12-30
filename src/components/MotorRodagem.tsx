"use client";

// Motor de rodagem do Health Score: calcula o mês, mostra o que muda e só então publica.

import { useEffect, useMemo, useState } from "react";
import * as XLSX from "xlsx";
import { BOTAO, BOTAO_SECUNDARIO, Segmentos } from "@/components/Pagina";
import { fetchAdmin } from "@/lib/fetchAdmin";
import { limparBase } from "@/lib/base";
import type { Bandas, Mudanca, ResumoRodada } from "@/lib/hs/rodadaRegras";

type Rodada = { id: number; referencia: string; origem: "motor" | "planilha"; regras: string | null; centrais: number; redes: number; nota_media: number | null; calculada_em: string; publicada_em: string | null };
type Estado = { referencia: string; rascunho: (Rodada & { resumo: ResumoRodada | null }) | null; publicadas: Rodada[]; noArDesde: string | null; automatica: { rodou_em: string; publicou: boolean; mensagem: string | null } | null; pausada: boolean; daPlanilha: boolean };
type Acao = "ver" | "calcular" | "publicar";

const CARTAO = "bg-cartao rounded-2xl border border-slate-200/80 shadow-sm p-6";
const CORES: Record<string, string> = { Verde: "#16a34a", Amarelo: "#f59e0b", Vermelho: "#dc2626" };
const ORDEM: Record<string, number> = { Vermelho: 0, Amarelo: 1, Verde: 2 };
const MAX_LINHAS = 200;
const n = (v: number | null) => (v == null ? "—" : v.toLocaleString("pt-BR"));
const mesDe = (ref: string, month: "long" | "short" = "long") => new Date(`${ref.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString("pt-BR", { month, year: "numeric", timeZone: "UTC" }).replace(".", "");
const quando = (iso: string) => new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

const mostrarNaTela = (el: HTMLElement | null) => el?.scrollIntoView({ block: "nearest" });

export default function MotorRodagem({ aoPublicar }: { aoPublicar?: () => void }) {
  const [estado, setEstado] = useState<Estado | null>(null);
  const [ocupado, setOcupado] = useState<Acao | null>("ver");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [confirmar, setConfirmar] = useState<Rodada | null>(null);

  async function chamar(acao: Acao, id?: number) {
    const res = await fetchAdmin("/api/health-score/rodada", { acao, id });
    const r = await res.json().catch(() => ({}));
    if (!res.ok || !r.ok) throw new Error(r.error ?? "Não foi possível concluir.");
    return r as Estado;
  }

  useEffect(() => {
    let vivo = true;
    chamar("ver").then(r => { if (vivo) setEstado(r); }, err => { if (vivo) setMsg({ ok: false, texto: err.message }); }).finally(() => { if (vivo) setOcupado(null); });
    return () => { vivo = false; };
  }, []);

  async function executar(acao: "calcular" | "publicar", rodada?: Rodada) {
    setOcupado(acao); setMsg(null); setConfirmar(null);
    try {
      setEstado(await chamar(acao, rodada?.id));
      if (acao === "publicar" && rodada) {
        limparBase(); aoPublicar?.();
        setMsg({ ok: true, texto: `Notas de ${mesDe(rodada.referencia)} publicadas. Todo mundo já vê as notas novas ao abrir ou atualizar a página.` });
      }
    } catch (err) {
      setMsg({ ok: false, texto: err instanceof TypeError ? "A conexão caiu antes da resposta. Atualize a página para ver como ficou." : (err as Error).message });
    } finally {
      setOcupado(null);
    }
  }

  if (!estado) return ocupado ? <div className="h-40 animate-pulse rounded-2xl bg-slate-200" /> : <Mensagem msg={msg} />;

  const { rascunho, publicadas, automatica, pausada, daPlanilha } = estado, resumo = rascunho?.resumo ?? null;
  const noAr = publicadas.find(p => p.publicada_em === estado.noArDesde) ?? null;
  const mes = mesDe(rascunho?.referencia ?? estado.referencia), vencido = Boolean(rascunho && rascunho.referencia !== estado.referencia);
  const pendentes = resumo?.avisos.reduce((s, a) => s + a.itens.length, 0) ?? 0, graves = resumo?.avisos.filter(a => a.grave) ?? [];
  const publicadoNoMes = noAr?.origem === "motor" && noAr.referencia === estado.referencia;

  return (
    <div className="space-y-6">
      <ol className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <Passo numero={1} titulo="Base" feito={!!resumo} texto={resumo ? `${n(resumo.base.centrais)} centrais, ${n(resumo.base.tickets)} tickets e ${n(resumo.base.respostas)} respostas de NPS` : "Lakehouse, Zendesk e Amplifique.me"} />
        <Passo numero={2} titulo="Padronização" feito={!!resumo} texto={resumo ? `Regras: ${rascunho?.regras}` : "Aplica as regras do playbook"} />
        <Passo numero={3} titulo="Conferência" atual={!!resumo} texto={resumo ? `${n(resumo.mudancas.length)} mudanças de banda e ${n(pendentes)} avisos` : "Mostra o que muda antes de publicar"} />
        <Passo numero={4} titulo="Publicação" feito={!resumo && publicadoNoMes} texto={!resumo && publicadoNoMes && noAr?.publicada_em ? `Publicado em ${quando(noAr.publicada_em)}` : "Libera as notas para todos"} />
      </ol>

      <Mensagem msg={msg} />

      <section className={CARTAO}>
        <div>
          <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold text-gray-900">Rodagem automática</h2><span className={`text-xs font-medium rounded-full px-2 py-0.5 whitespace-nowrap ${daPlanilha ? "bg-blue-100 text-blue-700" : pausada ? "bg-amber-100 text-amber-700" : automatica && !automatica.publicou ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}>{daPlanilha ? "Começa no mês que vem" : pausada ? "Pausada" : automatica && !automatica.publicou ? "Precisa de atenção" : "Ligada"}</span></div>
          <p className="text-sm text-gray-500 mt-0.5">Todo dia às 7h, o motor calcula e publica as notas sozinho, com as mesmas regras da planilha. Se os dados vierem incompletos ou muitas redes mudarem de uma vez, ele espera a sua conferência.</p>
          {daPlanilha && <p className="text-sm text-gray-700 mt-2">As notas de {mesDe(estado.referencia)} são as da planilha e continuam valendo até o fim do mês.</p>}
          {!daPlanilha && automatica && <p className="text-sm text-gray-700 mt-2">Última: {quando(automatica.rodou_em)}, {automatica.publicou ? "publicada" : "não publicada"}.{automatica.mensagem && ` ${automatica.mensagem}`}</p>}
        </div>
      </section>
      {pausada && !daPlanilha && <p className="text-sm rounded-lg px-3 py-2 bg-amber-50 text-amber-800">Alguém voltou a uma rodada anterior, então a rodagem automática está pausada. Para retomar, rode o motor e publique.</p>}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
        <section className={`${CARTAO} lg:col-span-2 space-y-5`}>
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="font-semibold text-gray-900">{resumo ? `Conferência de ${mes}` : `Health Score de ${mes}`}</h2>
              <p className="text-sm text-gray-500 mt-0.5">
                {resumo && rascunho ? `Calculada em ${quando(rascunho.calculada_em)}, com os dados de ${mesDe(resumo.base.meses[0], "short")} a ${mesDe(resumo.base.meses[2], "short")}.` : "Rodar leva cerca de 20 segundos. Nenhuma nota muda até você publicar."}
              </p>
            </div>
            <button onClick={() => executar("calcular")} disabled={!!ocupado} className={resumo ? BOTAO_SECUNDARIO : BOTAO}>
              {ocupado === "calcular" ? "Rodando..." : resumo ? "Rodar de novo" : "Rodar agora"}
            </button>
          </div>

          {resumo && rascunho && (
            <>
              {vencido && <p className="text-sm rounded-lg px-3 py-2 bg-amber-50 text-amber-800">Esta conferência é de {mes}. Rode de novo para ter as notas de {mesDe(estado.referencia)}.</p>}
              {graves.map(a => <p key={a.id} className="text-sm rounded-lg px-3 py-2 bg-red-50 text-red-700">{a.rotulo}: {a.itens.map(i => i.detalhe).join("; ")}.</p>)}
              <CompararBandas antes={resumo.bandasAntes} depois={resumo.bandasDepois} />
              <div className="divide-y divide-slate-200/70 border-y border-slate-200/70">
                {resumo.avisos.filter(a => !a.grave).map(a => (
                  <details key={a.id} className="group py-3">
                    <summary className="cursor-pointer flex justify-between gap-4 text-sm text-gray-700"><span><span aria-hidden className="inline-block text-gray-400 mr-2 transition-transform group-open:rotate-90">›</span>{a.rotulo}</span><strong className="text-gray-900">{n(a.itens.length)}</strong></summary>
                    <ul className="mt-2 max-h-60 overflow-auto text-sm space-y-1.5 pl-4">
                      {a.itens.slice(0, MAX_LINHAS).map((i, k) => <li key={`${i.codigo}-${k}`} className="flex flex-wrap justify-between gap-x-4"><span className="text-gray-900">{i.nome} {i.codigo && <span className="text-gray-500">({i.codigo})</span>}</span><span className="text-gray-500">{i.detalhe}</span></li>)}
                    </ul>
                    {a.itens.length > MAX_LINHAS && <p className="text-xs text-gray-500 mt-2 pl-4">Mostrando {MAX_LINHAS} de {n(a.itens.length)}. A lista completa vem na planilha.</p>}
                  </details>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => baixar(resumo, rascunho.referencia)} className={BOTAO_SECUNDARIO}>Baixar conferência</button>
                <button onClick={() => { setMsg(null); setConfirmar(rascunho); }} disabled={!!ocupado} className={BOTAO}>{ocupado === "publicar" ? "Publicando..." : "Publicar rodada"}</button>
              </div>
            </>
          )}
          {confirmar && (
            <div ref={mostrarNaTela} role="alertdialog" aria-label="Confirmar publicação" className="rounded-xl border border-slate-300 p-4 space-y-3">
              <p className="text-sm text-gray-900 font-medium">Publicar as notas de {mesDe(confirmar.referencia)}{confirmar.origem === "planilha" ? ", da planilha" : ""}?</p>
              <p className="text-sm text-gray-500">As notas de {n(confirmar.redes)} redes passam a valer para todo mundo no CRM e entram no histórico do mês. As de agora ficam guardadas em Rodadas publicadas, e dá para voltar a elas.</p>
              <div className="flex flex-wrap gap-2">
                <button onClick={() => executar("publicar", confirmar)} className={BOTAO}>Publicar agora</button>
                <button onClick={() => setConfirmar(null)} className={BOTAO_SECUNDARIO}>Cancelar</button>
              </div>
            </div>
          )}
        </section>

        <section className={CARTAO}>
          <h2 className="font-semibold text-gray-900 mb-3">Rodadas publicadas</h2>
          {!publicadas.length && <p className="text-sm text-gray-500">Nenhuma ainda. As notas de agora{estado.noArDesde ? `, importadas em ${quando(estado.noArDesde)},` : ""} vieram da planilha e ficam guardadas aqui na primeira publicação.</p>}
          <ul className="divide-y divide-slate-200/70">
            {publicadas.map(p => (
              <li key={p.id} className="py-3 text-sm flex items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-gray-900 first-letter:uppercase">{mesDe(p.referencia, "short")}</p>
                  <p className="text-gray-500">{n(p.redes)} redes · nota média {n(p.nota_media)}</p>
                  <p className="text-xs text-gray-500">{p.origem === "planilha" ? `Planilha importada em ${quando(p.calculada_em)}` : `Publicada em ${quando(p.publicada_em ?? p.calculada_em)}`}</p>
                </div>
                {p === noAr ? <span className="text-xs font-medium rounded-full px-2 py-0.5 bg-green-50 text-green-700 whitespace-nowrap">No ar</span>
                  : <button onClick={() => { setMsg(null); setConfirmar(p); }} disabled={!!ocupado} className="text-xs text-blue-600 hover:underline whitespace-nowrap disabled:opacity-60">Voltar a esta</button>}
              </li>
            ))}
          </ul>
        </section>
      </div>

      {resumo && <TabelaMudancas mudancas={resumo.mudancas} comparadas={resumo.comparadas} />}
    </div>
  );
}

function Mensagem({ msg }: { msg: { ok: boolean; texto: string } | null }) {
  return msg && <p role="status" className={`text-sm rounded-lg px-3 py-2 ${msg.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>{msg.texto}</p>;
}

function Passo({ numero, titulo, texto, feito, atual }: { numero: number; titulo: string; texto: string; feito?: boolean; atual?: boolean }) {
  return (
    <li aria-current={atual ? "step" : undefined} className={`bg-cartao rounded-xl border p-4 ${feito ? "border-green-600" : atual ? "border-blue-600" : "border-slate-200"}`}>
      <p className="text-sm font-medium text-gray-900">{numero}. {titulo}{feito && <span className="text-green-700"> ✓</span>}</p>
      <p className="text-sm text-gray-500 mt-0.5">{texto}</p>
    </li>
  );
}

function Banda({ banda }: { banda: string }) {
  return <span className="inline-flex items-center gap-1.5 whitespace-nowrap"><span aria-hidden className="h-2 w-2 rounded-full" style={{ background: CORES[banda] ?? "#94a3b8" }} />{banda}</span>;
}

function CompararBandas({ antes, depois }: { antes: Bandas; depois: Bandas }) {
  return (
    <div className="grid grid-cols-3 gap-3">
      {(["Verde", "Amarelo", "Vermelho"] as const).map(b => {
        const dif = depois[b] - antes[b];
        return (
          <div key={b} className="rounded-xl border border-slate-200/80 p-3 sm:p-4">
            <p className="text-sm text-gray-500"><Banda banda={b} /></p>
            <p className="text-2xl font-semibold text-gray-900">{n(depois[b])}</p>
            <p className="text-xs text-gray-500">hoje {n(antes[b])}{dif ? ` (${dif > 0 ? "+" : "−"}${n(Math.abs(dif))})` : ""}</p>
          </div>
        );
      })}
    </div>
  );
}

function TabelaMudancas({ mudancas, comparadas }: { mudancas: Mudanca[]; comparadas: number }) {
  const [filtro, setFiltro] = useState<"todas" | "pioraram" | "melhoraram">("todas");
  const [busca, setBusca] = useState("");
  const piorou = (m: Mudanca) => ORDEM[m.banda] < (ORDEM[m.bandaAntes] ?? 1);
  const termo = busca.trim().toLowerCase();
  const linhas = useMemo(() => mudancas.filter(m => (filtro === "todas" || piorou(m) === (filtro === "pioraram")) && (!termo || m.nome.toLowerCase().includes(termo) || m.codigo.includes(termo))), [mudancas, filtro, termo]);
  const pioraram = mudancas.filter(piorou).length;
  return (
    <section className={`${CARTAO} space-y-4`}>
      <div>
        <h2 className="font-semibold text-gray-900">Redes que mudam de banda</h2>
        <p className="text-sm text-gray-500 mt-0.5">{n(mudancas.length)} de {n(comparadas)} redes comparadas com a nota de hoje, das maiores quedas para as maiores altas.</p>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Segmentos rotulo="Mudança" valor={filtro} aoMudar={setFiltro} opcoes={[{ valor: "todas", texto: `Todas (${n(mudancas.length)})` }, { valor: "pioraram", texto: `Pioraram (${n(pioraram)})` }, { valor: "melhoraram", texto: `Melhoraram (${n(mudancas.length - pioraram)})` }]} />
        <input value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nome ou código" aria-label="Buscar por nome ou código" className="w-full sm:w-72 rounded-lg border border-gray-300 bg-cartao px-3 py-2 text-sm text-gray-900" />
      </div>
      <div className="max-h-[32rem] overflow-auto border border-slate-200/70 rounded-lg">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 sticky top-0 text-left text-gray-500"><tr>{["Rede", "Hoje", "Nova", "O que mudou"].map(t => <th key={t} scope="col" className="px-3 py-2 font-medium">{t}</th>)}</tr></thead>
          <tbody>
            {linhas.slice(0, MAX_LINHAS).map(m => (
              <tr key={`${m.codigo}-${m.operacao}`} className="border-t border-slate-200/70 align-top">
                <td className="px-3 py-2 text-gray-900">{m.nome} <span className="text-gray-500">({m.codigo})</span></td>
                <td className="px-3 py-2 text-gray-700"><Banda banda={m.bandaAntes} /> <span className="text-gray-500">{n(m.scoreAntes)}</span></td>
                <td className="px-3 py-2 text-gray-900"><Banda banda={m.banda} /> <span className="text-gray-500">{n(m.score)}</span></td>
                <td className="px-3 py-2 text-gray-500 min-w-56">{m.motivos.join(" · ")}</td>
              </tr>
            ))}
            {!linhas.length && <tr><td colSpan={4} className="px-3 py-6 text-center text-gray-500">Nenhuma rede aqui.</td></tr>}
          </tbody>
        </table>
      </div>
      {linhas.length > MAX_LINHAS && <p className="text-xs text-gray-500">Mostrando {MAX_LINHAS} de {n(linhas.length)}. A lista completa vem na planilha.</p>}
    </section>
  );
}

function baixar(resumo: ResumoRodada, referencia: string) {
  const wb = XLSX.utils.book_new();
  const aba = (nome: string, cabecalho: string[], linhas: (string | number | null)[][]) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([cabecalho, ...linhas]), nome);
  aba("Mudanças de banda", ["Código", "Rede", "Operação", "Banda hoje", "Nota hoje", "Banda nova", "Nota nova", "O que mudou"], resumo.mudancas.map(m => [m.codigo, m.nome, m.operacao === "Corridas" ? "Mobilidade" : m.operacao, m.bandaAntes, m.scoreAntes, m.banda, m.score, m.motivos.join(" · ")]));
  aba("Avisos", ["Aviso", "Código", "Nome", "Detalhe"], resumo.avisos.flatMap(a => a.itens.map(i => [a.rotulo, i.codigo, i.nome, i.detalhe])));
  XLSX.writeFile(wb, `conferencia-health-score-${referencia.slice(0, 7)}.xlsx`);
}
