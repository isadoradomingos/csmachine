"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { usuarioAtual } from "@/lib/supabase";
import { carregarClientes } from "@/lib/base";
import Pagina, { TituloPagina, BOTAO } from "@/components/Pagina";
import { Alerta, Etapa, GraficoCorridas, Kpi, Quadro, Satisfacao, Vazio, corPct, explicaProjecao, origemPrevisao } from "@/components/migrados/pecas";
import {
  MOTIVOS_IA, carregarMigrado, fmtData, fmtDias, fmtMes, fmtNum, fmtPct, rotuloTipo, type Corrida, type Migrado,
} from "@/lib/migrados";

export default function PaginaMigrado() {
  return <Suspense fallback={<Pagina><div className="h-60 animate-pulse rounded-2xl bg-cartao" /></Pagina>}><Detalhe /></Suspense>;
}

function Detalhe() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const params = useSearchParams();
  const [dados, setDados] = useState<{ caso: Migrado | null; corridas: Corrida[]; perfil: string | null } | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    (async () => {
      const user = await usuarioAtual();
      if (!user) { router.push("/login"); return; }
      try {
        const [lido, clientes] = await Promise.all([carregarMigrado(decodeURIComponent(id)), carregarClientes()]);
        const codigo = lido.caso?.codigo_interno?.trim();
        // Só liga quando o código é de um cliente só
        const donos = codigo ? clientes.filter(c => c.bandeira?.trim() === codigo) : [];
        setDados({ ...lido, perfil: donos.length === 1 ? donos[0].id : null });
      } catch {
        setErro("Não foi possível carregar este cliente agora.");
      }
    })();
  }, [router, id]);

  const voltar = { rotulo: "Voltar para Clientes migrados", href: params.size ? `/migrados?${params}` : "/migrados" };
  if (erro || !dados?.caso) {
    return (
      <Pagina>
        <TituloPagina titulo="Cliente migrado" voltar={voltar} />
        {erro ? <p className="text-sm text-red-600">{erro}</p> : dados ? <Vazio>Cliente não encontrado.</Vazio> : <div className="h-60 animate-pulse rounded-2xl bg-cartao" />}
      </Pagina>
    );
  }

  const { caso: c, corridas, perfil } = dados;
  const perdido = c.fase === "Perdido";
  const passos = [
    ["Venda", c.data_venda], ["Início do onboarding", c.data_inicio_onboarding], ["Kick-off", c.data_kickoff], ["Abertura N2", c.data_abertura_n2],
    ["Conclusão N2", c.data_conclusao_n2], ["Onboarding técnico", c.data_onboarding_tecnico], ["Ativação", c.data_ativacao],
  ] as [string, string | null][];
  const meses = corridas.map((r, i) => {
    const proj = r.mes_em_aberto ? c.projecao_mes_atual : null;
    const total = proj ?? r.finalizadas;
    const antes = corridas[i - 1]?.finalizadas;
    return {
      mes: fmtMes(r.mes_ref), real: r.finalizadas, extra: Math.max((proj ?? 0) - r.finalizadas, 0),
      nota: r.mes_ativacao ? "ativação" : r.mes_em_aberto ? "em andamento" : "",
      proj, pct: c.previsao ? total / c.previsao : null, variacao: antes ? total / antes - 1 : null,
    };
  });

  return (
    <Pagina>
      <TituloPagina
        titulo={c.nome ?? "Sem nome"} voltar={voltar} etiquetas={<Etapa c={c} />}
        descricao={<>
          {c.codigo_interno ? `Código ${c.codigo_interno}` : "Central ainda sem código"} · veio de {c.concorrente ?? "sistema não informado"} · {c.operacao ?? "operação não informada"}{c.plano && ` · ${c.plano}`}
          <br />Migração: {rotuloTipo(c.tipo_migracao)} · Responsável CO: {c.responsavel_co ?? "—"} · Vendas: {c.vendedor ?? "—"} · Cidade: {c.cidade ?? "—"}
        </>}
        acoes={perfil ? <Link href={`/clients/${perfil}`} className={BOTAO}>Abrir perfil do cliente</Link> : <span className="text-xs text-gray-500">Central não encontrada no CRM</span>}
      />

      {perdido && (
        <p className="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
          {c.tipo_perda === "Cancelado na migração"
            ? `Cancelado na migração, por volta de ${fmtData(c.data_cancelamento_aprox)}. Motivo: ${c.motivo_cancelamento ?? "não informado"}. Última etapa: ${c.ultima_etapa_alcancada ?? "não informada"}.`
            : `Central inativa depois da ativação (situação: ${c.status_bandeira}).`}
        </p>
      )}
      {c.alertas.length > 0 && <div className="flex flex-wrap gap-2">{c.alertas.map(a => <Alerta key={a} texto={a} />)}</div>}

      {!perdido && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <Kpi rotulo={`Projeção de ${fmtMes(c.mes_atual_ref)}`} valor={fmtNum(c.projecao_mes_atual)}>
            {c.projecao_mes_atual != null && <><b className={corPct(c.atingimento_projetado)}>{fmtPct(c.atingimento_projetado)} do previsto.</b> {explicaProjecao(c)}</>}
          </Kpi>
          <Kpi rotulo="Previsto por mês" valor={c.previsao == null ? "Sem previsão" : fmtNum(c.previsao)}>{origemPrevisao(c)}</Kpi>
          <Kpi rotulo={`Realizado em ${fmtMes(c.ultimo_mes_fechado)}`} valor={fmtNum(c.finalizadas_ultimo_mes)}>
            {c.atingimento != null && <b className={corPct(c.atingimento)}>{fmtPct(c.atingimento)} do previsto</b>}
          </Kpi>
          <Kpi rotulo="Satisfação" valor={<span className="text-base"><Satisfacao c={c} /></span>}>
            {c.satisfacao_fonte === "IA" && `${(c.ia_motivos ?? []).map(m => MOTIVOS_IA[m] ?? m).join(", ") || "Sem motivo"} · confiança ${c.ia_confianca}`}
          </Kpi>
          <Kpi rotulo="Meses completos operando" valor={c.meses_fechados_operando} />
          <Kpi rotulo="CSAT do onboarding" valor={c.csat_nota == null ? "Pendente" : `${c.csat_nota} de 5`} />
          <Kpi rotulo="Situação da central" valor={c.status_bandeira ?? "—"} cor={c.status_bandeira === "Suspensa" ? "text-red-600" : undefined} />
          <Kpi rotulo="Da venda à ativação" valor={fmtDias(c.dias_venda_ativacao)} />
        </div>
      )}

      <Quadro titulo="Jornada de migração" nota={c.dias_desde_ultimo_marco != null ? `Último avanço: ${c.ultimo_marco}, há ${fmtDias(c.dias_desde_ultimo_marco)}.` : undefined}>
        <ol className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-2">
          {passos.map(([nome, data]) => (
            <li key={nome} className={`rounded-xl border p-3 ${c.fase === "Onboarding" && nome === c.ultimo_marco ? "border-blue-500 bg-blue-50" : "border-slate-200"}`}>
              <p className="text-xs text-gray-500">{nome}</p>
              <p className={`mt-1 text-sm font-medium ${data ? "text-gray-900" : "text-gray-400"}`}>{data ? fmtData(data) : "Pendente"}</p>
            </li>
          ))}
        </ol>
      </Quadro>

      <Quadro titulo="Corridas por mês">
        {!c.data_ativacao ? <Vazio>Cliente ainda não ativado.</Vazio> : meses.length === 0 ? <Vazio>Ainda não há corridas registradas.</Vazio> : (
          <>
            <GraficoCorridas dados={meses} previsto={c.previsao} />
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-sm text-gray-700">
                <thead className="border-b border-slate-200 text-left text-xs text-gray-500">
                  <tr>{["Mês", "Corridas", "% do previsto", "Em relação ao mês anterior"].map(t => <th key={t} className="px-3 py-2 font-medium first:pl-0">{t}</th>)}</tr>
                </thead>
                <tbody>
                  {meses.map(m => (
                    <tr key={m.mes} className="border-b border-slate-100 last:border-0">
                      <td className="py-2.5 pr-3 font-medium text-gray-900">{m.mes}{m.nota && <span className="ml-2 text-xs font-normal text-gray-400">{m.nota}</span>}</td>
                      <td className="px-3 py-2.5">{fmtNum(m.real)}{m.proj != null && <span className="text-gray-400"> (projeção: {fmtNum(m.proj)})</span>}</td>
                      <td className={`px-3 py-2.5 font-medium ${corPct(m.pct)}`}>{fmtPct(m.pct)}</td>
                      <td className="px-3 py-2.5">{m.variacao == null ? "—" : `${m.variacao >= 0 ? "+" : ""}${Math.round(m.variacao * 100)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Quadro>
    </Pagina>
  );
}
