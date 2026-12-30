-- Fila do Produto (30/12/2026): o CRM coloca a sugestão na fila (planilha) e a tarefa agendada do Claude
-- envia como resposta do formulário do Produto. Rodar no Supabase (SQL Editor) ANTES de juntar o PR.
-- Só acrescenta colunas; nada é apagado.

alter table resumos_sugestoes add column if not exists fila_id text unique;   -- id da linha na aba FilaProduto
alter table resumos_sugestoes add column if not exists na_fila_em timestamptz; -- quando entrou na fila
alter table resumos_sugestoes add column if not exists erro text;              -- motivo, quando o formulário recusa
-- status: pendente | enviando | fila | enviada | falhou | descartada

-- O analista pode corrigir a sugestão antes de mandar e depois de uma falha.
drop policy if exists "sugestoes_proprias_edicao" on resumos_sugestoes;
create policy "sugestoes_proprias_edicao" on resumos_sugestoes
  for update to authenticated using (user_id = auth.uid() and status in ('pendente', 'falhou')) with check (user_id = auth.uid());

-- Rollback (se precisar): 
--   alter table resumos_sugestoes drop column if exists erro, drop column if exists na_fila_em, drop column if exists fila_id;
--   e recriar a política com status = 'pendente'.
