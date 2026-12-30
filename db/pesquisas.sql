-- =====================================================================
-- PESQUISAS DE SATISFAÇÃO (Amplifique.me): NPS, suporte, estabilidade etc.
-- Uma linha por resposta, ligada à central pelo código (clients.bandeira).
-- Não guarda nome, e-mail nem telefone de quem respondeu.
-- Ninguém grava pelo navegador: usuários ativos só leem.
-- Rodar depois de db/todos_veem_clientes.sql. Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists pesquisa_respostas (
  id text primary key,
  pesquisa_id text not null,
  pesquisa text not null,               -- nome da pesquisa
  tipo text,                            -- nps, csat, likert, ces...
  nota numeric,
  comentario text,
  codigo text,                          -- código da central
  codigo_matriz text,
  finalizada boolean not null default false,
  respondida_em timestamptz not null,
  sincronizado_em timestamptz not null default now()
);
create index if not exists pesquisa_respostas_codigo_idx on pesquisa_respostas (codigo);
create index if not exists pesquisa_respostas_matriz_idx on pesquisa_respostas (codigo_matriz);
create index if not exists pesquisa_respostas_data_idx on pesquisa_respostas (respondida_em);

alter table pesquisa_respostas enable row level security;
revoke all on pesquisa_respostas from anon, authenticated;
grant select on pesquisa_respostas to authenticated;
drop policy if exists "ativos_leem" on pesquisa_respostas;
create policy "ativos_leem" on pesquisa_respostas for select to authenticated using ((select usuario_ativo()));
