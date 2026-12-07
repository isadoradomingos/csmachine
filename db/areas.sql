-- =====================================================================
-- ÁREAS DA EMPRESA (organograma) — base para outras equipes usarem o CRM
-- Cria a tabela de áreas, já preenchida, e a coluna area_id no perfil.
-- Seguro: só cria coisas novas; quem já é CSM vai para "Customer Success".
-- Pode rodar mais de uma vez sem duplicar nada.
-- =====================================================================

create table if not exists areas (
  id uuid primary key default gen_random_uuid(),
  nome text not null unique,
  grupo text,                 -- agrupamento do organograma (ex: Growth); null = "Outras áreas"
  ordem int not null default 0,
  ativo boolean not null default true,
  created_at timestamptz not null default now()
);

comment on table areas is 'Áreas/equipes da empresa (organograma). Cada usuário pertence a uma área.';

insert into areas (nome, grupo, ordem) values
  ('Controladoria',               'Finanças, Governança e RI', 10),
  ('Financeiro',                  'Finanças, Governança e RI', 11),
  ('Conteúdo e Comunidade',       'Growth',                    20),
  ('Marketing',                   'Growth',                    21),
  ('Parcerias & Upsell',          'Growth',                    22),
  ('Vendas',                      'Growth',                    23),
  ('MIL',                         null,                        30),
  ('Eficiência Operacional',      null,                        31),
  ('Customer Success',            'Experiência do Cliente',    40),
  ('Customer Experience OPS',     'Experiência do Cliente',    41),
  ('Customer Onboarding',         'Experiência do Cliente',    42),
  ('Geração',                     'Experiência do Cliente',    43),
  ('Suporte',                     'Experiência do Cliente',    44),
  ('Gente e Gestão',              null,                        50),
  ('Jurídico',                    null,                        51),
  ('Arquitetura',                 'Tecnologia',                60),
  ('Infraestrutura',              'Tecnologia',                61),
  ('Produto',                     'Tecnologia',                62)
on conflict (nome) do nothing;

-- Área de cada usuário
alter table profiles
  add column if not exists area_id uuid references areas(id) on delete set null;

comment on column profiles.area_id is 'Área (organograma) a que o usuário pertence.';

-- Quem já tem carteira (papel csm) e ainda não tem área vai para Customer Success
update profiles p
set area_id = (select id from areas where nome = 'Customer Success')
where p.area_id is null
  and exists (select 1 from user_roles r where r.user_id = p.id and r.role = 'csm');

-- Segurança: todo usuário logado pode ler as áreas; só admin altera
alter table areas enable row level security;

drop policy if exists "areas_leitura" on areas;
create policy "areas_leitura" on areas
  for select to authenticated using (true);

drop policy if exists "areas_admin" on areas;
create policy "areas_admin" on areas
  for all to authenticated
  using (exists (select 1 from user_roles r where r.user_id = auth.uid() and r.role = 'admin'))
  with check (exists (select 1 from user_roles r where r.user_id = auth.uid() and r.role = 'admin'));
