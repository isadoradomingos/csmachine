"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase, usuarioAtual } from "@/lib/supabase";
import Pagina, { TituloPagina, Segmentos } from "@/components/Pagina";
import { fetchAdmin } from "@/lib/fetchAdmin";
import { dataLonga, diaMes, nomeDia, paraTexto, rotuloSemana, segundaDaSemana, somarDias } from "@/lib/semana";
import SeletorArea, { type Area } from "@/components/SeletorArea";
import ListaDia from "@/components/planejamento/ListaDia";
import BarraAgenda from "@/components/planejamento/BarraAgenda";
import BotaoCheckout from "@/components/planejamento/BotaoCheckout";
import ModalTarefa from "@/components/planejamento/ModalTarefa";
import { porOrdem, posicionar, type CamposTarefa, type Central, type Conexao, type Pessoa, type Tarefa } from "@/components/planejamento/tipos";

const COLUNAS = "id, user_id, data, titulo, descricao, feito, ordem, cor, centrais, google_evento_id, recorrente, privado, oculto, hora, hora_fim, created_at";
const INTERVALO_AGENDA = 60_000; // não lê a mesma semana da agenda mais de uma vez por minuto

// Resposta da volta do Google (/api/agenda/retorno).
const AVISOS_AGENDA: Record<string, string> = {
  negado: "A agenda não foi conectada: faltou autorizar a leitura no Google.",
  conta: "Conecte a agenda do mesmo e-mail que você usa no CRM.",
  erro: "Não foi possível conectar a agenda. Tente de novo.",
};

const PAGINA = 1000; // máximo de linhas que o Supabase devolve por vez

// Todas as tarefas e reuniões da semana (de todo mundo). O link das reuniões e o
// título verdadeiro das privadas só vêm nas da própria pessoa.
async function buscarSemana(segunda: string): Promise<Tarefa[] | null> {
  const todas: Tarefa[] = [];
  for (let de = 0; ; de += PAGINA) {
    const { data, error } = await supabase
      .from("planejamento_itens")
      .select(`${COLUNAS}, planejamento_privado(titulo, link)`)
      .gte("data", segunda)
      .lte("data", somarDias(segunda, 6))
      .order("id")
      .range(de, de + PAGINA - 1);
    if (error) return null;
    type Linha = Tarefa & { planejamento_privado: { titulo: string; link: string | null } | null };
    todas.push(...(data as unknown as Linha[]).map(({ planejamento_privado: p, ...t }) => (p ? { ...t, ...p } : t)));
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
  const [pronto, setPronto] = useState(false); // pessoas, áreas e agendas carregadas
  const [semanaCarregada, setSemanaCarregada] = useState("");
  const [erro, setErro] = useState("");
  const [avisoAgenda, setAvisoAgenda] = useState("");
  const [arrastando, setArrastando] = useState<string | null>(null);
  const [aberta, setAberta] = useState<Tarefa | null>(null);
  const [conexoes, setConexoes] = useState<Conexao[] | null>(null); // null = ainda não carregou
  const [centrais, setCentrais] = useState<Record<string, Central>>({}); // as ligadas às tarefas da tela
  const centraisPedidas = useRef(new Set<string>());
  const semanaAtual = useRef("");
  const agendaLida = useRef<Record<string, number>>({});

  useEffect(() => {
    let ativo = true;
    (async () => {
      const user = await usuarioAtual();
      if (!user) { router.push("/login"); return; }
      // A semana já começa a carregar enquanto as pessoas e áreas chegam.
      const agora = paraTexto(new Date());
      setEu(user.id);
      setHoje(agora);
      setSemana(segundaDaSemana(agora));
      const [{ data: perfis }, { data: listaAreas }, { data: agendas }] = await Promise.all([
        supabase.from("profiles").select("id, full_name, area_id, ativo").order("full_name"),
        supabase.from("areas").select("id, nome, grupo, ordem").eq("ativo", true).order("ordem"),
        supabase.from("agenda_conexoes").select("user_id, mostrar_recorrentes, precisa_reconectar"),
      ]);
      if (!ativo) return;
      const lista = (perfis ?? []) as (Pessoa & { ativo: boolean | null })[];
      setPessoas(lista.filter(p => p.ativo !== false));
      setAreas((listaAreas ?? []) as Area[]);
      setConexoes(agendas as Conexao[] | null);
      const retorno = new URLSearchParams(window.location.search).get("agenda");
      if (retorno) {
        setAvisoAgenda(AVISOS_AGENDA[retorno] ?? "");
        window.history.replaceState(null, "", window.location.pathname);
      }
      setArea(lista.find(p => p.id === user.id)?.area_id ?? "");
      setPronto(true);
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

  // Traz da agenda a semana na tela e mostra o que mudou.
  const lerAgenda = useCallback(async (segunda: string) => {
    if (Date.now() - (agendaLida.current[segunda] ?? 0) < INTERVALO_AGENDA) return;
    agendaLida.current[segunda] = Date.now();
    const r = await fetchAdmin("/api/agenda/sincronizar", { semana: segunda }).catch(() => null);
    if (r?.ok) { setAvisoAgenda(""); if (semanaAtual.current === segunda) await carregar(segunda); }
    else if (r?.status === 409) setConexoes(cs => cs?.map(c => (c.user_id === eu ? { ...c, precisa_reconectar: true } : c)) ?? null);
    else setAvisoAgenda("Não foi possível atualizar sua agenda agora. As reuniões podem estar desatualizadas.");
  }, [carregar, eu]);

  const minhaConexao = conexoes?.find(c => c.user_id === eu) ?? null;
  const agendaAtiva = !!minhaConexao && !minhaConexao.precisa_reconectar;

  useEffect(() => {
    if (!semana || !agendaAtiva) return;
    // lerAgenda() é async; o setState acontece depois do await.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    lerAgenda(semana);
    const aoVoltar = () => lerAgenda(semana);
    window.addEventListener("focus", aoVoltar);
    return () => window.removeEventListener("focus", aoVoltar);
  }, [semana, agendaAtiva, lerAgenda]);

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

  // Nome e código das centrais que aparecem nas tarefas (só delas, não a base toda).
  useEffect(() => {
    const novas = [...new Set(tarefas.flatMap(t => t.centrais))].filter(id => !centraisPedidas.current.has(id));
    for (let i = 0; i < novas.length; i += 100) {
      const lote = novas.slice(i, i + 100);
      lote.forEach(id => centraisPedidas.current.add(id));
      supabase.from("clients").select("id, marca, bandeira").in("id", lote).then(({ data, error }) => {
        if (error) lote.forEach(id => centraisPedidas.current.delete(id)); // tenta de novo na próxima leitura
        else setCentrais(cs => ({ ...cs, ...Object.fromEntries((data as Central[]).map(c => [c.id, c])) }));
      });
    }
  }, [tarefas]);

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
    setAberta({ id: "", user_id: eu!, data: dia, titulo: "", descricao: null, feito: false, ordem: 0, cor: null, centrais: [], created_at: "" });

  async function criar(campos: CamposTarefa): Promise<boolean> {
    const { data, error } = await supabase
      .from("planejamento_itens")
      .insert({ ...campos, user_id: eu, ordem: fimDoDia(campos.data) })
      .select(COLUNAS)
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

  // Evento da agenda não é apagado, só escondido: apagado, ele voltaria na próxima leitura da agenda.
  function remover(t: Tarefa) {
    if (!t.google_evento_id) { excluir(t.id); return; }
    setAberta(null);
    alterar(t.id, { oculto: true });
  }

  async function mudarDailies(mostrar: boolean) {
    const trocar = (v: boolean) => setConexoes(cs => cs?.map(c => (c.user_id === eu ? { ...c, mostrar_recorrentes: v } : c)) ?? null);
    trocar(mostrar);
    const { error } = await supabase.from("agenda_conexoes").update({ mostrar_recorrentes: mostrar }).eq("user_id", eu!);
    if (error) { trocar(!mostrar); setErro("Não foi possível salvar a alteração. Tente de novo."); }
  }

  // Quem desligou os eventos de todo dia não os mostra nem para si nem para a equipe.
  const semDailies = new Set((conexoes ?? []).filter(c => !c.mostrar_recorrentes).map(c => c.user_id));
  const naTela = tarefas.filter(t => !t.oculto && (!t.recorrente || !semDailies.has(t.user_id)));

  function soltar(dia: string, posicao: number) {
    const tarefa = tarefas.find(t => t.id === arrastando);
    setArrastando(null);
    if (!tarefa || tarefa.user_id !== eu || (tarefa.google_evento_id && tarefa.data !== dia)) return;
    const outras = naTela.filter(t => t.user_id === eu && t.data === dia && t.id !== tarefa.id).sort(porOrdem);
    for (const { id, ordem } of posicionar(tarefa.id, outras, posicao)) {
      alterar(id, id === tarefa.id && tarefa.data !== dia ? { data: dia, ordem } : { ordem });
    }
  }

  const nomeDe = (id: string) => pessoas.find(p => p.id === id)?.full_name ?? "Alguém da equipe";

  const pessoaVista = visao === "minha" ? eu : visao === "equipe" ? null : visao;
  const minhaSemana = pessoaVista === eu;
  const comTarefa = new Set(naTela.map(t => t.user_id));
  // Em uma área aparece todo mundo dela; em "Todas as áreas", só quem planejou algo.
  const equipe = pessoas
    .filter(p => (area ? p.area_id === area : comTarefa.has(p.id) || p.id === eu))
    .sort((a, b) => (a.id === eu ? -1 : b.id === eu ? 1 : a.full_name.localeCompare(b.full_name, "pt-BR")));
  const idsEquipe = new Set(equipe.map(p => p.id));
  // Uma tarefa passada para outra semana sai da tela na hora.
  const visiveis = naTela.filter(t =>
    segundaDaSemana(t.data) === semana && (pessoaVista ? t.user_id === pessoaVista : idsEquipe.has(t.user_id)));

  // Segunda a sexta; sábado e domingo só quando têm tarefa.
  const dias = semana
    ? [0, 1, 2, 3, 4, 5, 6].map(i => somarDias(semana, i)).filter((d, i) => i < 5 || visiveis.some(t => t.data === d))
    : [];
  const carregando = !pronto || semanaCarregada !== semana;
  const removidos = minhaSemana ? tarefas.filter(t => t.oculto && t.user_id === eu && segundaDaSemana(t.data) === semana) : [];
  const feitas = visiveis.filter(t => t.feito).length;

  const lista = {
    centrais,
    arrastando,
    aoArrastar: setArrastando,
    aoSoltar: soltar,
    aoAbrir: setAberta,
    aoMarcar: (t: Tarefa) => alterar(t.id, { feito: !t.feito }),
  };

  const botaoSemana = "h-9 min-w-9 px-2 rounded-lg border border-slate-200 bg-cartao text-sm text-gray-600 hover:bg-slate-50";

  return (
    <Pagina larga>
        <TituloPagina titulo="Planejamento semanal" descricao="Organize as tarefas da sua semana por dia." />

        <div className="flex flex-wrap items-center gap-3">
          <Segmentos rotulo="Visão" valor={visao} aoMudar={setVisao} opcoes={[{ valor: "minha", texto: "Minha semana" }, { valor: "equipe", texto: "Equipe toda" }]} />
          {visao === "equipe" && (
            <div className="w-56 bg-cartao rounded-lg" aria-label="Área da equipe">
              <SeletorArea areas={areas} value={area} onChange={setArea} vazio="Todas as áreas" />
            </div>
          )}
          <div className="flex items-center gap-2 sm:ml-auto">
            {semana && semana !== segundaDaSemana(hoje) && (
              <button type="button" onClick={() => mudarSemana(segundaDaSemana(hoje))} className={`${botaoSemana} px-3`}>Esta semana</button>
            )}
            <button type="button" aria-label="Semana anterior" onClick={() => semana && mudarSemana(somarDias(semana, -7))} className={botaoSemana}>‹</button>
            <span className="min-w-32 text-center text-sm font-medium text-gray-900">{semana && rotuloSemana(semana)}</span>
            <button type="button" aria-label="Próxima semana" onClick={() => semana && mudarSemana(somarDias(semana, 7))} className={botaoSemana}>›</button>
          </div>
        </div>

        {erro && <p role="alert" className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5">{erro}</p>}

        {avisoAgenda && <p role="status" className="text-sm text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-4 py-2.5">{avisoAgenda}</p>}

        {visao === "minha" && conexoes && (
          <BarraAgenda
            conexao={minhaConexao}
            aoMudarDailies={mudarDailies}
            aoDesconectar={() => {
              agendaLida.current = {};
              setConexoes(cs => cs?.filter(c => c.user_id !== eu) ?? null);
              setTarefas(ts => ts.filter(t => t.user_id !== eu || !t.google_evento_id));
            }}
          />
        )}

        {carregando ? (
          <p className="text-sm text-slate-400 py-10 text-center">Carregando...</p>
        ) : pessoaVista ? (
          <>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-gray-500">
              {!minhaSemana && (
                <>
                  <button type="button" onClick={() => setVisao("equipe")} className="hover:text-gray-700">← Equipe toda</button>
                  <span className="font-semibold text-gray-900">Semana de {nomeDe(pessoaVista)}</span>
                </>
              )}
              <span>{visiveis.length === 0 ? "Nenhuma tarefa nesta semana" : `${feitas} de ${visiveis.length} ${visiveis.length === 1 ? "tarefa concluída" : "tarefas concluídas"}`}</span>
              {removidos.length > 0 && (
                <span>
                  · {removidos.length} {removidos.length === 1 ? "evento removido" : "eventos removidos"}{" "}
                  <button type="button" onClick={() => removidos.forEach(t => alterar(t.id, { oculto: false }))} className="font-medium text-blue-600 hover:underline">Restaurar</button>
                </span>
              )}
            </div>
            <div className="overflow-x-auto pb-2">
              <div className="grid gap-3 md:grid-cols-[repeat(var(--dias),minmax(9rem,1fr))]" style={{ "--dias": dias.length } as React.CSSProperties}>
                {dias.map(d => (
                  <section key={d} aria-label={dataLonga(d)} className={`flex flex-col rounded-2xl border bg-cartao p-3 md:min-h-[55vh] ${d === hoje ? "border-blue-400 ring-1 ring-blue-400" : "border-slate-200"}`}>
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
                      <BotaoCheckout dia={d} tarefas={visiveis.filter(t => t.data === d)} centrais={centrais} />
                    )}
                  </section>
                ))}
              </div>
            </div>
          </>
        ) : equipe.length === 0 ? (
          <p className="text-sm text-gray-500 py-10 text-center">Ninguém cadastrado nesta área.</p>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-cartao">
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
      

      {aberta && (
        <ModalTarefa
          key={aberta.id || `nova-${aberta.data}`}
          tarefa={aberta}
          centrais={centrais}
          dono={nomeDe(aberta.user_id)}
          editavel={aberta.user_id === eu}
          aoFechar={fecharModal}
          aoExcluir={() => remover(aberta)}
          aoSalvar={async campos => {
            const mudouDia = campos.data !== aberta.data;
            const { descricao, feito, cor, centrais } = campos;
            const ok = !aberta.id
              ? await criar(campos)
              // Da reunião só vai o que é do CRM; o título de uma privada não pode ir para a tabela que todos leem.
              : aberta.google_evento_id ? await alterar(aberta.id, { descricao, feito, cor, centrais })
              : await alterar(aberta.id, mudouDia ? { ...campos, ordem: fimDoDia(campos.data, aberta.id) } : campos);
            if (ok) setAberta(null);
            return ok;
          }}
        />
      )}
    </Pagina>
  );
}
