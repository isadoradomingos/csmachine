<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# Regras do CRM Gaudium

- **O repositório é público.** Nunca coloque no código chaves, senhas, tokens (Monday, Supabase, CRON_SECRET etc.) nem dados de clientes. Chaves ficam só nas variáveis de ambiente do Vercel; dados ficam no Supabase.
- **Juntar na `main` publica direto** em https://crmgaudium.vercel.app (o Vercel faz o deploy sozinho). Rode `tsc`, `eslint` e `next build` antes de juntar.
- **Mudança de banco:** rode o SQL no Supabase (SQL Editor) **antes** de juntar o código que depende dele, senão a página quebra.
- Variável de ambiente nova no Vercel: peça para a Isadora cadastrar (só ela tem acesso ao Vercel).
