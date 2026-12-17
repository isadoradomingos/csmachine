"use client";

import { useEffect, useState } from "react";
import { carregarResumoBugs, type ResumoBugs } from "@/lib/bugs";

/** Mapa código da central -> bugs em aberto (vazio até carregar). */
export function useResumoBugs(): Map<string, ResumoBugs> {
  const [mapa, setMapa] = useState<Map<string, ResumoBugs>>(() => new Map());
  useEffect(() => {
    let ativo = true;
    carregarResumoBugs().then(m => { if (ativo) setMapa(m); });
    return () => { ativo = false; };
  }, []);
  return mapa;
}
