"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import SeletorArea, { type Area } from "@/components/SeletorArea";

// No primeiro acesso (ex.: quem entrou com Google), a pessoa ainda não tem área.
// Esta janela pede a área uma única vez; depois só um admin pode trocar.
export default function EscolherAreaPrimeiroAcesso() {
  const [aberto, setAberto] = useState(false);
  const [areas, setAreas] = useState<Area[]>([]);
  const [areaId, setAreaId] = useState("");
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState("");

  useEffect(() => {
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;
      const { data: perfil, error } = await supabase
        .from("profiles").select("area_id").eq("id", user.id).maybeSingle();
      if (error || (perfil && perfil.area_id)) return;
      const { data: lista } = await supabase
        .from("areas").select("id, nome, grupo, ordem").eq("ativo", true)
        .order("grupo", { nullsFirst: false }).order("ordem").order("nome");
      if (!lista || lista.length === 0) return;
      setAreas(lista as Area[]);
      setAberto(true);
    })();
  }, []);

  async function salvar() {
    if (!areaId) { setErro("Escolha a sua área."); return; }
    setSalvando(true);
    setErro("");
    const { error } = await supabase.rpc("definir_minha_area", { p_area: areaId });
    if (error) {
      setErro("Não foi possível salvar. Tente de novo ou fale com um administrador.");
      setSalvando(false);
      return;
    }
    // Recarrega para aplicar as permissões da área escolhida.
    window.location.reload();
  }

  if (!aberto) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl bg-cartao p-6 shadow-xl">
        <h2 className="text-lg font-semibold text-gray-900">Bem-vindo ao CRM Gaudium!</h2>
        <p className="mt-1 mb-4 text-sm text-gray-500">
          Para começar, diga em qual área você trabalha. Isso define o que você pode fazer no CRM.
          Depois, só um administrador consegue trocar.
        </p>
        <SeletorArea areas={areas} value={areaId} onChange={setAreaId} vazio="Selecione a sua área" />
        {erro && <p className="mt-3 text-sm text-red-600">{erro}</p>}
        <button
          onClick={salvar}
          disabled={salvando}
          className="mt-5 w-full rounded-lg bg-marca px-4 py-2.5 text-sm font-semibold text-white hover:bg-marca-forte disabled:opacity-60"
        >
          {salvando ? "Salvando..." : "Confirmar"}
        </button>
      </div>
    </div>
  );
}
