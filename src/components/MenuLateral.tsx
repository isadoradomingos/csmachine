"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { useRouter } from "next/navigation";
import { useTema } from "@/components/ThemeProvider";

export default function MenuLateral() {
  const router = useRouter();
  const { tema, alternarTema } = useTema();
  const [aberto, setAberto] = useState(false);
  const [nome, setNome] = useState("");
  const [roles, setRoles] = useState<string[]>([]);
  const [area, setArea] = useState("");

  useEffect(() => {
    if (!aberto) return;
    // Carrega dados do usuário logado só quando o menu abre
    let ativo = true;
    (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || !ativo) return;
      const { data: profile } = await supabase.from("profiles").select("full_name, area_id").eq("id", user.id).single();
      if (ativo && profile) setNome(profile.full_name ?? "");
      if (profile?.area_id) {
        const { data: area } = await supabase.from("areas").select("nome").eq("id", profile.area_id).single();
        if (ativo) setArea(area?.nome ?? "");
      }
      const { data: userRoles } = await supabase.from("user_roles").select("role").eq("user_id", user.id);
      if (ativo) setRoles((userRoles ?? []).map((r: { role: string }) => r.role));
    })();
    return () => { ativo = false; };
  }, [aberto]);

  // Quem já está logado troca a senha direto na tela de nova senha, sem depender de e-mail
  // (o envio de e-mails do Supabase tem limite por hora).
  function trocarSenha() {
    setAberto(false);
    router.push("/reset-password");
  }

  async function sair() {
    await supabase.auth.signOut();
    router.push("/login");
  }

  const rotuloCargo = (r: string) => (r === "admin" ? "Admin" : r === "csm" ? "Carteira" : r);

  return (
    <>
      {/* Botão hambúrguer */}
      <button
        onClick={() => setAberto(true)}
        aria-label="Abrir menu"
        className="h-9 w-9 flex items-center justify-center rounded-lg hover:bg-slate-200/70 transition-colors"
      >
        <svg className="h-5 w-5 text-gray-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <line x1="3" y1="6" x2="21" y2="6" />
          <line x1="3" y1="12" x2="21" y2="12" />
          <line x1="3" y1="18" x2="21" y2="18" />
        </svg>
      </button>

      {/* Overlay + painel deslizante */}
      {aberto && (
        <>
          <div className="fixed inset-0 bg-black/40 z-50" onClick={() => setAberto(false)} />
          <div className="fixed top-0 left-0 h-full w-72 max-w-[80vw] bg-white z-50 shadow-xl flex flex-col animate-[slideIn_0.2s_ease-out]">
            <style>{`@keyframes slideIn { from { transform: translateX(-100%); } to { transform: translateX(0); } }`}</style>

            {/* Cabeçalho com dados do usuário */}
            <div className="px-5 py-6 border-b border-slate-100">
              <div className="flex items-center justify-between mb-4">
                <span className="text-sm font-semibold text-gray-900">Menu</span>
                <button onClick={() => setAberto(false)} className="text-gray-400 hover:text-gray-600 text-lg leading-none">×</button>
              </div>
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-sm font-semibold shrink-0">
                  {nome ? nome.split(" ").map(n => n[0]).slice(0, 2).join("") : "?"}
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium text-gray-900 truncate">{nome || "Carregando..."}</p>
                  <div className="flex gap-1 mt-0.5 flex-wrap">
                    {area && (
                      <span className="text-xs px-2 py-0.5 rounded-full font-medium bg-slate-100 text-slate-600">{area}</span>
                    )}
                    {roles.map(r => (
                      <span key={r} className={`text-xs px-2 py-0.5 rounded-full font-medium ${r === "admin" ? "bg-purple-100 text-purple-700" : "bg-blue-100 text-blue-700"}`}>
                        {rotuloCargo(r)}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Ações */}
            <div className="flex-1 px-3 py-4 space-y-1">
              <button
                onClick={() => { setAberto(false); router.push("/dashboard"); }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-gray-700 hover:bg-slate-100 transition-colors text-left"
              >
                <svg className="h-4 w-4 text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
                  <polyline points="9 22 9 12 15 12 15 22" />
                </svg>
                Início
              </button>
              <button
                onClick={() => { setAberto(false); router.push("/bugs"); }}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-gray-700 hover:bg-slate-100 transition-colors text-left"
              >
                <svg className="h-4 w-4 text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="8" y="6" width="8" height="14" rx="4" />
                  <path d="M12 6V3M8 10H4M16 10h4M8 15H4M16 15h4M9 4l1.5 2M15 4l-1.5 2" />
                </svg>
                Bugs nas centrais
              </button>
              {roles.includes("admin") && (
                <button
                  onClick={() => { setAberto(false); router.push("/dashboard?aba=admin"); }}
                  className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-gray-700 hover:bg-slate-100 transition-colors text-left"
                >
                  <svg className="h-4 w-4 text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                  </svg>
                  Admin
                </button>
              )}
              <button
                onClick={trocarSenha}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-gray-700 hover:bg-slate-100 transition-colors text-left"
              >
                <svg className="h-4 w-4 text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                  <path d="M7 11V7a5 5 0 0 1 10 0v4" />
                </svg>
                Trocar senha
              </button>

              {/* Alternar tema claro/escuro */}
              <button
                onClick={alternarTema}
                className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-gray-700 hover:bg-slate-100 transition-colors text-left"
              >
                {tema === "dark" ? (
                  <svg className="h-4 w-4 text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
                  </svg>
                ) : (
                  <svg className="h-4 w-4 text-gray-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="5" />
                    <line x1="12" y1="1" x2="12" y2="3" /><line x1="12" y1="21" x2="12" y2="23" />
                    <line x1="4.22" y1="4.22" x2="5.64" y2="5.64" /><line x1="18.36" y1="18.36" x2="19.78" y2="19.78" />
                    <line x1="1" y1="12" x2="3" y2="12" /><line x1="21" y1="12" x2="23" y2="12" />
                    <line x1="4.22" y1="19.78" x2="5.64" y2="18.36" /><line x1="18.36" y1="5.64" x2="19.78" y2="4.22" />
                  </svg>
                )}
                {tema === "dark" ? "Mudar para tema claro" : "Mudar para tema escuro"}
              </button>
            </div>

            {/* Rodapé: sair */}
            <div className="px-3 py-4 border-t border-slate-100">
              <button onClick={sair} className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm text-red-500 hover:bg-red-50 transition-colors text-left">
                <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                  <polyline points="16 17 21 12 16 7" />
                  <line x1="21" y1="12" x2="9" y2="12" />
                </svg>
                Sair
              </button>
            </div>
          </div>
        </>
      )}
    </>
  );
}
