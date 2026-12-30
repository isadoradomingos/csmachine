"use client";

// Health Score, para todos: alertas do mês e evolução de cada central. O motor de rodagem aparece só para admin.
// As notas são recalculadas todo dia às 7h (src/app/api/sync-health-score).

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase, usuarioAtual } from "@/lib/supabase";
import { carregarClientes, carregarScores, limparBase, type ClienteBase, type ScoreBase } from "@/lib/base";
import { CORES_BANDA, QUEDA_ALERTA, ROTULO_BANDA, carregarDoisMeses, mesAnterior, rotuloMes, type NotaDoMes } from "@/lib/evolucaoHs";
import Pagina, { Abas, BOTAO_SECUNDARIO, Segmentos, TituloPagina } from "@/components/Pagina";
import { Kpi, Quadro, Vazio } from "@/components/migrados/pecas";
import EvolucaoCentral from "@/components/EvolucaoCentral";
import EvolucaoHealthScore from "@/components/EvolucaoHealthScore";
import MotorRodagem from "@/components/MotorRodagem";
import ImportarHealthScore from "@/components/ImportarHealthScore";

type Aba = "alertas" | "evolucao" | "motor";
type Central = { codigo: string; nome: string; codigoRede: string; rede: string | null; cliente: ClienteBase | null };
type Linha = { codigo: string; nome: string; cliente: ClienteBase | null; atual: NotaDoMes; antes: NotaDoMes | null; dif: number | null; alertas: string[] };
type Dados = { mes: string | null; atualizadoEm: string | null; linhas: Linha[]; centrais: Central[]; csms: Map<string, string>; mediaAntes: number | null };

const POR_VEZ = 25;
const CAMPO = "rounded-lg border border-gray-300 bg-cartao px-3 py-2 text-sm text-gray-900";
const n = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
const simples = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const media = (v: number[]) => (v.length ? v.reduce((s, x) => s + x, 0) / v.length : null);

/** O que mais derrubou a nota da rede de um mês para o outro. */
function maiorQueda(atual: NotaDoMes, antes: NotaDoMes): string | null {
  const partes = ([["Painel", "painel"], ["NPS", "nps"], ["Suporte", "suporte"], ["Filiais", "saude_filiais"]] as const)
    .map(([rotulo, campo]) => ({ rotulo, de: antes[campo], para: atual[campo] }))
    .filter((p): p is { rotulo: "Painel" | "NPS" | "Suporte" | "Filiais"; de: number; para: number } => p.de != null && p.para != null && p.para < p.de)
    .sort((a, b) => (a.para - a.de) - (b.para - b.de));
  return partes[0] ? `${partes[0].rotulo}: ${n(partes[0].de)} → ${n(partes[0].para)}` : null;
}

function montar(mes: string | null, notas: NotaDoMes[], clientes: ClienteBase[], scores: ScoreBase[], csms: Map<string, string>): Dados {
  const porCodigo = new Map(clientes.filter(c => c.bandeira).map(c => [c.bandeira!.trim(), c]));
  const redes = scores.filter(s => s.tipo === "rede" && s.codigo_matriz);
  const nomeRede = new Map(redes.map(r => [r.codigo_matriz!.trim(), r.rede]));
  const principal = new Map(redes.map(r => [r.rede, r.codigo_matriz!.trim()]));
  const passado = new Map(mes ? notas.filter(x => x.mes === mesAnterior(mes)).map(x => [x.codigo, x]) : []);
  const linhas = notas.filter(x => x.mes === mes).map((atual): Linha => {
    const antes = passado.get(atual.codigo) ?? null, dif = antes ? atual.score - antes.score : null;
    const alertas: string[] = [];
    if (antes && atual.banda === "Vermelho" && antes.banda !== "Vermelho") alertas.push("Entrou em crítico");
    if (dif != null && dif <= -QUEDA_ALERTA) alertas.push(`Queda de ${n(-dif)} pontos`);
    const cliente = porCodigo.get(atual.codigo) ?? null;
    return { codigo: atual.codigo, nome: nomeRede.get(atual.codigo) ?? cliente?.marca ?? `Central ${atual.codigo}`, cliente, atual, antes, dif, alertas };
  }).sort((a, b) => a.atual.score - b.atual.score || a.nome.localeCompare(b.nome));

  const centrais = new Map<string, Central>();
  for (const s of scores) {
    const codigo = (s.tipo === "rede" ? s.codigo_matriz : s.codigo)?.trim();
    if (!codigo || centrais.has(codigo)) continue;
    const cliente = porCodigo.get(codigo) ?? null;
    centrais.set(codigo, { codigo, nome: cliente?.marca ?? s.rede ?? `Central ${codigo}`, codigoRede: principal.get(s.rede) ?? codigo, rede: s.rede, cliente });
  }
  return {
    mes, linhas, csms, centrais: [...centrais.values()].sort((a, b) => a.nome.localeCompare(b.nome)),
    atualizadoEm: scores.reduce((m, s) => (s.importado_em > m ? s.importado_em : m), "") || null, mediaAntes: media([...passado.values()].map(x => x.score)),
  };
}

export default function PaginaHealthScore() {
  return <Suspense fallback={<Pagina><div className="h-60 animate-pulse rounded-2xl bg-cartao" /></Pagina>}><HealthScore /></Suspense>;
}

function HealthScore() {
  const router = useRouter();
  const params = useSearchParams();
  const [dados, setDados] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const [ehAdmin, setEhAdmin] = useState(false);

  const carregar = useCallback(async () => {
    const user = await usuarioAtual();
    if (!user) { router.push("/login"); return; }
    supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin").then(({ data }) => setEhAdmin(Boolean(data?.length)));
    try {
      const [{ mes, notas }, clientes, scores, { data: perfis }] = await Promise.all([carregarDoisMeses(), carregarClientes(), carregarScores(), supabase.from("profiles").select("id, full_name")]);
      setDados(montar(mes, notas, clientes, scores, new Map((perfis ?? []).map((p: { id: string; full_name: string }) => [p.id, p.full_name]))));
      setErro("");
    } catch {
      setErro("Não foi possível carregar o health score agora.");
    }
  }, [router]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar]);

  const pedida = params.get("aba");
  const aba: Aba = pedida === "evolucao" || (pedida === "motor" && ehAdmin) ? pedida : "alertas";
  const ir = (nova: Aba, central?: string) => router.replace(`/health-score?aba=${nova}${central ? `&central=${encodeURIComponent(central)}` : ""}`, { scroll: false });
  const recarregar = () => { limparBase(); carregar(); };

  return (
    <Pagina>
      <TituloPagina titulo="Health Score" descricao={dados?.mes
        ? `Rodada de ${rotuloMes(dados.mes, "long")} · ${n(dados.linhas.length)} redes com nota${dados.atualizadoEm ? ` · atualizada em ${new Date(dados.atualizadoEm).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}` : ""}`
        : "A saúde de cada rede e central, de 0 a 100."} />
      <Abas ativa={aba} aoMudar={a => ir(a)} abas={[
        { id: "alertas" as Aba, rotulo: "Análise e alertas" }, { id: "evolucao", rotulo: "Evolução" },
        ...(ehAdmin ? [{ id: "motor" as Aba, rotulo: "Motor de rodagem" }] : []),
      ]} />
      {erro && <p role="alert" className="text-sm rounded-lg px-3 py-2 bg-red-50 text-red-700">{erro}</p>}
      {aba === "motor" ? <>
        <MotorRodagem aoPublicar={recarregar} />
        <details className="bg-cartao rounded-2xl border border-slate-200/80 shadow-sm p-6">
          <summary className="cursor-pointer font-semibold text-gray-900">Importar planilha</summary>
          <p className="text-sm text-gray-500 mt-2 mb-4 max-w-3xl">Use para guardar um mês anterior no gráfico de evolução. Importar o mês corrente troca as notas que estão no ar, mas só até a próxima rodagem das 7h.</p>
          <ImportarHealthScore onConcluido={recarregar} />
        </details>
      </> : !dados ? !erro && <div className="h-60 animate-pulse rounded-2xl bg-slate-200" />
        : aba === "alertas" ? <Alertas dados={dados} aoVer={c => ir("evolucao", c)} />
        : <Evolucao dados={dados} codigo={params.get("central") ?? ""} aoEscolher={c => ir("evolucao", c)} />}
    </Pagina>
  );
}

function Alertas({ dados, aoVer }: { dados: Dados; aoVer: (codigo: string) => void }) {
  const { linhas: todas, mes, csms } = dados;
  const temAnterior = todas.some(l => l.antes);
  const [visao, setVisao] = useState<"alertas" | "criticas" | "todas">(temAnterior ? "alertas" : "criticas");
  const [csm, setCsm] = useState("");
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(POR_VEZ);

  const doCsm = useMemo(() => todas.filter(l => !csm || l.cliente?.csm_id === csm), [todas, csm]);
  const comAlerta = useMemo(() => doCsm.filter(l => l.alertas.length).sort((a, b) => (a.dif ?? 0) - (b.dif ?? 0)), [doCsm]);
  const criticas = doCsm.filter(l => l.atual.banda === "Vermelho");
  const comCarteira = useMemo(() => [...new Set(todas.map(l => l.cliente?.csm_id).filter((id): id is string => Boolean(id)))]
    .map(id => ({ id, nome: csms.get(id) ?? "Sem nome" })).sort((a, b) => a.nome.localeCompare(b.nome)), [todas, csms]);
  const termo = simples(busca.trim());
  const lista = (visao === "alertas" ? comAlerta : visao === "criticas" ? criticas : doCsm).filter(l => !termo || simples(l.nome).includes(termo) || l.codigo.includes(termo));

  if (!mes) return <Quadro titulo="Alertas"><Vazio>Ainda não há notas de health score.</Vazio></Quadro>;
  const atual = media(doCsm.map(l => l.atual.score)), antes = media(doCsm.filter(l => l.antes).map(l => l.antes!.score));
  const comparacao = csm ? antes : dados.mediaAntes, dif = atual != null && comparacao != null ? atual - comparacao : null;
  const anterior = rotuloMes(mesAnterior(mes), "long").split(" de ")[0];
  const entraram = doCsm.filter(l => l.antes && l.antes.banda !== "Vermelho" && l.atual.banda === "Vermelho").length;
  const sairam = doCsm.filter(l => l.antes?.banda === "Vermelho" && l.atual.banda !== "Vermelho").length;
  const semMes = `sem as notas de ${anterior} para comparar`;
  return (
    <>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi rotulo="Nota média" valor={atual == null ? "—" : n(atual)}>{dif == null ? semMes : `${dif > 0 ? "+" : dif < 0 ? "−" : ""}${n(Math.abs(dif))} ${Math.abs(dif) < 2 ? "ponto" : "pontos"} desde ${anterior}`}</Kpi>
        <Kpi rotulo="Redes em crítico" valor={n(criticas.length)}>de {n(doCsm.length)} com nota</Kpi>
        <Kpi rotulo="Entraram em crítico" valor={temAnterior ? n(entraram) : "—"} cor={temAnterior && entraram ? "text-red-600" : undefined}>{temAnterior ? `desde ${anterior}` : semMes}</Kpi>
        <Kpi rotulo="Saíram do crítico" valor={temAnterior ? n(sairam) : "—"} cor={temAnterior && sairam ? "text-green-700" : undefined}>{temAnterior ? `desde ${anterior}` : semMes}</Kpi>
      </div>
      <Quadro titulo="Redes" nota={`Alerta: a rede entrou em crítico ou perdeu ${QUEDA_ALERTA} pontos ou mais desde o mês anterior.`}>
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <Segmentos rotulo="Mostrar" valor={visao} aoMudar={v => { setVisao(v); setLimite(POR_VEZ); }} opcoes={[
            { valor: "alertas", texto: `Com alerta (${n(comAlerta.length)})` }, { valor: "criticas", texto: `Em crítico (${n(criticas.length)})` }, { valor: "todas", texto: `Todas (${n(doCsm.length)})` },
          ]} />
          <select aria-label="CSM" value={csm} onChange={e => { setCsm(e.target.value); setLimite(POR_VEZ); }} className={CAMPO}>
            <option value="">Todos os CSMs</option>
            {comCarteira.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
          </select>
          <input value={busca} onChange={e => { setBusca(e.target.value); setLimite(POR_VEZ); }} placeholder="Buscar por nome ou código" aria-label="Buscar por nome ou código" className={`${CAMPO} w-full sm:w-64`} />
        </div>
        {!lista.length ? <Vazio>{visao === "alertas" && !temAnterior ? `Os alertas comparam com o mês anterior, e as notas de ${anterior} ainda não estão guardadas.` : "Nenhuma rede aqui."}</Vazio> : (
          <div className="relative overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-slate-200 text-left text-xs text-gray-500">{["Rede", "CSM", "Nota", "Desde o mês anterior", "O que mais caiu", ""].map((t, i) => <th key={i} scope="col" className="py-2 pr-4 font-medium">{t || <span className="sr-only">Evolução</span>}</th>)}</tr></thead>
              <tbody>{lista.slice(0, limite).map(l => (
                <tr key={`${l.codigo}-${l.atual.operacao}`} className="border-b border-slate-100 align-top">
                  <td className="py-3 pr-4 min-w-44">
                    {l.cliente ? <Link href={`/clients/${l.cliente.id}`} className="font-medium text-gray-900 hover:text-blue-600 hover:underline">{l.nome}</Link> : <span className="font-medium text-gray-900">{l.nome}</span>} <span className="text-gray-500">({l.codigo})</span>
                    {l.alertas.length > 0 && <span className="flex flex-wrap gap-1 mt-1">{l.alertas.map(a => <span key={a} className={`text-xs px-2 py-0.5 rounded-full font-medium ${a.startsWith("Entrou") ? "bg-red-100 text-red-700" : "bg-amber-100 text-amber-700"}`}>{a}</span>)}</span>}
                  </td>
                  <td className="py-3 pr-4 text-gray-600">{(l.cliente?.csm_id && csms.get(l.cliente.csm_id)) || "Sem CSM"}</td>
                  <td className="py-3 pr-4 whitespace-nowrap text-gray-900 tabular-nums"><span aria-hidden className="inline-block h-2 w-2 rounded-full mr-1.5" style={{ background: CORES_BANDA[l.atual.banda] }} />{n(l.atual.score)} <span className="text-gray-500">{ROTULO_BANDA[l.atual.banda]}</span></td>
                  <td className="py-3 pr-4 text-gray-600 tabular-nums">{l.dif == null ? "—" : l.dif === 0 ? "igual" : `${l.dif > 0 ? "+" : "−"}${n(Math.abs(l.dif))}`}</td>
                  <td className="py-3 pr-4 text-gray-600">{(l.antes && maiorQueda(l.atual, l.antes)) ?? "—"}</td>
                  <td className="py-3 text-right"><button type="button" onClick={() => aoVer(l.codigo)} aria-label={`Ver a evolução de ${l.nome}`} className="text-blue-600 hover:underline whitespace-nowrap">Ver evolução</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        {lista.length > limite && <button type="button" onClick={() => setLimite(limite + POR_VEZ)} className={`${BOTAO_SECUNDARIO} mt-4`}>Mostrar mais ({n(lista.length - limite)})</button>}
      </Quadro>
    </>
  );
}

function Evolucao({ dados, codigo, aoEscolher }: { dados: Dados; codigo: string; aoEscolher: (codigo?: string) => void }) {
  const [busca, setBusca] = useState("");
  const termo = simples(busca.trim());
  const achadas = termo ? dados.centrais.filter(c => simples(c.nome).includes(termo) || c.codigo.includes(termo) || simples(c.rede ?? "").includes(termo)) : [];
  // O código exato vem antes dos parecidos
  achadas.sort((a, b) => Number(b.codigo === termo) - Number(a.codigo === termo));
  const central = dados.centrais.find(c => c.codigo === codigo);
  return (
    <>
      <Quadro titulo="Evolução por central" nota="Uma nota por mês. A do mês corrente é atualizada todo dia às 7h.">
        <input type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar central por nome ou código" aria-label="Buscar central por nome ou código" className={`${CAMPO} w-full sm:w-96`} />
        {termo && (
          <ul className="mt-2 max-h-64 overflow-auto rounded-lg border border-slate-200 divide-y divide-slate-100">
            {achadas.slice(0, 30).map(c => (
              <li key={c.codigo}><button type="button" onClick={() => { aoEscolher(c.codigo); setBusca(""); }} className="w-full text-left px-3 py-2 text-sm text-gray-900 hover:bg-slate-50">
                {c.nome} <span className="text-gray-500">({c.codigo}){c.codigo !== c.codigoRede && c.rede ? ` · filial da rede ${c.rede}` : ""}</span>
              </button></li>
            ))}
            {!achadas.length && <li className="px-3 py-3 text-sm text-gray-500">Nenhuma central com esse nome ou código.</li>}
          </ul>
        )}
        {codigo ? (
          <div className="mt-6">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <h3 className="font-semibold text-gray-900">{central?.nome ?? "Central"} <span className="font-normal text-gray-500">({codigo})</span></h3>
              {central?.cliente && <Link href={`/clients/${central.cliente.id}`} className="text-sm text-blue-600 hover:underline">Abrir perfil</Link>}
            </div>
            <EvolucaoCentral codigo={codigo} codigoRede={central?.codigoRede} />
          </div>
        ) : !termo && <Vazio>Busque uma central para ver a nota dela mês a mês.</Vazio>}
      </Quadro>
      <EvolucaoHealthScore />
    </>
  );
}
