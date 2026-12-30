"use client";

// Admin → Base de clientes: mostra o que a atualização pelo Lakehouse mudaria e só grava depois da confirmação.

import { useEffect, useMemo, useState } from "react";
import Pagina, { TituloPagina } from "@/components/Pagina";
import { fetchAdmin } from "@/lib/fetchAdmin";
import { limparBase } from "@/lib/base";
import { supabase } from "@/lib/supabase";
import type { Campo, CentralNova, Fora, Mudanca } from "@/lib/fabric/baseRegras";

type Previa = { novas: CentralNova[]; mudancas: Mudanca[]; semCadastro: number; contatosDiferentes: number; fora: Fora[]; assinatura: string };
type Execucao = { iniciado_em: string; ok: boolean | null; automatica: boolean; novas: number | null; alteradas: number | null; erro: string | null };
type Linha = { chave: string; codigo: string; marca: string; de: string | null; para: string };

const CAMPOS: [Campo, string][] = [
  ["status", "Ativa ou inativa"], ["situacao", "Situação"], ["marca", "Nome"], ["operacao", "Serviço"], ["plano", "Plano"], ["cluster", "Cluster"],
  ["tipo_central", "Principal ou filial"], ["rede", "Rede"], ["cidade", "Cidade"], ["representante_legal", "Representante"], ["telefone", "Telefone"], ["email", "E-mail"],
];
const MAX_LINHAS = 200;
const BOTAO = "px-4 py-2 rounded-lg text-sm font-medium bg-marca text-white hover:bg-marca-forte disabled:opacity-50";
const n = (v: number) => v.toLocaleString("pt-BR");

export default function BaseDeClientes() {
  const [previa, setPrevia] = useState<Previa | null>(null);
  const [ultima, setUltima] = useState<Execucao | null>(null);
  const [ocupado, setOcupado] = useState<"previa" | "gravar" | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [grupo, setGrupo] = useState("");
  const [soTrocas, setSoTrocas] = useState(false);
  const [busca, setBusca] = useState("");

  useEffect(() => {
    supabase.from("base_sync_runs").select("iniciado_em, ok, automatica, novas, alteradas, erro").order("id", { ascending: false }).limit(1)
      .then(({ data }) => setUltima((data?.[0] as Execucao | undefined) ?? null));
  }, [msg]);

  async function chamar(assinatura?: string) {
    setOcupado(assinatura ? "gravar" : "previa"); setMsg(null);
    try {
      const res = await fetchAdmin("/api/sync-base", { assinatura });
      const r = await res.json().catch(() => ({}));
      if (!res.ok || !r.ok) {
        setMsg({ ok: false, texto: r.error ?? "Não foi possível concluir." });
        if (assinatura) setPrevia(null);
        return;
      }
      if (assinatura) {
        limparBase(); setPrevia(null);
        setMsg({ ok: true, texto: `Pronto: ${n(r.novas)} centrais novas e ${n(r.alteradas)} atualizadas. A partir de agora a base se atualiza sozinha todo dia de manhã.` });
      } else { setPrevia(r); setGrupo(""); setBusca(""); }
    } catch {
      setMsg({ ok: false, texto: "A conexão caiu antes da resposta. Veja a prévia de novo para conferir o que falta." });
      if (assinatura) setPrevia(null);
    } finally {
      setOcupado(null);
    }
  }

  const grupos = useMemo(() => {
    if (!previa) return [];
    const lista: { id: string; rotulo: string; linhas: Linha[] }[] = [{
      id: "novas", rotulo: "Centrais novas",
      linhas: previa.novas.map(c => ({
        chave: c.bandeira, codigo: c.bandeira, marca: c.marca ?? "", de: null,
        para: [c.operacao, c.plano, c.cluster && `Cluster ${c.cluster}`, c.cidade].filter(Boolean).join(" · "),
      })),
    }];
    for (const [campo, rotulo] of CAMPOS) {
      lista.push({ id: campo, rotulo, linhas: previa.mudancas.filter(m => m.campo === campo).map(m => ({ chave: m.id, codigo: m.codigo, marca: m.marca, de: m.de, para: m.para })) });
    }
    return lista.filter(g => g.linhas.length);
  }, [previa]);

  const aberto = grupos.find(g => g.id === grupo) ?? grupos[0];
  const termo = busca.trim().toLowerCase();
  const linhas = (aberto?.linhas ?? []).filter(l =>
    (!soTrocas || aberto?.id === "novas" || l.de) && (!termo || l.marca.toLowerCase().includes(termo) || l.codigo.includes(termo)));
  const conta = (campo: Campo, para: string) => previa?.mudancas.filter(m => m.campo === campo && m.para === para).length ?? 0;
  const centrais = new Set(previa?.mudancas.map(m => m.id)).size;

  return (
    <Pagina>
      <TituloPagina
        voltar={{ rotulo: "Admin", href: "/admin" }}
        titulo="Base de clientes"
        descricao="Compara o cadastro do CRM com o Lakehouse e mostra o que muda. Nada é gravado até você confirmar. CSM, carteira, percepções e registros de contato nunca são alterados."
        acoes={<button onClick={() => chamar()} disabled={!!ocupado} className={BOTAO}>{ocupado === "previa" ? "Lendo o Lakehouse..." : previa ? "Ver a prévia de novo" : "Ver a prévia"}</button>}
      />

      {ultima && (
        <p className="text-xs text-gray-500">
          Última atualização {ultima.automatica ? "automática" : "manual"}: {new Date(ultima.iniciado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
          {ultima.ok ? ` · ${n(ultima.novas ?? 0)} novas, ${n(ultima.alteradas ?? 0)} atualizadas` : ultima.ok === false ? ` · não concluída: ${ultima.erro}` : " · em andamento"}
        </p>
      )}
      {msg && <p role="status" className={`text-sm rounded-lg px-3 py-2 ${msg.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>{msg.texto}</p>}

      {previa && !grupos.length && <p className="text-sm text-gray-500">A base já está igual ao Lakehouse. Não há nada para mudar.</p>}

      {previa && previa.fora.length > 0 && (
        <details className="bg-cartao rounded-2xl border border-slate-200/80 shadow-sm p-6">
          <summary className="cursor-pointer text-sm font-medium text-gray-900">{n(previa.fora.length)} centrais do Lakehouse não entram no CRM</summary>
          <ul className="mt-3 max-h-72 overflow-auto divide-y divide-slate-200/70 text-sm">
            {previa.fora.map(f => (
              <li key={f.codigo} className="py-2 flex flex-wrap justify-between gap-x-4"><span className="text-gray-900">{f.marca} <span className="text-gray-500">({f.codigo})</span></span><span className="text-gray-500">{f.motivo}</span></li>
            ))}
          </ul>
        </details>
      )}

      {previa && aberto && (
        <section className="bg-cartao rounded-2xl border border-slate-200/80 shadow-sm p-6 space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Numero rotulo="Centrais novas, sem CSM" valor={previa.novas.length} />
            <Numero rotulo="Saem da carteira ativa" valor={conta("status", "inativo")} />
            <Numero rotulo="Voltam a ficar ativas" valor={conta("status", "ativo")} />
            <Numero rotulo="Recebem a etiqueta Suspensa" valor={conta("situacao", "Suspensa")} />
          </div>
          {(previa.semCadastro > 0 || previa.contatosDiferentes > 0) && (
            <p className="text-xs text-gray-500">
              Ficam como estão: {n(previa.semCadastro)} centrais do CRM que não existem no Lakehouse e {n(previa.contatosDiferentes)} com telefone ou e-mail diferente do de lá.
            </p>
          )}

          <div className="flex flex-wrap gap-2">
            {grupos.map(g => (
              <button
                key={g.id} onClick={() => setGrupo(g.id)} aria-pressed={g === aberto}
                className={`px-3 py-1.5 rounded-lg text-sm border ${g === aberto ? "border-blue-600 text-blue-600 font-medium" : "border-slate-200 text-gray-600 hover:bg-slate-100"}`}
              >
                {g.rotulo} <span className="text-xs">{n(g.linhas.length)}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <input
              value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nome ou código" aria-label="Buscar por nome ou código"
              className="w-full sm:w-72 rounded-lg border border-gray-300 bg-cartao px-3 py-2 text-sm text-gray-900"
            />
            {aberto.id !== "novas" && (
              <label className="flex items-center gap-2 text-sm text-gray-700">
                <input type="checkbox" checked={soTrocas} onChange={e => setSoTrocas(e.target.checked)} />
                Só o que troca um valor já preenchido ({n(aberto.linhas.filter(l => l.de).length)})
              </label>
            )}
          </div>

          <div className="max-h-96 overflow-auto border border-slate-200/70 rounded-lg">
            <table className="w-full text-sm">
              <thead className="sticky top-0 bg-slate-50">
                <tr className="text-left text-xs text-gray-500">
                  <th className="p-2">Central</th><th className="p-2">Código</th>
                  {aberto.id !== "novas" && <th className="p-2">Hoje no CRM</th>}
                  <th className="p-2">{aberto.id === "novas" ? "Cadastro" : "Vai ficar"}</th>
                </tr>
              </thead>
              <tbody>
                {linhas.slice(0, MAX_LINHAS).map(l => (
                  <tr key={l.chave} className="border-t border-slate-200/70">
                    <td className="p-2 text-gray-900">{l.marca}</td><td className="p-2 text-gray-500">{l.codigo}</td>
                    {aberto.id !== "novas" && <td className="p-2 text-gray-500">{l.de ?? "vazio"}</td>}
                    <td className="p-2 font-medium text-gray-900">{l.para}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!linhas.length && <p className="p-4 text-sm text-gray-500">Nenhuma central encontrada.</p>}
          </div>
          {linhas.length > MAX_LINHAS && <p className="text-xs text-gray-500">Mostrando {MAX_LINHAS} de {n(linhas.length)}. Use a busca para achar as outras.</p>}

          <button onClick={() => chamar(previa.assinatura)} disabled={!!ocupado} className={BOTAO}>
            {ocupado === "gravar" ? "Gravando, não feche a página..." : `Confirmar: incluir ${n(previa.novas.length)} e atualizar ${n(centrais)} centrais`}
          </button>
        </section>
      )}
    </Pagina>
  );
}

function Numero({ rotulo, valor }: { rotulo: string; valor: number }) {
  return (
    <div className="rounded-xl border border-slate-200/80 p-3">
      <p className="text-xs text-gray-500">{rotulo}</p>
      <p className="text-xl font-semibold text-gray-900">{n(valor)}</p>
    </div>
  );
}
