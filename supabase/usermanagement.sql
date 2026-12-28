-- Auf dem Stand Sammlungswerkstatt ausführen. Keine Sammlung wird kopiert oder umgeschrieben.
begin;
select 'public.banknote_saved_views'::regclass, 'public.banknote_last_action'::regclass;
create schema if not exists banknote_private;
revoke all on schema banknote_private from public, anon, authenticated;
grant usage on schema banknote_private to authenticated;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (char_length(btrim(display_name)) between 1 and 80),
  role text not null default 'user' check (role in ('user','admin')),
  theme text not null default 'dark' check (theme in ('dark','contrast')),
  language text not null default 'de' check (language = 'de'),
  is_active boolean not null default true,
  deleting boolean not null default false,
  revoked_before timestamptz not null default '-infinity',
  last_seen_at timestamptz,
  requested_email text check (char_length(requested_email) <= 254),
  check (role <> 'admin' or (is_active and not deleting))
);
create table if not exists banknote_private.presence (
  session_id uuid primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  seen_at timestamptz not null
);
create index if not exists banknote_presence_user on banknote_private.presence(user_id, seen_at);
create table if not exists public.banknote_admin_audit (
  id bigint generated always as identity primary key,
  logged_at timestamptz not null default now(),
  actor_id uuid not null,
  target_id uuid,
  action text not null check (action in ('rename','email-request','block','unblock','invite','reset','delete-begin','delete-ok','delete-failed','role-user','role-admin','view'))
);
alter table public.profiles enable row level security;
alter table banknote_private.presence enable row level security;
alter table public.banknote_admin_audit enable row level security;
revoke all on public.profiles, banknote_private.presence, public.banknote_admin_audit from public, anon, authenticated, service_role;
grant insert (actor_id, target_id, action) on public.banknote_admin_audit to service_role;
grant usage on sequence public.banknote_admin_audit_id_seq to service_role;
grant select (id,role,is_active,deleting) on public.profiles to service_role;

create or replace function banknote_private.join_album()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.email is not null and new.is_anonymous is not true then
    insert into public.profiles(id,display_name) values (new.id,
      coalesce(nullif(left(btrim(new.raw_user_meta_data->>'display_name'),80),''),'Sammler')) on conflict do nothing;
    insert into public.banknote_members(owner_id) values (new.id) on conflict do nothing;
  end if;
  return new;
end; $$;
drop trigger if exists banknote_on_auth_user_created on auth.users;
create trigger banknote_on_auth_user_created after insert on auth.users for each row execute function banknote_private.join_album();
insert into public.profiles(id,display_name)
select id,coalesce(nullif(left(btrim(raw_user_meta_data->>'display_name'),80),''),'Sammler')
from auth.users where email is not null and is_anonymous is not true and deleted_at is null on conflict do nothing;
insert into public.banknote_members(owner_id) select id from public.profiles on conflict do nothing;

create or replace function banknote_private.session_id()
returns uuid language sql stable set search_path = '' as $$
  select case when (auth.jwt()->>'session_id') ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
    then (auth.jwt()->>'session_id')::uuid end;
$$;
create or replace function banknote_private.live(p_uid uuid,p_session uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p join auth.users u on u.id=p.id
    join auth.sessions s on s.user_id=u.id and s.id=p_session
    where p.id=p_uid and p.is_active and not p.deleting and u.email_confirmed_at is not null
      and u.deleted_at is null and u.is_anonymous is not true and (u.banned_until is null or u.banned_until<=now())
      and s.created_at >= greatest(p.revoked_before,now()-interval '30 days')
      and (s.not_after is null or s.not_after>now()));
$$;
create or replace function banknote_private.active()
returns boolean language sql stable security definer set search_path = '' as $$
  select banknote_private.live(auth.uid(),banknote_private.session_id());
$$;
create or replace function banknote_private.admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select banknote_private.active() and coalesce(auth.jwt()->>'aal'='aal2',false)
    and exists(select 1 from public.profiles where id=auth.uid() and role='admin')
    and exists(select 1 from auth.mfa_factors where user_id=auth.uid() and status='verified' and factor_type='totp');
$$;

-- Existing writes stay on purpose-specific owner RPCs, including photo changes, undo and backup import.
create or replace function public.banknote_owner(p_lock boolean,p_bump boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  -- Before touching data, lock the account row for writes. Blocking/deletion updates the same row.
  if p_lock or p_bump then perform 1 from public.profiles where id=u for share; end if;
  if not banknote_private.active() then raise sqlstate '42501' using message='Dieses Konto ist nicht für das Album freigegeben.'; end if;
  if p_bump then update public.banknote_members set revision=revision+1 where owner_id=u;
  elsif p_lock then perform 1 from public.banknote_members where owner_id=u for update;
  else perform 1 from public.banknote_members where owner_id=u;
  end if;
  if not found then raise sqlstate '42501' using message='Dieses Konto ist nicht für das Album freigegeben.'; end if;
  return u;
end; $$;
revoke all on function public.banknote_owner(boolean,boolean) from public,anon,authenticated;

revoke insert, update, delete, truncate on public.banknote_members, public.banknote_series,
  public.banknote_notes, public.banknote_photos, public.banknote_import_chunks, public.banknote_last_action
  from public,anon,authenticated;

-- Replace legacy read policies. Additional admin policy is SELECT only, with live role and TOTP.
do $$
declare t text;
begin
  foreach t in array array['banknote_members','banknote_series','banknote_notes','banknote_photos'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists banknote_read_own on public.%I',t);
    execute format('create policy banknote_read_own on public.%I for select to authenticated using (owner_id=(select auth.uid()) and (select banknote_private.active()))',t);
    execute format('drop policy if exists banknote_read_admin on public.%I',t);
    if t<>'banknote_members' then
      execute format('create policy banknote_read_admin on public.%I for select to authenticated using ((select banknote_private.admin()))',t);
    end if;
    execute format('drop policy if exists banknote_live_session on public.%I',t);
    execute format('create policy banknote_live_session on public.%I as restrictive to authenticated using ((select banknote_private.active())) with check ((select banknote_private.active()))',t);
  end loop;
end; $$;
drop policy if exists saved_views_own on public.banknote_saved_views;
create policy saved_views_own on public.banknote_saved_views to authenticated
using (owner_id=(select auth.uid()) and (select banknote_private.active()))
with check (owner_id=(select auth.uid()) and (select banknote_private.active()));

-- Older photo RPC bypasses policies by design; explicitly apply the active-owner check.
create or replace function public.banknote_read_photos(p_note_ids text[])
returns table(note_id text,side text,image text) language plpgsql stable security definer set search_path = '' as $$
declare u uuid := public.banknote_owner(false,false);
begin
  if coalesce(cardinality(p_note_ids),0) not between 1 and 4 then raise exception 'Ungültige Fotoabfrage.'; end if;
  return query select p.note_id,p.side,replace(encode(p.bytes,'base64'),chr(10),'')
    from public.banknote_photos p where p.owner_id=u and p.note_id=any(p_note_ids);
end; $$;
create or replace function public.banknote_view_photos(p_uid uuid,p_note_ids text[])
returns table(note_id text,side text,image text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not banknote_private.admin() then raise sqlstate 'PT404' using message='Nicht gefunden.'; end if;
  if p_uid is null or coalesce(cardinality(p_note_ids),0) not between 1 and 4 then raise exception 'Ungültige Fotoabfrage.'; end if;
  return query select p.note_id,p.side,replace(encode(p.bytes,'base64'),chr(10),'')
    from public.banknote_photos p join public.banknote_notes n on n.owner_id=p.owner_id and n.id=p.note_id
    where p.owner_id=p_uid and p.note_id=any(p_note_ids) and not (n.data ? 'deletedAt');
end; $$;

create or replace function public.banknote_profile()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p public.profiles%rowtype;
begin
  if not banknote_private.active() then raise sqlstate 'PT401' using message='Sitzung oder Konto nicht verfügbar.'; end if;
  select * into strict p from public.profiles where id=auth.uid();
  return jsonb_build_object('displayName',p.display_name,'theme',p.theme,'language',p.language,'requestedEmail',p.requested_email)
    || case when p.role='admin' then jsonb_build_object('workspace',case when banknote_private.admin() then 'open' else 'locked' end)
    else '{}'::jsonb end;
end; $$;
create or replace function public.banknote_save_profile(p_name text,p_theme text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not banknote_private.active() then raise sqlstate 'PT401' using message='Sitzung oder Konto nicht verfügbar.'; end if;
  update public.profiles set display_name=btrim(p_name),theme=p_theme where id=auth.uid() and is_active and not deleting;
  if not found then raise sqlstate 'PT401' using message='Sitzung oder Konto nicht verfügbar.'; end if;
end; $$;

create or replace function banknote_private.clear_email_request()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  update public.profiles set requested_email=null where id=new.id;
  return new;
end; $$;
drop trigger if exists banknote_on_email_change on auth.users;
create trigger banknote_on_email_change after update of email on auth.users for each row
  when (old.email is distinct from new.email) execute function banknote_private.clear_email_request();

create or replace function public.banknote_touch()
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); s uuid := banknote_private.session_id(); t timestamptz := now();
begin
  if not banknote_private.active() then return; end if;
  insert into banknote_private.presence as p(session_id,user_id,seen_at) values (s,u,t)
    on conflict (session_id) do update set seen_at=t where p.seen_at < t-interval '30 seconds';
  update public.profiles set last_seen_at=t where id=u and (last_seen_at is null or last_seen_at<t-interval '30 seconds');
  if found then delete from banknote_private.presence where user_id=u and seen_at<t-interval '1 day'; end if;
end; $$;

create or replace function public.banknote_admin_check()
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if not banknote_private.admin() then raise sqlstate 'PT404' using message='Nicht gefunden.'; end if;
  return true;
end; $$;
create or replace function public.banknote_can_delete_self()
returns boolean language plpgsql stable security definer set search_path = '' as $$
begin
  if not banknote_private.active() or not exists(select 1 from public.profiles where id=auth.uid() and role='user') then return false; end if;
  if exists(select 1 from auth.mfa_factors where user_id=auth.uid() and status='verified') and auth.jwt()->>'aal' is distinct from 'aal2' then return false; end if;
  return exists (select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) x
    where x->>'method'='password' and (x->>'timestamp')::bigint between extract(epoch from now()-interval '2 minutes') and extract(epoch from now()+interval '5 seconds'));
end; $$;

create or replace function public.banknote_admin_list(p_search text,p_role text,p_status text,p_sort text,p_page integer)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  perform public.banknote_admin_check();
  if p_page is null or p_page not between 0 and 2000 or length(coalesce(p_search,''))>150 then raise sqlstate '22023'; end if;
  with users as (
    select p.id,p.display_name as name,u.email,p.role,u.created_at,u.last_sign_in_at,p.last_seen_at as seen,
      case when p.deleting then 'deleting' when not p.is_active or u.banned_until>now() then 'blocked'
        when u.email_confirmed_at is null then 'pending'
        when exists(select 1 from banknote_private.presence r join auth.sessions s on s.id=r.session_id
          where r.user_id=p.id and r.seen_at>now()-interval '5 minutes' and s.created_at>=greatest(p.revoked_before,now()-interval '30 days')
            and (s.not_after is null or s.not_after>now())) then 'online' else 'offline' end as status
    from public.profiles p join auth.users u on u.id=p.id where u.deleted_at is null
      and (coalesce(p_role,'')='' or p.role=p_role)
      and (coalesce(p_search,'')='' or strpos(lower(p.display_name),lower(p_search))>0 or strpos(lower(u.email),lower(p_search))>0)
  ), matched as (select * from users where coalesce(p_status,'')='' or status=p_status),
  numbered as (select *, row_number() over(order by
    case when p_sort='name' then lower(name) end,
    case when p_sort='seen' then seen end desc nulls last, created_at desc, id) as seq from matched),
  paged as (select * from numbered where seq > p_page*25 and seq <= (p_page+1)*25)
  select jsonb_build_object('total',(select count(*) from matched),'rows',coalesce((select jsonb_agg(
    (to_jsonb(q)-'seq')||jsonb_build_object(
      'notes',(select count(*) from public.banknote_notes n where n.owner_id=q.id and not (n.data?'deletedAt')),
      'series',(select count(*) from public.banknote_series b where b.owner_id=q.id and left(b.id,11)<>'unassigned_')) order by q.seq)
    from paged q),'[]'::jsonb)) into result;
  return result;
end; $$;

create or replace function public.banknote_admin_audit_read()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.banknote_admin_check();
  return coalesce((select jsonb_agg(to_jsonb(x) order by id desc) from
    (select * from public.banknote_admin_audit order by id desc limit 100) x),'[]'::jsonb);
end; $$;

-- This RPC is executable only by the Edge secret role. The Edge supplies actor and session from the verified user token.
create or replace function public.banknote_account_operation(p_actor uuid,p_session uuid,p_target uuid,p_action text,p_value text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare actor public.profiles%rowtype; target public.profiles%rowtype; email text;
begin
  if p_actor=p_target then
    select * into actor from public.profiles where id=p_actor for update;
  else
    select * into actor from public.profiles where id=p_actor for share;
  end if;
  if not found or not banknote_private.live(p_actor,p_session) then raise sqlstate 'PT404' using message='Nicht gefunden.'; end if;
  if p_action='self-delete' then
    if p_actor is distinct from p_target or actor.role<>'user' then raise sqlstate 'PT404' using message='Nicht gefunden.'; end if;
  elsif actor.role<>'admin' or p_actor=p_target and p_action<>'view' then
    raise sqlstate 'PT404' using message='Nicht gefunden.';
  end if;
  if p_action='invite' then return '{}'::jsonb; end if;
  if p_action='view' then
    select * into target from public.profiles where id=p_target for share;
  else
    select * into target from public.profiles where id=p_target for update;
  end if;
  if not found or (p_action not in ('view','self-delete') and target.role<>'user') then raise sqlstate 'PT404' using message='Nicht gefunden.'; end if;
  if target.deleting and p_action not in ('delete','view') then raise sqlstate 'PT409' using message='Löschung läuft.'; end if;
  select u.email into email from auth.users u where u.id=p_target and u.deleted_at is null;
  if not found then raise sqlstate 'PT404' using message='Nicht gefunden.'; end if;
  if p_action='rename' then update public.profiles set display_name=btrim(p_value) where id=p_target;
  elsif p_action='email-request' then
    if p_value is null or char_length(p_value)>254 or p_value !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$' then raise sqlstate '22023'; end if;
    update public.profiles set requested_email=p_value where id=p_target;
  elsif p_action in ('block','unblock') then
    update public.profiles set is_active=(p_action='unblock'),revoked_before=clock_timestamp() where id=p_target;
    delete from banknote_private.presence where user_id=p_target;
  elsif p_action in ('delete','self-delete') then
    update public.profiles set is_active=false,deleting=true,revoked_before=clock_timestamp() where id=p_target;
    delete from banknote_private.presence where user_id=p_target;
  elsif p_action='reset' then
    if not target.is_active then raise sqlstate 'PT409' using message='Konto ist gesperrt.'; end if;
  elsif p_action<>'view' then raise sqlstate '22023';
  end if;
  if p_action not in ('reset','self-delete') then
    insert into public.banknote_admin_audit(actor_id,target_id,action)
    values (p_actor,p_target,case when p_action='delete' then 'delete-begin' else p_action end);
  end if;
  return jsonb_build_object('email',email,'name',target.display_name);
end; $$;

create or replace function banknote_private.audit_role()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- SQL Editor actions normally have no auth.uid(); record operator as DB, not as the target user.
  insert into public.banknote_admin_audit(actor_id,target_id,action)
    values (coalesce(auth.uid(),'00000000-0000-0000-0000-000000000000'::uuid),new.id,'role-'||new.role);
  return new;
end; $$;
drop trigger if exists banknote_audit_role on public.profiles;
create trigger banknote_audit_role after update of role on public.profiles for each row
  when (old.role is distinct from new.role) execute function banknote_private.audit_role();

revoke execute on all functions in schema banknote_private from public, anon, authenticated, service_role;
grant execute on function banknote_private.active(),banknote_private.admin() to authenticated;
revoke all on function public.banknote_account_operation(uuid,uuid,uuid,text,text) from public,anon,authenticated,service_role;
grant execute on function public.banknote_account_operation(uuid,uuid,uuid,text,text) to service_role;
revoke all on function public.banknote_profile(),public.banknote_save_profile(text,text),public.banknote_touch(),
 public.banknote_admin_check(),public.banknote_can_delete_self(),public.banknote_admin_list(text,text,text,text,integer),
 public.banknote_admin_audit_read(),public.banknote_read_photos(text[]),public.banknote_view_photos(uuid,text[]) from public,anon,authenticated;
grant execute on function public.banknote_profile(),public.banknote_save_profile(text,text),public.banknote_touch(),
 public.banknote_admin_check(),public.banknote_can_delete_self(),public.banknote_admin_list(text,text,text,text,integer),
 public.banknote_admin_audit_read(),public.banknote_read_photos(text[]),public.banknote_view_photos(uuid,text[]) to authenticated;
notify pgrst,'reload schema';
commit;
