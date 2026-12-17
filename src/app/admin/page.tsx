"use client";

// O Painel de Gestão agora é a aba "Admin" do início. Este endereço só redireciona.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

export default function AdminRedireciona() {
  const router = useRouter();
  useEffect(() => { router.replace("/dashboard?aba=admin"); }, [router]);
  return null;
}
