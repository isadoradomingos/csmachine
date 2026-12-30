"use client";

// NPS das centrais, pelas pesquisas da Amplifique.me (db/pesquisas.sql). Os filtros ficam no endereço da página.

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase, usuarioAtual } from "@/lib/supabase";
import { carregarClientes, type ClienteBase } from "@/lib/base";
import { fetchAdmin } from "@/lib/fetchAdmin";
import { formatarDataHora } from "@/lib/bugs";
import { NPS, carregarNps, fmtDia, grupoNps, npsPorMes, resumirNps, type GrupoNps, type Resposta, type ResumoNps, type Servico } from "@/lib/pesquisas";
import Pagina, { BOTAO_SECUNDARIO, Segmentos, TituloPagina } from "@/components/Pagina";
import GraficoNps from "@/components/GraficoNps";
import { Comentario, Nota } from "@/components/Resposta";
import { Kpi, Quadro, Vazio } from "@/components/migrados/pecas";

const PERIODOS = [{ valor: "30", texto: "30 dias" }, { valor: "90", texto: "90 dias" }, { valor: "365", texto: "12 meses" }];
const GRUPOS: { grupo: GrupoNps; plural: string; notas: string; barra: string }[] = [
  { grupo: "Detrator", plural: "Detratores", notas: "0 a 6", barra: "bg-red-600" },
  { grupo: "Neutro", plural: "Neutros", notas: "7 e 8", barra: "bg-amber-600" },
  { grupo: "Promotor", plural: "Promotores", notas: "9 e 10", barra: "bg-green-600" },
];
const POR_VEZ = 10;

export default function PaginaNps() {
  return <Suspense fallback={<Pagina><div className="h-60 animate-pulse rounded-2xl bg-cartao" /></Pagina>}><Nps /></Suspense>;
}

function Nps() {
  const router = useRouter();
  const params = useSearchParams();
  const [dados, setDados] = useState<{ respostas: Resposta[]; clientes: Map<string, ClienteBase>; csms: Map<string, string>; userId: string; agora: number } | null>(null);
  const [erro, setErro] = useState("");
  const [ehAdmin, setEhAdmin] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);
  const [limite, setLimite] = useState(POR_VEZ);

  useEffect(() => {
    (async () => {
      const user = await usuarioAtual();
      if (!user) { router.push("/login"); return; }
      supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").then(({ data }) => setEhAdmin(Boolean(data?.length)));
      try {
        const [respostas, clientes, { data: perfis }] = await Promise.all([carregarNps(), carregarClientes(), supabase.from("profiles").select("id, full_name")]);
        setDados({
          respostas, userId: user.id, agora: Date.now(),
          clientes: new Map(clientes.filter(c => c.bandeira).map(c => [c.bandeira!.trim(), c])),
          csms: new Map((perfis ?? []).map((p: { id: string; full_name: string }) => [p.id, p.full_name])),
        });
      } catch {
        setErro("Não foi possível carregar o NPS agora.");
      }
    })();
  }, [router]);

  async function atualizarAgora() {
    setAtualizando(true); setAviso(null);
    try {
      const res = await fetchAdmin("/api/sync-pesquisas", {});
      const r = await res.json().catch(() => ({}));
      if (!res.ok || !r.ok) { setAviso({ ok: false, texto: r.error ?? "Não foi possível atualizar agora." }); return; }
      const respostas = await carregarNps();
      setDados(d => d && { ...d, respostas, agora: Date.now() });
      setAviso({ ok: true, texto: `Atualizado: ${r.gravadas.toLocaleString("pt-BR")} respostas de todas as pesquisas.${r.semNome ? ` ${r.semNome} são de uma pesquisa nova, ainda sem nome no CRM.` : ""}` });
    } catch {
      setAviso({ ok: false, texto: "Não foi possível atualizar agora." });
    } finally {
      setAtualizando(false);
    }
  }

  const ler = <T extends string>(chave: string, opcoes: T[]): T => opcoes.find(o => o === params.get(chave)) ?? opcoes[0];
  const periodo = ler("periodo", ["90", "30", "365"]);
  const carteira = ler("carteira", ["todas", "minha"]);
  const servico = ler("servico", ["todos", "Mobilidade", "Entregas"]);
  const grupo = ler("grupo", ["Detrator", "Neutro", "Promotor"]);
  function mudar(chave: string, valor: string, padrao: string) {
    const p = new URLSearchParams(params);
    if (valor === padrao) p.delete(chave); else p.set(chave, valor);
    setLimite(POR_VEZ);
    window.history.replaceState(null, "", p.size ? `/nps?${p}` : "/nps");
  }

  const daCarteira = useMemo(() => {
    if (!dados || carteira === "todas") return dados?.respostas ?? [];
    const minha = (cod: string | null) => !!cod && dados.clientes.get(cod)?.csm_id === dados.userId;
    // Filial sem CSM entra com quem cuida da principal da rede
    return dados.respostas.filter(r => minha(r.codigo) || (!dados.clientes.get(r.codigo ?? "")?.csm_id && minha(r.codigo_matriz)));
  }, [dados, carteira]);
  const meses = useMemo(() => npsPorMes(daCarteira), [daCarteira]);

  const desde = dados ? dados.agora - Number(periodo) * 86_400_000 : 0;
  const noPeriodo = daCarteira.filter(r => Date.parse(r.respondida_em) >= desde);
  const porServico = (s: Servico) => resumirNps(noPeriodo.filter(r => r.pesquisa === NPS[s]));
  const escolhidas = noPeriodo.filter(r => servico === "todos" || r.pesquisa === NPS[servico]);
  const resumo = resumirNps(escolhidas);
  const lista = escolhidas.filter(r => grupoNps(r.nota!) === grupo);
  const atualizado = dados?.respostas.reduce((m, r) => (r.sincronizado_em > m ? r.sincronizado_em : m), "") ?? "";
  const plural = GRUPOS.find(g => g.grupo === grupo)!.plural;

  return (
    <Pagina>
      <TituloPagina titulo="NPS"
        descricao={<>O quanto as centrais estão satisfeitas com a Machine. O NPS vai de -100 a 100.{atualizado && <> Dados de {formatarDataHora(atualizado)}.</>}</>}
        acoes={ehAdmin && <button onClick={atualizarAgora} disabled={atualizando} className={BOTAO_SECUNDARIO}>{atualizando ? "Atualizando..." : "Atualizar agora"}</button>} />
      {aviso && <p role="status" className={`text-sm rounded-lg px-3 py-2 ${aviso.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>{aviso.texto}</p>}

      {erro ? <p className="text-sm text-red-600">{erro}</p>
        : !dados ? <div className="h-60 animate-pulse rounded-2xl bg-cartao" />
        : dados.respostas.length === 0 ? <p className="rounded-2xl border border-slate-200/80 bg-cartao p-8 text-center text-sm text-gray-500">Ainda não há respostas de NPS no CRM.</p>
        : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Segmentos rotulo="Período" valor={periodo} opcoes={PERIODOS as { valor: typeof periodo; texto: string }[]} aoMudar={v => mudar("periodo", v, "90")} />
              <Segmentos rotulo="Centrais" valor={carteira} aoMudar={v => mudar("carteira", v, "todas")}
                opcoes={[{ valor: "todas", texto: "Todas as centrais" }, { valor: "minha", texto: "Minha carteira" }]} />
              <Segmentos rotulo="Serviço" valor={servico} aoMudar={v => mudar("servico", v, "todos")}
                opcoes={[{ valor: "todos", texto: "Todos" }, { valor: "Mobilidade", texto: "Mobilidade" }, { valor: "Entregas", texto: "Entregas" }]} />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <CartaoNps rotulo="NPS geral" r={resumirNps(noPeriodo)} />
              <CartaoNps rotulo="NPS Mobilidade" r={porServico("Mobilidade")} />
              <CartaoNps rotulo="NPS Entregas" r={porServico("Entregas")} />
            </div>

            <Quadro titulo="Evolução por mês" nota="Últimos 12 meses, sem o filtro de período. Mês com poucas respostas varia muito.">
              {meses.length ? <GraficoNps meses={meses} /> : <Vazio>Nenhuma resposta nesta carteira.</Vazio>}
            </Quadro>

            <Quadro titulo="Respostas" nota={`${resumo.n} no período${servico === "todos" ? "" : `, só de ${servico}`}. Clique em um grupo para ver quem respondeu.`}>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {GRUPOS.map(g => {
                  const pct = resumo.n ? (resumo[g.grupo] / resumo.n) * 100 : 0;
                  return (
                    <button key={g.grupo} type="button" aria-pressed={grupo === g.grupo} onClick={() => mudar("grupo", g.grupo, "Detrator")}
                      className={`rounded-xl border p-4 text-left transition-colors ${grupo === g.grupo ? "border-marca bg-blue-50" : "border-slate-200 hover:bg-slate-50"}`}>
                      <p className="text-xs text-gray-500">{g.plural} · notas {g.notas}</p>
                      <p className="mt-1 text-xl font-semibold text-gray-900">{resumo[g.grupo]} <span className="text-sm font-normal text-gray-500">({Math.round(pct)}%)</span></p>
                      <span className="mt-2 block h-1.5 overflow-hidden rounded-full bg-slate-200"><span className={`block h-full rounded-full ${g.barra}`} style={{ width: `${pct}%` }} /></span>
                    </button>
                  );
                })}
              </div>
              {lista.length === 0 ? <Vazio>Nenhuma resposta de {plural.toLowerCase()} com esses filtros.</Vazio> : (
                <ul className="mt-4 divide-y divide-slate-200/70">
                  {lista.slice(0, limite).map(r => {
                    const c = dados.clientes.get(r.codigo ?? "");
                    const csm = c?.csm_id ?? dados.clientes.get(r.codigo_matriz ?? "")?.csm_id;
                    return (
                      <li key={r.id} className="py-4">
                        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                          {c ? <Link href={`/clients/${c.id}?aba=pesquisas`} className="text-sm font-medium text-gray-900 hover:text-blue-600">{c.marca}</Link>
                            : <span className="text-sm font-medium text-gray-900">Central fora do CRM</span>}
                          {r.codigo && <span className="text-xs text-gray-400">{r.codigo}</span>}
                          <Nota r={r} />
                          <span className="ml-auto text-xs text-gray-400">{fmtDia(r.respondida_em)}</span>
                        </div>
                        <Comentario r={r} />
                        <p className="mt-1 text-xs text-gray-500">{r.pesquisa.replace("NPS - ", "")} · CSM: {(csm && dados.csms.get(csm)) || "sem CSM"}</p>
                      </li>
                    );
                  })}
                </ul>
              )}
              {lista.length > limite && <button onClick={() => setLimite(l => l + POR_VEZ)} className="text-sm font-medium text-blue-600 hover:text-blue-700">Ver mais ({lista.length - limite})</button>}
            </Quadro>
          </>
        )}
    </Pagina>
  );
}

function CartaoNps({ rotulo, r }: { rotulo: string; r: ResumoNps }) {
  return <Kpi rotulo={rotulo} valor={r.nps ?? "—"}>{r.n === 1 ? "1 resposta" : `${r.n.toLocaleString("pt-BR")} respostas`} no período</Kpi>;
}
