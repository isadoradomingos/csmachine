"use client";

// Página Admin: aberta pelo item "Admin" do menu lateral (só para admin).
import Pagina from "@/components/Pagina";
import PainelAdmin from "@/components/PainelAdmin";

export default function AdminPage() {
  return <Pagina><PainelAdmin /></Pagina>;
}
