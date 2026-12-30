"use client";

// Clientes migrados de outros sistemas: acompanha se cada um chega a 80% das corridas previstas.
// Os dados vêm das tabelas migrados_* (db/migrados.sql). Filtros e aba ficam no endereço da página.

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { supabase, usuarioAtual } from "@/lib/supabase";
import { fetchAdmin } from "@/lib/fetchAdmin";
import { carregarClientes } from "@/lib/base";
import { formatarDataHora } from "@/lib/bugs";
import Pagina, { TituloPagina, Abas, Segmentos, BOTAO_SECUNDARIO } from "@/components/Pagina";
import FiltrosMigrados from "@/components/migrados/FiltrosMigrados";
import VisaoGeralMigrados from "@/components/migrados/VisaoGeralMigrados";
import ListaMigrados from "@/components/migrados/ListaMigrados";
import { FILTROS, aplicarFiltros, carregarMigrados, type AbaLista, type Corrida, type Migrado } from "@/lib/migrados";

export default function PaginaMigrados() {
  return <Suspense fallback={<Pagina larga><div className="h-60 animate-pulse rounded-2xl bg-cartao" /></Pagina>}><Migrados /></Suspense>;
}

function Migrados() {
  const router = useRouter();
  const params = useSearchParams();
  const [dados, setDados] = useState<{ casos: Migrado[]; corridas: Corrida[]; minhas: Set<string> } | null>(null);
  const [erro, setErro] = useState("");
  const [ehAdmin, setEhAdmin] = useState(false);
  const [atualizando, setAtualizando] = useState(false);
  const [aviso, setAviso] = useState<{ ok: boolean; texto: string } | null>(null);

  useEffect(() => {
    (async () => {
      const user = await usuarioAtual();
      if (!user) { router.push("/login"); return; }
      supabase.from("user_roles").select("role").eq("user_id", user.id).eq("role", "admin")
        .then(({ data }) => setEhAdmin(Boolean(data?.length)));
      try {
        const [lidos, clientes] = await Promise.all([carregarMigrados(), carregarClientes()]);
        const minhas = new Set(clientes.filter(c => c.csm_id === user.id && c.bandeira).map(c => c.bandeira!.trim()));
        setDados({ ...lidos, minhas });
      } catch {
        setErro("Não foi possível carregar os clientes migrados agora.");
      }
    })();
  }, [router]);

  // Botão "Atualizar agora" (só admin): lê o Lakehouse na hora e recarrega os números.
  async function atualizarAgora() {
    setAtualizando(true); setAviso(null);
    try {
      const res = await fetchAdmin("/api/sync-migrados", {});
      const r = await res.json().catch(() => ({}));
      if (!res.ok || !r.ok) { setAviso({ ok: false, texto: r.error ?? "Não foi possível atualizar agora." }); return; }
      const lidos = await carregarMigrados();
      setDados(d => d && { ...d, ...lidos });
      setAviso({ ok: !r.aviso, texto: `Atualizado: ${r.clientes} clientes migrados.${r.aviso ? ` Atenção: ${r.aviso}` : ""}` });
    } catch {
      setAviso({ ok: false, texto: "Não foi possível atualizar agora." });
    } finally {
      setAtualizando(false);
    }
  }

  const visao = params.get("visao") === "clientes" ? "clientes" : "geral";
  const carteira = params.get("carteira") === "minha" ? "minha" : "todas";
  const lista = (["onboarding", "cs", "perdidos"].includes(params.get("lista") ?? "") ? params.get("lista") : "todos") as AbaLista;
  const escolhas = Object.fromEntries(FILTROS.map(f => [f.chave, params.getAll(f.chave)]));

  const endereco = (mudancas: Record<string, string | string[] | null>, base = "/migrados") => {
    const p = new URLSearchParams(params);
    for (const [chave, v] of Object.entries(mudancas)) {
      p.delete(chave);
      for (const x of Array.isArray(v) ? v : v ? [v] : []) p.append(chave, x);
    }
    return p.size ? `${base}?${p}` : base;
  };
  const mudar = (m: Record<string, string | string[] | null>) => window.history.replaceState(null, "", endereco(m));
  const linkCaso = (id: string) => endereco({}, `/migrados/${encodeURIComponent(id)}`);

  const daCarteira = dados?.casos.filter(c => carteira === "todas" || dados.minhas.has(c.codigo_interno?.trim() ?? "")) ?? [];
  const casos = aplicarFiltros(daCarteira, escolhas);
  const atualizado = dados?.casos.reduce<string | null>((m, c) => (c.sincronizado_em && (!m || c.sincronizado_em > m) ? c.sincronizado_em : m), null) ?? null;

  return (
    <Pagina larga>
      <TituloPagina
        titulo="Clientes migrados"
        descricao={<>Vieram de outros sistemas. A meta é cada um chegar a 80% das corridas previstas.{atualizado && <> Dados de {formatarDataHora(atualizado)}.</>}</>}
        acoes={ehAdmin && (
          <button onClick={atualizarAgora} disabled={atualizando} className={BOTAO_SECUNDARIO}>
            {atualizando ? "Atualizando..." : "Atualizar agora"}
          </button>
        )}
      />
      {aviso && (
        <p className={`text-sm rounded-lg px-3 py-2 ${aviso.ok ? "bg-green-50 text-green-700" : "bg-red-50 text-red-700"}`}>{aviso.texto}</p>
      )}
      <Abas ativa={visao} aoMudar={v => mudar({ visao: v === "geral" ? null : v })} abas={[{ id: "geral", rotulo: "Visão geral" }, { id: "clientes", rotulo: "Clientes" }]} />

      {erro ? <p className="text-sm text-red-600">{erro}</p>
        : !dados ? <div className="h-60 animate-pulse rounded-2xl bg-cartao" />
        : dados.casos.length === 0 ? <p className="rounded-2xl border border-slate-200/80 bg-cartao p-8 text-center text-sm text-gray-500">Ainda não há clientes migrados carregados no CRM.</p>
        : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <Segmentos rotulo="Centrais" valor={carteira} aoMudar={v => mudar({ carteira: v === "todas" ? null : v })}
                opcoes={[{ valor: "todas", texto: "Todos os migrados" }, { valor: "minha", texto: "Minha carteira" }]} />
              <FiltrosMigrados casos={daCarteira} escolhas={escolhas} aoMudar={(chave, v) => mudar({ [chave]: v })}
                aoLimpar={() => mudar(Object.fromEntries(FILTROS.map(f => [f.chave, null])))} />
            </div>
            {visao === "geral"
              ? <VisaoGeralMigrados casos={casos} corridas={dados.corridas} linkCaso={linkCaso}
                  linkLista={extra => endereco({ visao: "clientes", lista: null, ...extra })} />
              : <ListaMigrados casos={casos} aba={lista} aoMudarAba={a => mudar({ lista: a === "todos" ? null : a })} linkCaso={linkCaso} />}
          </>
        )}
    </Pagina>
  );
}
