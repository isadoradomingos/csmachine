"use client";

// Aba "Bugs" do perfil da central: bugs do Monday ligados a esta central
// (ou às filiais da rede, quando ela é a matriz). Só leitura.

import { useEffect, useState } from "react";
import {
  carregarBugsDaCentral, contarCentraisPorBug, ultimaSincronizacao, formatarDataHora, carregarLinkMonday,
  corImpacto, ordemImpacto, type Bug, type VinculoBug,
} from "@/lib/bugs";
import { EtiquetaSquad, LinkMonday } from "@/components/ListaBugs";

export default function BugsCentral({ bandeira }: { bandeira: string | null }) {
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [bugs, setBugs] = useState<Bug[]>([]);
  const [vinculos, setVinculos] = useState<VinculoBug[]>([]);
  const [centraisPorBug, setCentraisPorBug] = useState<Map<number, number>>(new Map());
  const [sync, setSync] = useState<string | null>(null);
  const [linkBase, setLinkBase] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      try {
        const [dados, ultima, link] = await Promise.all([carregarBugsDaCentral(bandeira ?? ""), ultimaSincronizacao(), carregarLinkMonday()]);
        const contagem = await contarCentraisPorBug(dados.bugs.map(b => b.item_id));
        if (!ativo) return;
        setBugs(dados.bugs); setVinculos(dados.vinculos); setCentraisPorBug(contagem); setSync(ultima); setLinkBase(link);
      } catch {
        if (ativo) setErro("Não foi possível carregar os bugs agora.");
      } finally {
        if (ativo) setCarregando(false);
      }
    })();
    return () => { ativo = false; };
  }, [bandeira]);

  if (carregando) return <div className="h-40 animate-pulse rounded-xl bg-slate-50" />;
  if (erro) return <p className="text-sm text-red-600">{erro}</p>;

  const codigo = (bandeira ?? "").trim();
  const abertos = bugs.filter(b => b.em_aberto)
    .sort((a, b) => Number(b.fora_do_prazo) - Number(a.fora_do_prazo) || ordemImpacto(a.impacto) - ordemImpacto(b.impacto));
  const limite = new Date(); limite.setDate(limite.getDate() - 30);
  const corrigidos = bugs.filter(b => !b.em_aberto && b.data_correcao && new Date(b.data_correcao) >= limite);
  const foraPrazo = abertos.filter(b => b.fora_do_prazo).length;
  const maisAntigo = Math.max(0, ...abertos.map(b => b.dias_em_aberto ?? 0));
  const filiais = [...new Set(vinculos.filter(v => v.bandeira !== codigo).map(v => v.bandeira))];
  const tickets = (id: number) =>
    [...new Set(vinculos.filter(v => v.bug_item_id === id && v.numero_ticket).map(v => v.numero_ticket as string))].join(", ") || "—";
  // nome do bug com a etiqueta do squad e o link para o Monday
  const nomeBug = (b: Bug) => (
    <div key="n" className="space-y-1">
      <p>{b.nome}</p>
      <div className="flex flex-wrap items-center gap-2"><EtiquetaSquad grupo={b.grupo} /><LinkMonday base={linkBase} id={b.item_id} /></div>
    </div>
  );
  const notificado = (id: number) => vinculos.some(v => v.bug_item_id === id && v.cliente_notificado);

  return (
    <div className="space-y-6">
      <p className="text-xs text-gray-400">
        Dados do Monday, atualizados 2x por dia · última atualização {formatarDataHora(sync)}
        {filiais.length > 0 && <> · inclui filiais {filiais.join(", ")}</>}
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Cartao rotulo="Bugs em aberto" valor={String(abertos.length)} />
        <Cartao rotulo="Fora do prazo" valor={String(foraPrazo)} alerta={foraPrazo > 0} />
        <Cartao rotulo="Mais antigo em aberto" valor={`${maisAntigo} dias`} />
      </div>

      {abertos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-8 text-center">
          <p className="text-sm font-medium text-gray-500">Nenhum bug em aberto ligado a esta central</p>
          <p className="text-xs text-gray-400 mt-1">O vínculo vem dos tickets de suporte com o código da central.</p>
        </div>
      ) : (
        <Tabela
          titulo="Em aberto"
          cabecalho={["Bug", "Impacto", "Status da correção", "Prazo", "Outras centrais"]}
          linhas={abertos.map(b => [
            <div key="b">
              {nomeBug(b)}
              <div className="text-xs text-gray-500 mt-1">{b.modulo ? `Módulo ${b.modulo} · ` : ""}Tickets: {tickets(b.item_id)}</div>
            </div>,
            <Etiqueta key="i" classe={corImpacto(b.impacto)} texto={b.impacto ?? "—"} />,
            b.status_correcao ?? "—",
            <div key="p">
              {b.fora_do_prazo
                ? <Etiqueta classe="bg-red-100 text-red-700" texto="Fora do prazo" />
                : <Etiqueta classe="bg-slate-100 text-slate-600" texto="No prazo" />}
              {b.dias_em_aberto != null && <p className="text-xs text-gray-500 mt-1 whitespace-nowrap">aberto há {b.dias_em_aberto} {b.dias_em_aberto === 1 ? "dia" : "dias"}</p>}
            </div>,
            (centraisPorBug.get(b.item_id) ?? 1) > 1 ? String((centraisPorBug.get(b.item_id) ?? 1) - 1) : "só esta",
          ])}
        />
      )}

      {corrigidos.length > 0 && (
        <Tabela
          titulo="Corrigidos nos últimos 30 dias"
          cabecalho={["Bug", "Impacto", "Corrigido em", "Central avisada"]}
          linhas={corrigidos.map(b => [
            nomeBug(b),
            <Etiqueta key="i" classe={corImpacto(b.impacto)} texto={b.impacto ?? "—"} />,
            b.data_correcao ? new Date(b.data_correcao + "T12:00:00").toLocaleDateString("pt-BR") : "—",
            notificado(b.item_id)
              ? <Etiqueta key="n" classe="bg-green-100 text-green-700" texto="Sim" />
              : <Etiqueta key="n" classe="bg-amber-100 text-amber-700" texto="Ainda não" />,
          ])}
        />
      )}
    </div>
  );
}

function Cartao({ rotulo, valor, alerta }: { rotulo: string; valor: string; alerta?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200/80 p-4">
      <p className="text-xs text-gray-500">{rotulo}</p>
      <p className={`text-2xl font-semibold mt-1 ${alerta ? "text-red-600" : "text-gray-900"}`}>{valor}</p>
    </div>
  );
}

function Etiqueta({ classe, texto }: { classe: string; texto: string }) {
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${classe}`}>{texto}</span>;
}

export function Tabela({ titulo, cabecalho, linhas }: { titulo: string; cabecalho: string[]; linhas: React.ReactNode[][] }) {
  return (
    <div>
      <h4 className="text-sm font-medium text-gray-900 mb-2">{titulo}</h4>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-gray-500 border-b border-slate-200">
              {cabecalho.map(c => <th key={c} className="py-2 pr-4 font-medium">{c}</th>)}
            </tr>
          </thead>
          <tbody>
            {linhas.map((l, i) => (
              <tr key={i} className="border-b border-slate-100 align-top">
                {l.map((c, j) => <td key={j} className={`py-2.5 pr-4 ${j === 0 ? "text-gray-900 min-w-[220px]" : "text-gray-600"}`}>{c}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
