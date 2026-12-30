-- =====================================================================
-- RODADAS DO HEALTH SCORE: cada cálculo feito no CRM, da conferência à publicação.
-- Calcular só grava aqui. As notas que todo mundo vê (hs_scores) mudam apenas em hs_publicar.
-- hs_rodadas, hs_rodada_notas e hs_rodagem_auto não têm regra de acesso: ninguém lê pelo navegador, só o servidor.
-- hs_evolucao (a nota de cada central por mês, dos gráficos) todo usuário ativo lê; só admin grava.
-- Precisa de db/permissoes.sql e db/todos_veem_clientes.sql.
-- Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists hs_rodadas (
  id bigint generated always as identity primary key,
  referencia date not null,                       -- dia 1 do mês da nota
  origem text not null default 'motor' check (origem in ('motor', 'planilha')),
  regras text,                                    -- versão do playbook
  centrais int not null default 0,
  redes int not null default 0,
  nota_media numeric,
  resumo jsonb,                                   -- avisos e mudanças de banda da conferência
  calculada_em timestamptz not null default now(),
  calculada_por uuid,
  publicada_em timestamptz,                       -- vazio = ainda em conferência
  publicada_por uuid
);

create table if not exists hs_rodada_notas (
  id bigint generated always as identity primary key,
  rodada_id bigint not null references hs_rodadas(id) on delete cascade,
  nota jsonb not null                             -- mesmas colunas de hs_scores
);
create index if not exists hs_rodada_notas_rodada_idx on hs_rodada_notas (rodada_id);

-- Como foi a última rodagem automática (todo dia às 7h)
create table if not exists hs_rodagem_auto (
  id int primary key default 1 check (id = 1),
  rodou_em timestamptz not null,
  publicou boolean not null,
  mensagem text
);

-- A nota de cada central e de cada rede, uma por mês. O mês corrente é atualizado a cada publicação.
create table if not exists hs_evolucao (
  mes date not null,
  tipo text not null check (tipo in ('central', 'rede')),
  codigo text not null,                           -- na rede, o código da principal
  operacao text not null default '',
  score numeric,
  banda text not null,
  painel numeric, nps numeric, suporte numeric, saude_filiais numeric,
  primary key (mes, tipo, codigo, operacao)
);
create index if not exists hs_evolucao_codigo_idx on hs_evolucao (codigo, mes);
alter table hs_evolucao enable row level security;
revoke all on hs_evolucao from anon;
drop policy if exists "ativos_leem" on hs_evolucao;
create policy "ativos_leem" on hs_evolucao for select to authenticated using ((select usuario_ativo()));
drop policy if exists "admin_grava" on hs_evolucao;
create policy "admin_grava" on hs_evolucao for all to authenticated using ((select eh_admin())) with check ((select eh_admin()));

alter table hs_rodagem_auto enable row level security;
alter table hs_rodadas enable row level security;
alter table hs_rodada_notas enable row level security;
revoke all on hs_rodadas, hs_rodada_notas, hs_rodagem_auto from anon, authenticated;

-- Troca as notas do CRM pelas da rodada, tudo ou nada. Serve também para voltar a uma rodada anterior.
create or replace function hs_publicar(p_rodada bigint, p_usuario uuid)
returns void language plpgsql set search_path = public as $$
declare
  ref date;
  de text;
  atual timestamptz;
  guardada bigint;
begin
  perform pg_advisory_xact_lock(720126);
  select referencia, origem into ref, de from hs_rodadas where id = p_rodada for update;
  if ref is null then raise exception 'Esta rodada não existe mais. Calcule de novo.'; end if;
  if not exists (select 1 from hs_rodada_notas where rodada_id = p_rodada and nota->>'tipo' = 'rede') then
    raise exception 'Esta rodada está sem notas. Calcule de novo.';
  end if;

  -- As notas de agora vieram da planilha: guarda uma cópia, para dar para voltar
  select max(importado_em) into atual from hs_scores;
  if atual is not null and not exists (select 1 from hs_rodadas where publicada_em = atual) then
    insert into hs_rodadas (referencia, origem, centrais, redes, nota_media, calculada_em, publicada_em)
    select date_trunc('month', atual at time zone 'America/Sao_Paulo')::date, 'planilha',
      count(*) filter (where tipo = 'central' and banda <> 'N/A'), count(*) filter (where tipo = 'rede'),
      round(avg(score) filter (where tipo = 'rede'), 1), atual, atual
    from hs_scores returning id into guardada;
    insert into hs_rodada_notas (rodada_id, nota) select guardada, to_jsonb(s) - 'id' - 'importado_em' from hs_scores s;
  end if;

  delete from hs_scores where id is not null;
  insert into hs_scores (tipo, codigo, codigo_matriz, nome, rede, operacao, plano, banda, score, sub_volume, sub_queda, sub_perdidas,
    sub_equilibrio, sub_competitivo, sub_financeiro, sub_funcionalidades, sub_uso, painel, nps, suporte, saude_filiais,
    n_centrais, n_filiais, tipo_central, status, estagio, volume_medio, suspensoes, parcial, importado_em)
  select s.tipo, s.codigo, s.codigo_matriz, s.nome, s.rede, s.operacao, s.plano, s.banda, s.score, s.sub_volume, s.sub_queda, s.sub_perdidas,
    s.sub_equilibrio, s.sub_competitivo, s.sub_financeiro, s.sub_funcionalidades, s.sub_uso, s.painel, s.nps, s.suporte, s.saude_filiais,
    s.n_centrais, s.n_filiais, s.tipo_central, s.status, s.estagio, s.volume_medio, s.suspensoes, false, now()
  from hs_rodada_notas n, jsonb_populate_record(null::hs_scores, n.nota) s where n.rodada_id = p_rodada;

  update hs_rodadas set publicada_em = now(), publicada_por = p_usuario where id = p_rodada;

  -- Histórico do mês: geral, por CSM (dono da central principal) e por operação
  insert into hs_historico (data_snapshot, verde, amarelo, vermelho, sem_nota, total, nota_media)
  select ref, count(*) filter (where banda = 'Verde'), count(*) filter (where banda = 'Amarelo'), count(*) filter (where banda = 'Vermelho'),
    count(*) filter (where banda is null or banda = 'N/A'), count(*), round(avg(score), 1)
  from hs_scores where tipo = 'rede'
  on conflict (data_snapshot) do update set verde = excluded.verde, amarelo = excluded.amarelo, vermelho = excluded.vermelho,
    sem_nota = excluded.sem_nota, total = excluded.total, nota_media = excluded.nota_media;

  delete from hs_historico_csm where data_snapshot = ref;
  insert into hs_historico_csm (data_snapshot, csm_id, verde, amarelo, vermelho, total, nota_media)
  select ref, c.csm_id, count(*) filter (where s.banda = 'Verde'), count(*) filter (where s.banda = 'Amarelo'), count(*) filter (where s.banda = 'Vermelho'),
    count(*), round(avg(s.score), 1)
  from hs_scores s
  join (select distinct on (btrim(bandeira)) btrim(bandeira) as codigo, csm_id from clients
        where status = 'ativo' and csm_id is not null and btrim(bandeira) <> '' order by btrim(bandeira), id) c on c.codigo = s.codigo_matriz
  where s.tipo = 'rede' and s.banda <> 'N/A' group by c.csm_id;

  delete from hs_historico_operacao where data_snapshot = ref;
  insert into hs_historico_operacao (data_snapshot, operacao, verde, amarelo, vermelho, total, nota_media)
  select ref, operacao, count(*) filter (where banda = 'Verde'), count(*) filter (where banda = 'Amarelo'), count(*) filter (where banda = 'Vermelho'),
    count(*), round(avg(score), 1)
  from hs_scores where tipo = 'rede' and banda <> 'N/A' and operacao is not null group by operacao;

  -- A nota de cada central no mês
  delete from hs_evolucao where mes = ref;
  insert into hs_evolucao (mes, tipo, codigo, operacao, score, banda, painel, nps, suporte, saude_filiais)
  select distinct on (tipo, btrim(coalesce(codigo_matriz, codigo)), coalesce(operacao, '')) ref, tipo, btrim(coalesce(codigo_matriz, codigo)), coalesce(operacao, ''),
    score, banda, painel, nps, suporte, saude_filiais
  from hs_scores where coalesce(codigo_matriz, codigo) is not null and score is not null and banda <> 'N/A'
  order by tipo, btrim(coalesce(codigo_matriz, codigo)), coalesce(operacao, ''), id;

  -- Com a rodagem diária, só a última do mês fica guardada
  if de = 'motor' then
    delete from hs_rodadas where origem = 'motor' and referencia = ref and publicada_em is not null and id <> p_rodada;
  end if;
end $$;
revoke all on function hs_publicar(bigint, uuid) from public, anon, authenticated;
grant execute on function hs_publicar(bigint, uuid) to service_role;

-- Primeira carga: as notas que estão no ar hoje
insert into hs_evolucao (mes, tipo, codigo, operacao, score, banda, painel, nps, suporte, saude_filiais)
select distinct on (tipo, btrim(coalesce(codigo_matriz, codigo)), coalesce(operacao, '')) date_trunc('month', importado_em at time zone 'America/Sao_Paulo')::date, tipo,
  btrim(coalesce(codigo_matriz, codigo)), coalesce(operacao, ''), score, banda, painel, nps, suporte, saude_filiais
from hs_scores where coalesce(codigo_matriz, codigo) is not null and score is not null and banda <> 'N/A'
order by tipo, btrim(coalesce(codigo_matriz, codigo)), coalesce(operacao, ''), id
on conflict do nothing;
