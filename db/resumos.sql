-- =====================================================================
-- RESUMOS DE REUNIÕES (Ferramentas do CS)
-- Os resumos são escritos por uma tarefa agendada do Claude de cada analista, que grava na
-- planilha "Resumos CS (CRM)". O CRM importa a planilha para estas tabelas (rota /api/resumos/sincronizar)
-- e guarda o que o analista faz depois: edições, "registrado no Pipe", "enviado ao cliente"
-- e o envio das sugestões ao formulário do Produto.
-- Rodar uma vez no SQL Editor do Supabase, ANTES de juntar o código. Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists resumos_reunioes (
  id uuid primary key default gen_random_uuid(),
  id_evento text not null,                 -- id do evento no Google Agenda
  user_id uuid not null references auth.users(id) on delete cascade,
  data_reuniao timestamptz,
  titulo text,
  cliente text,
  contato text,
  codigo_central text,
  operacao text,
  fonte text,
  pipe text,
  whatsapp text,
  link_evento text,
  gerado_em timestamptz,
  no_pipe boolean not null default false,
  enviado_cliente_em timestamptz,
  importado_em timestamptz not null default now(),
  unique (user_id, id_evento)
);
create index if not exists resumos_reunioes_user_data_idx on resumos_reunioes (user_id, data_reuniao desc);

create table if not exists resumos_sugestoes (
  id text primary key,                     -- <id_evento>-<n>, como na planilha
  resumo_id uuid not null references resumos_reunioes(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  tipo text,
  pedido text,
  motivo text,
  operacao text,
  codigo_central text,
  quem_pede text not null default 'Cliente',
  status text not null default 'pendente', -- pendente | enviada | descartada
  enviada_em timestamptz,
  monday_item_id text,
  importado_em timestamptz not null default now()
);
create index if not exists resumos_sugestoes_resumo_idx on resumos_sugestoes (resumo_id);

create table if not exists resumos_preferencias (
  user_id uuid primary key references auth.users(id) on delete cascade,
  compartilhar boolean not null default false, -- colegas veem o registro do Pipe
  discord text,                                -- exigido pelo formulário do Produto
  link_tarefa text                             -- link da tarefa agendada no Claude ("Gerar agora")
);

-- ---------------- Segurança ----------------
alter table resumos_reunioes enable row level security;
alter table resumos_sugestoes enable row level security;
alter table resumos_preferencias enable row level security;

-- Ninguém cria nem apaga pelo navegador: a importação e o envio ao Produto são feitos pelo servidor.
revoke insert, delete on resumos_reunioes from anon, authenticated;
revoke insert, delete on resumos_sugestoes from anon, authenticated;
revoke update on resumos_reunioes from anon, authenticated;
revoke update on resumos_sugestoes from anon, authenticated;
-- O analista só edita os textos e as marcações dos próprios resumos.
grant update (cliente, codigo_central, pipe, whatsapp, no_pipe, enviado_cliente_em) on resumos_reunioes to authenticated;
grant update (tipo, pedido, motivo, operacao, codigo_central, quem_pede) on resumos_sugestoes to authenticated;

drop policy if exists "resumos_proprios_leitura" on resumos_reunioes;
create policy "resumos_proprios_leitura" on resumos_reunioes
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "resumos_proprios_edicao" on resumos_reunioes;
create policy "resumos_proprios_edicao" on resumos_reunioes
  for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists "sugestoes_proprias_leitura" on resumos_sugestoes;
create policy "sugestoes_proprias_leitura" on resumos_sugestoes
  for select to authenticated using (user_id = auth.uid());
drop policy if exists "sugestoes_proprias_edicao" on resumos_sugestoes;
create policy "sugestoes_proprias_edicao" on resumos_sugestoes
  for update to authenticated using (user_id = auth.uid() and status = 'pendente') with check (user_id = auth.uid());

drop policy if exists "preferencias_proprias" on resumos_preferencias;
create policy "preferencias_proprias" on resumos_preferencias
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Aba Equipe: só data, cliente, central, título e registro do Pipe de quem escolheu compartilhar.
-- A mensagem ao cliente e as sugestões não aparecem para os colegas.
create or replace view resumos_equipe with (security_invoker = false) as
  select r.id, r.user_id, r.data_reuniao, r.titulo, r.cliente, r.codigo_central, r.pipe
  from resumos_reunioes r
  join resumos_preferencias p on p.user_id = r.user_id and p.compartilhar;
revoke all on resumos_equipe from anon;
grant select on resumos_equipe to authenticated;
