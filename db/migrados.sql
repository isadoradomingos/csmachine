-- =====================================================================
-- CLIENTES MIGRADOS (vieram de outros sistemas para a Machine)
-- Réplica do "Painel de Migração" feito no Lovable. Os dados nascem no Lakehouse.
-- - migrados_casos: uma linha por cliente migrado
-- - migrados_corridas: corridas finalizadas por mês (grupo = central na plataforma)
-- - migrados_planilha: dados da planilha antiga; valem mais que os do pipe
-- - migrados_concorrentes: padroniza o nome do sistema de origem
-- - migrados_cs: termômetro e previsão marcados pelo CS no pipe
-- - migrados_leituras: leitura das observações do CO por IA (usada sem termômetro do CS)
-- - v_migrados: tudo junto, já com fase, projeção do mês, % do previsto e alertas
-- Ninguém grava pelo navegador: usuários logados só leem.
-- Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists migrados_casos (
  id_caso text primary key,
  origem text not null,                  -- 'legado' = veio da planilha antiga
  id_card text,
  bandeira_id bigint,
  grupo bigint,                          -- liga com migrados_corridas
  status_plataforma text,
  codigo_interno text,                   -- código da central (clients.bandeira)
  nome text,
  plano text,
  operacao text,
  servico text,
  concorrente_origem text,
  previsao_corridas_entregas int,        -- por mês
  previsao_texto_original text,
  data_venda date,
  venda_data_status text,
  data_onboarding date,
  data_ativacao date,
  etapa text,
  ordem_etapa int,
  percepcao_cliente text,
  status_bandeira text,
  responsavel_co text,
  vendedor text,
  cidade text,
  tipo_migracao text,
  migrafrota text,
  downloads_pre_migracao text,
  data_kickoff date,
  data_abertura_n2 date,
  data_conclusao_n2 date,
  data_onboarding_tecnico date,
  csat_nota int,
  motivo_cancelamento text,
  data_cancelamento_aprox date,
  ultima_etapa_alcancada text,
  atualizado_em timestamptz,
  sincronizado_em timestamptz not null default now()
);

create table if not exists migrados_corridas (
  grupo bigint not null,
  mes_ref date not null,
  finalizadas int not null default 0,
  mes_em_aberto boolean not null default false,
  mes_ativacao boolean not null default false,
  dados_ate date,                        -- último dia completo contado
  fonte_mes text,
  atualizado_em timestamptz,
  sincronizado_em timestamptz not null default now(),
  primary key (grupo, mes_ref)
);

create table if not exists migrados_planilha (
  codigo_interno text primary key,
  nome text,
  operacao text,
  tipo_migracao text,
  concorrente_origem text,
  concorrente_texto_original text,
  migrafrota boolean,
  downloads_pre_migracao text,
  previsao_corridas_entregas int,
  previsao_texto_original text,
  data_venda date,
  data_inicio_onboarding date,
  data_abertura_n2 date,
  data_conclusao_n2 date,
  data_ativacao_planilha date,
  etapa_planilha text,
  no_pipe boolean
);

create table if not exists migrados_concorrentes (
  texto_normalizado text primary key,
  concorrente text not null
);

create table if not exists migrados_cs (
  codigo_interno text primary key,
  id_card_cs text,
  fase_cs text,
  termometro_original text,
  termometro_migracao text,              -- Saudável | Atenção | Risco
  previsao_cs_original text,
  previsao_cs int,
  atualizado_em timestamptz,
  sincronizado_em timestamptz not null default now()
);

create table if not exists migrados_leituras (
  codigo_interno text primary key,
  leitura text not null,                 -- Saudável | Atenção | Risco | Sem informação
  motivos text[] not null default '{}',
  confianca text,                        -- baixa | média | alta
  atualizado_em timestamptz not null default now()
);

-- Segurança: RLS ligado. Logados só leem; ninguém escreve pelo navegador.
do $$
declare t text;
begin
  foreach t in array array['migrados_casos', 'migrados_corridas', 'migrados_planilha',
                           'migrados_concorrentes', 'migrados_cs', 'migrados_leituras'] loop
    execute format('alter table %I enable row level security', t);
    execute format('revoke all on %I from anon, authenticated', t);
    execute format('grant select on %I to authenticated', t);
    execute format('drop policy if exists "logados leem migrados" on %I', t);
    execute format('create policy "logados leem migrados" on %I for select to authenticated using (true)', t);
  end loop;
end $$;

drop view if exists v_migrados;
create view v_migrados with (security_invoker = on) as
with hoje as (
  select (now() at time zone 'America/Sao_Paulo')::date as dia
),
ref as (
  select coalesce((select max(mes_ref) from migrados_corridas where not mes_em_aberto),
                  (date_trunc('month', dia) - interval '1 month')::date) as ultimo_mes_fechado
  from hoje
),
corridas as (
  select c.grupo,
    count(*) filter (where not c.mes_em_aberto and not c.mes_ativacao) as meses_fechados,
    max(c.finalizadas) filter (where c.mes_ref = r.ultimo_mes_fechado) as ultimo_mes,
    coalesce(bool_or(c.mes_ativacao) filter (where c.mes_ref = r.ultimo_mes_fechado), false) as ultimo_mes_e_ativacao,
    max(c.finalizadas) filter (where c.mes_em_aberto) as mes_atual,
    max(c.atualizado_em) filter (where c.mes_em_aberto) at time zone 'America/Sao_Paulo' as referencia,
    max(c.mes_ref) filter (where c.mes_em_aberto) as mes_atual_ref,
    max(c.dados_ate) filter (where c.mes_em_aberto) as dados_ate
  from migrados_corridas c cross join ref r
  group by c.grupo
),
-- Junta as origens: a previsão do CS vale mais que a da planilha, que vale mais que a do pipe
base as (
  select s.id_caso, s.origem, s.codigo_interno, s.grupo, coalesce(p.nome, s.nome) as nome,
    s.status_bandeira, s.plano, s.operacao, s.servico,
    coalesce(p.concorrente_origem, dp.concorrente, s.concorrente_origem) as concorrente,
    coalesce(cs.previsao_cs, p.previsao_corridas_entregas, s.previsao_corridas_entregas) as previsao,
    case
      when cs.previsao_cs is not null then 'CS'
      when p.previsao_corridas_entregas is not null then 'Planilha'
      when s.previsao_corridas_entregas is not null then 'Pipe CO'
    end as fonte_previsao,
    coalesce(p.previsao_texto_original, s.previsao_texto_original) as previsao_texto_original,
    cs.previsao_cs_original,
    coalesce(p.tipo_migracao, s.tipo_migracao) as tipo_migracao,
    coalesce(p.data_venda, s.data_venda) as data_venda,
    coalesce(p.data_inicio_onboarding, s.data_onboarding) as data_inicio_onboarding,
    s.data_kickoff,
    coalesce(p.data_abertura_n2, s.data_abertura_n2) as data_abertura_n2,
    coalesce(p.data_conclusao_n2, s.data_conclusao_n2) as data_conclusao_n2,
    s.data_onboarding_tecnico, s.data_ativacao,
    coalesce(s.etapa, p.etapa_planilha) as etapa, s.ordem_etapa,
    case
      when s.etapa = 'Venda cancelada' then 'Cancelado na migração'
      when s.data_ativacao is not null and s.status_bandeira not in ('Ativa', 'Suspensa') then 'Inativa após ativação'
    end as tipo_perda,
    s.percepcao_cliente, s.responsavel_co, s.vendedor, s.cidade, s.csat_nota, s.sincronizado_em,
    s.motivo_cancelamento, s.data_cancelamento_aprox, s.ultima_etapa_alcancada,
    cs.fase_cs, cs.atualizado_em as cs_atualizado_em,
    ia.leitura as ia_leitura, ia.motivos as ia_motivos, ia.confianca as ia_confianca, ia.atualizado_em as ia_atualizado_em,
    -- Satisfação: o termômetro do CS vale mais; sem ele, a leitura por IA com confiança média ou alta
    cs.termometro_migracao as termometro,
    case when cs.termometro_migracao is null and ia.leitura <> 'Sem informação' and ia.confianca in ('média', 'alta')
      then ia.leitura end as leitura_valida
  from migrados_casos s
  left join migrados_planilha p on p.codigo_interno = s.codigo_interno
  left join migrados_concorrentes dp on dp.texto_normalizado = lower(trim(s.concorrente_origem))
  left join migrados_cs cs on cs.codigo_interno = s.codigo_interno
  left join migrados_leituras ia on ia.codigo_interno = s.codigo_interno
),
-- Corridas só contam para quem já foi ativado
medidas as (
  select b.*, r.ultimo_mes_fechado,
    case
      when b.tipo_perda is not null then 'Perdido'
      when b.origem = 'legado' or b.etapa_pipe = 'Concluído' then 'CS'
      else 'Onboarding'
    end as fase,
    case when b.data_ativacao is null then 0 else coalesce(c.meses_fechados, 0) end as meses_fechados_operando,
    case when b.data_ativacao is not null then c.ultimo_mes end as finalizadas_ultimo_mes,
    case when b.data_ativacao is not null then c.mes_atual end as finalizadas_mes_atual,
    coalesce(c.ultimo_mes_e_ativacao, false) as ultimo_mes_e_ativacao,
    c.referencia, coalesce(c.mes_atual_ref, date_trunc('month', c.referencia)::date) as mes_atual_ref, c.dados_ate,
    extract(day from date_trunc('month', coalesce(c.mes_atual_ref::timestamp, c.referencia)) + interval '1 month - 1 day')::int as dias_no_mes,
    -- Dias completos do mês, contados da ativação quando ela foi neste mês
    case
      when c.dados_ate is not null then
        (c.dados_ate - greatest(coalesce(c.mes_atual_ref, date_trunc('month', c.dados_ate)::date), b.data_ativacao) + 1)::numeric
      else round(extract(epoch from c.referencia - greatest(date_trunc('month', c.referencia), b.data_ativacao::timestamp)) / 86400.0, 2)
    end as dias_decorridos_mes
  from (select b0.*, k.etapa as etapa_pipe from base b0 join migrados_casos k using (id_caso)) b
  cross join ref r
  left join corridas c on c.grupo = b.grupo
),
projecao as (
  select m.*,
    case when m.fase <> 'Perdido' and m.previsao > 0 and not m.ultimo_mes_e_ativacao
      then round(m.finalizadas_ultimo_mes::numeric / m.previsao, 4) end as atingimento,
    case when m.fase <> 'Perdido' and m.dias_decorridos_mes >= case when m.dados_ate is not null then 1 else 3 end
      then round(m.finalizadas_mes_atual / m.dias_decorridos_mes * m.dias_no_mes) end as projecao_mes_atual
  from medidas m
),
final as (
  select p.*,
    case when p.previsao > 0 then round(p.projecao_mes_atual / p.previsao, 4) end as atingimento_projetado,
    marco.nome as ultimo_marco, marco.data as data_ultimo_marco,
    case when p.fase = 'Onboarding' then h.dia - marco.data end as dias_desde_ultimo_marco,
    coalesce(p.termometro, p.leitura_valida) as satisfacao,
    case when p.termometro is not null then 'CS' when p.leitura_valida is not null then 'IA' end as satisfacao_fonte,
    h.dia as hoje
  from projecao p
  cross join hoje h
  left join lateral (
    select m.nome, m.data
    from (values ('Venda', p.data_venda, 1), ('Início do onboarding', p.data_inicio_onboarding, 2),
                 ('Kick-off', p.data_kickoff, 3), ('Abertura N2', p.data_abertura_n2, 4),
                 ('Conclusão N2', p.data_conclusao_n2, 5), ('Onboarding técnico', p.data_onboarding_tecnico, 6),
                 ('Ativação', p.data_ativacao, 7)) m(nome, data, ordem)
    where m.data <= h.dia
    order by m.data desc, m.ordem desc
    limit 1
  ) marco on true
)
select f.id_caso, f.origem, f.codigo_interno, f.grupo, f.nome, f.status_bandeira, f.plano, f.operacao, f.servico,
  f.concorrente, f.previsao, f.fonte_previsao, f.previsao_texto_original, f.previsao_cs_original, f.tipo_migracao,
  f.data_venda, f.data_inicio_onboarding, f.data_kickoff, f.data_abertura_n2, f.data_conclusao_n2,
  f.data_onboarding_tecnico, f.data_ativacao, f.etapa, f.ordem_etapa, f.fase, f.tipo_perda,
  f.percepcao_cliente, f.responsavel_co, f.vendedor, f.cidade, f.csat_nota, f.sincronizado_em,
  f.motivo_cancelamento, f.data_cancelamento_aprox, f.ultima_etapa_alcancada,
  f.fase_cs, f.cs_atualizado_em, f.ia_leitura, f.ia_motivos, f.ia_confianca, f.ia_atualizado_em,
  f.ultimo_mes_fechado, f.meses_fechados_operando, f.finalizadas_ultimo_mes, f.finalizadas_mes_atual,
  f.mes_atual_ref, f.dados_ate, f.dias_no_mes, f.dias_decorridos_mes,
  f.atingimento, f.projecao_mes_atual, f.atingimento_projetado,
  coalesce(f.atingimento_projetado, f.atingimento) as atingimento_lista,
  case when f.atingimento_projetado is not null then 'projeção'
       when f.atingimento is not null then 'mês fechado' end as base_atingimento_lista,
  f.data_ativacao - f.data_venda as dias_venda_ativacao,
  f.ultimo_marco, f.data_ultimo_marco, f.dias_desde_ultimo_marco,
  f.satisfacao, f.satisfacao_fonte,
  case f.satisfacao_fonte when 'CS' then f.cs_atualizado_em when 'IA' then f.ia_atualizado_em end as satisfacao_data,
  case when f.fase = 'Perdido' then '{}'::text[] else array_remove(array[
    case when f.status_bandeira = 'Suspensa' then 'Central suspensa' end,
    case when f.satisfacao = 'Risco' then 'Satisfação em risco (' || f.satisfacao_fonte || ')' end,
    case when f.fase = 'CS' and f.data_ativacao < f.ultimo_mes_fechado and coalesce(f.finalizadas_ultimo_mes, 0) = 0
      then 'Sem corridas no último mês fechado' end,
    case when f.dias_desde_ultimo_marco > 30 then 'Parado há mais de 30 dias' end,
    case when f.data_ativacao <= f.hoje - 30 and f.previsao > 0 and coalesce(f.atingimento_projetado, f.atingimento) < 0.8
      then 'Abaixo de 80% do previsto' end,
    case when f.previsao is null then 'Sem previsão de corridas' end
  ], null) end as alertas
from final f;

revoke all on v_migrados from anon, authenticated;
grant select on v_migrados to authenticated;
