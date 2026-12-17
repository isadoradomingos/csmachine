"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import CardBugsAbertos from "@/components/CardBugsAbertos";

// Números gerais da base de clientes, para todas as áreas (não depende de carteira).
type Numeros = {
  ativos: number | null;
  contatosMes: number | null;
  notaMedia: number | null;
  notaAnterior: number | null;
  dataNota: string | null;
};

function ymd(d: Date) {
  return d.toISOString().split("T")[0];
}

export default function ResumoGeral() {
  const [n, setN] = useState<Numeros>({ ativos: null, contatosMes: null, notaMedia: null, notaAnterior: null, dataNota: null });

  useEffect(() => {
    let ativo = true;
    (async () => {
      const hoje = new Date();
      const inicioMes = new Date(hoje.getFullYear(), hoje.getMonth(), 1);

      const [ativos, contatos, historico] = await Promise.all([
        supabase.from("clients").select("id", { count: "exact", head: true }).eq("status", "ativo"),
        supabase.from("client_contacts").select("id", { count: "exact", head: true }).neq("type", "tentativa").gte("date", ymd(inicioMes)),
        // duas últimas importações do health score (para mostrar a variação)
        supabase.from("hs_historico").select("data_snapshot, nota_media").not("nota_media", "is", null)
          .order("data_snapshot", { ascending: false }).limit(2),
      ]);

      if (!ativo) return;
      const snaps = (historico.data as { data_snapshot: string; nota_media: number }[] | null) ?? [];
      setN({
        ativos: ativos.count ?? null,
        contatosMes: contatos.count ?? null,
        notaMedia: snaps[0]?.nota_media ?? null,
        notaAnterior: snaps[1]?.nota_media ?? null,
        dataNota: snaps[0]?.data_snapshot ?? null,
      });
    })();
    return () => { ativo = false; };
  }, []);

  const variacao = n.notaMedia !== null && n.notaAnterior !== null
    ? Math.round((n.notaMedia - n.notaAnterior) * 10) / 10
    : null;
  const dataNotaBr = n.dataNota ? n.dataNota.split("-").reverse().join("/") : null;

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
      <Card titulo="Clientes ativos" valor={n.ativos} dica="na base toda" />
      <Card titulo="Contatos no mês" valor={n.contatosMes} dica="registrados por todas as áreas" />
      <div className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm px-5 py-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400">Health score médio</p>
        <div className="flex items-baseline gap-2 mt-1">
          <p className="text-3xl font-bold tabular-nums text-gray-900">
            {n.notaMedia === null ? "—" : n.notaMedia.toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
          </p>
          {variacao !== null && variacao !== 0 && (
            <span className={`text-sm font-semibold tabular-nums ${variacao > 0 ? "text-green-600" : "text-red-500"}`}>
              {variacao > 0 ? "▲" : "▼"} {Math.abs(variacao).toLocaleString("pt-BR", { maximumFractionDigits: 1 })}
            </span>
          )}
        </div>
        <p className="text-xs text-gray-400 mt-0.5">
          de 0 a 100{dataNotaBr ? ` · importação de ${dataNotaBr}` : ""}{variacao !== null ? " · vs. anterior" : ""}
        </p>
      </div>
      <CardBugsAbertos />
    </div>
  );
}

function Card({ titulo, valor, dica }: { titulo: string; valor: number | null; dica: string }) {
  return (
    <div className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm px-5 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400">{titulo}</p>
      <p className="text-3xl font-bold tabular-nums mt-1 text-gray-900">
        {valor === null ? "—" : valor.toLocaleString("pt-BR")}
      </p>
      <p className="text-xs text-gray-400 mt-0.5">{dica}</p>
    </div>
  );
}
