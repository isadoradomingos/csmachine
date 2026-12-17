-- =====================================================================
-- PAINEL DE BUGS (dados copiados do Monday, somente leitura)
-- - monday_bugs: um bug do quadro "Bugs em produção"
-- - monday_bug_centrais: liga cada bug às centrais, pelos tickets do quadro
--   "Tickets suporte" (código da bandeira). bandeira_matriz soma filiais na matriz.
-- - monday_sync_runs: registro de cada sincronização (quando, quantas chamadas, erro)
-- Quem grava é só a rota /api/sync-bugs, com a service role (ignora RLS).
-- Usuários logados só leem. Nada aqui escreve no Monday.
-- Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists monday_bugs (
  item_id bigint primary key,            -- id do item no Monday
  nome text not null,
  grupo text,                            -- squad / grupo do quadro
  status_correcao text,
  impacto text,
  modulo text,
  prazo_dias int,
  fora_do_prazo boolean,
  dias_em_aberto int,
  data_insercao date,
  data_correcao date,
  em_aberto boolean not null default false,
  atualizado_monday timestamptz,
  sincronizado_em timestamptz not null default now()
);

create index if not exists monday_bugs_em_aberto_idx on monday_bugs (em_aberto);

create table if not exists monday_bug_centrais (
  bug_item_id bigint not null,
  ticket_item_id bigint not null,
  numero_ticket text,
  bandeira text not null,                -- código como veio no ticket
  bandeira_matriz text not null,         -- código da matriz da rede (ou o próprio)
  cliente_notificado boolean not null default false,
  sincronizado_em timestamptz not null default now(),
  primary key (bug_item_id, ticket_item_id, bandeira)
);

create index if not exists monday_bug_centrais_matriz_idx on monday_bug_centrais (bandeira_matriz);
create index if not exists monday_bug_centrais_bandeira_idx on monday_bug_centrais (bandeira);
create index if not exists monday_bug_centrais_ticket_idx on monday_bug_centrais (ticket_item_id);

create table if not exists monday_sync_runs (
  id bigserial primary key,
  iniciado_em timestamptz not null default now(),
  terminado_em timestamptz,
  modo text not null,                    -- 'incremental' | 'completo'
  bugs_lidos int not null default 0,
  tickets_lidos int not null default 0,
  chamadas_api int not null default 0,
  ok boolean not null default false,
  erro text
);

-- Segurança: RLS ligado. Logados só leem; ninguém escreve pelo navegador.
alter table monday_bugs enable row level security;
alter table monday_bug_centrais enable row level security;
alter table monday_sync_runs enable row level security;

drop policy if exists "logados leem bugs" on monday_bugs;
create policy "logados leem bugs" on monday_bugs
  for select to authenticated using (true);

drop policy if exists "logados leem vinculos de bugs" on monday_bug_centrais;
create policy "logados leem vinculos de bugs" on monday_bug_centrais
  for select to authenticated using (true);

drop policy if exists "logados leem sincronizacoes" on monday_sync_runs;
create policy "logados leem sincronizacoes" on monday_sync_runs
  for select to authenticated using (true);
