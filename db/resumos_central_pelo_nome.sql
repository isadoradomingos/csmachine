-- =====================================================================
-- RESUMO SEM CÓDIGO: IDENTIFICA A CENTRAL PELO NOME
-- Quando um resumo chega sem código e o nome do cliente é igual ao de uma única central
-- (sem contar acento, caixa e pontuação), o banco preenche o código e marca codigo_pelo_nome.
-- O resto é com resumos_no_perfil.sql, que leva ao perfil pelo código.
-- Nome repetido ou diferente: não preenche; o analista escolhe na tela do resumo.
-- Rodar depois de resumos_no_perfil.sql e ANTES de publicar o código. Pode rodar mais de uma vez.
-- =====================================================================

alter table resumos_reunioes add column if not exists codigo_pelo_nome boolean not null default false;

create or replace function public.nome_central(t text) returns text
language sql immutable set search_path = public as $$
  select regexp_replace(translate(lower(coalesce(t, '')),
    'áàâãäéèêëíìîïóòôõöúùûüçñ', 'aaaaaeeeeiiiiooooouuuucn'), '[^a-z0-9]', '', 'g')
$$;

-- Sem o índice, cada busca normalizaria o nome de todas as centrais
create index if not exists clients_nome_central_idx on clients (nome_central(marca));

create or replace function public.codigo_pelo_nome(nome text) returns text
language sql stable security definer set search_path = public as $$
  select min(trim(bandeira)) from clients
  where length(nome_central(nome)) >= 3 and nome_central(marca) = nome_central(nome)
  having count(*) = 1 and min(trim(bandeira)) ~ '^\d+$'
$$;
revoke execute on function public.codigo_pelo_nome(text) from public, anon, authenticated;

create or replace function public.identifica_central_do_resumo() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'UPDATE' then
    new.codigo_pelo_nome := false; -- o analista escolheu ou confirmou o código
  elsif coalesce(trim(new.codigo_central), '') = '' then
    new.codigo_central := coalesce(codigo_pelo_nome(new.cliente), '');
    new.codigo_pelo_nome := new.codigo_central <> '';
  end if;
  return new;
end $$;
revoke execute on function public.identifica_central_do_resumo() from public, anon, authenticated;

-- Os que já estão sem código (antes do gatilho, para manter a marca "pelo nome")
drop trigger if exists identifica_central_do_resumo on resumos_reunioes;
update resumos_reunioes set codigo_central = codigo_pelo_nome(cliente), codigo_pelo_nome = true
where coalesce(trim(codigo_central), '') = '' and codigo_pelo_nome(cliente) is not null;

create trigger identifica_central_do_resumo
  before insert or update of codigo_central on resumos_reunioes
  for each row execute function public.identifica_central_do_resumo();
