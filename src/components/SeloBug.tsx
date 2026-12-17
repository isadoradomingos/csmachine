"use client";

// Selo vermelho "N bugs em aberto" ao lado do nome do cliente nas listas.
// Some quando a central não tem bug em aberto no Monday.

import { useResumoBugs } from "@/lib/useResumoBugs";
import { resumoDaCentral } from "@/lib/bugs";

export function IconeBug({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="8" y="6" width="8" height="14" rx="4" />
      <path d="M12 6V3M8 10H4M16 10h4M8 15H4M16 15h4M9 4l1.5 2M15 4l-1.5 2" />
    </svg>
  );
}

export default function SeloBug({ bandeira, tamanho = "sm" }: { bandeira: string | null | undefined; tamanho?: "sm" | "md" }) {
  const mapa = useResumoBugs();
  const r = resumoDaCentral(mapa, bandeira);
  if (!r || r.abertos === 0) return null;

  const texto = `${r.abertos} bug${r.abertos > 1 ? "s" : ""} em aberto`;
  const dica = `${texto}${r.foraPrazo ? ` · ${r.foraPrazo} fora do prazo` : ""}${r.graves ? ` · ${r.graves} grave${r.graves > 1 ? "s" : ""}` : ""}`;
  const pad = tamanho === "md" ? "px-2 py-1" : "px-2 py-0.5";

  return (
    <span title={dica} className={`inline-flex items-center gap-1 text-xs ${pad} rounded-full font-medium shrink-0 bg-red-100 text-red-700`}>
      <IconeBug />
      {texto}
    </span>
  );
}
