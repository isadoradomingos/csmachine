-- =====================================================================
-- TICKETS NO PERFIL DO CLIENTE
-- Guarda o assunto dos tickets do Suporte Técnico, para a lista do perfil. Dos outros times (jurídico,
-- mensagens em massa) o assunto não é guardado. Conversa, anexo e dados de quem abriu continuam de fora.
-- O navegador segue sem ler a tabela: quem entrega a lista é a rota /api/zendesk/tickets.
-- Rodar ANTES de publicar o código. Pode rodar mais de uma vez.
-- =====================================================================

-- Nulo = ainda não lido; a rotina diária completa aos poucos, dos mais novos para os mais antigos.
alter table zendesk_tickets add column if not exists assunto text;
create index if not exists zendesk_tickets_organizacao_idx on zendesk_tickets (organizacao_id, criado_em desc);
create index if not exists zendesk_organizacoes_codigo_idx on zendesk_organizacoes (codigo);
-- Para achar rápido os que faltam
create index if not exists zendesk_tickets_sem_assunto_idx on zendesk_tickets (grupo_id, criado_em desc) where assunto is null;
