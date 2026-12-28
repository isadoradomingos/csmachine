# Painel de bugs (Monday → CRM)

Mostra no CRM os bugs em aberto do Monday ligados a cada central:
página **Bugs nas centrais** (menu lateral) e aba **Bugs** no perfil da central.

## Regra principal

A integração é **somente leitura**. Nada no CRM altera o Monday.
Todo acesso à API passa por `src/lib/monday/client.ts`, que recusa qualquer
`mutation`/`subscription` antes de enviar.

## Como funciona

1. A Vercel chama `/api/sync-bugs` às 8h e às 14h (horário de Brasília) e,
   aos domingos às 5h, em modo completo (`vercel.json`).
2. A rota exige `Authorization: Bearer <CRON_SECRET>` (a Vercel envia sozinha).
3. A sincronização lê dois quadros do Monday:
   - **Bugs em produção**: status da correção, impacto, prazo, resultado, dias em aberto, módulo, datas.
   - **Tickets suporte**: número do ticket, código da bandeira, bug ligado, cliente notificado.
   Descrições, evidências e relatos **não** são lidos.
4. No modo incremental, só pede itens atualizados hoje ou ontem (poucas chamadas).
   No modo completo (semanal e na primeira vez), relê tudo e apaga o que sumiu.
5. Filiais são somadas na matriz pela tabela `hs_scores` (rede → `codigo_matriz`).
6. As páginas leem só do Supabase (`monday_*`), nunca do Monday.

Não contam como em aberto: "Em produção", "Corrigido sem deploy" (correção no backend,
que já vale sem deploy), "Corrigido com reversão", "Arquivado" e "Não é bug".

Cada execução fica registrada em `monday_sync_runs` (horário, chamadas à API, erro).

## Configuração (uma vez)

1. Rodar `db/bugs_monday.sql` no SQL Editor do Supabase.
2. Na Vercel (Settings → Environment Variables), marcar como sensíveis:

| Variável | O que é |
|---|---|
| `MONDAY_API_TOKEN` | Token da API do Monday, de preferência de uma conta só com permissão de ver os 2 quadros |
| `MONDAY_BOARD_BUGS_ID` | ID do quadro "Bugs em produção" (número na URL do quadro) |
| `MONDAY_BOARD_TICKETS_ID` | ID do quadro "Tickets suporte" |
| `CRON_SECRET` | Texto aleatório longo (16+ caracteres), ex.: `openssl rand -hex 32` |
| `MONDAY_API_VERSION` | Opcional: fixa a versão da API do Monday |

3. Fazer o deploy. A primeira execução agendada roda em modo completo.
   Para rodar na hora: `curl -H "Authorization: Bearer $CRON_SECRET" https://<site>/api/sync-bugs`

## Se uma coluna for renomeada no Monday

Os títulos das colunas estão em `COL_BUGS` e `COL_TICKETS` (`src/lib/monday/sync.ts`).
Se um título mudar lá, a sincronização falha com a mensagem
`Coluna "..." não encontrada no quadro` em `monday_sync_runs`; basta atualizar o título aqui.
