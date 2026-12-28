"use client";

import Link from "next/link";
import Image from "next/image";

// Só no celular: no computador o logo fica na barra lateral.
// Logo + nome no canto superior esquerdo: leva para a página inicial (Painel geral).
// Na própria página inicial, `aoClicar` troca para a aba Painel geral.
export default function LogoInicio({ aoClicar }: { aoClicar?: () => void }) {
  return (
    <Link
      href="/dashboard"
      onClick={aoClicar}
      title="Ir para a página inicial"
      className="lg:hidden flex items-center gap-2 rounded-lg hover:opacity-80 transition-opacity"
    >
      <Image src="/gaudium-logo.png" alt="CRM Gaudium" width={32} height={32} className="h-8 w-8 object-contain" />
      <span className="text-lg font-semibold text-gray-900">CRM Gaudium</span>
    </Link>
  );
}
