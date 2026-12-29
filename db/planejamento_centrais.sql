-- Planejamento semanal: centrais ligadas a cada tarefa ou reunião. Rodar depois de db/planejamento.sql.
-- Pode rodar mais de uma vez.

-- Ids de clients. Sem chave estrangeira (é uma lista): a tela ignora central que não existe mais.
alter table planejamento_itens add column if not exists centrais uuid[] not null default '{}'
  check (cardinality(centrais) <= 30);
