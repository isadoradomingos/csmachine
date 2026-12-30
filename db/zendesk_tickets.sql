-- =====================================================================
-- TICKETS DO ZENDESK para o Health Score (critério de suporte).
-- Só número, organização, grupo (time do Zendesk), situação e datas; o assunto dos tickets do Suporte Técnico
-- entra com db/zendesk_tickets_perfil.sql. Não guarda conversa, anexo nem nome, e-mail ou telefone de quem abriu.
-- Sem nenhuma regra de acesso: ninguém lê pelo navegador, só o servidor.
-- Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists zendesk_tickets (
  id bigint primary key,
  organizacao_id bigint,
  grupo_id bigint,
  status text not null,
  criado_em timestamptz not null,
  atualizado_em timestamptz not null
);
alter table zendesk_tickets add column if not exists grupo_id bigint;
create index if not exists zendesk_tickets_criado_idx on zendesk_tickets (criado_em);

create table if not exists zendesk_organizacoes (
  id bigint primary key,
  codigo text,                          -- código da central (clients.bandeira)
  lida_em timestamptz not null default now()
);

-- Até onde já foi lido. "cursor" preenchido = leitura pela metade, continua dali.
create table if not exists zendesk_leitura (
  id int primary key default 1 check (id = 1),
  lido_ate timestamptz,
  cursor text,
  parar_em timestamptz,
  comecou_em timestamptz,
  terminou_em timestamptz
);

alter table zendesk_tickets enable row level security;
alter table zendesk_organizacoes enable row level security;
alter table zendesk_leitura enable row level security;
revoke all on zendesk_tickets, zendesk_organizacoes, zendesk_leitura from anon, authenticated;

-- Tickets abertos por central no período, de um grupo ou de todos (código nulo = sem central reconhecida)
drop function if exists zendesk_tickets_por_central(timestamptz, timestamptz);
create or replace function zendesk_tickets_por_central(desde timestamptz, ate timestamptz, grupo bigint default null)
returns table (codigo text, tickets bigint) language sql stable set search_path = public as $$
  select o.codigo, count(*) from zendesk_tickets t left join zendesk_organizacoes o on o.id = t.organizacao_id
  where t.criado_em >= desde and t.criado_em < ate and (grupo is null or t.grupo_id = grupo) group by o.codigo
$$;
revoke all on function zendesk_tickets_por_central(timestamptz, timestamptz, bigint) from public, anon, authenticated;
grant execute on function zendesk_tickets_por_central(timestamptz, timestamptz, bigint) to service_role;
