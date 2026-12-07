import { supabase } from "@/lib/supabase";

// Chama uma rota /api de administração mandando o token da sessão,
// para o servidor conferir que quem pediu é admin.
export async function fetchAdmin(url: string, body: unknown): Promise<Response> {
  const { data: { session } } = await supabase.auth.getSession();
  return fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(session ? { Authorization: `Bearer ${session.access_token}` } : {}),
    },
    body: JSON.stringify(body),
  });
}
