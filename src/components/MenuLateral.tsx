"use client";

import { createContext, useContext, useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { supabase, usuarioAtual } from "@/lib/supabase";
import { useTema } from "@/components/ThemeProvider";

// Avisa a página inicial para voltar à aba Painel geral quando a pessoa já está nela.
export const EVENTO_IR_INICIO = "crm:ir-inicio";

// Páginas sem barra lateral (a pessoa ainda não entrou).
const SEM_MENU = ["/", "/login"];

const MenuContext = createContext<{ abrir: () => void }>({ abrir: () => {} });

function Icone({ children }: { children: React.ReactNode }) {
  return (
    <svg className="h-5 w-5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  );
}

type Item = { href: string; rotulo: string; soAdmin: boolean; grupo?: string; icone: React.ReactNode };

const ITENS: Item[] = [
  {
    href: "/dashboard",
    rotulo: "Início",
    soAdmin: false,
    icone: (
      <>
        <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
        <polyline points="9 22 9 12 15 12 15 22" />
      </>
    ),
  },
  {
    href: "/bugs",
    rotulo: "Bugs nas centrais",
    soAdmin: false,
    icone: (
      <>
        <rect x="8" y="6" width="8" height="14" rx="4" />
        <path d="M12 6V3M8 10H4M16 10h4M8 15H4M16 15h4M9 4l1.5 2M15 4l-1.5 2" />
      </>
    ),
  },
  {
    href: "/migrados",
    rotulo: "Clientes migrados",
    soAdmin: false,
    icone: (
      <>
        <path d="M3 12h13M11 7l5 5-5 5" />
        <path d="M14 3h5a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-5" />
      </>
    ),
  },
  {
    href: "/nps",
    rotulo: "NPS",
    soAdmin: false,
    icone: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M8 14s1.5 2 4 2 4-2 4-2M9 9h.01M15 9h.01" />
      </>
    ),
  },
  {
    href: "/kpis",
    rotulo: "KPIs e metas",
    soAdmin: false,
    icone: <path d="M4 20V10M10 20V4M16 20v-7M21 20H3" />,
  },
  {
    href: "/planejamento",
    rotulo: "Planejamento semanal",
    soAdmin: false,
    grupo: "Ferramentas do CS",
    icone: (
      <>
        <rect x="3" y="4" width="18" height="17" rx="2" />
        <path d="M3 9h18M8 2v4M16 2v4M9 13v4M15 13v2" />
      </>
    ),
  },
  {
    href: "/resumos",
    rotulo: "Resumos de reuniões",
    soAdmin: false,
    grupo: "Ferramentas do CS",
    icone: (
      <>
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
        <path d="M8 9h8M8 13h5" />
      </>
    ),
  },
  {
    href: "/admin",
    rotulo: "Admin",
    soAdmin: true,
    icone: (
      <>
        <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />
        <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
      </>
    ),
  },
];

// Some com o texto quando a barra está recolhida (só no computador; no celular o texto aparece sempre).
const TEXTO = "whitespace-nowrap recolhido:lg:hidden";
const LINHA = "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left recolhido:lg:justify-center recolhido:lg:px-0";

// Estrutura de todas as páginas: barra lateral fixa + conteúdo.
// No computador a barra fica aberta por padrão e pode ser recolhida (só ícones); a escolha fica salva no navegador.
// No celular ela fica escondida e abre pelo botão ☰ do cabeçalho.
// O recolhido é uma classe no <html>, aplicada antes da página aparecer (ver layout.tsx).
export function EstruturaMenu({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { tema, alternarTema } = useTema();
  const temMenu = !SEM_MENU.includes(pathname);

  const [aberto, setAberto] = useState(false); // celular
  const [recolhido, setRecolhido] = useState(false); // computador
  const [grupoFechado, setGrupoFechado] = useState(false); // submenu "Ferramentas do CS"
  const [nome, setNome] = useState("");
  const [roles, setRoles] = useState<string[]>([]);
  const [area, setArea] = useState("");

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRecolhido(document.documentElement.classList.contains("menu-recolhido"));
    try { setGrupoFechado(localStorage.getItem("menu_ferramentas_fechado") === "1"); } catch {}
  }, []);

  useEffect(() => {
    if (!temMenu) return;
    let ativo = true;
    (async () => {
      const user = await usuarioAtual();
      if (!user || !ativo) return;
      const [{ data: profile }, { data: userRoles }] = await Promise.all([
        supabase.from("profiles").select("full_name, area_id").eq("id", user.id).single(),
        supabase.from("user_roles").select("role").eq("user_id", user.id),
      ]);
      if (!ativo) return;
      setNome(profile?.full_name ?? "");
      setRoles((userRoles ?? []).map((r: { role: string }) => r.role));
      if (profile?.area_id) {
        const { data: dadosArea } = await supabase.from("areas").select("nome").eq("id", profile.area_id).single();
        if (ativo) setArea(dadosArea?.nome ?? "");
      }
    })();
    return () => { ativo = false; };
  }, [temMenu]);

  function alternarRecolhido() {
    const novo = !recolhido;
    setRecolhido(novo);
    document.documentElement.classList.toggle("menu-recolhido", novo);
    try { localStorage.setItem("menu_recolhido", novo ? "1" : "0"); } catch {}
  }

  function alternarGrupo() {
    const novo = !grupoFechado;
    setGrupoFechado(novo);
    try { localStorage.setItem("menu_ferramentas_fechado", novo ? "1" : "0"); } catch {}
  }

  function irInicio() {
    setAberto(false);
    window.dispatchEvent(new Event(EVENTO_IR_INICIO));
  }

  async function sair() {
    setAberto(false);
    await supabase.auth.signOut();
    setNome("");
    setArea("");
    setRoles([]);
    router.push("/login");
  }

  if (!temMenu) return <>{children}</>;

  const linkMenu = (item: Item) => {
    const ativo = pathname === item.href || pathname.startsWith(`${item.href}/`);
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={item.href === "/dashboard" ? irInicio : () => setAberto(false)}
        aria-current={ativo ? "page" : undefined}
        aria-label={item.rotulo}
        title={recolhido ? item.rotulo : undefined}
        className={`${LINHA} ${ativo ? "bg-blue-50 text-blue-700 font-medium" : "text-gray-700 hover:bg-slate-100"}`}
      >
        <Icone>{item.icone}</Icone>
        <span className={TEXTO}>{item.rotulo}</span>
      </Link>
    );
  };

  const iniciais = nome ? nome.split(" ").filter(Boolean).map(n => n[0]).slice(0, 2).join("") : "?";

  return (
    <MenuContext.Provider value={{ abrir: () => setAberto(true) }}>
      {aberto && <div className="fixed inset-0 bg-black/40 z-50 lg:hidden" onClick={() => setAberto(false)} />}

      <aside
        aria-label="Menu"
        className={`fixed inset-y-0 left-0 z-50 lg:z-30 w-72 max-w-[80vw] lg:w-64 recolhido:lg:w-16 bg-cartao border-r border-slate-200 flex flex-col overflow-hidden transition-[transform,width,visibility] duration-200 lg:visible lg:translate-x-0 ${
          aberto ? "visible translate-x-0 shadow-xl" : "invisible -translate-x-full"
        }`}
      >
        {/* Logo + botão de recolher */}
        <div className="h-16 shrink-0 px-3 flex items-center justify-between gap-2 border-b border-slate-100 recolhido:lg:justify-center">
          <Link
            href="/dashboard"
            onClick={irInicio}
            title="Ir para a página inicial"
            className={`flex items-center gap-2 px-1 rounded-lg hover:opacity-80 transition-opacity ${TEXTO}`}
          >
            <Image src="/gaudium-logo.png" alt="" width={32} height={32} className="h-8 w-8 object-contain" />
            <span className="text-base font-semibold text-gray-900 whitespace-nowrap">CRM Gaudium</span>
          </Link>
          <button
            type="button"
            onClick={alternarRecolhido}
            aria-expanded={!recolhido}
            aria-label={recolhido ? "Abrir barra lateral" : "Recolher barra lateral"}
            title={recolhido ? "Abrir barra lateral" : "Recolher barra lateral"}
            className="hidden lg:flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-gray-500 hover:bg-slate-100 hover:text-gray-700 transition-colors"
          >
            <Icone>
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <path d="M9 4v16" />
              <path d={recolhido ? "M13.5 9.5 16 12l-2.5 2.5" : "M16 9.5 13.5 12l2.5 2.5"} />
            </Icone>
          </button>
          <button
            type="button"
            onClick={() => setAberto(false)}
            aria-label="Fechar menu"
            className="lg:hidden h-9 w-9 text-gray-400 hover:text-gray-600 text-xl leading-none"
          >
            ×
          </button>
        </div>

        {/* Navegação */}
        <nav className="flex-1 overflow-y-auto overflow-x-hidden px-3 py-4 space-y-1">
          {ITENS.filter(i => !i.soAdmin || roles.includes("admin")).map((item, i, lista) => {
            if (!item.grupo) return linkMenu(item);
            // O submenu inteiro é desenhado no primeiro item do grupo.
            if (lista[i - 1]?.grupo === item.grupo) return null;
            return (
              <div key={item.grupo}>
                {/* Com a barra recolhida só cabem os ícones: some o título e as páginas aparecem direto. */}
                <button
                  type="button"
                  onClick={alternarGrupo}
                  aria-expanded={!grupoFechado}
                  className={`${LINHA} recolhido:lg:hidden text-gray-700 hover:bg-slate-100`}
                >
                  <Icone>
                    <path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z" />
                  </Icone>
                  <span className="flex-1 whitespace-nowrap">{item.grupo}</span>
                  <svg className={`h-4 w-4 shrink-0 text-gray-400 transition-transform ${grupoFechado ? "" : "rotate-180"}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </button>
                <div className={`mt-1 ml-5 pl-2 border-l border-slate-200 space-y-1 recolhido:lg:block recolhido:lg:m-0 recolhido:lg:p-0 recolhido:lg:border-0 ${grupoFechado ? "hidden" : ""}`}>
                  {lista.filter(x => x.grupo === item.grupo).map(linkMenu)}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Rodapé: tema, usuário e sair */}
        <div className="shrink-0 px-3 py-3 border-t border-slate-100 space-y-1">
          <button
            type="button"
            role="switch"
            aria-checked={tema === "dark"}
            aria-label="Tema escuro"
            title={recolhido ? "Tema escuro" : undefined}
            onClick={alternarTema}
            className={`${LINHA} text-gray-700 hover:bg-slate-100`}
          >
            <Icone>
              <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />
            </Icone>
            <span className={`flex-1 ${TEXTO}`}>Tema escuro</span>
            <span className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors ${TEXTO} ${tema === "dark" ? "bg-marca" : "bg-slate-300"}`}>
              <span className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${tema === "dark" ? "translate-x-[22px]" : "translate-x-0.5"}`} />
            </span>
          </button>

          <div className="flex items-center gap-3 px-1.5 py-2 recolhido:lg:justify-center recolhido:lg:px-0" title={recolhido ? nome : undefined}>
            <div className="h-9 w-9 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-semibold shrink-0">
              {iniciais}
            </div>
            <div className={`min-w-0 ${TEXTO}`}>
              <p className="text-sm font-medium text-gray-900 truncate">{nome || "Carregando..."}</p>
              <div className="flex gap-1 mt-0.5 flex-wrap">
                {area && (
                  <span className="text-[11px] px-2 py-0.5 rounded-full font-medium bg-slate-100 text-slate-600">{area}</span>
                )}
                {roles.includes("admin") && (
                  <span className="text-[11px] px-2 py-0.5 rounded-full font-medium bg-blue-100 text-blue-700">Admin</span>
                )}
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={sair}
            aria-label="Sair"
            title={recolhido ? "Sair" : undefined}
            className={`${LINHA} text-gray-700 hover:bg-slate-100`}
          >
            <Icone>
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <polyline points="16 17 21 12 16 7" />
        <line x1="21" y1="12" x2="9" y2="12" />
            </Icone>
            <span className={TEXTO}>Sair</span>
          </button>
        </div>
      </aside>

      <div className="lg:pl-64 recolhido:lg:pl-16 transition-[padding] duration-200">{children}</div>
    </MenuContext.Provider>
  );
}

// Botão ☰ do cabeçalho: só no celular, porque no computador a barra já está sempre na tela.
export default function MenuLateral() {
  const { abrir } = useContext(MenuContext);
  return (
    <button
      type="button"
      onClick={abrir}
      aria-label="Abrir menu"
      className="lg:hidden h-9 w-9 flex items-center justify-center rounded-lg hover:bg-slate-200/70 transition-colors"
    >
      <svg className="h-5 w-5 text-gray-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <line x1="3" y1="6" x2="21" y2="6" />
        <line x1="3" y1="12" x2="21" y2="12" />
        <line x1="3" y1="18" x2="21" y2="18" />
      </svg>
    </button>
  );
}
