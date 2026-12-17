"use client";

// Painel de bugs: centrais com bugs em aberto no Monday (só leitura).
// Os dados vêm das tabelas monday_*, preenchidas 2x por dia pela rota /api/sync-bugs.

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import MenuLateral from "@/components/MenuLateral";
import { fetchAdmin } from "@/lib/fetchAdmin";
import LogoInicio from "@/components/LogoInicio";
import { Tabela } from "@/components/BugsCentral";
import {
  carregarBugsAbertos, ultimaSincronizacao, limparResumoBugs, formatarDataHora, corImpacto, ehGrave, ordemImpacto,
  type Bug, type VinculoBug,
} from "@/lib/bugs";

type ClienteResumo = { id: string; marca: string; bandeira: string | null; cluster: string | null; plano: string | null; csm_id: string | null };

type Linha = {
  cliente: ClienteResumo;
  bugs: Bug[];
  foraPrazo: number;
  graves: number;
  filiais: string[];
};

const CLUSTERS = ["A", "B", "C", "D"];

export default function PainelBugs() {
  const router = useRouter();
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [userId, setUserId] = useState<string | null>(null);
  const [clientes, setClientes] = useState<ClienteResumo[]>([]);
  const [bugs, setBugs] = useState<Bug[]>([]);
  const [vinculos, setVinculos] = useState<VinculoBug[]>([]);
  const [sync, setSync] = useState<string | null>(null);
  const [escopo, setEscopo] = useState<"carteira" | "todas">("todas");
  const [cluster, setCluster] = useState("");
  const [verTodas, setVerTodas] = useState(false);
  // Card do topo aberto: mostra a lista do que está sendo contado nele
  const [detalhe, setDetalhe] = useState<Detalhe | null>(null);
  const [ehAdmin, setEhAdmin] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [avisoSync, setAvisoSync] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      setUserId(user.id);
      const { data: papeis } = await supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin");
      setEhAdmin(Boolean(papeis?.length));
      try {
        const lista: ClienteResumo[] = [];
        for (let de = 0; ; de += 1000) {
          const { data, error } = await supabase.from("clients")
            .select("id, marca, bandeira, cluster, plano, csm_id").order("marca").range(de, de + 999);
          if (error) throw error;
          lista.push(...((data ?? []) as ClienteResumo[]));
          if (!data || data.length < 1000) break;
        }
        const [dados, ultima] = await Promise.all([carregarBugsAbertos(), ultimaSincronizacao()]);
        setClientes(lista); setBugs(dados.bugs); setVinculos(dados.vinculos); setSync(ultima);
        // quem tem carteira abre direto nela
        if (lista.some(c => c.csm_id === user.id)) setEscopo("carteira");
      } catch {
        setErro("Não foi possível carregar os bugs agora.");
      } finally {
        setCarregando(false);
      }
    })();
  }, [router]);

  // Botão "Sincronizar agora" (só admin): busca no Monday na hora e recarrega os dados.
  async function sincronizarAgora() {
    setSincronizando(true); setAvisoSync(null);
    try {
      const res = await fetchAdmin("/api/sync-bugs", {});
      const r = await res.json().catch(() => ({}));
      if (!res.ok || !r.ok) {
        setAvisoSync({ ok: false, texto: r.error ?? "Não foi possível sincronizar agora." });
        return;
      }
      limparResumoBugs();
      const [dados, ultima] = await Promise.all([carregarBugsAbertos(), ultimaSincronizacao()]);
      setBugs(dados.bugs); setVinculos(dados.vinculos); setSync(ultima);
      setAvisoSync({ ok: true, texto: `Sincronizado: ${r.bugsLidos} bugs e ${r.ticketsLidos} tickets lidos do Monday.` });
    } catch {
      setAvisoSync({ ok: false, texto: "Não foi possível sincronizar agora." });
    } finally {
      setSincronizando(false);
    }
  }

  const { linhas, semCadastro, multiCentrais, bugsGerais } = useMemo(() => {
    const porBandeira = new Map(clientes.filter(c => c.bandeira).map(c => [String(c.bandeira).trim(), c]));
    const bugPorId = new Map(bugs.map(b => [b.item_id, b]));
    const agregado = new Map<string, { cliente: ClienteResumo; ids: Set<number>; filiais: Set<string> }>();
    const codigosSemCadastro = new Set<string>();
    const matrizesPorBug = new Map<number, Set<string>>();

    for (const v of vinculos) {
      if (!matrizesPorBug.has(v.bug_item_id)) matrizesPorBug.set(v.bug_item_id, new Set());
      matrizesPorBug.get(v.bug_item_id)!.add(v.bandeira_matriz);
      const cliente = porBandeira.get(v.bandeira_matriz) ?? porBandeira.get(v.bandeira);
      if (!cliente) { codigosSemCadastro.add(v.bandeira_matriz); continue; }
      if (!agregado.has(cliente.id)) agregado.set(cliente.id, { cliente, ids: new Set(), filiais: new Set() });
      const a = agregado.get(cliente.id)!;
      a.ids.add(v.bug_item_id);
      if (v.bandeira !== (cliente.bandeira ?? "").trim()) a.filiais.add(v.bandeira);
    }

    const linhas: Linha[] = [...agregado.values()].map(a => {
      const lista = [...a.ids].map(id => bugPorId.get(id)).filter((b): b is Bug => Boolean(b));
      return {
        cliente: a.cliente, bugs: lista,
        foraPrazo: lista.filter(b => b.fora_do_prazo).length,
        graves: lista.filter(b => ehGrave(b.impacto)).length,
        filiais: [...a.filiais],
      };
    }).sort((x, y) => y.bugs.length - x.bugs.length || y.foraPrazo - x.foraPrazo || y.graves - x.graves);

    const multiCentrais = bugs
      .map(b => ({ bug: b, n: matrizesPorBug.get(b.item_id)?.size ?? 0 }))
      .filter(x => x.n > 1).sort((a, b) => b.n - a.n);
    const bugsGerais = bugs.filter(b => !matrizesPorBug.has(b.item_id));
    return { linhas, semCadastro: codigosSemCadastro.size, multiCentrais, bugsGerais };
  }, [clientes, bugs, vinculos]);

  const filtradas = linhas.filter(l =>
    (escopo === "todas" || l.cliente.csm_id === userId) && (!cluster || l.cliente.cluster === cluster));
  const bugsFiltrados = new Set(filtradas.flatMap(l => l.bugs.map(b => b.item_id)));
  const foraFiltrados = new Set(filtradas.flatMap(l => l.bugs.filter(b => b.fora_do_prazo).map(b => b.item_id)));
  const visiveis = verTodas ? filtradas : filtradas.slice(0, 15);

  // Para o card "Bugs em aberto": cada bug com as centrais filtradas que ele afeta
  const bugsComCentrais = [...bugsFiltrados].map(id => {
    const doBug = filtradas.filter(l => l.bugs.some(b => b.item_id === id));
    return { bug: doBug[0].bugs.find(b => b.item_id === id)!, centrais: doBug.map(l => l.cliente) };
  }).sort((a, b) => b.centrais.length - a.centrais.length || ordemImpacto(a.bug.impacto) - ordemImpacto(b.bug.impacto));

  const alternar = (d: Detalhe) => setDetalhe(atual => (atual === d ? null : d));
  const abrirCentral = (id: string) => router.push(`/clients/${id}?aba=bugs`);

  const botao = (ativo: boolean) =>
    `px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${ativo ? "bg-blue-600 text-white" : "bg-white text-gray-600 border border-slate-200 hover:bg-slate-50"}`;

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-800">
      <header className="sticky top-0 z-40 bg-white dark:bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MenuLateral />
          <LogoInicio />
        </div>
        <button onClick={() => router.push("/dashboard")} className="text-sm text-gray-500 hover:text-gray-700">← Início</button>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">Bugs nas centrais</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
            Bugs em aberto no Monday ligados às centrais pelos tickets de suporte · última atualização {formatarDataHora(sync)}
          </p>
        </div>
          {ehAdmin && (
            <button
              onClick={sincronizarAgora}
              disabled={sincronizando}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-60"
            >
              {sincronizando ? "Sincronizando..." : "Sincronizar agora"}
            </button>
          )}
        </div>
        {avisoSync && (
          <p className={`text-sm rounded-lg px-3 py-2 ${avisoSync.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>
            {avisoSync.texto}
          </p>
        )}

        <div className="flex flex-wrap gap-2">
          <button onClick={() => setEscopo("carteira")} className={botao(escopo === "carteira")}>Minha carteira</button>
          <button onClick={() => setEscopo("todas")} className={botao(escopo === "todas")}>Todas as centrais</button>
          <span className="w-px bg-slate-300 mx-1" aria-hidden="true" />
          <button onClick={() => setCluster("")} className={botao(cluster === "")}>Todos os clusters</button>
          {CLUSTERS.map(c => (
            <button key={c} onClick={() => setCluster(c)} className={botao(cluster === c)}>Cluster {c}</button>
          ))}
        </div>

        {carregando ? (
          <div className="h-60 animate-pulse rounded-2xl bg-white/70" />
        ) : erro ? (
          <p className="text-sm text-red-600">{erro}</p>
        ) : (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
              <Kpi rotulo="Bugs em aberto" valor={bugsFiltrados.size} nota="nas centrais filtradas" aberto={detalhe === "abertos"} onClick={() => alternar("abertos")} />
              <Kpi rotulo="Centrais afetadas" valor={filtradas.length} nota="filiais somadas na matriz" aberto={detalhe === "centrais"} onClick={() => alternar("centrais")} />
              <Kpi rotulo="Fora do prazo" valor={foraFiltrados.size} nota="prazo da área técnica" alerta aberto={detalhe === "fora"} onClick={() => alternar("fora")} />
              <Kpi rotulo="Bugs gerais" valor={bugsGerais.length} nota="sem central ligada" aberto={detalhe === "gerais"} onClick={() => alternar("gerais")} />
            </div>

            {detalhe && (
              <section className="bg-white dark:bg-slate-50 rounded-2xl border border-blue-200 shadow-sm p-6">
                <div className="flex items-start justify-between gap-3 mb-3">
                  <div>
                    <h2 className="font-medium text-gray-900">{TITULOS[detalhe].titulo}</h2>
                    <p className="text-xs text-gray-400 mt-0.5">{TITULOS[detalhe].nota}</p>
                  </div>
                  <button onClick={() => setDetalhe(null)} className="text-sm text-gray-400 hover:text-gray-600 px-2 py-1" aria-label="Fechar lista">✕</button>
                </div>

                {detalhe === "abertos" && (
                  <Lista vazia={bugsComCentrais.length === 0}>
                    {bugsComCentrais.map(({ bug, centrais }) => (
                      <li key={bug.item_id} className="py-3">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-medium text-gray-900">{bug.nome}</p>
                          <Selo classe={corImpacto(bug.impacto)} texto={bug.impacto ?? "—"} />
                          {bug.fora_do_prazo && <Selo classe="bg-red-100 text-red-700" texto="Fora do prazo" />}
                        </div>
                        <div className="flex flex-wrap gap-1.5 mt-1.5">
                          {centrais.map(c => (
                            <button key={c.id} onClick={() => abrirCentral(c.id)} className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 hover:bg-blue-100 hover:text-blue-700">
                              {c.marca}
                            </button>
                          ))}
                        </div>
                      </li>
                    ))}
                  </Lista>
                )}

                {detalhe === "centrais" && (
                  <Lista vazia={filtradas.length === 0}>
                    {filtradas.map(l => (
                      <LinhaCentral key={l.cliente.id} cliente={l.cliente} onClick={() => abrirCentral(l.cliente.id)}
                        direita={`${l.bugs.length} bug${l.bugs.length > 1 ? "s" : ""}`} />
                    ))}
                  </Lista>
                )}

                {detalhe === "fora" && (
                  <Lista vazia={filtradas.every(l => l.foraPrazo === 0)}>
                    {filtradas.filter(l => l.foraPrazo > 0).sort((a, b) => b.foraPrazo - a.foraPrazo).map(l => (
                      <LinhaCentral key={l.cliente.id} cliente={l.cliente} onClick={() => abrirCentral(l.cliente.id)}
                        direita={`${l.foraPrazo} fora do prazo`} alerta
                        abaixo={l.bugs.filter(b => b.fora_do_prazo).map(b => b.nome).join(" · ")} />
                    ))}
                  </Lista>
                )}

                {detalhe === "gerais" && (
                  <Lista vazia={bugsGerais.length === 0}>
                    {[...bugsGerais].sort((a, b) => ordemImpacto(a.impacto) - ordemImpacto(b.impacto)).map(b => (
                      <li key={b.item_id} className="py-3 flex flex-wrap items-center gap-2">
                        <p className="text-sm text-gray-900">{b.nome}</p>
                        <Selo classe={corImpacto(b.impacto)} texto={b.impacto ?? "—"} />
                        {b.status_correcao && <span className="text-xs text-gray-400">{b.status_correcao}</span>}
                      </li>
                    ))}
                  </Lista>
                )}
              </section>
            )}

            <section className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm p-6">
              <h2 className="font-medium text-gray-900">Centrais com bugs em aberto</h2>
              <p className="text-xs text-gray-400 mt-0.5 mb-3">Mais bugs primeiro. Clique para abrir a aba Bugs da central.</p>
              {filtradas.length === 0 ? (
                <p className="text-sm text-gray-500 py-6 text-center">Nenhuma central com bug em aberto neste filtro.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {visiveis.map(l => (
                    <li key={l.cliente.id}>
                      <button
                        onClick={() => router.push(`/clients/${l.cliente.id}?aba=bugs`)}
                        className="w-full flex items-center justify-between gap-4 py-3.5 text-left group"
                      >
                        <div className="min-w-0">
                          <p className="font-medium text-gray-900 group-hover:text-blue-600 truncate">{l.cliente.marca}</p>
                          <p className="text-xs text-gray-400">
                            Código {l.cliente.bandeira}{l.cliente.cluster ? ` · Cluster ${l.cliente.cluster}` : ""}{l.cliente.plano ? ` · ${l.cliente.plano}` : ""}
                          </p>
                          <div className="flex flex-wrap gap-1.5 mt-1.5">
                            {l.graves > 0 && <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${corImpacto("Grave (PME)")}`}>{l.graves} grave{l.graves > 1 ? "s" : ""}</span>}
                            {l.filiais.length > 0 && <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-blue-100 text-blue-700">inclui {l.filiais.length} filia{l.filiais.length > 1 ? "is" : "l"}</span>}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="text-xl font-semibold text-gray-900">{l.bugs.length}</p>
                          <p className={`text-xs ${l.foraPrazo ? "text-red-600" : "text-gray-400"}`}>{l.foraPrazo ? `${l.foraPrazo} fora do prazo` : "no prazo"}</p>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {filtradas.length > 15 && (
                <button onClick={() => setVerTodas(!verTodas)} className="mt-3 text-sm text-blue-600 hover:text-blue-700 font-medium">
                  {verTodas ? "Mostrar menos" : `Ver todas as ${filtradas.length} centrais`}
                </button>
              )}
              {semCadastro > 0 && escopo === "todas" && (
                <p className="text-xs text-gray-400 mt-3">{semCadastro} código(s) de central nos tickets não estão cadastrados no CRM.</p>
              )}
            </section>

            <section className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm p-6">
              <Tabela
                titulo="Bugs que afetam várias centrais"
                cabecalho={["Bug", "Impacto", "Status da correção", "Centrais"]}
                linhas={multiCentrais.slice(0, 15).map(({ bug, n }) => [
                  bug.nome,
                  <span key="i" className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${corImpacto(bug.impacto)}`}>{bug.impacto ?? "—"}</span>,
                  bug.status_correcao ?? "—",
                  String(n),
                ])}
              />
              {multiCentrais.length === 0 && <p className="text-sm text-gray-500 py-4">Nenhum no momento.</p>}
            </section>
          </>
        )}
      </main>
    </div>
  );
}

type Detalhe = "abertos" | "centrais" | "fora" | "gerais";

const TITULOS: Record<Detalhe, { titulo: string; nota: string }> = {
  abertos: { titulo: "Bugs em aberto", nota: "Cada bug com as centrais que ele afeta. Clique numa central para abrir o perfil." },
  centrais: { titulo: "Centrais afetadas", nota: "Centrais com pelo menos um bug em aberto, já somando as filiais na matriz." },
  fora: { titulo: "Centrais com bugs fora do prazo", nota: "Bugs que passaram do prazo definido pela área técnica." },
  gerais: { titulo: "Bugs gerais", nota: "Bugs em aberto sem ticket de nenhuma central (em geral, achados internos que podem afetar todos)." },
};

function Kpi({ rotulo, valor, nota, alerta, aberto, onClick }: {
  rotulo: string; valor: number; nota: string; alerta?: boolean; aberto: boolean; onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-expanded={aberto}
      className={`text-left bg-white dark:bg-slate-50 rounded-2xl border shadow-sm p-4 transition-colors hover:border-blue-300 ${aberto ? "border-blue-500 ring-1 ring-blue-500" : "border-slate-200/80"}`}
    >
      <p className="text-xs text-gray-500">{rotulo}</p>
      <p className={`text-3xl font-semibold mt-1 ${alerta && valor > 0 ? "text-red-600" : "text-gray-900"}`}>{valor}</p>
      <p className="text-xs text-gray-400 mt-0.5">{nota}</p>
      <p className="text-xs text-blue-600 mt-2">{aberto ? "Fechar lista" : "Ver lista"}</p>
    </button>
  );
}

function Lista({ vazia, children }: { vazia: boolean; children: React.ReactNode }) {
  if (vazia) return <p className="text-sm text-gray-500 py-4 text-center">Nada para mostrar neste filtro.</p>;
  return <ul className="divide-y divide-slate-100 max-h-[480px] overflow-y-auto">{children}</ul>;
}

function Selo({ classe, texto }: { classe: string; texto: string }) {
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${classe}`}>{texto}</span>;
}

function LinhaCentral({ cliente, direita, abaixo, alerta, onClick }: {
  cliente: ClienteResumo; direita: string; abaixo?: string; alerta?: boolean; onClick: () => void;
}) {
  return (
    <li>
      <button onClick={onClick} className="w-full flex items-center justify-between gap-4 py-3 text-left group">
        <div className="min-w-0">
          <p className="text-sm font-medium text-gray-900 group-hover:text-blue-600 truncate">{cliente.marca}</p>
          <p className="text-xs text-gray-400">
            Código {cliente.bandeira}{cliente.cluster ? ` · Cluster ${cliente.cluster}` : ""}{cliente.plano ? ` · ${cliente.plano}` : ""}
          </p>
          {abaixo && <p className="text-xs text-gray-500 mt-1">{abaixo}</p>}
        </div>
        <span className={`text-sm font-medium shrink-0 ${alerta ? "text-red-600" : "text-gray-700"}`}>{direita}</span>
      </button>
    </li>
  );
}
