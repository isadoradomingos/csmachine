"use client";

// Estrutura comum das páginas: fundo, topo do celular, largura e título.
// Toda página nova deve usar estes componentes para manter o mesmo padrão.
import Link from "next/link";
import MenuLateral from "@/components/MenuLateral";
import LogoInicio from "@/components/LogoInicio";

export default function Pagina({ children, larga, aviso, aoClicarLogo }: {
  children: React.ReactNode;
  larga?: boolean; // usa a tela toda (planejamento)
  aviso?: React.ReactNode; // faixa acima do conteúdo
  aoClicarLogo?: () => void;
}) {
  return (
    <div className="min-h-screen bg-fundo">
      {/* No computador o menu lateral já tem o logo; este topo é só do celular. */}
      <header className="lg:hidden sticky top-0 z-40 bg-cartao border-b border-slate-200 px-4 py-3 flex items-center gap-2">
        <MenuLateral />
        <LogoInicio aoClicar={aoClicarLogo} />
      </header>
      {aviso}
      <main className={`${larga ? "max-w-[1500px]" : "max-w-6xl"} mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8 space-y-6`}>{children}</main>
    </div>
  );
}

type Voltar = { rotulo: string; href?: string; onClick?: () => void };

export function TituloPagina({ titulo, descricao, voltar, etiquetas, acoes }: {
  titulo: React.ReactNode;
  descricao?: React.ReactNode;
  voltar?: Voltar;
  etiquetas?: React.ReactNode;
  acoes?: React.ReactNode;
}) {
  const classeVoltar = "inline-flex items-center gap-1 text-sm text-gray-500 hover:text-gray-900 mb-2";
  return (
    <div>
      {voltar && (voltar.href
        ? <Link href={voltar.href} className={classeVoltar}>← {voltar.rotulo}</Link>
        : <button type="button" onClick={voltar.onClick} className={classeVoltar}>← {voltar.rotulo}</button>)}
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h1 className="text-2xl font-bold text-gray-900 break-words">{titulo}</h1>
            {etiquetas}
          </div>
          {descricao && <div className="text-sm text-gray-500 mt-1 max-w-3xl">{descricao}</div>}
        </div>
        {acoes && <div className="flex flex-wrap items-center gap-2">{acoes}</div>}
      </div>
    </div>
  );
}

// Opções lado a lado em que só uma fica ativa (filtros e visões).
export function Segmentos<T extends string>({ rotulo, opcoes, valor, aoMudar }: {
  rotulo: string;
  opcoes: { valor: T; texto: string }[];
  valor: T;
  aoMudar: (v: T) => void;
}) {
  return (
    <div role="group" aria-label={rotulo} className="inline-flex flex-wrap gap-1 rounded-xl border border-slate-200 bg-cartao p-1">
      {opcoes.map(o => (
        <button
          key={o.valor}
          type="button"
          aria-pressed={valor === o.valor}
          onClick={() => aoMudar(o.valor)}
          className={`px-3.5 py-1.5 rounded-lg text-sm font-medium transition-colors ${valor === o.valor ? "bg-marca text-white" : "text-gray-600 hover:bg-slate-100"}`}
        >
          {o.texto}
        </button>
      ))}
    </div>
  );
}

export function Abas<T extends string>({ abas, ativa, aoMudar }: {
  abas: { id: T; rotulo: React.ReactNode }[];
  ativa: T;
  aoMudar: (id: T) => void;
}) {
  return (
    <div className="flex gap-1 border-b border-slate-200 overflow-x-auto overflow-y-hidden [scrollbar-width:none]">
      {abas.map(a => (
        <button
          key={a.id}
          type="button"
          aria-current={ativa === a.id ? "true" : undefined}
          onClick={() => aoMudar(a.id)}
          className={`px-3 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${ativa === a.id ? "border-marca text-blue-600" : "border-transparent text-gray-500 hover:text-gray-900"}`}
        >
          {a.rotulo}
        </button>
      ))}
    </div>
  );
}

export const BOTAO = "inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium bg-marca text-white hover:bg-marca-forte transition-colors disabled:opacity-60";
export const BOTAO_SECUNDARIO = "inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium border border-slate-300 bg-cartao text-gray-700 hover:bg-slate-100 transition-colors disabled:opacity-60";
