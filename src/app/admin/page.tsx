"use client";

// Página Admin: aberta pelo item "Admin" do menu lateral (só para admin).
import MenuLateral from "@/components/MenuLateral";
import LogoInicio from "@/components/LogoInicio";
import PainelAdmin from "@/components/PainelAdmin";

export default function AdminPage() {
  return (
    <div className="min-h-screen bg-slate-100 dark:bg-slate-800">
      <header className="lg:hidden sticky top-0 z-40 bg-white dark:bg-slate-50 border-b border-slate-200 px-6 py-4 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <MenuLateral />
          <LogoInicio />
        </div>
      </header>
      <main className="max-w-5xl mx-auto px-6 py-8">
        <PainelAdmin />
      </main>
    </div>
  );
}
