"use client";

import { useEffect, useState, useCallback, useRef, Suspense } from "react";
import { supabase, usuarioAtual } from "@/lib/supabase";
import { buscarTudo, carregarScores, scorePorCodigo } from "@/lib/base";
import type { Profile, Client } from "@/lib/types";
import { operacaoLabel } from "@/lib/labels";
import { useRouter, useSearchParams } from "next/navigation";
import DistribuicaoCarteira from "@/components/DistribuicaoCarteira";
import EvolucaoHealthScore from "@/components/EvolucaoHealthScore";
import SaudeCarteira from "@/components/SaudeCarteira";
import BuscaClientes from "@/components/BuscaClientes";
import ExportarClientes from "@/components/ExportarClientes";
import { gerarCsvEnvio, baixarCsv } from "@/lib/exportacao";
import SeloBug from "@/components/SeloBug";
import SeloMigrado from "@/components/SeloMigrado";
import SeloSuspensa from "@/components/SeloSuspensa";
import { FilaPriorizacao } from "@/components/FilaPriorizacao";
import { EVENTO_IR_INICIO } from "@/components/MenuLateral";
import Pagina, { TituloPagina, Abas } from "@/components/Pagina";
import ResumoGeral from "@/components/ResumoGeral";
import EscolherAreaPrimeiroAcesso from "@/components/EscolherAreaPrimeiroAcesso";

type ConsultoriaCliente = { id: string; marca: string; bandeira: string | null; csm_id: string | null };
type ConsultoriaMes = { client_id: string; date: string; clients: ConsultoriaCliente | ConsultoriaCliente[] | null };
type ContatoMin = { client_id: string; date: string; type: string; percepcao: string | null };

type ModalClient = {
  id: string;
  marca: string;
  bandeira: string | null;
  last_contact: string | null;
  daysSinceContact: number;
  tentativasSemRetorno?: number;
};

function DashboardInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const csmParam = searchParams.get("csm");
  const [viewingOther, setViewingOther] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [clients, setClients] = useState<Client[]>([]);
  const [loading, setLoading] = useState(true);
  const [carteiraPronta, setCarteiraPronta] = useState(false);
  const [search, setSearch] = useState("");
  // Aba inicial: painel geral para todos. Quem tem carteira pode preferir abrir nela
  // (o app lembra a última escolha entre Painel geral e Minha carteira neste navegador).
  const [abaAtiva, setAbaAtiva] = useState<"geral" | "carteira" | "exportar">(csmParam ? "carteira" : "geral");
  const [temCarteira, setTemCarteira] = useState(false);
  const abaDefinida = useRef(Boolean(csmParam));

  function escolherAba(aba: "geral" | "carteira" | "exportar") {
    setAbaAtiva(aba);
    if (aba !== "exportar" && !csmParam) {
      try { localStorage.setItem("crm_aba_inicial", aba); } catch {}
    }
  }

  // Clicar em Início (ou no logo) na barra lateral volta para o Painel geral.
  useEffect(() => {
    const irInicio = () => {
      setAbaAtiva("geral");
      if (!csmParam) {
        try { localStorage.setItem("crm_aba_inicial", "geral"); } catch {}
      }
    };
    window.addEventListener(EVENTO_IR_INICIO, irInicio);
    return () => window.removeEventListener(EVENTO_IR_INICIO, irInicio);
  }, [csmParam]);

  const [criticosCount, setCriticosCount] = useState<number | null>(null);
  const [filterOperacao, setFilterOperacao] = useState("");
  const [filterCluster, setFilterCluster] = useState("");
  const [sortOrder, setSortOrder] = useState<"" | "recente" | "antigo">("");
  // Filtros novos (aplicados)
  const [filterBanda, setFilterBanda] = useState("");
  const [filterPercepcao, setFilterPercepcao] = useState("");
  // Painel de filtros (rascunho até clicar em Aplicar)
  const [showFiltros, setShowFiltros] = useState(false);
  const [rascunho, setRascunho] = useState({ operacao: "", cluster: "", banda: "", percepcao: "", ordem: "" as "" | "recente" | "antigo" });
  // Mapas por cliente
  const [bandaPorCliente, setBandaPorCliente] = useState<Record<string, string>>({});
  const [percepcaoPorCliente, setPercepcaoPorCliente] = useState<Record<string, string>>({});
  const [contactCount, setContactCount] = useState(0);
  const [tentativasMap, setTentativasMap] = useState<Record<string, number>>({});
  const [consultoriasSet, setConsultoriasSet] = useState<Set<string>>(new Set());
  const [semHistoricoSet, setSemHistoricoSet] = useState<Set<string>>(new Set());
  const [semRetornoClients, setSemRetornoClients] = useState<ModalClient[]>([]);
  const [consultoriasMes, setConsultoriasMes] = useState<ConsultoriaMes[]>([]);
  const [modal, setModal] = useState<{ type: "followup" | "semretorno" | "consultorias" | "fila" } | null>(null);

  // Estados do modal de follow-up
  const [modalSearch, setModalSearch] = useState("");
  const [modalOrder, setModalOrder] = useState<"asc" | "desc">("desc");
  const [modalFilterType, setModalFilterType] = useState<"mais" | "menos" | "entre">("mais");
  const [modalFilterDays, setModalFilterDays] = useState("");
  const [modalFilterDays2, setModalFilterDays2] = useState("");

  function daysSince(date: string | null): number {
    if (!date) return 999;
    return Math.floor((Date.now() - new Date(date).getTime()) / 86400000);
  }

  const load = useCallback(async () => {
    const user = await usuarioAtual();
    if (!user) { router.push("/login"); return; }

    // Papéis do usuário logado
    const buscarPerfil = (id: string) => supabase.from("profiles").select("*").eq("id", id).single();
    const [{ data: rolesUser }, { data: perfilPedido }] = await Promise.all([
      supabase.from("user_roles").select("role").eq("user_id", user.id),
      buscarPerfil(csmParam ?? user.id),
    ]);
    const listaRoles = (rolesUser ?? []).map((r: { role: string }) => r.role);
    const ehCsm = listaRoles.some(r => r === "csm" || r === "csm_admin");
    const ehAdmin = listaRoles.some(r => r === "admin" || r === "csm_admin");

    // A aba "Minha carteira" só aparece para quem tem carteira
    // (ou para o admin que veio ver a carteira de alguém com ?csm=).
    const comCarteira = ehCsm || Boolean(csmParam && ehAdmin);
    setTemCarteira(comCarteira);
    if (!abaDefinida.current) {
      abaDefinida.current = true;
      let preferida: string | null = null;
      try { preferida = localStorage.getItem("crm_aba_inicial"); } catch {}
      if (comCarteira && preferida === "carteira") setAbaAtiva("carteira");
    }

    // Determina de qual CSM mostrar a carteira:
    // - por padrão, o próprio usuário logado
    // - se veio ?csm=ID na URL E o usuário logado é admin, mostra a carteira daquele CSM
    let targetId = user.id;
    let ehOutro = false;
    if (csmParam && csmParam !== user.id) {
      if (ehAdmin) { targetId = csmParam; ehOutro = true; }
    }
    setViewingOther(ehOutro);

    setProfile(targetId === (csmParam ?? user.id) ? perfilPedido : (await buscarPerfil(targetId)).data);
    setLoading(false); // o Painel geral já pode aparecer; a carteira continua carregando

    const startOfMonth = new Date();
    startOfMonth.setDate(1);
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const ha30Dias = thirtyDaysAgo.toISOString().split("T")[0];

    const [{ data: clients }, { data: consultoriasDoMes }, contatos, scores] = await Promise.all([
      supabase
        .from("clients")
        .select("id, marca, bandeira, operacao, plano, cluster, status, last_contact, telefone, email, representante_legal")
        .eq("csm_id", targetId)
        .eq("status", "ativo")
        .order("marca")
        .limit(10000),
      supabase
        .from("client_contacts")
        .select("client_id, date, type, clients!inner(id, marca, bandeira, csm_id)").eq("conta_cs", true)
        .neq("type", "tentativa")
        .eq("clients.csm_id", targetId)
        .gte("date", startOfMonth.toISOString().split("T")[0])
        .order("date", { ascending: false }),
      // Todos os contatos da carteira, do mais novo para o mais antigo: deles sai tudo o que vem abaixo
      buscarTudo<ContatoMin>((de, ate, contar) => supabase
        .from("client_contacts")
        .select("client_id, date, type, percepcao, clients!inner(csm_id)", contar).eq("conta_cs", true)
        .eq("clients.csm_id", targetId)
        .order("date", { ascending: false }).order("id")
        .range(de, ate)).catch(() => []),
      carregarScores().catch(() => []),
    ]);
    const carteira = (clients ?? []) as Client[];
    setClients(carteira);
    setConsultoriasMes(consultoriasDoMes ?? []);
    setContactCount((consultoriasDoMes ?? []).length);

    const porCliente = new Map<string, ContatoMin[]>();
    for (const c of contatos) {
      if (!porCliente.has(c.client_id)) porCliente.set(c.client_id, []);
      porCliente.get(c.client_id)!.push(c);
    }
    const notas = scorePorCodigo(scores);
    const tentMap: Record<string, number> = {};
    const comContato = new Set<string>();
    const semHistorico = new Set<string>();
    const semRetorno: ModalClient[] = [];
    const bandaMap: Record<string, string> = {};
    const percepMap: Record<string, string> = {};

    for (const client of carteira) {
      const lista = porCliente.get(client.id) ?? [];
      if (lista.length === 0) semHistorico.add(client.id);

      const recentes = lista.filter(c => c.date >= ha30Dias);
      const tentativas = recentes.filter(c => c.type === "tentativa").length;
      if (tentativas > 0) tentMap[client.id] = tentativas;
      if (recentes.length > tentativas) comContato.add(client.id);

      // 3 ou mais tentativas depois do último contato efetivo
      const ultimoEfetivo = lista.find(c => c.type !== "tentativa");
      const tentativasApos = lista.filter(c => c.type === "tentativa" && (!ultimoEfetivo || c.date > ultimoEfetivo.date));
      if (tentativasApos.length >= 3) {
        semRetorno.push({
          id: client.id,
          marca: client.marca,
          bandeira: client.bandeira,
          last_contact: client.last_contact,
          daysSinceContact: daysSince(client.last_contact),
          tentativasSemRetorno: tentativasApos.length,
        });
      }

      const banda = client.bandeira ? notas.get(String(client.bandeira).trim())?.banda : undefined;
      if (banda) bandaMap[client.id] = banda;
      const percepcao = lista.find(c => c.percepcao)?.percepcao;
      if (percepcao) percepMap[client.id] = percepcao;
    }
    setTentativasMap(tentMap);
    setConsultoriasSet(comContato);
    setSemHistoricoSet(semHistorico);
    setSemRetornoClients(semRetorno);
    setBandaPorCliente(bandaMap);
    setPercepcaoPorCliente(percepMap);
    setCarteiraPronta(true);
  }, [router, csmParam]);

  useEffect(() => {
    // load() é async; os setState ocorrem após await, não são síncronos.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);


  const followUpClients = clients
    .filter(c => daysSince(c.last_contact) > 20)
    .map(c => ({ ...c, daysSinceContact: daysSince(c.last_contact) }));

  const filtered = clients
    .filter(c => {
      const matchSearch = c.marca.toLowerCase().includes(search.toLowerCase()) || c.bandeira?.includes(search);
      const matchOperacao = filterOperacao ? c.operacao === filterOperacao : true;
      const matchCluster = filterCluster ? c.cluster === filterCluster : true;
      const matchBanda = filterBanda ? (bandaPorCliente[c.id] ?? "N/A") === filterBanda : true;
      const matchPercepcao = filterPercepcao ? percepcaoPorCliente[c.id] === filterPercepcao : true;
      return matchSearch && matchOperacao && matchCluster && matchBanda && matchPercepcao;
    })
    .sort((a, b) => {
      if (sortOrder === "recente") return daysSince(a.last_contact) - daysSince(b.last_contact);
      if (sortOrder === "antigo") return daysSince(b.last_contact) - daysSince(a.last_contact);
      return 0;
    });

  const clusterLabel: Record<string, string> = {
    A: "A",
    B: "B",
    C: "C",
  };

  const operacaoColor: Record<string, string> = {
    Corridas: "bg-blue-100 text-blue-700",
    Entregas: "bg-orange-100 text-orange-700",
    Mototáxi: "bg-purple-100 text-purple-700",
    Táxi: "bg-emerald-100 text-emerald-700",
  };

  // Filtrar e ordenar clientes do modal de follow-up
  const filteredModalClients = followUpClients
    .filter(c => {
      const matchSearch = c.marca.toLowerCase().includes(modalSearch.toLowerCase()) || c.bandeira?.includes(modalSearch);
      const days = c.daysSinceContact;
      const d1 = parseInt(modalFilterDays);
      const d2 = parseInt(modalFilterDays2);
      let matchDays = true;
      if (modalFilterDays && !isNaN(d1)) {
        if (modalFilterType === "mais") matchDays = days > d1;
        else if (modalFilterType === "menos") matchDays = days < d1;
        else if (modalFilterType === "entre" && !isNaN(d2)) matchDays = days >= d1 && days <= d2;
      }
      return matchSearch && matchDays;
    })
    .sort((a, b) => modalOrder === "desc" ? b.daysSinceContact - a.daysSinceContact : a.daysSinceContact - b.daysSinceContact);

  if (loading) return (
    <div className="min-h-screen bg-fundo flex items-center justify-center">
      <p className="text-slate-400 text-sm">Carregando...</p>
    </div>
  );

  return (
    <Pagina aoClicarLogo={() => escolherAba("geral")} aviso={viewingOther && (
        <div className="bg-marca text-white px-4 sm:px-6 lg:px-8 py-2.5 flex items-center justify-between gap-3 flex-wrap">
          <span className="text-sm">
            Você está vendo a carteira de <span className="font-semibold">{profile?.full_name}</span> como administrador.
          </span>
          <button
            onClick={() => router.push("/admin")}
            className="text-xs bg-white/20 hover:bg-white/30 px-3 py-1 rounded-lg transition-colors font-medium"
          >
            ← Voltar ao Painel de Gestão
          </button>
        </div>
      )}>
        <EscolherAreaPrimeiroAcesso />
        <TituloPagina
          titulo={viewingOther ? `Carteira de ${profile?.full_name ?? ""}` : `Olá, ${profile?.full_name?.split(" ")[0] ?? ""}`}
          descricao={abaAtiva === "geral" ? "Visão geral da base de clientes" : !carteiraPronta ? "Carregando a carteira..." : `${clients.length} clientes ${viewingOther ? "nesta" : "na sua"} carteira`}
        />
        <Abas
          ativa={abaAtiva}
          aoMudar={escolherAba}
          abas={[
            { id: "geral" as const, rotulo: "Painel geral" },
            ...(temCarteira ? [{ id: "carteira" as const, rotulo: viewingOther ? "Carteira" : "Minha carteira" }, { id: "exportar" as const, rotulo: "Exportar" }] : []),
          ]}
        />

        {abaAtiva !== "geral" && temCarteira && !carteiraPronta && <div className="h-64 animate-pulse rounded-2xl bg-cartao border border-slate-200/80" />}
        {abaAtiva === "carteira" && temCarteira && carteiraPronta && (
        <>
        {/* Painel de progresso */}
        {(() => {
          const goal = profile?.monthly_goal ?? 0;
          const temMeta = goal > 0;
          const pct = temMeta ? Math.min(100, Math.round((contactCount / goal) * 100)) : 0;
          return (
            <section className="bg-cartao rounded-2xl border border-slate-200/80 shadow-sm px-6 py-5 mb-4">
              <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
                <button onClick={() => setModal({ type: "consultorias" })} title="Ver os contatos que você registrou este mês" className="text-left group">
                  <span className="block text-sm font-medium text-gray-600">Contatos no mês</span>
                  <span className="block text-3xl font-semibold tabular-nums text-gray-900 group-hover:text-blue-600 transition-colors">
                    {contactCount}{temMeta && <span className="text-xl text-gray-400"> / {goal}</span>}
                  </span>
                </button>
                {temMeta ? (
                  <div className="flex-1 min-w-48">
                    <div className="flex justify-between text-xs text-gray-500 mb-1.5">
                      <span>{pct >= 100 ? "Meta do mês atingida" : `Faltam ${goal - contactCount} para a meta do mês`}</span>
                      <span className="tabular-nums">{pct}%</span>
                    </div>
                    <div className="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
                      <div className={`h-2 rounded-full transition-all duration-500 ${pct >= 100 ? "bg-green-500" : "bg-marca"}`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-gray-400">Nenhuma meta mensal definida.</p>
                )}
              </div>
            </section>
          );
        })()}

        {/* Cards indicadores */}
        <div className="grid sm:grid-cols-2 gap-4 mb-6">
          <button onClick={() => setModal({ type: "fila" })} className="text-left bg-cartao rounded-2xl border border-slate-200/80 shadow-sm p-5 cursor-pointer transition-all hover:shadow-md hover:border-blue-300 group">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-medium text-gray-600">Fila de priorização de contato</p>
              <span className="h-7 w-7 rounded-full bg-blue-100 text-blue-600 flex items-center justify-center shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h10M4 18h6" />
                </svg>
              </span>
            </div>
            <p className="text-3xl font-semibold text-gray-900 tabular-nums">{criticosCount ?? "—"}</p>
            <div className="flex items-center justify-between mt-1 gap-2">
              <p className="text-xs text-gray-400">
                {criticosCount === 1 ? "cliente em estado crítico" : "clientes em estado crítico"} · priorizados por Health Score + percepção
              </p>
              <span className="text-xs font-medium text-blue-600 whitespace-nowrap">ver fila →</span>
            </div>
          </button>

          <button onClick={() => setModal({ type: "semretorno" })} className="text-left bg-cartao rounded-2xl border border-slate-200/80 shadow-sm p-5 cursor-pointer transition-all hover:shadow-md hover:border-red-300 group">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-medium text-gray-600">Tentativas de contato sem retorno</p>
              <span className="h-7 w-7 rounded-full bg-red-100 text-red-600 flex items-center justify-center shrink-0">
                <svg xmlns="http://www.w3.org/2000/svg" className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                </svg>
              </span>
            </div>
            <p className="text-3xl font-semibold text-gray-900 tabular-nums">{semRetornoClients.length}</p>
            <div className="flex items-center justify-between mt-1 gap-2">
              <p className="text-xs text-gray-400">clientes com 3+ tentativas de contato sem retorno</p>
              <span className="text-xs font-medium text-red-600 whitespace-nowrap">ver lista →</span>
            </div>
          </button>
        </div>

        {/* Busca e filtros */}
        <div className="flex flex-wrap gap-3 mb-4">
          <input type="text" placeholder="Buscar por nome ou central..." value={search} onChange={(e) => setSearch(e.target.value)} className="flex-1 min-w-[200px] rounded-lg border border-slate-200 bg-cartao px-4 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
          <div className="relative">
            <button
              onClick={() => {
                setRascunho({ operacao: filterOperacao, cluster: filterCluster, banda: filterBanda, percepcao: filterPercepcao, ordem: sortOrder });
                setShowFiltros(v => !v);
              }}
              className="flex items-center gap-2 rounded-lg border border-slate-200 px-4 py-2.5 text-sm bg-cartao hover:bg-slate-100 transition-colors"
            >
              <svg className="h-4 w-4 text-gray-500" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
              </svg>
              Filtro
              {(() => {
                const n = [filterOperacao, filterCluster, filterBanda, filterPercepcao, sortOrder].filter(Boolean).length;
                return n > 0 ? <span className="ml-1 h-5 min-w-5 px-1.5 rounded-full bg-marca text-white text-xs flex items-center justify-center">{n}</span> : null;
              })()}
            </button>

            {showFiltros && (
              <>
                <div className="fixed inset-0 z-30" onClick={() => setShowFiltros(false)} />
                <div className="absolute right-0 mt-2 w-72 bg-cartao rounded-xl border border-slate-200 shadow-lg z-40 p-4 space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Serviço</label>
                    <select value={rascunho.operacao} onChange={e => setRascunho({ ...rascunho, operacao: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                      <option value="">Todas</option>
                      <option value="Corridas">Mobilidade</option>
                      <option value="Entregas">Entregas</option>
                      <option value="Mototáxi">Mototáxi</option>
                      <option value="Táxi">Táxi</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Cluster</label>
                    <select value={rascunho.cluster} onChange={e => setRascunho({ ...rascunho, cluster: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                      <option value="">Todos</option>
                      <option value="A">A</option>
                      <option value="B">B</option>
                      <option value="C">C</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Health Score</label>
                    <select value={rascunho.banda} onChange={e => setRascunho({ ...rascunho, banda: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                      <option value="">Todos</option>
                      <option value="Verde">Saudável</option>
                      <option value="Amarelo">Em risco</option>
                      <option value="Vermelho">Crítico</option>
                      <option value="N/A">Não avaliado</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Percepção do CSM</label>
                    <select value={rascunho.percepcao} onChange={e => setRascunho({ ...rascunho, percepcao: e.target.value })} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                      <option value="">Todas</option>
                      <option value="estavel">Estável</option>
                      <option value="atencao">Atenção</option>
                      <option value="risco">Risco</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 mb-1">Ordem de contato</label>
                    <select value={rascunho.ordem} onChange={e => setRascunho({ ...rascunho, ordem: e.target.value as "" | "recente" | "antigo" })} className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500">
                      <option value="">Padrão</option>
                      <option value="recente">Contato mais recente</option>
                      <option value="antigo">Contato mais antigo</option>
                    </select>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      onClick={() => {
                        setRascunho({ operacao: "", cluster: "", banda: "", percepcao: "", ordem: "" });
                        setFilterOperacao(""); setFilterCluster(""); setFilterBanda(""); setFilterPercepcao(""); setSortOrder("");
                        setShowFiltros(false);
                      }}
                      className="flex-1 rounded-lg border border-slate-200 px-3 py-2 text-sm text-gray-600 hover:bg-slate-50"
                    >
                      Limpar
                    </button>
                    <button
                      onClick={() => {
                        setFilterOperacao(rascunho.operacao); setFilterCluster(rascunho.cluster);
                        setFilterBanda(rascunho.banda); setFilterPercepcao(rascunho.percepcao); setSortOrder(rascunho.ordem);
                        setShowFiltros(false);
                      }}
                      className="flex-1 rounded-lg bg-marca text-white px-3 py-2 text-sm font-medium hover:bg-marca-forte"
                    >
                      Aplicar filtros
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </div>

        {/* Lista */}
        <div className="bg-cartao rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-200/70 flex items-center justify-between">
            <h3 className="font-medium text-gray-900">Sua carteira</h3>
            <span className="text-xs text-gray-400">{filtered.length} clientes</span>
          </div>
          {filtered.length === 0 ? (
            <div className="px-6 py-12 text-center text-gray-400 text-sm">Nenhum cliente encontrado.</div>
          ) : (
            <ul className="divide-y divide-slate-200/70">
              {filtered.map((c) => (
                <li key={c.id} onClick={() => router.push(`/clients/${c.id}`)} className="px-6 py-4 hover:bg-slate-100 cursor-pointer transition-colors group">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="font-medium text-gray-900 max-w-full truncate">{c.marca}</p>
                        <span className={`text-xs px-2 py-0.5 rounded-full font-medium shrink-0 ${operacaoColor[c.operacao] ?? "bg-gray-100 text-gray-600"}`}>
                          {operacaoLabel(c.operacao)}
                        </span>
                        <SeloSuspensa bandeira={c.bandeira} />
                        <SeloMigrado bandeira={c.bandeira} />
                        <SeloBug bandeira={c.bandeira} />
                      </div>
                      <p className="text-xs text-gray-400 mt-0.5">
                        Código da Central {c.bandeira}
                        {c.cluster ? ` · ${clusterLabel[c.cluster] ?? c.cluster}` : ""}
                        {c.plano ? ` · ${c.plano.charAt(0).toUpperCase() + c.plano.slice(1)}` : ""}
                      </p>
                      <div className="flex flex-wrap gap-1.5 mt-1.5">
                        {semHistoricoSet.has(c.id) && c.last_contact && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-slate-200/70 text-slate-600">
                            Nenhuma tentativa de contato no histórico
                          </span>
                        )}
                        {consultoriasSet.has(c.id) ? (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-purple-100 text-purple-700">
                            Contato realizado nos últimos 30 dias
                          </span>
                        ) : tentativasMap[c.id] > 0 ? (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-red-50 text-red-600">
                            {tentativasMap[c.id]} tentativa{tentativasMap[c.id] > 1 ? "s" : ""} de contato nos últimos 30 dias
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0">
                      <div className="text-right">
                        {c.last_contact ? (
                          <>
                            <p className={`text-sm font-medium tabular-nums ${daysSince(c.last_contact) > 20 ? "text-amber-600" : "text-gray-700"}`}>
                              há {daysSince(c.last_contact)} {daysSince(c.last_contact) === 1 ? "dia" : "dias"}
                            </p>
                            <p className="text-[11px] text-gray-400">último contato</p>
                          </>
                        ) : (
                          <>
                            <p className="text-xs text-gray-500">{semHistoricoSet.has(c.id) ? "Nenhuma tentativa" : "Sem contato"}</p>
                          </>
                        )}
                      </div>
                      <span className="text-gray-300 group-hover:text-gray-500 transition-colors">›</span>
                    </div>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
        </>
        )}

        {abaAtiva === "geral" && (
          <div className="space-y-6">
            <BuscaClientes />
            <ResumoGeral />
            <DistribuicaoCarteira />
            <EvolucaoHealthScore />
            <SaudeCarteira />
          </div>
        )}

        {abaAtiva === "exportar" && temCarteira && carteiraPronta && (
          <ExportarClientes
            clientes={clients}
            bandaPorCliente={bandaPorCliente}
            percepcaoPorCliente={percepcaoPorCliente}
          />
        )}

        {/* Fila oculta: monta sempre para calcular o nº de críticos do card (sem exibir) */}
        {temCarteira && (
          <div className="hidden" aria-hidden="true">
            <FilaPriorizacao clientes={clients} onAbrirCliente={() => {}} onContarCriticos={setCriticosCount} />
          </div>
        )}

      {/* Modal follow-up */}
      {modal?.type === "followup" && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4" onClick={() => setModal(null)}>
          <div className="bg-cartao rounded-2xl shadow-xl w-full max-w-lg max-h-[90vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-slate-200/70 flex items-center justify-between">
              <h3 className="font-semibold text-gray-900">Oportunidades de follow-up</h3>
              <button onClick={() => setModal(null)} className="text-gray-400 hover:text-gray-600 text-lg">×</button>
            </div>

            {/* Filtros do modal */}
            <div className="px-6 py-3 border-b border-gray-100 space-y-2">
              <input type="text" placeholder="Buscar por nome ou central..." value={modalSearch} onChange={e => setModalSearch(e.target.value)} className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500" />
              <div className="flex gap-2 flex-wrap">
                <select value={modalOrder} onChange={e => setModalOrder(e.target.value as "asc" | "desc")} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs bg-cartao focus:outline-none">
                  <option value="desc">Mais antigos primeiro</option>
                  <option value="asc">Mais recentes primeiro</option>
                </select>
                <select value={modalFilterType} onChange={e => setModalFilterType(e.target.value as "mais" | "menos" | "entre")} className="rounded-lg border border-gray-200 px-3 py-1.5 text-xs bg-cartao focus:outline-none">
                  <option value="mais">Mais de X dias</option>
                  <option value="menos">Menos de X dias</option>
                  <option value="entre">Entre X e Y dias</option>
                </select>
                <input type="number" placeholder="X dias" value={modalFilterDays} onChange={e => setModalFilterDays(e.target.value)} className="w-20 rounded-lg border border-gray-200 px-3 py-1.5 text-xs focus:outline-none" />
                {modalFilterType === "entre" && (
                  <input type="number" placeholder="Y dias" value={modalFilterDays2} onChange={e => setModalFilterDays2(e.target.value)} className="w-20 rounded-lg border border-gray-200 px-3 py-1.5 text-xs focus:outline-none" />
                )}
              </div>
              <p className="text-xs text-gray-400">{filteredModalClients.length} clientes</p>
            </div>

            <ul className="divide-y divide-gray-100 overflow-y-auto flex-1">
              {filteredModalClients.length === 0 ? (
                <li className="px-6 py-8 text-center text-sm text-gray-400">Nenhum cliente encontrado.</li>
              ) : filteredModalClients.map(c => (
                <li key={c.id} onClick={() => { setModal(null); router.push(`/clients/${c.id}`); }} className="px-6 py-4 hover:bg-gray-50 cursor-pointer transition-colors">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="font-medium text-gray-900 text-sm">{c.marca}</p>
                        <SeloSuspensa bandeira={c.bandeira} />
                        <SeloMigrado bandeira={c.bandeira} />
                        <SeloBug bandeira={c.bandeira} />
                      </div>
                      <p className="text-xs text-gray-400 mt-0.5">
                        Código da Central {c.bandeira} · sem contato há {c.daysSinceContact === 999 ? "—" : `${c.daysSinceContact} dias`}
                      </p>
                    </div>
                    <span className="text-xs text-gray-400">→</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}

      {/* Modal Tentativas de contato sem retorno */}
      {modal?.type === "semretorno" && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4" onClick={() => setModal(null)}>
          <div className="bg-cartao rounded-2xl shadow-xl w-full max-w-lg max-h-[80vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-slate-200/70 flex items-center justify-between">
              <h3 className="font-semibold text-gray-900">Tentativas de contato sem retorno</h3>
              <div className="flex items-center gap-3">
                <span className="text-xs text-gray-400">{semRetornoClients.length} clientes</span>
                <button onClick={() => setModal(null)} className="text-gray-400 hover:text-gray-600 text-lg">×</button>
              </div>
            </div>
            <ul className="divide-y divide-gray-100 overflow-y-auto flex-1">
              {semRetornoClients.length === 0 ? (
                <li className="px-6 py-8 text-center text-sm text-gray-400">Nenhum cliente nesta categoria.</li>
              ) : semRetornoClients.map(c => (
                <li key={c.id} onClick={() => { setModal(null); router.push(`/clients/${c.id}`); }} className="px-6 py-4 hover:bg-gray-50 cursor-pointer transition-colors">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <p className="font-medium text-gray-900 text-sm">{c.marca}</p>
                        <SeloSuspensa bandeira={c.bandeira} />
                        <SeloMigrado bandeira={c.bandeira} />
                        <SeloBug bandeira={c.bandeira} />
                      </div>
                      <p className="text-xs text-gray-400 mt-0.5">
                        Código da Central {c.bandeira} · {c.tentativasSemRetorno} tentativas de contato sem retorno
                      </p>
                    </div>
                    <span className="text-xs text-gray-400">→</span>
                  </div>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
      {/* Modal Consultorias do mês */}
      {modal?.type === "fila" && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4" onClick={() => setModal(null)}>
          <div className="bg-cartao rounded-2xl shadow-xl w-full max-w-2xl max-h-[85vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <div>
                <h3 className="font-semibold text-gray-900">Fila de priorização de contato</h3>
                <p className="text-xs text-gray-400 mt-0.5">Ordenada por Health Score e sua percepção · os mais urgentes primeiro</p>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => {
                    const criticos = clients.filter(c => (bandaPorCliente[c.id] ?? "N/A") === "Vermelho" || percepcaoPorCliente[c.id] === "risco");
                    const { csv, incluidos, semTelefone } = gerarCsvEnvio(criticos);
                    if (incluidos === 0) { alert("Nenhum cliente crítico com telefone para exportar."); return; }
                    const data = new Date().toISOString().split("T")[0];
                    baixarCsv(csv, `exportacao_clientes_criticos_${data}.csv`);
                    if (semTelefone > 0) alert(`${incluidos} exportados. ${semTelefone} ficaram de fora por não ter telefone.`);
                  }}
                  className="text-xs bg-marca text-white px-3 py-1.5 rounded-lg hover:bg-marca-forte whitespace-nowrap"
                >
                  ↓ Exportar críticos
                </button>
                <button onClick={() => setModal(null)} className="text-gray-400 hover:text-gray-600 text-lg">×</button>
              </div>
            </div>
            <div className="px-6 py-4 overflow-y-auto">
              <FilaPriorizacao clientes={clients} onAbrirCliente={(cid) => { setModal(null); router.push(`/clients/${cid}`); }} />
            </div>
          </div>
        </div>
      )}

      {modal?.type === "consultorias" && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4" onClick={() => setModal(null)}>
          <div className="bg-cartao rounded-2xl shadow-xl w-full max-w-lg max-h-[80vh] overflow-hidden flex flex-col" onClick={e => e.stopPropagation()}>
            <div className="px-6 py-4 border-b border-gray-100 flex items-center justify-between">
              <h3 className="font-semibold text-gray-900">Contatos no mês</h3>
              <div className="flex items-center gap-3">
                <span className="text-xs text-gray-400">{consultoriasMes.length} {consultoriasMes.length === 1 ? "contato" : "contatos"}</span>
                <button onClick={() => setModal(null)} className="text-gray-400 hover:text-gray-600 text-lg">×</button>
              </div>
            </div>
            <ul className="divide-y divide-gray-100 overflow-y-auto flex-1">
              {consultoriasMes.length === 0 ? (
                <li className="px-6 py-8 text-center text-sm text-gray-400">Nenhum contato registrado este mês.</li>
              ) : consultoriasMes.map((c, i) => {
                const cliente = Array.isArray(c.clients) ? c.clients[0] : c.clients;
                return (
                  <li key={`${c.client_id}-${c.date}-${i}`} onClick={() => { setModal(null); router.push(`/clients/${c.client_id}`); }} className="px-6 py-4 hover:bg-gray-50 cursor-pointer transition-colors">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium text-gray-900 text-sm">{cliente?.marca}</p>
                        <p className="text-xs text-gray-400 mt-0.5">
                          Código da Central {cliente?.bandeira} · consultoria em {new Date(c.date + "T00:00:00").toLocaleDateString("pt-BR")}
                        </p>
                      </div>
                      <span className="text-xs text-gray-400">→</span>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}
    </Pagina>
  );
}

export default function DashboardPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-fundo flex items-center justify-center"><p className="text-slate-400 text-sm">Carregando...</p></div>}>
      <DashboardInner />
    </Suspense>
  );
}
