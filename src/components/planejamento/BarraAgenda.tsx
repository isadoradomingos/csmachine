"use client";

import { useState } from "react";
import { fetchAdmin } from "@/lib/fetchAdmin";
import type { Conexao } from "./tipos";

// Conectar/desconectar o Google Agenda e escolher se os eventos de todo dia (daily, almoço) aparecem.
export default function BarraAgenda({ conexao, aoMudarDailies, aoDesconectar }: {
  conexao: Conexao | null;
  aoMudarDailies: (mostrar: boolean) => void;
  aoDesconectar: () => void;
}) {
  const [ocupado, setOcupado] = useState(false);
  const [confirmar, setConfirmar] = useState(false);
  const [erro, setErro] = useState("");

  async function conectar() {
    setOcupado(true);
    setErro("");
    const corpo = await fetchAdmin("/api/agenda/conectar", {}).then(r => r.json()).catch(() => ({}));
    if (corpo.url) { window.location.assign(corpo.url); return; }
    setErro(corpo.error ?? "Não foi possível abrir o Google. Tente de novo.");
    setOcupado(false);
  }

  async function desconectar() {
    if (!confirmar) { setConfirmar(true); return; }
    setOcupado(true);
    setErro("");
    const ok = await fetchAdmin("/api/agenda/desconectar", {}).then(r => r.ok).catch(() => false);
    setOcupado(false);
    setConfirmar(false);
    if (ok) aoDesconectar();
    else setErro("Não foi possível desconectar. Tente de novo.");
  }

  const botaoConectar = "rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-gray-700 hover:border-blue-300 hover:text-blue-600 disabled:opacity-60";

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-gray-500 dark:text-slate-400">
      {!conexao ? (
        <button type="button" onClick={conectar} disabled={ocupado} title="As reuniões que você confirmou entram sozinhas no planejamento. O CRM só lê a agenda." className={botaoConectar}>
          {ocupado ? "Abrindo o Google..." : "Conectar Google Agenda"}
        </button>
      ) : (
        <>
          {conexao.precisa_reconectar && (
            <>
              <span className="text-amber-600">O Google parou de enviar sua agenda.</span>
              <button type="button" onClick={conectar} disabled={ocupado} className={botaoConectar}>{ocupado ? "Abrindo o Google..." : "Conectar de novo"}</button>
            </>
          )}
          <button
            type="button"
            role="switch"
            aria-checked={conexao.mostrar_recorrentes}
            onClick={() => aoMudarDailies(!conexao.mostrar_recorrentes)}
            title="Por exemplo: daily e almoço. Os eventos semanais aparecem sempre."
            className="flex items-center gap-2 text-left hover:text-gray-700 dark:hover:text-white"
          >
            <span className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${conexao.mostrar_recorrentes ? "bg-blue-600" : "bg-slate-300"}`}>
              <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${conexao.mostrar_recorrentes ? "translate-x-[18px]" : "translate-x-0.5"}`} />
            </span>
            Incluir eventos que se repetem todos os dias
          </button>
          <button type="button" onClick={desconectar} onBlur={() => setConfirmar(false)} disabled={ocupado} className={confirmar ? "font-medium text-red-500" : "hover:text-gray-700 dark:hover:text-white"}>
            {confirmar ? "Clique de novo para desconectar" : "Desconectar agenda"}
          </button>
        </>
      )}
      {erro && <span role="alert" className="text-red-500">{erro}</span>}
    </div>
  );
}
