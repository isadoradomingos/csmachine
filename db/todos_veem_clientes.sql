-- =====================================================================
-- TODOS VEEM TODOS OS CLIENTES
-- A regra antiga só deixava cada CSM ler as centrais da própria carteira: a busca, a
-- página de migrados, os bugs e os gráficos ficavam incompletos para quem não é admin.
-- Aqui abre só a LEITURA, para quem está com o usuário ativo. Editar e registrar contato
-- continuam como antes: o CSM na própria carteira, e o admin em todas.
-- Pode rodar mais de uma vez.
-- =====================================================================

create or replace function public.usuario_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = auth.uid() and coalesce(ativo, true))
$$;
revoke all on function public.usuario_ativo() from public, anon;
grant execute on function public.usuario_ativo() to authenticated;

-- Clientes, contatos e histórico; e os perfis, para mostrar o nome do CSM e de quem registrou
do $$
declare t text;
begin
  foreach t in array array['clients', 'client_contacts', 'client_audit', 'profiles'] loop
    execute format('drop policy if exists "ativos_leem" on public.%I', t);
    execute format('create policy "ativos_leem" on public.%I for select to authenticated using ((select usuario_ativo()))', t);
  end loop;
end $$;
