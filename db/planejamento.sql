-- =====================================================================
-- PLANEJAMENTO SEMANAL
-- Tarefas que cada pessoa planeja por dia. Todo mundo logado vê as de todos;
-- cada um cria, altera e exclui só as próprias.
-- Rodar uma vez no SQL Editor do Supabase. Pode rodar de novo sem perder nada.
-- =====================================================================

create table if not exists planejamento_itens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  data date not null,
  titulo text not null check (char_length(trim(titulo)) between 1 and 160),
  descricao text check (char_length(descricao) <= 2000),
  feito boolean not null default false,
  ordem double precision not null default 0,   -- posição dentro do dia
  created_at timestamptz not null default now()
);

comment on table planejamento_itens is 'Planejamento semanal: tarefas de cada pessoa por dia.';

create index if not exists planejamento_itens_data_idx on planejamento_itens (data, user_id);

alter table planejamento_itens enable row level security;

drop policy if exists "planejamento_leitura" on planejamento_itens;
create policy "planejamento_leitura" on planejamento_itens
  for select to authenticated using (true);

drop policy if exists "planejamento_insert" on planejamento_itens;
create policy "planejamento_insert" on planejamento_itens
  for insert to authenticated with check (user_id = auth.uid());

drop policy if exists "planejamento_update" on planejamento_itens;
create policy "planejamento_update" on planejamento_itens
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "planejamento_delete" on planejamento_itens;
create policy "planejamento_delete" on planejamento_itens
  for delete to authenticated using (user_id = auth.uid());

-- Cor da tarefa (nula = sem cor). Os nomes são os de src/components/planejamento/tipos.ts.
alter table planejamento_itens add column if not exists cor text
  check (cor in ('azul', 'verde', 'amarelo', 'laranja', 'vermelho', 'rosa', 'roxo'));
