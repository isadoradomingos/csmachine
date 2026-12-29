"use client";

import { useState } from "react";
import Link from "next/link";
import {
  daAba, fmtData, fmtDias, fmtNum, fmtMes, ordenar, rotuloTipo, satisfacaoDe, SATISFACOES, temAlerta, type AbaLista, type Migrado,
} from "@/lib/migrados";
import { Segmentos } from "@/components/Pagina";
import { buscarClientes } from "@/lib/busca";
import { Alerta, BarraPct, Etapa, Satisfacao, explicaProjecao, origemPrevisao } from "@/components/migrados/pecas";

type Coluna = {
  id: string; titulo: string;
  valor: (c: Migrado) => string | number | null; // para ordenar
  celula: (c: Migrado) => React.ReactNode;
  abas?: AbaLista[]; // sem isto aparece em todas
};

const ATIVAS: AbaLista[] = ["todos", "cs"];
const SEM_PERDIDOS: AbaLista[] = ["todos", "onboarding", "cs"];
const nota = (t: React.ReactNode) => <span className="block text-xs text-gray-400">{t}</span>;

function colunas(mes: string): Coluna[] {
  return [
    { id: "etapa", titulo: "Etapa", abas: SEM_PERDIDOS, valor: c => (c.fase === "CS" ? 999 : c.ordem_etapa), celula: c => <Etapa c={c} /> },
    {
      id: "alertas", titulo: "Alertas", abas: SEM_PERDIDOS, valor: c => c.alertas.length,
      celula: c => (c.alertas.length ? <span className="flex w-52 flex-wrap gap-1">{c.alertas.map(a => <Alerta key={a} texto={a} />)}</span> : "—"),
    },
    { id: "perda", titulo: "Tipo de perda", abas: ["perdidos"], valor: c => c.tipo_perda, celula: c => c.tipo_perda },
    {
      id: "satisfacao", titulo: "Satisfação", abas: SEM_PERDIDOS,
      valor: c => (c.satisfacao ? -SATISFACOES.indexOf(satisfacaoDe(c)) : null), celula: c => <Satisfacao c={c} />,
    },
    {
      id: "pct", titulo: "% do previsto", abas: ATIVAS, valor: c => c.atingimento_lista,
      celula: c => <span title={explicaProjecao(c)}><BarraPct valor={c.atingimento_lista} />{c.base_atingimento_lista && nota(`pelo ${c.base_atingimento_lista === "projeção" ? "ritmo do mês" : "último mês fechado"}`)}</span>,
    },
    {
      id: "projecao", titulo: `Projeção de ${mes}`, abas: ATIVAS, valor: c => c.projecao_mes_atual,
      celula: c => (c.data_ativacao ? <>{fmtNum(c.projecao_mes_atual)}{nota(`até agora: ${fmtNum(c.finalizadas_mes_atual)}`)}</> : "—"),
    },
    {
      id: "previsto", titulo: "Previsto/mês", valor: c => c.previsao,
      celula: c => (c.previsao == null ? <span className="text-gray-400">Sem previsão</span> : <span title={origemPrevisao(c)}>{fmtNum(c.previsao)}{nota(c.fonte_previsao === "CS" ? "pelo CS" : "por Vendas")}</span>),
    },
    {
      id: "parado", titulo: "Último avanço", abas: ["todos", "onboarding"], valor: c => c.dias_desde_ultimo_marco,
      celula: c => (c.dias_desde_ultimo_marco == null ? "—" : (
        <span className={c.dias_desde_ultimo_marco > 30 ? "text-red-600" : c.dias_desde_ultimo_marco > 15 ? "text-amber-700" : ""}>
          há {fmtDias(c.dias_desde_ultimo_marco)}{nota(c.ultimo_marco)}
        </span>
      )),
    },
    { id: "ativacao", titulo: "Ativação", abas: SEM_PERDIDOS, valor: c => c.data_ativacao, celula: c => (c.data_ativacao ? fmtData(c.data_ativacao) : <span className="text-gray-400">Não ativado</span>) },
    { id: "resp", titulo: "Responsável CO", abas: ["onboarding"], valor: c => c.responsavel_co, celula: c => c.responsavel_co ?? "—" },
    { id: "percepcao", titulo: "Percepção", abas: ["onboarding"], valor: c => c.percepcao_cliente, celula: c => c.percepcao_cliente ?? "—" },
    { id: "venda", titulo: "Venda", abas: ["perdidos"], valor: c => c.data_venda, celula: c => fmtData(c.data_venda) },
    { id: "ultima", titulo: "Última etapa", abas: ["perdidos"], valor: c => c.ultima_etapa_alcancada, celula: c => c.ultima_etapa_alcancada ?? "—" },
    { id: "motivo", titulo: "Motivo", abas: ["perdidos"], valor: c => c.motivo_cancelamento, celula: c => c.motivo_cancelamento ?? "—" },
    { id: "saida", titulo: "Data aproximada", abas: ["perdidos"], valor: c => c.data_cancelamento_aprox, celula: c => fmtData(c.data_cancelamento_aprox) },
    { id: "operacao", titulo: "Operação e plano", valor: c => c.operacao, celula: c => <>{c.operacao ?? "—"}{nota(c.plano)}</> },
    { id: "tipo", titulo: "Tipo de migração", valor: c => rotuloTipo(c.tipo_migracao), celula: c => rotuloTipo(c.tipo_migracao) },
  ];
}

export default function ListaMigrados({ casos, aba, aoMudarAba, linkCaso }: {
  casos: Migrado[]; aba: AbaLista; aoMudarAba: (a: AbaLista) => void; linkCaso: (id: string) => string;
}) {
  const [busca, setBusca] = useState("");
  const [ordem, setOrdem] = useState<{ id: string; sentido: 1 | -1 } | null>(null);
  const mes = fmtMes(casos.reduce<string | null>((m, c) => (c.mes_atual_ref && (!m || c.mes_atual_ref > m) ? c.mes_atual_ref : m), null));
  const cols = colunas(mes).filter(c => !c.abas || c.abas.includes(aba));
  const colOrdem = ordem?.id === "nome" ? (c: Migrado) => c.nome : cols.find(c => c.id === ordem?.id)?.valor;

  const achados = busca.trim()
    ? buscarClientes(casos.map(c => ({ marca: c.nome ?? "", bandeira: c.codigo_interno, c })), busca).map(x => x.c)
    : casos;
  const contagem = (a: AbaLista) => daAba(achados, a).length;
  // Sem ordem escolhida: quem tem alerta primeiro, depois o menor % do previsto
  const linhas = ordem && colOrdem
    ? ordenar(daAba(achados, aba), colOrdem, ordem.sentido)
    : ordenar(daAba(achados, aba), c => c.atingimento_lista, 1).sort((a, b) => Number(temAlerta(b)) - Number(temAlerta(a)));

  const mudarOrdem = (id: string) => setOrdem(o => (o?.id !== id ? { id, sentido: 1 } : o.sentido === 1 ? { id, sentido: -1 } : null));
  const cabecalho = (id: string, titulo: string) => (
    <th key={id} aria-sort={ordem?.id === id ? (ordem.sentido === 1 ? "ascending" : "descending") : undefined} className="whitespace-nowrap px-3 py-3 font-medium first:pl-6">
      <button type="button" onClick={() => mudarOrdem(id)} className="hover:text-gray-900">
        {titulo} <span aria-hidden="true" className={ordem?.id === id ? "" : "opacity-30"}>{ordem?.id === id && ordem.sentido === -1 ? "↓" : "↑"}</span>
      </button>
    </th>
  );

  return (
    <section className="bg-cartao rounded-2xl border border-slate-200/80 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
        <Segmentos rotulo="Situação" valor={aba} aoMudar={aoMudarAba} opcoes={[
          { valor: "todos", texto: `Todos (${contagem("todos")})` }, { valor: "onboarding", texto: `Em onboarding (${contagem("onboarding")})` },
          { valor: "cs", texto: `Em CS (${contagem("cs")})` }, { valor: "perdidos", texto: `Perdidos (${contagem("perdidos")})` },
        ]} />
        <input
          value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nome ou código" aria-label="Buscar por nome ou código"
          className="w-full rounded-lg border border-slate-300 bg-cartao px-3 py-2 text-sm text-gray-900 sm:w-64"
        />
      </div>
      <div className="overflow-x-auto border-t border-slate-200">
        <table className="w-full text-sm text-gray-700">
          <thead className="border-b border-slate-200 text-left text-xs text-gray-500">
            <tr>{cabecalho("nome", "Cliente")}{cols.map(c => cabecalho(c.id, c.titulo))}</tr>
          </thead>
          <tbody>
            {linhas.map(c => (
              <tr key={c.id_caso} className="border-b border-slate-100 last:border-0 hover:bg-slate-50">
                <td className="min-w-52 px-3 py-3 pl-6">
                  <Link href={linkCaso(c.id_caso)} className="font-medium text-gray-900 hover:text-blue-600">{c.nome ?? "Sem nome"}</Link>
                  {nota(`${c.codigo_interno ? `Código ${c.codigo_interno}` : "Sem código"} · veio de ${c.concorrente ?? "sistema não informado"}`)}
                </td>
                {cols.map(col => <td key={col.id} className="px-3 py-3 last:pr-6">{col.celula(c)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {linhas.length === 0 && <p className="py-10 text-center text-sm text-gray-500">Nenhum cliente encontrado{aba === "todos" ? "" : ` em ${rotuloAba[aba]}`}.</p>}
      </div>
      <p className="border-t border-slate-100 px-6 py-3 text-xs text-gray-500">
        % do previsto = corridas do mês, projetadas no ritmo atual, divididas pela previsão informada pelo cliente. Passe o mouse no número para ver a conta.
      </p>
    </section>
  );
}

const rotuloAba: Record<AbaLista, string> = { todos: "Todos", onboarding: "Em onboarding", cs: "Em CS", perdidos: "Perdidos" };
