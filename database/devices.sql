-- Aplicar após portal.sql. Não modifica registros, titular ou funções existentes.
begin;
create table goponto_private.dispositivos (
 id uuid primary key default gen_random_uuid(),
 titular uuid not null references auth.users(id) on delete cascade,
 email text not null,
 nome text not null check (length(btrim(nome)) between 1 and 48),
 codigo text unique check (codigo ~ '^[0-9a-f]{64}$'),
 expira timestamptz,
 credencial text unique check (credencial ~ '^[0-9a-f]{64}$'),
 vinculado timestamptz,
 ultimo_acesso timestamptz,
 check ((codigo is not null and expira is not null and credencial is null and vinculado is null)
     or (codigo is null and expira is null and credencial is not null and vinculado is not null))
);
create index dispositivos_titular on goponto_private.dispositivos(titular);
alter table goponto_private.dispositivos enable row level security;
revoke all on goponto_private.dispositivos from public, anon, authenticated;
grant select,insert,update,delete on goponto_private.dispositivos to anon;
create policy servidor_dispositivos on goponto_private.dispositivos for all to anon
 using ((select goponto_private.acesso())) with check ((select goponto_private.acesso()));

-- Somente o servidor chama esta RPC. Códigos e credenciais chegam como hashes.
create function public.goponto_dispositivo(operacao text, usuario uuid, dados jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare
 dono uuid;
 item goponto_private.dispositivos%rowtype;
 lista jsonb;
 agora timestamptz;
begin
 if not goponto_private.acesso() or
    (nullif(current_setting('request.headers',true),'')::jsonb->>'x-goponto-action') is distinct from operacao
 then raise insufficient_privilege; end if;

 -- A revogação e cada leitura/gravação usam o mesmo bloqueio do portal.
 perform pg_advisory_xact_lock(45991642);
 agora:=clock_timestamp();
 select titular into strict dono from public.goponto_controle where unico;
 if dono is null then return jsonb_build_object('error','account'); end if;

 if operacao in ('device_create','device_list','device_revoke') then
  if usuario is distinct from dono then return jsonb_build_object('error','account'); end if;
  if operacao='device_create' then
   -- Só o código emitido mais recentemente fica válido.
   delete from goponto_private.dispositivos where titular=dono and codigo is not null;
   insert into goponto_private.dispositivos(titular,email,nome,codigo,expira)
    values(dono,dados->>'email',dados->>'name',dados->>'codeHash',agora+interval '10 minutes')
    returning * into item;
   return jsonb_build_object('id',item.id,'expiresAt',item.expira);
  elsif operacao='device_revoke' then
   delete from goponto_private.dispositivos where titular=dono and id=(dados->>'id')::uuid;
   return jsonb_build_object('revoked',true);
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
   'id',id,'name',nome,'pairedAt',vinculado,'lastSeenAt',ultimo_acesso,'expiresAt',expira
  ) order by vinculado desc nulls first),'[]'::jsonb) into lista
  from goponto_private.dispositivos where titular=dono and (expira is null or expira>agora);
  return jsonb_build_object('devices',lista);
 end if;

 if operacao='device_pair' then
  update goponto_private.dispositivos set codigo=null,expira=null,
   credencial=dados->>'tokenHash',vinculado=agora,ultimo_acesso=agora
  where titular=dono and codigo=dados->>'codeHash' and expira>agora
   and (dados->>'owner' is null or email=dados->>'owner')
  returning * into item;
  if not found then return jsonb_build_object('error','pairing'); end if;
  return jsonb_build_object('id',item.id,'name',item.nome);
 end if;

 if operacao in ('widget_status','widget_punch') then
  update goponto_private.dispositivos set ultimo_acesso=agora
  where titular=dono and credencial=dados->>'tokenHash'
   and (dados->>'owner' is null or email=dados->>'owner');
  if not found then return jsonb_build_object('error','device'); end if;
  if dados->>'method'='status' then
   return public.goponto_portal('status',dono,0,'[]',null);
  end if;
  if dados->>'method'='sync' and jsonb_typeof(dados->'events')='array'
     and jsonb_array_length(dados->'events')<=(case when operacao='widget_punch' then 1 else 0 end)
  then
   return public.goponto_portal('sync',dono,(dados->>'generation')::integer,dados->'events',null);
  end if;
 end if;
 raise exception 'Operação inválida';
end $$;
revoke all on function public.goponto_dispositivo(text,uuid,jsonb) from public,authenticated;
grant execute on function public.goponto_dispositivo(text,uuid,jsonb) to anon;
notify pgrst, 'reload schema';
commit;
