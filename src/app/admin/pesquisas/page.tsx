"use client";

// Verifica a conexão com a Amplifique.me: só lê e mostra contagens, sem dados de quem respondeu.

import { useState } from "react";
import Pagina, { TituloPagina } from "@/components/Pagina";
import { carregarClientes } from "@/lib/base";
import { fetchAdmin } from "@/lib/fetchAdmin";

const TABELAS: [string, string][] = [
  ["porPesquisa", "Respostas por pesquisa"], ["semCodigoPorPesquisa", "Sem o código da central"], ["quemRespondeu", "Quem respondeu"],
  ["ambiente", "Ambiente"], ["tipos", "Tipos de pergunta"],
];
const n = (v: number) => v.toLocaleString("pt-BR");

type Resultado = { total: number; lidas: number; finalizadas: number; codigos: string[]; camposPersonalizados: string[] } & Record<string, unknown>;

export default function Pesquisas() {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const [res, setRes] = useState<(Resultado & { noCrm: number; foraDoCrm: string[] }) | null>(null);

  async function verificar() {
    setOcupado(true); setErro(""); setRes(null);
    try {
      const [r, clientes] = await Promise.all([fetchAdmin("/api/sync-pesquisas", {}), carregarClientes()]);
      const lido = await r.json().catch(() => ({}));
      if (!r.ok || !lido.ok) { setErro(lido.error ?? "Não foi possível ler as pesquisas."); return; }
      const doCrm = new Set(clientes.map(c => c.bandeira?.trim()));
      const foraDoCrm = (lido as Resultado).codigos.filter(c => !doCrm.has(c));
      setRes({ ...lido, noCrm: lido.codigos.length - foraDoCrm.length, foraDoCrm });
    } catch {
      setErro("A conexão caiu antes da resposta. Tente de novo.");
    } finally {
      setOcupado(false);
    }
  }

  return (
    <Pagina>
      <TituloPagina titulo="Pesquisas" descricao="Confere a leitura das respostas da Amplifique.me nos últimos 30 dias. Nada é gravado."
        acoes={<button onClick={verificar} disabled={ocupado} className="px-4 py-2 rounded-lg text-sm font-medium bg-marca text-white hover:bg-marca-forte disabled:opacity-50">{ocupado ? "Lendo..." : "Verificar conexão"}</button>} />
      {erro && <p role="alert" className="text-sm text-red-600">{erro}</p>}
      {res && (
        <div className="bg-cartao rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-5 text-sm text-gray-900">
          <p>{n(res.lidas)} de {n(res.total)} respostas lidas, {n(res.finalizadas)} finalizadas. {n(res.codigos.length)} centrais responderam: {n(res.noCrm)} estão no CRM e {n(res.foraDoCrm.length)} não.</p>
          {TABELAS.map(([chave, rotulo]) => (
            <div key={chave}>
              <h2 className="font-medium mb-1">{rotulo}</h2>
              <ul className="text-gray-500">
                {Object.entries((res[chave] ?? {}) as Record<string, number>).sort((a, b) => b[1] - a[1]).map(([k, v]) => <li key={k}>{k}: {n(v)}</li>)}
              </ul>
            </div>
          ))}
          <p className="text-gray-500 break-words">Campos recebidos: {res.camposPersonalizados.join(", ") || "nenhum"}</p>
          {res.foraDoCrm.length > 0 && <p className="text-gray-500 break-words">Códigos fora do CRM: {res.foraDoCrm.join(", ")}</p>}
        </div>
      )}
    </Pagina>
  );
}
