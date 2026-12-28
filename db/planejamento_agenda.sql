-- Planejamento semanal + Google Agenda. Rodar depois de db/planejamento.sql.
-- Pode rodar mais de uma vez.

-- Reuniões ficam junto com as tarefas; só elas têm google_evento_id.
alter table planejamento_itens add column if not exists google_evento_id text;
alter table planejamento_itens add column if not exists recorrente boolean not null default false;
alter table planejamento_itens add column if not exists privado boolean not null default false;
-- Evento que a pessoa removeu do planejamento (a leitura da agenda não mexe nesta coluna).
alter table planejamento_itens add column if not exists oculto boolean not null default false;
alter table planejamento_itens add column if not exists hora text;
alter table planejamento_itens add column if not exists hora_fim text;

create unique index if not exists planejamento_itens_evento_idx
  on planejamento_itens (user_id, google_evento_id);

-- Título de verdade das reuniões privadas e link das chamadas. Em planejamento_itens elas ficam como
-- "Ocupado"; aqui só a própria pessoa consegue ler, e só o servidor grava.
create table if not exists planejamento_privado (
  item_id uuid primary key references planejamento_itens(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  titulo text not null
);
alter table planejamento_privado add column if not exists link text;

alter table planejamento_privado enable row level security;
revoke insert, update, delete on planejamento_privado from anon, authenticated;

drop policy if exists "planejamento_privado_leitura" on planejamento_privado;
create policy "planejamento_privado_leitura" on planejamento_privado
  for select to authenticated using (user_id = auth.uid());

-- Quem conectou a agenda e se quer ver as reuniões regulares.
create table if not exists agenda_conexoes (
  user_id uuid primary key references auth.users(id) on delete cascade,
  mostrar_recorrentes boolean not null default true,
  precisa_reconectar boolean not null default false,
  conectado_em timestamptz not null default now()
);

alter table agenda_conexoes enable row level security;
revoke insert, update, delete on agenda_conexoes from anon, authenticated;
grant update (mostrar_recorrentes) on agenda_conexoes to authenticated;

drop policy if exists "agenda_conexoes_leitura" on agenda_conexoes;
create policy "agenda_conexoes_leitura" on agenda_conexoes
  for select to authenticated using (true);

drop policy if exists "agenda_conexoes_update" on agenda_conexoes;
create policy "agenda_conexoes_update" on agenda_conexoes
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Autorização do Google (cifrada pelo servidor). Sem nenhuma política: só o servidor acessa.
create table if not exists agenda_tokens (
  user_id uuid primary key references agenda_conexoes(user_id) on delete cascade,
  token text not null
);

alter table agenda_tokens enable row level security;
revoke all on agenda_tokens from anon, authenticated;
