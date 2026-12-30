-- =====================================================================
-- LIMITE DE CHAMADAS AO ZENDESK
-- O limite do Zendesk é da conta inteira: se o CRM exagerar, quem trava é o atendimento.
-- Toda chamada pede licença aqui antes de sair. O controle fica no banco para valer para todos os
-- servidores ao mesmo tempo. Os tetos de cada endpoint estão em src/lib/zendesk/limite.ts.
-- Sem nenhuma regra de acesso: ninguém lê pelo navegador, só o servidor.
-- Pode rodar mais de uma vez.
-- =====================================================================

create table if not exists zendesk_limite (
  endpoint text primary key,            -- 'geral' soma todos
  ultima timestamptz not null default '-infinity',
  dia date not null default current_date,
  no_dia int not null default 0
);

create table if not exists zendesk_pausa (
  id int primary key default 1 check (id = 1),
  ate timestamptz not null,
  motivo text not null,
  desde timestamptz not null default now()
);

alter table zendesk_limite enable row level security;
alter table zendesk_pausa enable row level security;
revoke all on zendesk_limite, zendesk_pausa from anon, authenticated;

-- Pede licença para uma chamada. espera_ms = 0: pode chamar, já contou. Maior que zero: não pode ainda.
create or replace function zendesk_reservar(p_endpoint text, p_intervalo_ms int, p_por_dia int, p_geral_ms int, p_geral_dia int)
returns table (espera_ms int, motivo text) language plpgsql set search_path = public as $$
declare
  agora timestamptz;
  hoje date;
  pausa zendesk_pausa;
  falta numeric;
begin
  perform pg_advisory_xact_lock(hashtext('zendesk_limite'));
  agora := clock_timestamp();
  hoje := (agora at time zone 'America/Sao_Paulo')::date;

  select * into pausa from zendesk_pausa where id = 1 and ate > agora;
  if found then
    return query select ceil(extract(epoch from pausa.ate - agora) * 1000)::int, 'pausa: ' || pausa.motivo;
    return;
  end if;

  insert into zendesk_limite (endpoint) values ('geral'), (p_endpoint) on conflict do nothing;
  update zendesk_limite set dia = hoje, no_dia = 0 where endpoint in ('geral', p_endpoint) and dia <> hoje;

  if exists (select 1 from zendesk_limite where (endpoint = 'geral' and no_dia >= p_geral_dia) or (endpoint = p_endpoint and no_dia >= p_por_dia)) then
    return query select 86400000, 'dia'::text;
    return;
  end if;

  select max(extract(epoch from ultima + make_interval(secs => (case when endpoint = 'geral' then p_geral_ms else p_intervalo_ms end) / 1000.0) - agora) * 1000) into falta
  from zendesk_limite where endpoint in ('geral', p_endpoint) and ultima > '-infinity';
  if falta > 0 then
    return query select ceil(falta)::int, 'ritmo'::text;
    return;
  end if;

  update zendesk_limite set ultima = agora, no_dia = no_dia + 1 where endpoint in ('geral', p_endpoint);
  return query select 0, ''::text;
end $$;

-- Para todas as chamadas por um tempo. Uma pausa nunca encurta outra maior.
create or replace function zendesk_pausar(p_ms int, p_motivo text) returns void language sql set search_path = public as $$
  insert into zendesk_pausa as p (id, ate, motivo, desde) values (1, clock_timestamp() + make_interval(secs => p_ms / 1000.0), p_motivo, clock_timestamp())
  on conflict (id) do update set ate = excluded.ate, motivo = excluded.motivo, desde = excluded.desde where p.ate < excluded.ate
$$;

revoke all on function zendesk_reservar(text, int, int, int, int), zendesk_pausar(int, text) from public, anon, authenticated;
grant execute on function zendesk_reservar(text, int, int, int, int), zendesk_pausar(int, text) to service_role;
