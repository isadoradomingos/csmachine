"use client";

// Card da página inicial: quantos clientes têm bug em aberto no Monday.
// Clicar abre a página "Bugs nas centrais".

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { resumoDaCentral } from "@/lib/bugs";
import { useResumoBugs } from "@/lib/useResumoBugs";
import { IconeBug } from "@/components/SeloBug";

export default function CardBugsAbertos() {
  const router = useRouter();
  const resumo = useResumoBugs();
  const [bandeiras, setBandeiras] = useState<string[] | null>(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const lista: string[] = [];
      for (let de = 0; ; de += 1000) {
        const { data, error } = await supabase.from("clients").select("bandeira")
          .eq("status", "ativo").not("bandeira", "is", null).range(de, de + 999);
        if (error) break;
        lista.push(...((data ?? []) as { bandeira: string }[]).map(c => String(c.bandeira)));
        if (!data || data.length < 1000) break;
      }
      if (ativo) setBandeiras(lista);
    })();
    return () => { ativo = false; };
  }, []);

  let comBug: number | null = null;
  let foraPrazo = 0;
  if (bandeiras) {
    comBug = 0;
    for (const b of bandeiras) {
      const r = resumoDaCentral(resumo, b);
      if (r && r.abertos > 0) {
        comBug++;
        if (r.foraPrazo > 0) foraPrazo++;
      }
    }
  }

  return (
    <button
      onClick={() => router.push("/bugs")}
      className="text-left bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm px-5 py-4 hover:border-red-300 hover:shadow-md transition group"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400 flex items-center justify-between gap-2">
        Clientes com bugs em aberto
        <span className="text-red-500"><IconeBug /></span>
      </p>
      <p className={`text-3xl font-bold tabular-nums mt-1 ${comBug ? "text-red-600" : "text-gray-900"}`}>
        {comBug === null ? "—" : comBug.toLocaleString("pt-BR")}
      </p>
      <p className="text-xs text-gray-400 mt-0.5">
        {comBug ? `${foraPrazo} com bug fora do prazo · ` : ""}
        <span className="text-blue-600 group-hover:underline">ver bugs →</span>
      </p>
    </button>
  );
}
