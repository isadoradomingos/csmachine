"use client";

// Etiqueta "Migrado" ao lado do nome de quem veio de outro sistema (página Clientes migrados).
// Quem foi perdido na migração não recebe.

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

let leitura: Promise<Map<string, string | null>> | null = null; // uma leitura só para todas as linhas da tela

/** Código da central -> sistema de origem. */
function carregar() {
  leitura ??= (async () => {
    const { data, error } = await supabase.from("v_migrados").select("codigo_interno, concorrente").neq("fase", "Perdido");
    if (error) { leitura = null; return new Map(); } // tenta de novo na próxima
    return new Map(data.filter(m => m.codigo_interno?.trim()).map(m => [m.codigo_interno.trim(), m.concorrente]));
  })();
  return leitura;
}

export default function SeloMigrado({ bandeira }: { bandeira: string | null | undefined }) {
  const [mapa, setMapa] = useState<Map<string, string | null>>(() => new Map());
  useEffect(() => {
    let ativo = true;
    carregar().then(m => { if (ativo) setMapa(m); });
    return () => { ativo = false; };
  }, []);

  const codigo = bandeira?.trim() ?? "";
  if (!mapa.has(codigo)) return null;
  return (
    <span title={`Veio de ${mapa.get(codigo) ?? "outro sistema"}`} className="inline-flex text-xs px-2 py-0.5 rounded-full font-medium shrink-0 border border-blue-300 text-blue-700">
      Migrado
    </span>
  );
}
