-- =====================================================================
-- PERMISSÕES POR ÁREA
-- Níveis: consulta (só vê) | registro (vê + registra contatos) | edicao (tudo nos clientes)
-- Admin e quem tem carteira = sempre edicao. Customer Success começa em edicao; as demais em consulta.
--
-- Como funciona: as regras novas são RESTRITIVAS (somam-se às que já existem),
-- então nada que hoje é proibido passa a ser permitido. Se alguma tabela estiver sem
-- RLS ligado, o script liga e cria uma regra "libera leitura/escrita para logados"
-- para manter o comportamento atual — e as restritivas passam a valer por cima.
-- Pode rodar mais de uma vez.
-- =====================================================================

-- 1) Nível de cada área ------------------------------------------------
alter table areas
  add column if not exists permissao text not null default 'consulta'
  check (permissao in ('consulta', 'registro', 'edicao'));

update areas set permissao = 'edicao' where nome = 'Customer Success' and permissao = 'consulta';

-- 2) Quem registrou cada contato ----------------------------------------
alter table client_contacts add column if not exists user_id uuid;
alter table client_contacts alter column user_id set default auth.uid();

-- 3) Funções de apoio ---------------------------------------------------
create or replace function public.eh_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from user_roles where user_id = auth.uid() and role in ('admin', 'csm_admin'))
$$;

create or replace function public.nivel_acesso() returns text
language sql stable security definer set search_path = public as $$
  select case
    when auth.uid() is null then 'consulta'
    when exists (select 1 from profiles where id = auth.uid() and ativo = false) then 'consulta'
    when exists (select 1 from user_roles where user_id = auth.uid() and role in ('admin', 'csm', 'csm_admin')) then 'edicao'
    else coalesce(
      (select a.permissao from profiles p join areas a on a.id = p.area_id where p.id = auth.uid()),
      'consulta')
  end
$$;

grant execute on function public.eh_admin() to authenticated;
grant execute on function public.nivel_acesso() to authenticated;

-- 4) Garante RLS ligado sem mudar o comportamento atual ------------------
do $$
declare t text;
begin
  foreach t in array array['clients', 'client_contacts', 'client_audit', 'profiles', 'user_roles',
                           'hs_scores', 'hs_historico', 'hs_historico_csm', 'hs_historico_operacao']
  loop
    if to_regclass('public.' || t) is not null
       and not (select relrowsecurity from pg_class where oid = ('public.' || t)::regclass) then
      execute format('alter table public.%I enable row level security', t);
      execute format('drop policy if exists "logados_tudo" on public.%I', t);
      execute format('create policy "logados_tudo" on public.%I for all to authenticated using (true) with check (true)', t);
      raise notice 'RLS ligado em % (com regra que mantém o acesso atual)', t;
    end if;
  end loop;
end $$;

-- 5) Regras restritivas -------------------------------------------------
-- Clientes: editar exige nível edicao; criar/excluir só admin (importação)
drop policy if exists "perm_clients_update" on clients;
create policy "perm_clients_update" on clients as restrictive for update to authenticated
  using (nivel_acesso() = 'edicao') with check (nivel_acesso() = 'edicao');
drop policy if exists "perm_clients_insert" on clients;
create policy "perm_clients_insert" on clients as restrictive for insert to authenticated
  with check (eh_admin());
drop policy if exists "perm_clients_delete" on clients;
create policy "perm_clients_delete" on clients as restrictive for delete to authenticated
  using (eh_admin());

-- Contatos: registrar exige registro/edicao; mexer em contato alheio exige edicao
drop policy if exists "perm_contacts_insert" on client_contacts;
create policy "perm_contacts_insert" on client_contacts as restrictive for insert to authenticated
  with check (nivel_acesso() in ('registro', 'edicao'));
drop policy if exists "perm_contacts_update" on client_contacts;
create policy "perm_contacts_update" on client_contacts as restrictive for update to authenticated
  using (nivel_acesso() = 'edicao' or (nivel_acesso() = 'registro' and user_id = auth.uid()))
  with check (nivel_acesso() = 'edicao' or (nivel_acesso() = 'registro' and user_id = auth.uid()));
drop policy if exists "perm_contacts_delete" on client_contacts;
create policy "perm_contacts_delete" on client_contacts as restrictive for delete to authenticated
  using (nivel_acesso() = 'edicao' or (nivel_acesso() = 'registro' and user_id = auth.uid()));

-- Histórico de alterações: quem registra grava; ninguém (fora admin) altera ou apaga
drop policy if exists "perm_audit_insert" on client_audit;
create policy "perm_audit_insert" on client_audit as restrictive for insert to authenticated
  with check (nivel_acesso() in ('registro', 'edicao'));
drop policy if exists "perm_audit_update" on client_audit;
create policy "perm_audit_update" on client_audit as restrictive for update to authenticated
  using (eh_admin()) with check (eh_admin());
drop policy if exists "perm_audit_delete" on client_audit;
create policy "perm_audit_delete" on client_audit as restrictive for delete to authenticated
  using (eh_admin());

-- Papéis (carteira/admin): só admin mexe
drop policy if exists "perm_roles_insert" on user_roles;
create policy "perm_roles_insert" on user_roles as restrictive for insert to authenticated
  with check (eh_admin());
drop policy if exists "perm_roles_update" on user_roles;
create policy "perm_roles_update" on user_roles as restrictive for update to authenticated
  using (eh_admin()) with check (eh_admin());
drop policy if exists "perm_roles_delete" on user_roles;
create policy "perm_roles_delete" on user_roles as restrictive for delete to authenticated
  using (eh_admin());

-- Perfis: cada um altera o próprio (ex: tema); admin altera qualquer um
drop policy if exists "perm_profiles_update" on profiles;
create policy "perm_profiles_update" on profiles as restrictive for update to authenticated
  using (id = auth.uid() or eh_admin()) with check (id = auth.uid() or eh_admin());
drop policy if exists "perm_profiles_delete" on profiles;
create policy "perm_profiles_delete" on profiles as restrictive for delete to authenticated
  using (eh_admin());

-- ...mas área, meta e ativo do próprio perfil só o admin muda (evita alguém se dar mais acesso)
create or replace function public.protege_campos_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not eh_admin() and (
       new.area_id is distinct from old.area_id
    or new.ativo is distinct from old.ativo
    or new.monthly_goal is distinct from old.monthly_goal) then
    raise exception 'Só administradores podem alterar área, meta ou status do usuário.';
  end if;
  return new;
end $$;

drop trigger if exists protege_campos_perfil on profiles;
create trigger protege_campos_perfil before update on profiles
  for each row execute function public.protege_campos_perfil();

-- Health score (importação): só admin grava
do $$
declare t text;
begin
  foreach t in array array['hs_scores', 'hs_historico', 'hs_historico_csm', 'hs_historico_operacao']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists "perm_hs_insert" on public.%I', t);
      execute format('create policy "perm_hs_insert" on public.%I as restrictive for insert to authenticated with check (eh_admin())', t);
      execute format('drop policy if exists "perm_hs_update" on public.%I', t);
      execute format('create policy "perm_hs_update" on public.%I as restrictive for update to authenticated using (eh_admin()) with check (eh_admin())', t);
      execute format('drop policy if exists "perm_hs_delete" on public.%I', t);
      execute format('create policy "perm_hs_delete" on public.%I as restrictive for delete to authenticated using (eh_admin())', t);
    end if;
  end loop;
end $$;

-- 6) "Último contato" do cliente atualizado pelo banco --------------------
-- Quem só tem nível registro não pode editar o cliente, então o banco atualiza
-- o último contato sozinho quando um contato é registrado ou excluído.
create or replace function public.atualiza_ultimo_contato() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.type <> 'tentativa' then
      update clients set last_contact = greatest(coalesce(last_contact::date, new.date::date), new.date::date)
      where id = new.client_id;
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    update clients set last_contact = (select max(date::date) from client_contacts where client_id = old.client_id)
    where id = old.client_id;
    return old;
  end if;
  return null;
end $$;

drop trigger if exists atualiza_ultimo_contato on client_contacts;
create trigger atualiza_ultimo_contato after insert or delete on client_contacts
  for each row execute function public.atualiza_ultimo_contato();
