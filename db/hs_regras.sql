-- =====================================================================
-- REGRAS DO HEALTH SCORE: pesos, limites e faixas do Playbook, uma linha por versão.
-- Os VALORES NÃO FICAM NESTE ARQUIVO, porque o repositório é público: estão só no banco.
-- Sem nenhuma regra de acesso: ninguém lê pelo navegador, só o servidor.
-- O formato está em src/lib/hs/regras.ts. Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists hs_regras (
  versao text primary key,
  vigente_desde date not null,
  regras jsonb not null,
  criado_em timestamptz not null default now()
);

alter table hs_regras enable row level security;
revoke all on hs_regras from anon, authenticated;
