-- GoPonto, site privado de uso individual. O servidor envia o segredo no cabeçalho.
-- Substituir TOKEN_SHA256 apenas pelo hash hexadecimal SHA-256 do segredo de implantação.
create schema if not exists goponto_private;
revoke all on schema goponto_private from public,anon,authenticated;
grant usage on schema goponto_private to anon;
create function goponto_private.acesso() returns boolean
language sql stable security invoker set search_path = '' as $$
 select coalesce(encode(sha256(convert_to(
 nullif(current_setting('request.headers',true),'')::jsonb ->> 'x-goponto-key','UTF8')),'hex')='TOKEN_SHA256',false)
$$;
revoke all on function goponto_private.acesso() from public, authenticated;
grant execute on function goponto_private.acesso() to anon;

create table public.goponto_escalas (
 inicio date primary key,
 jornada_min integer not null check(jornada_min between 1 and 600),
 intervalo_min integer not null check(intervalo_min between 60 and 120)
);
insert into public.goponto_escalas values ('0001-01-01',528,70),('2026-12-01',504,90);

-- Uma linha imutável por versão, inclusive exclusões e ajustes de ciclo.
create table public.goponto_registros (
 ordem bigint generated always as identity primary key,
 id uuid unique not null,
 chave text not null,
 dia date not null,
 tipo text not null check (tipo in ('Trabalho','Extra','Férias','Feriado','Falta','Folga','Abono','Compensação','Removido','Transferência')),
 batidas text[] not null,
 meio_periodo text check (meio_periodo in ('Descontar','Folga')),
 observacao text not null default '' check (length(observacao)<=300),
 saldo_inicial_min integer,
 alterado_em timestamptz not null,
 anterior uuid,
 unique(chave,id),
 unique nulls not distinct(chave,anterior),
 foreign key(chave,anterior) references public.goponto_registros(chave,id),
 check (id is distinct from anterior),
 check (chave=(case when tipo='Transferência' then 'saldo-' else '' end)||to_char(dia,'YYYY-MM-DD')),
 check ((tipo='Transferência')=(saldo_inicial_min is not null)),
 check (meio_periodo is null or (tipo='Trabalho' and cardinality(batidas)=2)),
 check (cardinality(batidas) between 0 and 4 and array_position(batidas,null) is null),
 check (tipo in ('Trabalho','Extra') or cardinality(batidas)=0),
 check (cardinality(batidas)=0 or array_to_string(batidas,',') ~ '^([01][0-9]|2[0-3]):[0-5][0-9](,([01][0-9]|2[0-3]):[0-5][0-9]){0,3}$'),
 check (batidas[1]<batidas[2] and batidas[2]<batidas[3] and batidas[3]<batidas[4])
);
create index goponto_versoes on public.goponto_registros(chave,ordem desc);
alter table public.goponto_escalas enable row level security;
alter table public.goponto_registros enable row level security;
revoke all on public.goponto_escalas,public.goponto_registros from public,anon,authenticated;
grant select on public.goponto_escalas,public.goponto_registros to anon;
grant insert on public.goponto_registros to anon;
create policy ler_escalas on public.goponto_escalas for select to anon using ((select goponto_private.acesso()));
create policy ler_registros on public.goponto_registros for select to anon using ((select goponto_private.acesso()));
create policy registrar on public.goponto_registros for insert to anon with check ((select goponto_private.acesso()));

create view public.goponto_dias with(security_invoker=true) as
with ultimos as (
 select distinct on(chave) * from public.goponto_registros order by chave, ordem desc
), calculo as (
 select r.*, e.jornada_min, e.intervalo_min,
 case when cardinality(batidas)>=2 then (extract(epoch from (batidas[2]::time-batidas[1]::time))/60)::int+
 coalesce((extract(epoch from (batidas[4]::time-batidas[3]::time))/60)::int,0) else 0 end as trabalhado_min
 from ultimos r cross join lateral (
 select * from public.goponto_escalas where inicio<=r.dia order by inicio desc limit 1
 ) e where tipo<>'Removido'
)
select *, case when meio_periodo='Folga' then jornada_min else trabalhado_min end as computado_min,
 case when tipo='Transferência' then saldo_inicial_min
 when tipo in ('Falta','Compensação') then -jornada_min
 when tipo not in ('Trabalho','Extra') or meio_periodo='Folga' then 0
 when cardinality(batidas)<4 and meio_periodo is null then null
 when tipo='Extra' then trabalhado_min else trabalhado_min-jornada_min end as saldo_min
from calculo;
revoke all on public.goponto_dias from public,anon,authenticated;

create function public.goponto_sync(events jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare v jsonb; resposta jsonb;
begin
 if not goponto_private.acesso() then raise insufficient_privilege; end if;
 if jsonb_typeof(events) is distinct from 'array' or jsonb_array_length(events)>500 then raise exception 'Lote inválido'; end if;
 perform pg_advisory_xact_lock(45991642);
 for v in select value from jsonb_array_elements(events) loop
   if exists(select 1 from public.goponto_registros where id=(v->>'id')::uuid) then continue; end if;
   if (select id from public.goponto_registros where chave=v->>'key' order by ordem desc limit 1)
      is distinct from nullif(v->>'prev','')::uuid then continue; end if;
   insert into public.goponto_registros (id,chave,dia,tipo,batidas,meio_periodo,observacao,saldo_inicial_min,alterado_em,anterior)
   values ((v->>'id')::uuid,v->>'key',right(v->>'key',10)::date,v->>'kind',array(select jsonb_array_elements_text(v->'t')),v->>'half',v->>'note',(v->>'value')::integer,(v->>'at')::timestamptz,nullif(v->>'prev','')::uuid);
 end loop;
 select jsonb_build_object('app','GoPonto','all',coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
 'id',id,'key',chave,'kind',tipo,'t',batidas,'half',meio_periodo,'note',observacao,'value',saldo_inicial_min,'at',alterado_em,
 'prev',coalesce(anterior::text,''),'deleted',case when tipo='Removido' then true end
 )) order by ordem),'[]'::jsonb)) into resposta from public.goponto_registros;
 return resposta;
end $$;
revoke all on function public.goponto_sync(jsonb) from public,authenticated;
grant execute on function public.goponto_sync(jsonb) to anon;
notify pgrst, 'reload schema';
