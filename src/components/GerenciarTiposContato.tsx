"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { TipoContato } from "@/lib/tiposContato";

type Area = { id: string; nome: string };

const CORES = ["#2563eb", "#6366f1", "#10b981", "#a855f7", "#0ea5e9", "#14b8a6", "#f97316", "#ec4899", "#eab308", "#94a3b8"];

// Chave gravada no contato: nome em minúsculas sem acento + sufixo curto para não repetir.
function gerarChave(rotulo: string): string {
  const base = rotulo
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "")
    .slice(0, 30) || "tipo";
  return `${base}_${Math.random().toString(36).slice(2, 6)}`;
}

// Painel de Gestão → Equipe: tipos de contato de cada área.
// Área sem tipos próprios usa os "Tipos gerais".
export default function GerenciarTiposContato() {
  const [areas, setAreas] = useState<Area[]>([]);
  const [tipos, setTipos] = useState<TipoContato[]>([]);
  const [indisponivel, setIndisponivel] = useState(false);
  const [areaSel, setAreaSel] = useState<string>("geral");
  const [novo, setNovo] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  const carregar = useCallback(async () => {
    const [{ data: a }, { data: t, error }] = await Promise.all([
      supabase.from("areas").select("id, nome").eq("ativo", true).order("ordem"),
      supabase.from("tipos_contato").select("id, chave, rotulo, cor, area_id, ordem, ativo").order("ordem"),
    ]);
    if (error) { setIndisponivel(true); return; }
    setAreas((a as Area[]) ?? []);
    setTipos((t as TipoContato[]) ?? []);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    carregar();
  }, [carregar]);

  if (indisponivel) return null;

  const areaId = areaSel === "geral" ? null : areaSel;
  const lista = tipos.filter(t => t.area_id === areaId);

  async function salvar(tipo: TipoContato, campos: Partial<TipoContato>) {
    setErro("");
    const { error } = await supabase.from("tipos_contato").update(campos).eq("id", tipo.id);
    if (error) { setErro(error.message); return; }
    setTipos(prev => prev.map(t => (t.id === tipo.id ? { ...t, ...campos } : t)));
  }

  async function adicionar(e: React.FormEvent) {
    e.preventDefault();
    const rotulo = novo.trim();
    if (!rotulo) return;
    setSalvando(true);
    setErro("");
    const ordem = lista.reduce((m, t) => Math.max(m, t.ordem), 0) + 1;
    const { error } = await supabase.from("tipos_contato").insert({
      chave: gerarChave(rotulo),
      rotulo,
      cor: CORES[lista.length % CORES.length],
      area_id: areaId,
      ordem,
    });
    setSalvando(false);
    if (error) { setErro(error.message); return; }
    setNovo("");
    await carregar();
  }

  const qtdPorArea = (id: string) => tipos.filter(t => t.area_id === id && t.ativo).length;

  return (
    <div className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-slate-200/60 flex items-start justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-medium text-gray-900">Tipos de contato</h3>
          <p className="text-xs text-gray-500 mt-1">
            Cada área registra contatos com os próprios tipos. Área sem tipos próprios usa os tipos gerais.
            Só contatos registrados pelo Customer Success contam nas metas e no ranking do CS.
          </p>
        </div>
        <select
          value={areaSel}
          onChange={e => setAreaSel(e.target.value)}
          className="text-sm rounded-lg border border-gray-200 px-2 py-2 text-gray-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="geral">Tipos gerais</option>
          {areas.map(a => (
            <option key={a.id} value={a.id}>{a.nome}{qtdPorArea(a.id) > 0 ? ` (${qtdPorArea(a.id)})` : ""}</option>
          ))}
        </select>
      </div>

      <div className="px-6 py-4 space-y-2">
        {areaId && lista.length === 0 && (
          <p className="text-sm text-gray-400">Esta área usa os tipos gerais. Adicione um tipo para ela ter a própria lista.</p>
        )}
        {lista.map(t => (
          <div key={t.id} className={`flex items-center gap-2 ${t.ativo ? "" : "opacity-50"}`}>
            <input
              type="color"
              value={t.cor}
              onChange={e => salvar(t, { cor: e.target.value })}
              className="h-8 w-8 rounded border border-gray-200 cursor-pointer shrink-0"
              title="Cor"
            />
            <input
              type="text"
              defaultValue={t.rotulo}
              onBlur={e => { const v = e.target.value.trim(); if (v && v !== t.rotulo) salvar(t, { rotulo: v }); }}
              className="flex-1 min-w-0 rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="button"
              onClick={() => salvar(t, { ativo: !t.ativo })}
              className="text-xs px-3 py-1.5 rounded-lg border border-gray-200 text-gray-600 hover:bg-slate-100 shrink-0"
            >
              {t.ativo ? "Desativar" : "Reativar"}
            </button>
          </div>
        ))}

        <form onSubmit={adicionar} className="flex items-center gap-2 pt-2">
          <input
            type="text"
            value={novo}
            onChange={e => setNovo(e.target.value)}
            placeholder={areaId ? "Novo tipo para esta área" : "Novo tipo geral"}
            className="flex-1 min-w-0 rounded-lg border border-gray-200 px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
          <button
            type="submit"
            disabled={salvando || !novo.trim()}
            className="text-sm bg-blue-600 text-white px-4 py-1.5 rounded-lg hover:bg-blue-700 disabled:opacity-50 shrink-0"
          >
            Adicionar
          </button>
        </form>
        {erro && <p className="text-sm text-red-500 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{erro}</p>}
        <p className="text-xs text-gray-400">Tipos desativados somem do formulário, mas os contatos antigos continuam com o nome deles.</p>
      </div>
    </div>
  );
}
