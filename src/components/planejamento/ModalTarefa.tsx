"use client";

import { useEffect, useState } from "react";
import CampoCentrais from "./CampoCentrais";
import IconeAgenda from "./IconeAgenda";
import { CORES, horario, type CamposTarefa, type Central, type Cor, type Tarefa } from "./tipos";

// Quadro completo da tarefa, para criar (tarefa sem id) ou editar. Tarefa de outra pessoa abre só para leitura.
export default function ModalTarefa({ tarefa, centrais: conhecidas, dono, editavel, aoSalvar, aoExcluir, aoFechar }: {
  tarefa: Tarefa;
  centrais: Record<string, Central>;
  dono: string;
  editavel: boolean;
  aoSalvar: (campos: CamposTarefa) => Promise<boolean>; // false = não gravou
  aoExcluir: () => void;
  aoFechar: () => void;
}) {
  const [titulo, setTitulo] = useState(tarefa.titulo);
  const [data, setData] = useState(tarefa.data);
  const [descricao, setDescricao] = useState(tarefa.descricao ?? "");
  const [feito, setFeito] = useState(tarefa.feito);
  const [cor, setCor] = useState<Cor | null>(tarefa.cor);
  const [centrais, setCentrais] = useState(tarefa.centrais);
  const [confirmar, setConfirmar] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState(false);

  const nova = !tarefa.id;
  const daAgenda = !!tarefa.google_evento_id;
  const mudou = titulo !== tarefa.titulo || data !== tarefa.data || descricao !== (tarefa.descricao ?? "") || feito !== tarefa.feito || cor !== tarefa.cor || centrais.join() !== tarefa.centrais.join();

  async function salvar() {
    if (!editavel || salvando || !titulo.trim() || !data) return;
    setSalvando(true);
    setErro(false);
    const ok = await aoSalvar({ titulo: titulo.trim(), data, descricao: descricao.trim() || null, feito, cor, centrais });
    if (!ok) { setErro(true); setSalvando(false); }
  }

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === "Escape") aoFechar(); };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [aoFechar]);

  const campo = "w-full rounded-lg border border-gray-200 bg-cartao px-3 py-2 text-sm text-gray-800 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:bg-slate-50 disabled:text-gray-600";

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 px-4" onClick={() => { if (!mudou) aoFechar(); }}>
      <form
        role="dialog"
        aria-modal="true"
        aria-labelledby="titulo-modal-tarefa"
        onClick={e => e.stopPropagation()}
        onSubmit={e => { e.preventDefault(); salvar(); }}
        className="bg-cartao rounded-2xl shadow-xl w-full max-w-md max-h-[92vh] overflow-y-auto p-6 space-y-4"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 id="titulo-modal-tarefa" className="font-semibold text-gray-900">{nova ? "Nova tarefa" : `${daAgenda ? "Reunião" : "Tarefa"}${editavel ? "" : ` de ${dono}`}`}</h2>
          <button type="button" onClick={aoFechar} aria-label="Fechar" className="text-gray-400 hover:text-gray-600 text-xl leading-none">×</button>
        </div>
        {daAgenda && (
          <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-700">
            <span className="flex items-center gap-1.5"><IconeAgenda />{horario(tarefa)} · Google Agenda</span>
            {editavel && <span className="block mt-0.5">Para mudar o título, o dia ou o horário, altere na agenda.{tarefa.privado && " É privada: os colegas veem só “Ocupado”, mas veem os detalhes e as centrais que você colocar aqui."}</span>}
          </p>
        )}
        {tarefa.link && (
          <a href={tarefa.link} target="_blank" rel="noopener noreferrer" className="block rounded-lg border border-blue-200 px-3 py-2 text-center text-sm font-medium text-blue-600 hover:bg-blue-50">
            Entrar na reunião
          </a>
        )}
        <label className="block">
          <span className="block text-xs font-medium text-gray-600 mb-1">{daAgenda ? "Reunião" : "Tarefa"}</span>
          <input value={titulo} onChange={e => setTitulo(e.target.value)} required autoFocus={nova} maxLength={160} disabled={!editavel || daAgenda} placeholder={nova ? "O que você vai fazer?" : ""} className={campo} />
        </label>
        <label className="block">
          <span className="block text-xs font-medium text-gray-600 mb-1">Dia</span>
          <input type="date" value={data} onChange={e => setData(e.target.value)} required disabled={!editavel || daAgenda} className={campo} />
        </label>
        <label className="block">
          <span className="block text-xs font-medium text-gray-600 mb-1">Detalhes</span>
          <textarea value={descricao} onChange={e => setDescricao(e.target.value)} rows={4} maxLength={2000} disabled={!editavel} placeholder={editavel ? "Opcional" : ""} className={campo} />
        </label>
        {(editavel || centrais.length > 0) && (
          <CampoCentrais ids={centrais} conhecidas={conhecidas} titulo={titulo} editavel={editavel} aoMudar={setCentrais} />
        )}
        {(editavel || cor) && (
          <fieldset disabled={!editavel}>
            <legend className="block text-xs font-medium text-gray-600 mb-1.5">Cor</legend>
            <div className="flex flex-wrap items-center gap-2">
              {([null, ...Object.keys(CORES)] as (Cor | null)[]).filter(c => editavel || c === cor).map(c => (
                <button
                  key={c ?? "sem"}
                  type="button"
                  onClick={() => setCor(c)}
                  aria-label={c ? CORES[c].nome : "Sem cor"}
                  title={c ? CORES[c].nome : "Sem cor"}
                  aria-pressed={cor === c}
                  className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-bold ${c ? `${CORES[c].bolinha} text-white` : "border border-slate-300 bg-cartao text-gray-500"} ${cor === c ? "ring-2 ring-offset-2 ring-blue-600" : ""}`}
                >
                  {cor === c ? "✓" : ""}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        <label className="flex items-center gap-2 text-sm text-gray-700">
          <input type="checkbox" checked={feito} onChange={e => setFeito(e.target.checked)} disabled={!editavel} className="h-4 w-4 rounded" />
          Concluída
        </label>
        {erro && <p role="alert" className="text-sm text-red-600">Não foi possível salvar. Tente de novo.</p>}
        {editavel && (
          <div className="flex items-center justify-between gap-3 pt-2">
            {nova ? (
              <button type="button" onClick={aoFechar} className="text-sm text-gray-500 hover:text-gray-700 font-medium">Cancelar</button>
            ) : daAgenda ? (
              <button type="button" onClick={aoExcluir} title="Sai só do planejamento. Na sua agenda nada muda." className="text-sm text-red-500 hover:text-red-600 font-medium">
                Remover do planejamento
              </button>
            ) : (
              <button
                type="button"
                onClick={() => (confirmar ? aoExcluir() : setConfirmar(true))}
                className="text-sm text-red-500 hover:text-red-600 font-medium"
              >
                {confirmar ? "Clique de novo para excluir" : "Excluir"}
              </button>
            )}
            <button type="submit" disabled={salvando} className="rounded-lg bg-marca text-white px-4 py-2 text-sm font-medium hover:bg-marca-forte disabled:opacity-60">
              {salvando ? "Salvando..." : nova ? "Adicionar" : "Salvar"}
            </button>
          </div>
        )}
      </form>
    </div>
  );
}
