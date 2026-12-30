"use client";

// Etiqueta "Suspensa" ao lado do nome da central que está suspensa na plataforma.
// Ela continua na carteira do CSM; a situação vem do Lakehouse (Admin > Base de clientes).

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

let leitura: Promise<Set<string>> | null = null; // uma leitura só para todas as linhas da tela

function carregar() {
  leitura ??= (async () => {
    const { data, error } = await supabase.from("clients").select("bandeira").eq("situacao", "Suspensa").limit(1000);
    if (error) { leitura = null; return new Set<string>(); } // tenta de novo na próxima
    return new Set(data.map(c => String(c.bandeira ?? "").trim()).filter(Boolean));
  })();
  return leitura;
}

export default function SeloSuspensa({ bandeira }: { bandeira: string | null | undefined }) {
  const [codigos, setCodigos] = useState<Set<string>>(() => new Set());
  useEffect(() => {
    let ativo = true;
    carregar().then(s => { if (ativo) setCodigos(s); });
    return () => { ativo = false; };
  }, []);

  if (!codigos.has(bandeira?.trim() ?? "")) return null;
  return (
    <span title="Central suspensa na plataforma" className="inline-flex text-xs px-2 py-0.5 rounded-full font-medium shrink-0 bg-amber-100 text-amber-700">
      Suspensa
    </span>
  );
}
