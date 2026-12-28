"use client";

// Admin → Atualizar clusters: lê uma planilha com "Código" e "Cluster" (A, B ou C)
// e atualiza SOMENTE o cluster das centrais. Mostra a prévia antes de gravar.

import { useState } from "react";
import * as XLSX from "xlsx";
import { useRouter } from "next/navigation";
import LogoInicio from "@/components/LogoInicio";
import { fetchAdmin } from "@/lib/fetchAdmin";

type Linha = { bandeira: string; cluster: string };
type Previa = {
  mudancas: number;
  porCluster: Record<string, number>;
  iguais: number;
  semCadastro: number;
  invalidas: number;
  lista?: { marca: string; bandeira: string; de: string | null; para: string }[];
};

const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

export default function AtualizarClusters() {
  const router = useRouter();
  const [linhas, setLinhas] = useState<Linha[]>([]);
  const [arquivo, setArquivo] = useState("");
  const [deParaC, setDeParaC] = useState(true);
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);

  async function lerArquivo(f: File) {
    setPrevia(null); setMsg(null); setLinhas([]); setArquivo(f.name);
    try {
      const wb = XLSX.read(await f.arrayBuffer(), { type: "array" });
      const matriz = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: null });
      const cab = (matriz[0] ?? []).map(norm);
      const iCod = cab.findIndex(c => c === "codigo" || c === "bandeira" || c === "codigo da central");
      const iCl = cab.findIndex(c => c === "cluster" || c === "classe" || c === "abcd");
      if (iCod < 0 || iCl < 0) {
        setMsg({ ok: false, texto: "A planilha precisa ter as colunas \"Código\" e \"Cluster\" na primeira linha." });
        return;
      }
      const lidas = matriz.slice(1)
        .map(r => ({ bandeira: String(r[iCod] ?? "").trim(), cluster: String(r[iCl] ?? "").trim().toUpperCase() }))
        .filter(l => l.bandeira);
      setLinhas(lidas);
    } catch {
      setMsg({ ok: false, texto: "Não foi possível ler o arquivo. Use .xlsx ou .csv." });
    }
  }

  async function enviar(simular: boolean) {
    setOcupado(true); setMsg(null);
    try {
      const res = await fetchAdmin("/api/clusters", { linhas, deParaC, simular });
      const r = await res.json().catch(() => ({}));
      if (!res.ok || !r.ok) { setMsg({ ok: false, texto: r.error ?? "Não foi possível concluir." }); return; }
      if (simular) setPrevia(r);
      else { setPrevia(null); setLinhas([]); setMsg({ ok: true, texto: `Pronto: ${r.mudancas} centrais tiveram o cluster atualizado. Cada mudança está no histórico do cliente.` }); }
    } catch {
      setMsg({ ok: false, texto: "Não foi possível concluir." });
    } finally {
      setOcupado(false);
    }
  }

  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-800">
      <header className="sticky top-0 z-40 bg-white dark:bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div>
          <LogoInicio />
        </div>
        <button onClick={() => router.back()} className="text-sm text-gray-500 hover:text-gray-700">← Voltar</button>
      </header>
      <main className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-gray-500 dark:text-slate-400">Administração</p>
          <h2 className="text-2xl font-semibold text-gray-900 dark:text-white mt-1">Atualizar clusters</h2>
          <p className="text-gray-400 text-sm mt-1">
            Envie uma planilha com as colunas <b>Código</b> (da central) e <b>Cluster</b> (A, B ou C). Só o cluster é alterado.
            Nada é gravado até você confirmar.
          </p>
        </div>

        <section className="bg-white dark:bg-slate-50 rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-4">
          <label className="block">
            <span className="text-sm font-medium text-gray-700">Planilha</span>
            <input
              type="file" accept=".xlsx,.xls,.csv"
              onChange={e => e.target.files?.[0] && lerArquivo(e.target.files[0])}
              className="mt-1 block w-full text-sm text-gray-600 file:mr-3 file:px-4 file:py-2 file:rounded-lg file:border-0 file:bg-slate-100 file:text-gray-700"
            />
          </label>
          {arquivo && linhas.length > 0 && <p className="text-xs text-gray-500">{arquivo}: {linhas.length} linhas lidas.</p>}
          <label className="flex items-start gap-2 text-sm text-gray-700">
            <input type="checkbox" checked={deParaC} onChange={e => setDeParaC(e.target.checked)} className="mt-0.5" />
            <span>Passar para <b>C</b> as centrais que estão em <b>D</b> e não aparecem na planilha (a categoria D não existe mais)</span>
          </label>
          <button
            onClick={() => enviar(true)} disabled={ocupado || linhas.length === 0}
            className="px-4 py-2 rounded-lg text-sm font-medium bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
          >
            {ocupado && !previa ? "Analisando..." : "Analisar"}
          </button>
        </section>

        {msg && (
          <p className={`text-sm rounded-lg px-3 py-2 ${msg.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>{msg.texto}</p>
        )}

        {previa && (
          <section className="bg-white dark:bg-slate-50 rounded-2xl border border-blue-200 shadow-sm p-6 space-y-4">
            <h3 className="font-medium text-gray-900">Prévia</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <Numero rotulo="Vão mudar" valor={previa.mudancas} destaque />
              <Numero rotulo="Já estão certas" valor={previa.iguais} />
              <Numero rotulo="Códigos fora do CRM" valor={previa.semCadastro} />
              <Numero rotulo="Linhas ignoradas" valor={previa.invalidas} />
            </div>
            <p className="text-xs text-gray-500">
              Novo cluster: A {previa.porCluster.A ?? 0} · B {previa.porCluster.B ?? 0} · C {previa.porCluster.C ?? 0}.
              Linhas ignoradas são as sem código numérico ou com cluster diferente de A, B ou C.
            </p>
            {previa.lista && previa.lista.length > 0 && (
              <div className="max-h-80 overflow-auto border border-slate-100 rounded-lg">
                <table className="w-full text-sm">
                  <thead className="sticky top-0 bg-slate-50">
                    <tr className="text-left text-xs text-gray-500"><th className="p-2">Central</th><th className="p-2">Código</th><th className="p-2">De</th><th className="p-2">Para</th></tr>
                  </thead>
                  <tbody>
                    {previa.lista.map(l => (
                      <tr key={l.bandeira + l.marca} className="border-t border-slate-100">
                        <td className="p-2 text-gray-900">{l.marca}</td><td className="p-2 text-gray-500">{l.bandeira}</td>
                        <td className="p-2 text-gray-500">{l.de ?? "—"}</td><td className="p-2 font-medium text-gray-900">{l.para}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <button
              onClick={() => enviar(false)} disabled={ocupado || previa.mudancas === 0}
              className="px-4 py-2 rounded-lg text-sm font-medium bg-green-600 text-white hover:bg-green-700 disabled:opacity-50"
            >
              {ocupado ? "Gravando..." : `Confirmar e atualizar ${previa.mudancas} centrais`}
            </button>
          </section>
        )}
      </main>
    </div>
  );
}

function Numero({ rotulo, valor, destaque }: { rotulo: string; valor: number; destaque?: boolean }) {
  return (
    <div className="rounded-xl border border-slate-200/80 p-3">
      <p className="text-xs text-gray-500">{rotulo}</p>
      <p className={`text-xl font-semibold ${destaque ? "text-blue-600" : "text-gray-900"}`}>{valor}</p>
    </div>
  );
}
