-- =====================================================================
-- FILIAIS SEM CSM: QUEM CUIDA É O CSM DA CENTRAL PRINCIPAL DA REDE
-- A filial não entra na carteira (csm_id continua vazio), mas o CSM da principal
-- pode editar e registrar contato nela. Vale sozinho para filiais novas e para trocas
-- de CSM. Filial que tem CSM próprio continua só com ele (e com o admin).
-- Os níveis de acesso de db/permissoes.sql continuam valendo por cima.
-- Rodar depois de db/todos_veem_clientes.sql. Pode rodar mais de uma vez.
-- =====================================================================

-- Para achar a principal da rede sem ler a base inteira
create index if not exists clients_principal_rede_idx
  on clients (lower(regexp_replace(trim(rede), '\s+', ' ', 'g'))) where tipo_central = 'Principal' and status = 'ativo';

create or replace function public.csm_da_rede(cliente uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select p.csm_id
  from clients f
  join clients p on lower(regexp_replace(trim(p.rede), '\s+', ' ', 'g')) = lower(regexp_replace(trim(f.rede), '\s+', ' ', 'g'))
  where f.id = cliente and f.csm_id is null and f.tipo_central = 'Filial' and trim(f.rede) <> ''
    and p.tipo_central = 'Principal' and p.status = 'ativo' and p.csm_id is not null
  order by p.bandeira
  limit 1
$$;
revoke all on function public.csm_da_rede(uuid) from public, anon;
grant execute on function public.csm_da_rede(uuid) to authenticated;

-- O CSM da principal edita a filial; pode assumir, mas não passar para outra pessoa (só admin)
drop policy if exists "rede_edita" on clients;
create policy "rede_edita" on clients for update to authenticated
  using (csm_da_rede(id) = auth.uid())
  with check (csm_da_rede(id) = auth.uid() and (csm_id is null or csm_id = auth.uid()));

drop policy if exists "rede_registra" on client_contacts;
create policy "rede_registra" on client_contacts for insert to authenticated
  with check (csm_da_rede(client_id) = auth.uid());
drop policy if exists "rede_edita" on client_contacts;
create policy "rede_edita" on client_contacts for update to authenticated
  using (csm_da_rede(client_id) = auth.uid()) with check (csm_da_rede(client_id) = auth.uid());
drop policy if exists "rede_exclui" on client_contacts;
create policy "rede_exclui" on client_contacts for delete to authenticated
  using (csm_da_rede(client_id) = auth.uid());

drop policy if exists "rede_registra" on client_audit;
create policy "rede_registra" on client_audit for insert to authenticated
  with check (csm_da_rede(client_id) = auth.uid());
