"use client";

import { useEffect, useState } from "react";
import { BOTAO_SECUNDARIO } from "@/components/Pagina";

const ATLAS = "https://atlas-gaudium.lovable.app/";

// Aba "Atlas" do perfil: abre o Atlas já na central. O login é o do próprio Atlas; o CRM não lê nada de lá.
export default function AtlasCentral({ bandeira }: { bandeira: string | null }) {
  const [ampliado, setAmpliado] = useState(false);
  const codigo = (bandeira ?? "").trim();
  const endereco = codigo ? `${ATLAS}?codigo=${encodeURIComponent(codigo)}` : ATLAS;

  useEffect(() => {
    if (!ampliado) return;
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") setAmpliado(false); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [ampliado]);

  // Só as classes mudam ao ampliar: trocar o iframe de lugar recarregaria o Atlas.
  return (
    <div className={ampliado ? "fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" : ""} onClick={() => setAmpliado(false)}>
      <div className={`flex w-full flex-col gap-3 ${ampliado ? "h-full max-w-[1500px] rounded-2xl bg-cartao p-4 shadow-xl" : ""}`} onClick={e => e.stopPropagation()}>
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-sm text-gray-500">
            {codigo ? `Atlas da central ${codigo}. ` : "Cliente sem código: busque a central no Atlas. "}
            Entre com seu e-mail da Gaudium, se ele pedir.
          </p>
          <button type="button" onClick={() => setAmpliado(a => !a)} className={BOTAO_SECUNDARIO}>{ampliado ? "Reduzir" : "Ampliar"}</button>
          <a href={endereco} target="_blank" rel="noopener noreferrer" className={BOTAO_SECUNDARIO}>Abrir em outra aba</a>
        </div>
        <iframe src={endereco} title={codigo ? `Atlas da central ${codigo}` : "Atlas"} className={`w-full rounded-xl border border-slate-200 bg-white ${ampliado ? "min-h-0 flex-1" : "h-[75vh]"}`} />
      </div>
    </div>
  );
}
