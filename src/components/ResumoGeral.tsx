"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

// Números gerais da base de clientes, para todas as áreas (não depende de carteira).
type Numeros = {
  ativos: number | null;
  semResponsavel: number | null;
  contatosMes: number | null;
  semContato60: number | null;
};

function ymd(d: Date) {
  return d.toISOString().split("T")[0];
}

export default function ResumoGeral() {
  const [n, setN] = useState<Numeros>({ ativos: null, semResponsavel: null, contatosMes: null, semContato60: null });

  useEffect(() => {
    let ativo = true;
    (async () => {
      const hoje = new Date();
      const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
      const ha60 = new Date(hoje.getTime() - 60 * 86400000);

      const [ativos, semResp, contatos, semContato] = await Promise.all([
        supabase.from("clients").select("id", { count: "exact", head: true }).eq("status", "ativo"),
        supabase.from("clients").select("id", { count: "exact", head: true }).eq("status", "ativo").is("csm_id", null),
        supabase.from("client_contacts").select("id", { count: "exact", head: true }).neq("type", "tentativa").gte("date", ymd(inicioMes)),
        supabase.from("clients").select("id", { count: "exact", head: true }).eq("status", "ativo")
          .or(`last_contact.is.null,last_contact.lt.${ymd(ha60)}`),
      ]);

      if (!ativo) return;
      setN({
        ativos: ativos.count ?? null,
        semResponsavel: semResp.count ?? null,
        contatosMes: contatos.count ?? null,
        semContato60: semContato.count ?? null,
      });
    })();
    return () => { ativo = false; };
  }, []);

  const cards: { titulo: string; valor: number | null; dica: string; destaque?: boolean }[] = [
    { titulo: "Clientes ativos", valor: n.ativos, dica: "na base toda" },
    { titulo: "Contatos no mês", valor: n.contatosMes, dica: "registrados por todas as áreas" },
    { titulo: "Sem contato há 60+ dias", valor: n.semContato60, dica: "clientes ativos", destaque: true },
    { titulo: "Sem responsável", valor: n.semResponsavel, dica: "clientes ativos sem carteira", destaque: true },
  ];

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
      {cards.map(c => (
        <div key={c.titulo} className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm px-5 py-4">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400">{c.titulo}</p>
          <p className={`text-3xl font-bold tabular-nums mt-1 ${c.destaque && (c.valor ?? 0) > 0 ? "text-amber-600" : "text-gray-900"}`}>
            {c.valor === null ? "—" : c.valor.toLocaleString("pt-BR")}
          </p>
          <p className="text-xs text-gray-400 mt-0.5">{c.dica}</p>
        </div>
      ))}
    </div>
  );
}
