"use client";

import { useEffect, useState } from "react";
import { supabase, usuarioAtual } from "@/lib/supabase";

// Níveis de acesso aos clientes (definidos por área no Painel de Gestão):
// - consulta: vê clientes, histórico e painel
// - registro: + registra contatos (e edita/exclui os próprios)
// - edicao:   + edita dados do cliente, observações, responsável e qualquer contato
// Admin e quem tem carteira sempre têm "edicao".
// Todos veem todas as centrais; mexer, só na própria carteira (admin, em todas).
// Filial sem CSM: quem mexe é o CSM da principal da rede (db/filiais_da_rede.sql).
// A regra de verdade fica no banco (função nivel_acesso + políticas); aqui só escondemos botões.
export type NivelAcesso = "consulta" | "registro" | "edicao";

export const NIVEIS: { valor: NivelAcesso; rotulo: string; descricao: string }[] = [
  { valor: "consulta", rotulo: "Consulta", descricao: "Vê clientes, histórico e painel" },
  { valor: "registro", rotulo: "Registro", descricao: "Consulta + registra contatos" },
  { valor: "edicao", rotulo: "Edição", descricao: "Registro + edita dados e responsável do cliente" },
];

export function usePermissao(csmDaRede: string | null = null) {
  const [nivel, setNivel] = useState<NivelAcesso | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [ehAdmin, setEhAdmin] = useState(false);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const user = await usuarioAtual();
      const [{ data, error }, admin] = await Promise.all([supabase.rpc("nivel_acesso"), supabase.rpc("eh_admin")]);
      if (!ativo) return;
      setUserId(user?.id ?? null);
      setEhAdmin(admin.data === true);
      // Se a função ainda não existir no banco, mantém o comportamento antigo (tudo liberado).
      setNivel(error ? "edicao" : ((data as NivelAcesso) ?? "consulta"));
    })();
    return () => { ativo = false; };
  }, []);

  /** O cliente é da carteira de quem está logado, ou quem está logado é admin. */
  const podeMexer = (cliente: { csm_id?: string | null } | null) => ehAdmin || (!!userId && (cliente?.csm_id || (cliente && csmDaRede)) === userId);

  return {
    userId,
    podeRegistrar: (c: { csm_id?: string | null } | null) => (nivel === "registro" || nivel === "edicao") && podeMexer(c),
    podeEditar: (c: { csm_id?: string | null } | null) => nivel === "edicao" && podeMexer(c),
  };
}
