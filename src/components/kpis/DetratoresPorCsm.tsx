"use client";

import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabase";
import { buscarTudo, carregarClientes, type ClienteBase } from "@/lib/base";
import { PRAZO_CONTATO, acharDetratores, type ContatoDetrator } from "@/lib/detratores";
import { mesDe, type ServicoKpi } from "@/lib/kpis";
import { NPS, carregarNps, type Resposta } from "@/lib/pesquisas";
import { Quadro, Vazio } from "@/components/migrados/pecas";

const carregarContatos = () => buscarTudo<ContatoDetrator>((de, ate, contar) =>
  supabase.from("client_contacts").select("client_id, date, type", contar).neq("type", "tentativa").eq("conta_cs", true)
    .gte("date", "2025-11-01").order("id").range(de, ate));

/** Detratores do mês e o contato de cada CSM, pelo que está registrado no CRM. */
export default function DetratoresPorCsm({ mes, servico, nomeDoMes }: { mes: string; servico: ServicoKpi; nomeDoMes: string }) {
  const [dados, setDados] = useState<{ respostas: Resposta[]; clientes: ClienteBase[]; contatos: ContatoDetrator[]; nomes: Map<string, string>; agora: number } | null>(null);
  const [erro, setErro] = useState(false);

  useEffect(() => {
    Promise.all([carregarNps(), carregarClientes(), carregarContatos(), supabase.from("profiles").select("id, full_name")])
      .then(([respostas, clientes, contatos, { data }]) => setDados({
        respostas, clientes, contatos, agora: Date.now(), nomes: new Map((data ?? []).map((p: { id: string; full_name: string }) => [p.id, p.full_name])),
      }), () => setErro(true));
  }, []);

  const linhas = useMemo(() => {
    if (!dados) return [];
    const doMes = dados.respostas.filter(r => r.pesquisa === NPS[servico] && mesDe(r.respondida_em) === mes);
    const porCsm = new Map<string, { nome: string; total: number; contatados: number; foraDoPrazo: number; atrasados: number }>();
    for (const d of acharDetratores(doMes, dados.clientes, dados.contatos)) {
      const nome = (d.csm && dados.nomes.get(d.csm)) || "Sem CSM";
      const l = porCsm.get(nome) ?? { nome, total: 0, contatados: 0, foraDoPrazo: 0, atrasados: 0 };
      l.total++;
      if (d.dias != null) { l.contatados++; if (d.dias > PRAZO_CONTATO) l.foraDoPrazo++; }
      else if (dados.agora - Date.parse(d.resposta.respondida_em) > PRAZO_CONTATO * 86_400_000) l.atrasados++;
      porCsm.set(nome, l);
    }
    return [...porCsm.values()].sort((a, b) => b.total - a.total || a.nome.localeCompare(b.nome));
  }, [dados, mes, servico]);

  return (
    <Quadro titulo="Detratores por CSM" nota={`${nomeDoMes}, ${servico}. Conta os contatos registrados no CRM. O prazo do primeiro contato é de ${PRAZO_CONTATO} dias.`}>
      {erro ? <p className="text-sm text-red-600">Não foi possível carregar os detratores agora.</p>
        : !dados ? <div className="h-24 animate-pulse rounded-lg bg-slate-100" />
        : linhas.length === 0 ? <Vazio>{mes < "2025-11" ? "O CRM tem as respostas a partir de novembro de 2025." : "Nenhum detrator neste mês."}</Vazio>
        : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead><tr className="border-b border-slate-200 text-left text-xs text-gray-500">
                {["CSM", "Detratores", "Contatados", "Fora do prazo", "Sem contato e atrasados"].map((t, i) => <th key={t} className={`py-2 pr-4 font-medium ${i ? "text-right" : ""}`}>{t}</th>)}
              </tr></thead>
              <tbody>{linhas.map(l => (
                <tr key={l.nome} className="border-b border-slate-100 text-gray-600">
                  <td className="py-2.5 pr-4 text-gray-900">{l.nome}</td>
                  <td className="py-2.5 pr-4 text-right tabular-nums">{l.total}</td>
                  <td className="py-2.5 pr-4 text-right tabular-nums">{l.contatados} <span className="text-gray-400">({Math.round((l.contatados / l.total) * 100)}%)</span></td>
                  <td className="py-2.5 pr-4 text-right tabular-nums">{l.foraDoPrazo}</td>
                  <td className={`py-2.5 pr-4 text-right tabular-nums ${l.atrasados ? "font-medium text-red-600" : ""}`}>{l.atrasados}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
    </Quadro>
  );
}
