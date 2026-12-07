"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

// Níveis de acesso aos clientes (definidos por área no Painel de Gestão):
// - consulta: vê clientes, histórico e painel
// - registro: + registra contatos (e edita/exclui os próprios)
// - edicao:   + edita dados do cliente, observações, responsável e qualquer contato
// Admin e quem tem carteira sempre têm "edicao".
// A regra de verdade fica no banco (função nivel_acesso + políticas); aqui só escondemos botões.
export type NivelAcesso = "consulta" | "registro" | "edicao";

export const NIVEIS: { valor: NivelAcesso; rotulo: string; descricao: string }[] = [
  { valor: "consulta", rotulo: "Consulta", descricao: "Vê clientes, histórico e painel" },
  { valor: "registro", rotulo: "Registro", descricao: "Consulta + registra contatos" },
  { valor: "edicao", rotulo: "Edição", descricao: "Registro + edita dados e responsável do cliente" },
];

export function usePermissao() {
  const [nivel, setNivel] = useState<NivelAcesso | null>(null);
  const [userId, setUserId] = useState<string | null>(null);

  useEffect(() => {
    let ativo = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      const { data, error } = await supabase.rpc("nivel_acesso");
      if (!ativo) return;
      setUserId(user?.id ?? null);
      // Se a função ainda não existir no banco, mantém o comportamento antigo (tudo liberado).
      setNivel(error ? "edicao" : ((data as NivelAcesso) ?? "consulta"));
    })();
    return () => { ativo = false; };
  }, []);

  return {
    nivel,
    userId,
    podeRegistrar: nivel === "registro" || nivel === "edicao",
    podeEditar: nivel === "edicao",
  };
}
