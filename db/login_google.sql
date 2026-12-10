-- Login com Google (só @gaudium.com.br) e escolha de área no primeiro acesso.
-- Rodar uma vez no SQL Editor do Supabase.

-- 1) Trava de domínio no banco ------------------------------------------------
-- Qualquer conta nova criada pelo Google precisa ser @gaudium.com.br.
-- Contas criadas pelo Painel de Gestão (senha/convite) não passam por aqui.
create or replace function public.bloqueia_google_fora_do_dominio() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.raw_app_meta_data->>'provider', '') = 'google'
     and lower(coalesce(new.email, '')) not like '%@gaudium.com.br' then
    raise exception 'Somente e-mails @gaudium.com.br podem entrar com Google.';
  end if;
  return new;
end $$;

drop trigger if exists bloqueia_google_fora_do_dominio on auth.users;
create trigger bloqueia_google_fora_do_dominio before insert on auth.users
  for each row execute function public.bloqueia_google_fora_do_dominio();

-- 2) Área: quem ainda não tem pode escolher uma vez -----------------------------
-- Depois de definida, só admin troca (como antes).
create or replace function public.protege_campos_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is not null and not eh_admin() and (
       (new.area_id is distinct from old.area_id and old.area_id is not null)
    or new.ativo is distinct from old.ativo
    or new.monthly_goal is distinct from old.monthly_goal) then
    raise exception 'Só administradores podem alterar área, meta ou status do usuário.';
  end if;
  return new;
end $$;

-- Chamada pela janela do primeiro acesso. Cria o perfil se ainda não existir.
create or replace function public.definir_minha_area(p_area uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  v_nome text;
begin
  if auth.uid() is null then
    raise exception 'Não autenticado.';
  end if;
  if not exists (select 1 from areas where id = p_area and ativo) then
    raise exception 'Área inválida.';
  end if;

  select coalesce(raw_user_meta_data->>'full_name', raw_user_meta_data->>'name', split_part(email, '@', 1))
    into v_nome from auth.users where id = auth.uid();

  insert into profiles (id, full_name, area_id)
  values (auth.uid(), v_nome, p_area)
  on conflict (id) do update set area_id = excluded.area_id
    where profiles.area_id is null;
end $$;

revoke all on function public.definir_minha_area(uuid) from public, anon;
grant execute on function public.definir_minha_area(uuid) to authenticated;
