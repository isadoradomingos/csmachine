-- =====================================================================
-- BASE DE CLIENTES PELO LAKEHOUSE
-- - clients.situacao: situação da central na plataforma (Ativa, Suspensa ou Desativada).
--   clients.status continua sendo ativo/inativo: suspensa segue ativa na carteira, com etiqueta.
-- - base_sync_runs: cada atualização da base. A automática só roda depois da primeira
--   aprovada por um admin na tela Admin > Base de clientes.
-- Pode rodar mais de uma vez.
-- =====================================================================

alter table clients add column if not exists situacao text;
comment on column clients.situacao is 'Situação da central na plataforma: Ativa, Suspensa ou Desativada (vem do Lakehouse).';

-- Mudanças feitas pela atualização automática não têm usuário
alter table client_audit alter column user_id drop not null;

create table if not exists base_sync_runs (
  id bigint generated always as identity primary key,
  iniciado_em timestamptz not null default now(),
  terminado_em timestamptz,
  automatica boolean not null,
  feita_por uuid references auth.users(id) on delete set null,
  ok boolean,
  novas int,
  alteradas int,
  erro text
);

-- Segurança: só admin lê; ninguém escreve pelo navegador
alter table base_sync_runs enable row level security;
revoke all on base_sync_runs from anon, authenticated;
grant select on base_sync_runs to authenticated;
drop policy if exists "admin le base_sync_runs" on base_sync_runs;
create policy "admin le base_sync_runs" on base_sync_runs for select to authenticated using (eh_admin());
