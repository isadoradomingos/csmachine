"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { NIVEIS, type NivelAcesso } from "@/lib/usePermissao";

type AreaPerm = { id: string; nome: string; grupo: string | null; permissao: NivelAcesso | null };

// Painel de Gestão → Equipe: escolhe o que cada área pode fazer com os clientes.
export default function AreasPermissoes() {
  const [areas, setAreas] = useState<AreaPerm[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [indisponivel, setIndisponivel] = useState(false);
  const [salvando, setSalvando] = useState<string | null>(null);
  const [erro, setErro] = useState("");

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data, error } = await supabase
        .from("areas")
        .select("id, nome, grupo, permissao")
        .eq("ativo", true)
        .order("ordem");
      if (!ativo) return;
      if (error) setIndisponivel(true);
      else setAreas((data as AreaPerm[]) ?? []);
      setCarregando(false);
    })();
    return () => { ativo = false; };
  }, []);

  async function mudar(area: AreaPerm, permissao: NivelAcesso) {
    setSalvando(area.id);
    setErro("");
    const { error } = await supabase.from("areas").update({ permissao }).eq("id", area.id);
    if (error) {
      setErro(`Não foi possível salvar ${area.nome}: ${error.message}`);
    } else {
      setAreas(prev => prev.map(a => (a.id === area.id ? { ...a, permissao } : a)));
    }
    setSalvando(null);
  }

  if (carregando || indisponivel) return null;

  // agrupa como no organograma
  const grupos: { nome: string; itens: AreaPerm[] }[] = [];
  areas.forEach(a => {
    const nome = a.grupo ?? "Outras áreas";
    let g = grupos.find(x => x.nome === nome);
    if (!g) { g = { nome, itens: [] }; grupos.push(g); }
    g.itens.push(a);
  });

  return (
    <div className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200/60">
        <h3 className="font-medium text-gray-900">Permissões por área</h3>
        <p className="text-xs text-gray-500 mt-1">
          O que cada área pode fazer com os clientes. Administradores e quem tem carteira sempre podem editar.
        </p>
        <ul className="mt-2 space-y-0.5">
          {NIVEIS.map(n => (
            <li key={n.valor} className="text-xs text-gray-500"><span className="font-medium text-gray-700">{n.rotulo}:</span> {n.descricao}</li>
          ))}
        </ul>
      </div>
      {erro && <p className="mx-6 mt-4 text-sm text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erro}</p>}
      <div className="divide-y divide-slate-200/60">
        {grupos.map(g => (
          <div key={g.nome} className="px-6 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-400 mb-2">{g.nome}</p>
            <ul className="space-y-2">
              {g.itens.map(a => (
                <li key={a.id} className="flex items-center justify-between gap-3">
                  <span className="text-sm text-gray-800">{a.nome}</span>
                  <select
                    value={a.permissao ?? "consulta"}
                    disabled={salvando === a.id}
                    onChange={e => mudar(a, e.target.value as NivelAcesso)}
                    className="text-sm rounded-lg border border-gray-200 px-2 py-1.5 text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
                  >
                    {NIVEIS.map(n => <option key={n.valor} value={n.valor}>{n.rotulo}</option>)}
                  </select>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}
