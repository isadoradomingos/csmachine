"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { dataLonga, diaMes, nomeDia, paraTexto, rotuloSemana, segundaDaSemana, somarDias } from "@/lib/semana";
import MenuLateral from "@/components/MenuLateral";
import LogoInicio from "@/components/LogoInicio";
import SeletorArea, { type Area } from "@/components/SeletorArea";
import ListaDia from "@/components/planejamento/ListaDia";
import BotaoCheckout from "@/components/planejamento/BotaoCheckout";
import ModalTarefa from "@/components/planejamento/ModalTarefa";
import { porOrdem, type CamposTarefa, type Pessoa, type Tarefa } from "@/components/planejamento/tipos";

const PAGINA = 1000; // máximo de linhas que o Supabase devolve por vez

// Todas as tarefas da semana (de todo mundo).
async function buscarSemana(segunda: string): Promise<Tarefa[] | null> {
  const todas: Tarefa[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabase
      .from("planejamento_itens")
      .select("id, user_id, data, titulo, descricao, feito, ordem, cor, created_at")
      .gte("data", segunda)
      .lte("data", somarDias(segunda, 6))
      .order("id")
      .range(de, de + PAGINA - 1);
    if (error) return null;
    todas.push(...(data as Tarefa[]));
    if (data.length < PAGINA) return todas;
  }
}

export default function PlanejamentoPage() {
  const router = useRouter();
  const [eu, setEu] = useState<string | null>(null);
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [areas, setAreas] = useState<Area[]>([]);
  const [area, setArea] = useState(""); // filtro da equipe; "" = todas as áreas
  const [hoje, setHoje] = useState("");
  const [semana, setSemana] = useState(""); // segunda-feira da semana na tela
  const [visao, setVisao] = useState<"minha" | "equipe" | string>("minha"); // ou o id de uma pessoa
  const [tarefas, setTarefas] = useState<Tarefa[]>([]);
  const [semanaCarregada, setSemanaCarregada] = useState("");
  const [erro, setErro] = useState("");
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [aberta, setAberta] = useState<Tarefa | null>(null);
  const semanaAtual = useRef("");

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/login"); return; }
      const [{ data: perfis }, { data: listaAreas }] = await Promise.all([
        supabase.from("profiles").select("id, full_name, area_id, ativo").order("full_name"),
        supabase.from("areas").select("id, nome, grupo, ordem").eq("ativo", true).order("ordem"),
      ]);
      if (!ativo) return;
      const lista = (perfis ?? []) as (Pessoa & { ativo: boolean | null })[];
      setPessoas(lista.filter(p => p.ativo !== false));
      setAreas((listaAreas ?? []) as Area[]);
      setArea(lista.find(p => p.id === user.id)?.area_id ?? "");
      const agora = paraTexto(new Date());
      setHoje(agora);
      setSemana(segundaDaSemana(agora));
      setEu(user.id);
    })();
    return () => { ativo = false; };
  }, [router]);

  const carregar = useCallback(async (segunda: string) => {
    const lista = await buscarSemana(segunda);
    if (semanaAtual.current !== segunda) return; // a pessoa já trocou de semana
    if (lista) { setTarefas(lista); setErro(""); }
    else setErro("Não foi possível carregar o planejamento. Recarregue a página.");
    setSemanaCarregada(segunda);
  }, []);

  useEffect(() => {
    if (!semana) return;
    semanaAtual.current = semana;
    // carregar() é async; o setState acontece depois do await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar(semana);
    // Ao voltar para a aba do navegador, busca o que a equipe mudou nesse meio-tempo.
    const aoVoltar = () => { setHoje(paraTexto(new Date())); carregar(semana); };
    window.addEventListener("focus", aoVoltar);
    return () => window.removeEventListener("focus", aoVoltar);
  }, [semana, carregar]);

  const fecharModal = useCallback(() => setAberta(null), []);

  function mudarSemana(nova: string) {
    if (nova === semana) return;
    setTarefas([]);
    setSemana(nova);
  }

  // Mostra na hora e grava; se o banco recusar, avisa e recarrega o que está valendo.
  async function alterar(id: string, campos: Partial<Tarefa>): Promise<boolean> {
    setErro("");
    setTarefas(ts => ts.map(t => (t.id === id ? { ...t, ...campos } : t)));
    const { data, error } = await supabase.from("planejamento_itens").update(campos).eq("id", id).select("id");
    if (error || !data?.length) {
      await carregar(semanaAtual.current);
      setErro("Não foi possível salvar a alteração. Tente de novo.");
      return false;
    }
    return true;
  }

  const fimDoDia = (dia: string, menos?: string) =>
    Math.max(0, ...tarefas.filter(t => t.user_id === eu && t.data === dia && t.id !== menos).map(t => t.ordem)) + 1;

  // Abre o quadro em branco; a tarefa só é gravada em "Adicionar".
  const abrirNova = (dia: string) =>
    setAberta({ id: "", user_id: eu!, data: dia, titulo: "", descricao: null, feito: false, ordem: 0, cor: null, created_at: "" });

  async function criar(campos: CamposTarefa): Promise<boolean> {
    const { data, error } = await supabase
      .from("planejamento_itens")
      .insert({ ...campos, user_id: eu, ordem: fimDoDia(campos.data) })
      .select("id, user_id, data, titulo, descricao, feito, ordem, cor, created_at")
      .single();
    if (error || !data) return false;
    const nova = data as Tarefa;
    if (semanaAtual.current === segundaDaSemana(nova.data)) setTarefas(ts => [...ts.filter(t => t.id !== nova.id), nova]);
    return true;
  }

  async function excluir(id: string) {
    setErro("");
    setAberta(null);
    setTarefas(ts => ts.filter(t => t.id !== id));
    const { error } = await supabase.from("planejamento_itens").delete().eq("id", id);
    if (error) {
      await carregar(semanaAtual.current);
      setErro("Não foi possível excluir a tarefa. Tente de novo.");
    }
  }

  function soltar(dia: string, posicao: number) {
    const tarefa = tarefas.find(t => t.id === arrastando);
    setArrastando(null);
    if (!tarefa || tarefa.user_id !== eu) return;
    const outras = tarefas.filter(t => t.user_id === eu && t.data === dia && t.id !== tarefa.id).sort(porOrdem);
    const antes = outras[posicao - 1]?.ordem;
    const depois = outras[posicao]?.ordem;
    const ordem =
      antes === undefined && depois === undefined ? 1
      : antes === undefined ? depois! - 1
      : depois === undefined ? antes + 1
      : (antes + depois) / 2;
    alterar(tarefa.id, { data: dia, ordem });
  }

  const nomeDe = (id: string) => pessoas.find(p => p.id === id)?.full_name ?? "Alguém da equipe";

  const pessoaVista = visao === "minha" ? eu : visao === "equipe" ? null : visao;
  const minhaSemana = pessoaVista === eu;
  const comTarefa = new Set(tarefas.map(t => t.user_id));
  // Em uma área aparece todo mundo dela; em "Todas as áreas", só quem planejou algo.
  const equipe = pessoas
    .filter(p => (area ? p.area_id === area : comTarefa.has(p.id) || p.id === eu))
    .sort((a, b) => (a.id === eu ? -1 : b.id === eu ? 1 : a.full_name.localeCompare(b.full_name, "pt-BR")));
  const idsEquipe = new Set(equipe.map(p => p.id));
  // Uma tarefa passada para outra semana sai da tela na hora.
  const visiveis = tarefas.filter(t =>
    segundaDaSemana(t.data) === semana && (pessoaVista ? t.user_id === pessoaVista : idsEquipe.has(t.user_id)));

  // Segunda a sexta; sábado e domingo só quando têm tarefa.
  const dias = semana
    ? [0, 1, 2, 3, 4, 5, 6].map(i => somarDias(semana, i)).filter((d, i) => i < 5 || visiveis.some(t => t.data === d))
    : [];
  const carregando = !eu || semanaCarregada !== semana;
  const feitas = visiveis.filter(t => t.feito).length;

  const lista = {
    arrastando,
    aoArrastar: setArrastando,
    aoSoltar: soltar,
    aoAbrir: setAberta,
    aoMarcar: (t: Tarefa) => alterar(t.id, { feito: !t.feito }),
  };

  const botaoVisao = (ativo: boolean) =>
    `px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors ${ativo ? "bg-blue-600 text-white" : "text-gray-600 hover:bg-slate-100"}`;
  const botaoSemana = "h-9 min-w-9 px-2 rounded-lg border border-slate-200 bg-white text-sm text-gray-600 hover:bg-slate-50";

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-800">
      <header className="lg:hidden sticky top-0 z-40 bg-white dark:bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center gap-2">
        <MenuLateral />
        <LogoInicio />
      </header>

      <main className="max-w-[1500px] mx-auto px-4 sm:px-6 py-8 space-y-5">
        <div>
          <h1 className="text-2xl font-semibold text-gray-900 dark:text-white">Planejamento semanal</h1>
          <p className="text-sm text-gray-500 dark:text-slate-400 mt-1">
            Organize as tarefas da sua semana por dia. Todo mundo vê o planejamento de todos; cada um altera só o seu.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex gap-1 rounded-xl border border-slate-200 bg-white p-1">
            <button type="button" aria-pressed={visao === "minha"} onClick={() => setVisao("minha")} className={botaoVisao(visao === "minha")}>Minha semana</button>
            <button type="button" aria-pressed={visao === "equipe"} onClick={() => setVisao("equipe")} className={botaoVisao(visao === "equipe")}>Equipe toda</button>
          </div>
          {visao === "equipe" && (
            <div className="w-56 bg-white rounded-lg" aria-label="Área da equipe">
              <SeletorArea areas={areas} value={area} onChange={setArea} vazio="Todas as áreas" />
            </div>
          )}
          <div className="flex items-center gap-2 sm:ml-auto">
            {semana && semana !== segundaDaSemana(hoje) && (
              <button type="button" onClick={() => mudarSemana(segundaDaSemana(hoje))} className={`${botaoSemana} px-3`}>Esta semana</button>
            )}
            <button type="button" aria-label="Semana anterior" onClick={() => semana && mudarSemana(somarDias(semana, -7))} className={botaoSemana}>‹</button>
            <span className="min-w-32 text-center text-sm font-medium text-gray-900 dark:text-white">{semana && rotuloSemana(semana)}</span>
            <button type="button" aria-label="Próxima semana" onClick={() => semana && mudarSemana(somarDias(semana, 7))} className={botaoSemana}>›</button>
          </div>
        </div>

        {erro && <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">{erro}</p>}

        {carregando ? (
          <p className="text-sm text-slate-400 py-10 text-center">Carregando...</p>
        ) : pessoaVista ? (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500 dark:text-slate-400">
              {!minhaSemana && (
                <>
                  <button type="button" onClick={() => setVisao("equipe")} className="hover:text-gray-700 dark:hover:text-white">← Equipe toda</button>
                  <span className="font-semibold text-gray-900 dark:text-white">Semana de {nomeDe(pessoaVista)}</span>
                </>
              )}
              <span>{visiveis.length === 0 ? "Nenhuma tarefa nesta semana" : `${feitas} de ${visiveis.length} ${visiveis.length === 1 ? "tarefa concluída" : "tarefas concluídas"}`}</span>
            </div>
            <div className="overflow-x-auto pb-2">
              <div className="grid gap-3 md:grid-cols-[repeat(var(--dias),minmax(9rem,1fr))]" style={{ "--dias": dias.length } as React.CSSProperties}>
                {dias.map(d => (
                  <section key={d} aria-label={dataLonga(d)} className={`flex flex-col rounded-2xl border bg-white dark:bg-slate-50 p-3 md:min-h-[55vh] ${d === hoje ? "border-blue-400 ring-1 ring-blue-400" : "border-slate-200"}`}>
                    <h2 className="flex items-baseline justify-between gap-2 px-1 pb-3">
                      <span className={`text-sm font-semibold capitalize ${d === hoje ? "text-blue-600" : "text-gray-900"}`}>{nomeDia(d)}</span>
                      <span className="text-xs text-gray-400">{d === hoje ? "hoje · " : ""}{diaMes(d)}</span>
                    </h2>
                    <ListaDia dia={d} tarefas={visiveis} editavel={minhaSemana} className="flex-1" {...lista}>
                      {minhaSemana
                        ? (
                          <button
                            type="button"
                            onClick={() => abrirNova(d)}
                            aria-label={`Adicionar tarefa em ${dataLonga(d)}`}
                            className="w-full rounded-lg px-2.5 py-2 text-left text-sm text-gray-400 hover:bg-slate-100 hover:text-gray-700 transition-colors"
                          >
                            + Adicionar
                          </button>
                        )
                        : !visiveis.some(t => t.data === d) && <p className="px-1 text-xs text-gray-400">Nada planejado</p>}
                    </ListaDia>
                    {minhaSemana && visiveis.some(t => t.data === d) && (
                      <BotaoCheckout dia={d} tarefas={visiveis.filter(t => t.data === d)} />
                    )}
                  </section>
                ))}
              </div>
            </div>
          </>
        ) : equipe.length === 0 ? (
          <p className="text-sm text-gray-500 dark:text-slate-400 py-10 text-center">Ninguém cadastrado nesta área.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white dark:bg-slate-50">
            <table className="w-full min-w-[900px] table-fixed border-collapse">
              <thead>
                <tr className="border-b border-slate-200">
                  <th scope="col" className="w-44 px-4 py-3 text-left text-xs font-semibold text-gray-500">Pessoa</th>
                  {dias.map(d => (
                    <th key={d} scope="col" className={`px-2 py-3 text-left text-xs font-semibold ${d === hoje ? "text-blue-600" : "text-gray-500"}`}>
                      <span className="capitalize">{nomeDia(d)}</span> <span className="font-normal">{diaMes(d)}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {equipe.map(p => {
                  const dela = visiveis.filter(t => t.user_id === p.id);
                  return (
                    <tr key={p.id} className="border-b border-slate-100 last:border-0 align-top">
                      <th scope="row" className="px-4 py-3 text-left font-normal">
                        <button type="button" onClick={() => setVisao(p.id === eu ? "minha" : p.id)} title="Ver a semana desta pessoa" className="text-sm font-medium text-gray-900 hover:text-blue-600 text-left">
                          {p.full_name}{p.id === eu && <span className="text-gray-400 font-normal"> (você)</span>}
                        </button>
                        <span className="block text-xs text-gray-400 mt-0.5">
                          {dela.length ? `${dela.filter(t => t.feito).length} de ${dela.length} concluídas` : "Nada planejado"}
                        </span>
                      </th>
                      {dias.map(d => (
                        <td key={d} className="h-px px-1.5 py-2">
                          <ListaDia dia={d} tarefas={dela} editavel={p.id === eu} className="h-full min-h-10 p-1" {...lista} />
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>

      {aberta && (
        <ModalTarefa
          key={aberta.id || `nova-${aberta.data}`}
          tarefa={aberta}
          dono={nomeDe(aberta.user_id)}
          editavel={aberta.user_id === eu}
          aoFechar={fecharModal}
          aoExcluir={() => excluir(aberta.id)}
          aoSalvar={async campos => {
            const mudouDia = campos.data !== aberta.data;
            const ok = !aberta.id
              ? await criar(campos)
              : await alterar(aberta.id, mudouDia ? { ...campos, ordem: fimDoDia(campos.data, aberta.id) } : campos);
            if (ok) setAberta(null);
            return ok;
          }}
        />
      )}
    </div>
  );
}
