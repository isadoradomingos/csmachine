-- =====================================================================
-- RESUMO DE REUNIÃO → PERFIL DO CLIENTE
-- Todo resumo com código de central vira um contato "Reunião" no perfil do cliente, com o registro do Pipe.
-- - Editar o registro do Pipe no resumo atualiza o contato; corrigir o código leva o contato ao cliente certo.
-- - Só o registro do Pipe vai: a mensagem ao cliente e as sugestões continuam só com o analista.
-- - Contato excluído no perfil não volta sozinho.
-- Rodar depois de resumos.sql e ANTES de publicar o código. Pode rodar mais de uma vez.
-- =====================================================================

create or replace function public.leva_resumo_ao_perfil() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_cliente clients.id%type;
  v_data date := (coalesce(new.data_reuniao, new.importado_em) at time zone 'America/Sao_Paulo')::date;
  v_contato client_contacts%rowtype;
begin
  if coalesce(trim(new.pipe), '') = '' then return null; end if;

  -- Só com um único cliente com esse código (na dúvida, não leva)
  select (array_agg(id))[1] into v_cliente from clients
    where trim(bandeira) = trim(new.codigo_central) and trim(bandeira) <> ''
    having count(*) = 1;

  select * into v_contato from client_contacts where resumo_id = new.id;
  if v_contato.id is not null then
    if v_contato.client_id = v_cliente and v_contato.date = v_data then
      update client_contacts set note = new.pipe where id = v_contato.id and note is distinct from new.pipe;
      return null;
    end if;
    delete from client_contacts where id = v_contato.id; -- mudou de cliente ou de data: registra de novo abaixo
  elsif tg_op = 'UPDATE' then
    -- Já foi levado e alguém excluiu no perfil: não volta só por editar o texto.
    if new.codigo_central is not distinct from old.codigo_central and coalesce(trim(old.pipe), '') <> '' then return null; end if;
  end if;
  if v_cliente is null then return null; end if;

  -- Mesma regra da tela: só registra contato quem tem permissão para isso
  if not exists (
    select 1 from profiles p left join areas a on a.id = p.area_id
    where p.id = new.user_id and p.ativo is distinct from false
      and (a.permissao in ('registro', 'edicao')
        or exists (select 1 from user_roles r where r.user_id = p.id and r.role in ('admin', 'csm')))
  ) then return null; end if;

  insert into client_contacts (client_id, date, type, note, canal, user_id, resumo_id)
  values (v_cliente, v_data, 'reuniao', new.pipe, 'meet', new.user_id, new.id);
  return null;
end $$;

revoke execute on function public.leva_resumo_ao_perfil() from public, anon, authenticated;

drop trigger if exists leva_resumo_ao_perfil on resumos_reunioes;

do $$
begin
  if not exists (select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'client_contacts' and column_name = 'resumo_id') then
    alter table client_contacts add column resumo_id uuid unique references resumos_reunioes(id) on delete set null;

    -- Só na primeira vez: leva os resumos que já existem
    insert into client_contacts (client_id, date, type, note, canal, user_id, resumo_id)
    select c.id, (coalesce(r.data_reuniao, r.importado_em) at time zone 'America/Sao_Paulo')::date,
           'reuniao', r.pipe, 'meet', r.user_id, r.id
    from resumos_reunioes r
    join clients c on trim(c.bandeira) = trim(r.codigo_central)
    where trim(r.codigo_central) <> '' and coalesce(trim(r.pipe), '') <> ''
      and (select count(*) from clients x where trim(x.bandeira) = trim(r.codigo_central)) = 1;
  end if;
end $$;

create trigger leva_resumo_ao_perfil
  after insert or update of pipe, codigo_central, data_reuniao on resumos_reunioes
  for each row execute function public.leva_resumo_ao_perfil();
