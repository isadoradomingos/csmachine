-- =====================================================================
-- CONEXÃO COM O ZENDESK (só leitura): uma linha só, com os tokens cifrados pelo servidor.
-- Sem nenhuma regra de acesso: nem admin lê pelo navegador, só o servidor.
-- Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists zendesk_conexao (
  id int primary key default 1 check (id = 1),
  acesso text not null,
  acesso_ate timestamptz not null,
  renovacao text not null,
  usuario text,
  papel text,
  escopos text,
  precisa_reconectar boolean not null default false,
  conectado_em timestamptz not null default now()
);

alter table zendesk_conexao enable row level security;
revoke all on zendesk_conexao from anon, authenticated;
