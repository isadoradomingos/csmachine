import { createBrowserClient } from "@supabase/ssr";

export const supabase = createBrowserClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

/** Quem está logado, lido da sessão do navegador (sem ir à rede). Quem protege os dados é o banco (RLS). */
export async function usuarioAtual() {
  const { data: { session } } = await supabase.auth.getSession();
  return session?.user ?? null;
}
