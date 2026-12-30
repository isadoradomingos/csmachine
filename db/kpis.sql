-- =====================================================================
-- KPIs DA ÁREA: um valor por mês, serviço e indicador. A lista de indicadores fica em src/lib/kpis.ts.
-- Cada valor diz de onde veio. Na tela vale, nesta ordem: manual, planilha, automatico.
-- Valores em reais (restrito) só aparecem para admin, e quem garante isso é a regra abaixo.
-- Só admin preenche, e só os valores manuais. Os automáticos são gravados pelo servidor.
-- Rodar depois de db/todos_veem_clientes.sql. Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists kpi_valores (
  mes date not null check (extract(day from mes) = 1),
  servico text not null check (servico in ('Mobilidade', 'Entregas')),
  indicador text not null,
  origem text not null check (origem in ('manual', 'planilha', 'automatico')),
  valor numeric not null,
  restrito boolean not null default false,
  atualizado_em timestamptz not null default now(),
  primary key (mes, servico, indicador, origem),
  -- Receita e valor abdicado são sempre restritos, mesmo que a tela esqueça de marcar
  constraint reais_sempre_restrito check (restrito or indicador !~ '^(receita|abdicado)_')
);

alter table kpi_valores enable row level security;
revoke all on kpi_valores from anon, authenticated;
grant select, insert, update, delete on kpi_valores to authenticated;

drop policy if exists "ativos_leem" on kpi_valores;
create policy "ativos_leem" on kpi_valores for select to authenticated
  using ((select usuario_ativo()) and (not restrito or (select eh_admin())));
drop policy if exists "admin_inclui_manual" on kpi_valores;
create policy "admin_inclui_manual" on kpi_valores for insert to authenticated
  with check ((select usuario_ativo()) and (select eh_admin()) and origem = 'manual');
drop policy if exists "admin_altera_manual" on kpi_valores;
create policy "admin_altera_manual" on kpi_valores for update to authenticated
  using ((select usuario_ativo()) and (select eh_admin()) and origem = 'manual')
  with check ((select usuario_ativo()) and (select eh_admin()) and origem = 'manual');
drop policy if exists "admin_apaga_manual" on kpi_valores;
create policy "admin_apaga_manual" on kpi_valores for delete to authenticated
  using ((select usuario_ativo()) and (select eh_admin()) and origem = 'manual');
