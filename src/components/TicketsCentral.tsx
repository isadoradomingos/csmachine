"use client";

// Aba "Tickets" do perfil: o que a central (e as filiais, quando é a principal) abriu no Suporte Técnico. Só leitura.

import { useEffect, useState } from "react";
import { formatarDataHora } from "@/lib/bugs";
import { fmtDia } from "@/lib/pesquisas";
import { carregarTickets, emAndamento, statusTicket, type Ticket, type TicketsDaCentral } from "@/lib/tickets";
import { Segmentos } from "@/components/Pagina";

const POR_VEZ = 20;

export function LinkTicket({ link, id }: { link: string | null; id: number }) {
  return link
    ? <a href={`${link}${id}`} target="_blank" rel="noopener noreferrer" aria-label={`Abrir o ticket ${id} no Zendesk`} className="text-xs text-blue-600 hover:text-blue-700 whitespace-nowrap">Abrir no Zendesk ↗</a>
    : null;
}

export function StatusTicket({ t }: { t: Ticket }) {
  const s = statusTicket(t.status);
  return <span className={`text-xs px-2 py-0.5 rounded-full font-medium whitespace-nowrap ${s.cor}`}>{s.rotulo}</span>;
}

export default function TicketsCentral({ clienteId, bandeira }: { clienteId: string; bandeira: string | null }) {
  const [dados, setDados] = useState<TicketsDaCentral | null>(null);
  const [erro, setErro] = useState(false);
  const [visao, setVisao] = useState<"todos" | "andamento">("todos");
  const [limite, setLimite] = useState(POR_VEZ);

  useEffect(() => {
    let ativo = true;
    carregarTickets(clienteId).then(d => { if (ativo) setDados(d); }, () => { if (ativo) setErro(true); });
    return () => { ativo = false; };
  }, [clienteId]);

  if (erro) return <p className="text-sm text-red-600">Não foi possível carregar os tickets agora.</p>;
  if (!dados) return <div className="h-40 animate-pulse rounded-xl bg-slate-50" />;
  if (!dados.tickets.length) return (
    <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/60 p-8 text-center">
      <p className="text-sm font-medium text-gray-500">Nenhum ticket de suporte desta central</p>
      <p className="text-xs text-gray-400 mt-1">Os tickets do Suporte Técnico chegam do Zendesk uma vez por dia, desde setembro de 2026.</p>
    </div>
  );

  const codigo = (bandeira ?? "").trim();
  const andamento = dados.tickets.filter(emAndamento);
  const lista = visao === "andamento" ? andamento : dados.tickets;
  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Segmentos rotulo="Mostrar" valor={visao} aoMudar={v => { setVisao(v); setLimite(POR_VEZ); }} opcoes={[
          { valor: "todos", texto: `Todos (${dados.total})` }, { valor: "andamento", texto: `Em andamento (${andamento.length})` },
        ]} />
        <p className="text-xs text-gray-400">Suporte Técnico, desde setembro de 2026{dados.atualizadoEm ? ` · atualizado em ${formatarDataHora(dados.atualizadoEm)}` : ""}</p>
      </div>
      {!lista.length && <p className="text-sm text-gray-500 py-6 text-center">Nenhum ticket em andamento.</p>}
      <ul className="mt-2 divide-y divide-slate-200/70">
        {lista.slice(0, limite).map(t => (
          <li key={t.id} className="py-4">
            <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
              <p className="text-sm font-medium text-gray-900 min-w-0 break-words">{t.assunto || `Ticket ${t.id}`}</p>
              <LinkTicket link={dados.link} id={t.id} />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-xs text-gray-500">
              <StatusTicket t={t} />
              <span>#{t.id}</span>
              {t.codigo !== codigo && <span>Filial {t.codigo}</span>}
              <span>aberto em {fmtDia(t.criado_em)}</span>
              {fmtDia(t.atualizado_em) !== fmtDia(t.criado_em) && <span>última mudança em {fmtDia(t.atualizado_em)}</span>}
            </div>
          </li>
        ))}
      </ul>
      {lista.length > limite && <button type="button" onClick={() => setLimite(l => l + POR_VEZ)} className="text-sm font-medium text-blue-600 hover:text-blue-700">Ver mais ({lista.length - limite})</button>}
      {dados.total > dados.tickets.length && lista.length <= limite && <p className="text-xs text-gray-400 mt-2">Aparecem os {dados.tickets.length} mais recentes.</p>}
    </div>
  );
}
