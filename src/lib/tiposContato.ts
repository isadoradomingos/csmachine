"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

// Tipos de contato vêm da tabela tipos_contato (cada área tem os seus;
// área sem tipos próprios usa os gerais, que têm area_id null).
export type TipoContato = {
  id: string;
  chave: string;
  rotulo: string;
  cor: string;
  area_id: string | null;
  ordem: number;
  ativo: boolean;
};

// Usado enquanto carrega, se a tabela ainda não existir, e para dados antigos.
const PADRAO: Record<string, { rotulo: string; cor: string }> = {
  tentativa: { rotulo: "Tentativa de contato", cor: "#dc2626" },
  adoption: { rotulo: "Adoption", cor: "#2563eb" },
  scale: { rotulo: "Scale", cor: "#6366f1" },
  health_score: { rotulo: "Health Score", cor: "#10b981" },
  consultoria_apoio: { rotulo: "Consultoria/Apoio", cor: "#a855f7" },
  outros: { rotulo: "Outros", cor: "#94a3b8" },
  efetivo: { rotulo: "Outros", cor: "#94a3b8" },
  consultoria_produto: { rotulo: "Consultoria/Apoio", cor: "#a855f7" },
};

const TIPOS_CS_PADRAO = ["adoption", "scale", "health_score", "consultoria_apoio", "outros"];

export function useTiposContato() {
  const [tipos, setTipos] = useState<TipoContato[] | null>(null);
  const [minhaArea, setMinhaArea] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      const [{ data: lista, error }, { data: perfil }] = await Promise.all([
        supabase.from("tipos_contato").select("id, chave, rotulo, cor, area_id, ordem, ativo").order("ordem"),
        user ? supabase.from("profiles").select("area_id").eq("id", user.id).single() : Promise.resolve({ data: null }),
      ]);
      if (!ativo) return;
      setTipos(error ? [] : ((lista as TipoContato[]) ?? []));
      setMinhaArea((perfil as { area_id?: string | null } | null)?.area_id ?? null);
    })();
    return () => { ativo = false; };
  }, []);

  const porChave = Object.fromEntries((tipos ?? []).map(t => [t.chave, t]));

  function rotulo(chave: string): string {
    return porChave[chave]?.rotulo ?? PADRAO[chave]?.rotulo ?? chave.replace(/_/g, " ").replace(/(^|\s)\p{L}/gu, l => l.toUpperCase());
  }
  function cor(chave: string): string {
    return porChave[chave]?.cor ?? PADRAO[chave]?.cor ?? "#64748b";
  }

  // Opções do formulário: tipos ativos da minha área; se a área não tiver, os gerais.
  let opcoes: { chave: string; rotulo: string }[];
  if (!tipos || tipos.length === 0) {
    opcoes = TIPOS_CS_PADRAO.map(c => ({ chave: c, rotulo: PADRAO[c].rotulo }));
  } else {
    const ativos = tipos.filter(t => t.ativo);
    const daArea = minhaArea ? ativos.filter(t => t.area_id === minhaArea) : [];
    const lista = daArea.length > 0 ? daArea : ativos.filter(t => t.area_id === null);
    opcoes = lista.map(t => ({ chave: t.chave, rotulo: t.rotulo }));
  }

  return { tipos, rotulo, cor, opcoes, carregado: tipos !== null };
}
