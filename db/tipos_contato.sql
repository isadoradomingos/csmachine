-- =====================================================================
-- TIPOS DE CONTATO POR ÁREA + MÉTRICAS DO CS SEPARADAS
-- - Cada área tem seus tipos de contato (CS mantém os atuais).
--   Áreas sem tipos próprios usam os tipos gerais.
-- - Cada contato guarda a área de quem registrou e se conta para o CS (conta_cs).
--   Contatos antigos contam para o CS. Metas, ranking e "último contato" usam só conta_cs.
-- Pode rodar mais de uma vez.
-- =====================================================================

-- 1) Coluna "type" do contato passa a aceitar tipos novos ------------------
do $$
declare r record;
begin
  if (select data_type from information_schema.columns
      where table_schema = 'public' and table_name = 'client_contacts' and column_name = 'type') = 'USER-DEFINED' then
    alter table client_contacts alter column type drop default;
    alter table client_contacts alter column type type text using type::text;
  end if;
  for r in
    select conname from pg_constraint
    where conrelid = 'public.client_contacts'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ~* '\mtype\M'
  loop
    execute format('alter table client_contacts drop constraint %I', r.conname);
  end loop;
end $$;

-- 2) Tipos de contato ---------------------------------------------------
create table if not exists tipos_contato (
  id uuid primary key default gen_random_uuid(),
  chave text not null unique,          -- valor gravado no contato
  rotulo text not null,                -- nome exibido
  cor text not null default '#64748b',
  area_id uuid references areas(id) on delete cascade,  -- null = tipo geral
  ordem int not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

insert into tipos_contato (chave, rotulo, cor, area_id, ordem)
select v.chave, v.rotulo, v.cor, (select id from areas where nome = 'Customer Success'), v.ordem
from (values
  ('adoption',          'Adoption',          '#2563eb', 1),
  ('scale',             'Scale',             '#6366f1', 2),
  ('health_score',      'Health Score',      '#10b981', 3),
  ('consultoria_apoio', 'Consultoria/Apoio', '#a855f7', 4),
  ('outros',            'Outros',            '#94a3b8', 5)
) as v(chave, rotulo, cor, ordem)
on conflict (chave) do nothing;

insert into tipos_contato (chave, rotulo, cor, area_id, ordem) values
  ('reuniao',      'Reunião',          '#0ea5e9', null, 1),
  ('ligacao',      'Ligação',          '#14b8a6', null, 2),
  ('mensagem',     'E-mail / mensagem','#f97316', null, 3),
  ('visita',       'Visita',           '#ec4899', null, 4),
  ('geral_outros', 'Outros',           '#94a3b8', null, 5)
on conflict (chave) do nothing;

alter table tipos_contato enable row level security;
drop policy if exists "tipos_leitura" on tipos_contato;
create policy "tipos_leitura" on tipos_contato for select to authenticated using (true);
drop policy if exists "tipos_admin" on tipos_contato;
create policy "tipos_admin" on tipos_contato for all to authenticated
  using (eh_admin()) with check (eh_admin());

-- 3) Área de quem registrou + se conta para o CS ---------------------------
alter table client_contacts add column if not exists area_id uuid references areas(id) on delete set null;
alter table client_contacts add column if not exists conta_cs boolean not null default true;

create or replace function public.marca_area_contato() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_area uuid;
begin
  new.user_id := coalesce(new.user_id, auth.uid());
  select area_id into v_area from profiles where id = new.user_id;
  new.area_id := v_area;
  -- conta para o CS se quem registrou é do CS (ou não tem área, como admins antigos)
  new.conta_cs := v_area is null
    or v_area = (select id from areas where nome = 'Customer Success');
  return new;
end $$;

drop trigger if exists marca_area_contato on client_contacts;
create trigger marca_area_contato before insert on client_contacts
  for each row execute function public.marca_area_contato();

-- 4) "Último contato" do cliente só com contatos do CS ---------------------
create or replace function public.atualiza_ultimo_contato() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.type <> 'tentativa' and new.conta_cs then
      update clients set last_contact = greatest(coalesce(last_contact::date, new.date::date), new.date::date)
      where id = new.client_id;
    end if;
    return new;
  elsif tg_op = 'DELETE' then
    if old.conta_cs then
      update clients set last_contact = (
        select max(date::date) from client_contacts where client_id = old.client_id and conta_cs)
      where id = old.client_id;
    end if;
    return old;
  end if;
  return null;
end $$;
