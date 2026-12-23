-- Atualização de uma instalação inicial de schema.sql. Projeto de uso individual.
create table public.goponto_controle (
 unico boolean primary key default true check(unico),
 titular uuid references auth.users(id) on delete restrict,
 geracao integer not null default 0 check(geracao>=0)
);
insert into public.goponto_controle default values;
alter table public.goponto_controle enable row level security;
revoke all on public.goponto_controle from public,anon,authenticated;
grant select,update(titular,geracao) on public.goponto_controle to anon;
create policy consulta_controle on public.goponto_controle for select to anon using ((select goponto_private.acesso()));
create policy editar_controle on public.goponto_controle for update to anon using ((select goponto_private.acesso())) with check ((select goponto_private.acesso()));
create index goponto_titular on public.goponto_controle(titular);
alter function public.goponto_sync(jsonb) set schema goponto_private;
grant delete on public.goponto_registros to anon;
create policy limpar_ponto on public.goponto_registros for delete to anon using (
 (select goponto_private.acesso()) and (select nullif(current_setting('request.headers',true),'')::jsonb->>'x-goponto-action')='clear'
);
CREATE OR REPLACE FUNCTION public.goponto_portal(operacao text, usuario uuid, versao integer, eventos jsonb, ultima uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
declare dono uuid; ger int; resposta jsonb;
begin
 if not goponto_private.acesso() then raise insufficient_privilege; end if;
 perform pg_advisory_xact_lock(45991642);
 select titular,geracao into strict dono,ger from public.goponto_controle where unico;
 if operacao='status' then
  return jsonb_build_object('linked',dono is not null,'allowed',dono is not distinct from usuario,'generation',ger);
 end if;
 if usuario is null then return jsonb_build_object('error','account'); end if;
 if operacao='link' and usuario is not null and dono is null then
  update public.goponto_controle set titular=usuario where unico;
  dono:=usuario;
 end if;
 if dono is distinct from usuario then return jsonb_build_object('error','account'); end if;
 if operacao='link' and usuario is not null then return jsonb_build_object('linked',true,'generation',ger); end if;
 if versao is distinct from ger then return jsonb_build_object('reset',true,'generation',ger); end if;
 if operacao='clear' then
  if (nullif(current_setting('request.headers',true),'')::jsonb->>'x-goponto-action') is distinct from 'clear' then raise insufficient_privilege; end if;
  if (select id from public.goponto_registros order by ordem desc limit 1) is distinct from ultima then
   return jsonb_build_object('error','changed');
  end if;
  delete from public.goponto_registros where true;
  if exists(select 1 from public.goponto_registros) then raise exception 'Limpeza incompleta'; end if;
  update public.goponto_controle set geracao=ger+1 where unico;
  return jsonb_build_object('cleared',true,'generation',ger+1);
 end if;
 if operacao is distinct from 'sync' then raise exception 'Operação inválida'; end if;
 resposta:=goponto_private.goponto_sync(eventos);
 return resposta||jsonb_build_object('generation',ger);
end $function$;
revoke all on function public.goponto_portal(text,uuid,int,jsonb,uuid) from public,authenticated;
grant execute on function public.goponto_portal(text,uuid,int,jsonb,uuid) to anon;
notify pgrst, 'reload schema';
