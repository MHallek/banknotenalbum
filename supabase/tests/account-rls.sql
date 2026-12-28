-- Only a disposable Supabase project. Entire test is wrapped in ROLLBACK.
-- SQL Editor as postgres; no passwords, tokens or real collections.
begin;
insert into auth.users (id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('bb000000-0000-4000-8000-000000000001','authenticated','authenticated','account-test-a@example.invalid',now(),'{}','{"display_name":"Fixture A","role":"admin"}',now(),now()),
 ('bb000000-0000-4000-8000-000000000002','authenticated','authenticated','account-test-b@example.invalid',now(),'{}','{}',now(),now()),
 ('bb000000-0000-4000-8000-000000000003','authenticated','authenticated','account-test-ops@example.invalid',now(),'{}','{}',now(),now()),
 ('bb000000-0000-4000-8000-000000000004','authenticated','authenticated','account-test-new@example.invalid',null,'{}','{}',now(),now());
insert into auth.sessions (id,user_id,created_at,updated_at) values
 ('bb000000-0000-4000-8000-000000000011','bb000000-0000-4000-8000-000000000001',now(),now()),
 ('bb000000-0000-4000-8000-000000000012','bb000000-0000-4000-8000-000000000002',now(),now()),
 ('bb000000-0000-4000-8000-000000000013','bb000000-0000-4000-8000-000000000003',now(),now()),
 ('bb000000-0000-4000-8000-000000000014','bb000000-0000-4000-8000-000000000004',now(),now());
insert into auth.mfa_factors(id,user_id,factor_type,status,secret,created_at,updated_at) values
 ('bb000000-0000-4000-8000-000000000023','bb000000-0000-4000-8000-000000000003','totp','verified','test fixture, not a real factor',now(),now());
update public.profiles set role='admin' where id='bb000000-0000-4000-8000-000000000003';
insert into public.banknote_series(owner_id,id,key,country,currency,name,expected) values
 ('bb000000-0000-4000-8000-000000000001','test-a','test-a','Test','Fixture','A','{1}'),
 ('bb000000-0000-4000-8000-000000000002','test-b','test-b','Test','Fixture','B','{1}');
insert into public.banknote_notes(owner_id,id,series_id,data) values
 ('bb000000-0000-4000-8000-000000000001','note-a','test-a','{"denomination":"1"}'),
 ('bb000000-0000-4000-8000-000000000002','note-b','test-b','{"denomination":"1"}');
insert into public.banknote_photos(owner_id,note_id,side,bytes) values
 ('bb000000-0000-4000-8000-000000000002','note-b','front',decode('524946460000000057454250','hex'));
insert into public.banknote_saved_views(owner_id,name,filters) values ('bb000000-0000-4000-8000-000000000002','Fixture B','{}');

set local role anon;
do $$ begin
  begin perform 1 from public.banknote_notes; raise exception 'anonymous table read'; exception when insufficient_privilege then null; end;
  begin perform public.banknote_profile(); raise exception 'anonymous RPC'; exception when insufficient_privilege then null; end;
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"bb000000-0000-4000-8000-000000000001","session_id":"bb000000-0000-4000-8000-000000000011","aal":"aal1","user_metadata":{"role":"admin"}}',true);
do $$ begin
  if (select count(*) from public.banknote_series)<>1 or exists(select 1 from public.banknote_series where id='test-b')
    or exists(select 1 from public.banknote_notes where id='note-b') or exists(select note_id from public.banknote_photos where note_id='note-b')
    or exists(select 1 from public.banknote_saved_views where name='Fixture B') then raise exception 'foreign collection leak'; end if;
  if (public.banknote_profile() ? 'workspace') then raise exception 'role injection / unwanted metadata'; end if;
  if exists(select 1 from public.banknote_read_photos(array['note-b'])) then raise exception 'foreign photo bytes'; end if;
  perform public.banknote_touch();
  begin perform public.banknote_admin_list('','','','',0); raise exception 'normal account reached admin list'; exception when sqlstate 'PT404' then null; end;
  begin perform public.banknote_view_photos('bb000000-0000-4000-8000-000000000002',array['note-b']); raise exception 'normal account reached admin photos'; exception when sqlstate 'PT404' then null; end;
  begin update public.profiles set role='admin'; raise exception 'normal account can assign roles'; exception when insufficient_privilege then null; end;
  begin perform public.banknote_account_operation(null,null,null,'rename','no'); raise exception 'normal account reached service RPC'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"bb000000-0000-4000-8000-000000000004","session_id":"bb000000-0000-4000-8000-000000000014"}',true);
do $$ begin
  if exists(select 1 from public.banknote_members) then raise exception 'unconfirmed account reached data'; end if;
  begin perform public.banknote_start('[]'); raise exception 'unconfirmed owner can write'; exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"bb000000-0000-4000-8000-000000000003","session_id":"bb000000-0000-4000-8000-000000000013","aal":"aal1"}',true);
do $$ begin
  begin perform public.banknote_admin_check(); raise exception 'missing second factor accepted'; exception when sqlstate 'PT404' then null; end;
  if exists(select 1 from public.banknote_notes where id='note-b') then raise exception 'admin RLS missing factor'; end if;
end $$;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"bb000000-0000-4000-8000-000000000003","session_id":"bb000000-0000-4000-8000-000000000013","aal":"aal2"}',true);
do $$ begin
  if not public.banknote_admin_check() or not exists(select 1 from public.banknote_notes where id='note-b') or
    not exists(select 1 from public.banknote_view_photos('bb000000-0000-4000-8000-000000000002',array['note-b'])) then raise exception 'admin read not available'; end if;
  if public.banknote_can_delete_self() then raise exception 'admin self delete'; end if;
  if (public.banknote_admin_list('account-test-a@example.invalid','','online','seen',0)->>'total')::int<>1 then raise exception 'presence filter'; end if;
  begin update public.banknote_notes set data='{"denomination":"2"}' where id='note-b'; raise exception 'admin update on foreign collection'; exception when insufficient_privilege then null; end;
  begin insert into public.banknote_series(owner_id,id,key,country,currency,name) values ('bb000000-0000-4000-8000-000000000002','attack','attack','Test','Test','Test'); raise exception 'direct insert forbidden'; exception when insufficient_privilege then null; end;
  begin perform bytes from public.banknote_photos limit 1; raise exception 'raw table bytes must be RPC-only'; exception when insufficient_privilege then null; end;
  begin delete from public.banknote_photos where note_id='note-b'; raise exception 'admin delete on foreign photo'; exception when insufficient_privilege then null; end;
  perform public.banknote_delete_note('note-b');
  if not exists(select 1 from public.banknote_notes where id='note-b' and not (data ? 'deletedAt')) then raise exception 'owner RPC reached foreign note'; end if;
end $$;
reset role;
set local role service_role;
do $$ begin
  begin perform public.banknote_account_operation('bb000000-0000-4000-8000-000000000003','bb000000-0000-4000-8000-000000000013','bb000000-0000-4000-8000-000000000003','delete',null);
    raise exception 'admin self-delete service guard failed'; exception when sqlstate 'PT404' then null; end;
  perform public.banknote_account_operation('bb000000-0000-4000-8000-000000000003','bb000000-0000-4000-8000-000000000013','bb000000-0000-4000-8000-000000000001','block',null);
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"bb000000-0000-4000-8000-000000000001","session_id":"bb000000-0000-4000-8000-000000000011"}',true);
do $$ begin
  if exists(select 1 from public.banknote_notes) then raise exception 'blocked session retained access'; end if;
  begin perform public.banknote_read_photos(array['note-a']); raise exception 'blocked session photo RPC allowed'; exception when insufficient_privilege then null; end;
end $$;
reset role;
update public.profiles set role='user' where id='bb000000-0000-4000-8000-000000000003';
set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"bb000000-0000-4000-8000-000000000003","session_id":"bb000000-0000-4000-8000-000000000013","aal":"aal2"}',true);
do $$ begin
  if exists(select 1 from public.banknote_notes where id='note-b') then raise exception 'demoted token can read foreign rows'; end if;
  begin perform public.banknote_admin_list('','','','',0); raise exception 'demoted token reached admin API'; exception when sqlstate 'PT404' then null; end;
end $$;
reset role;
delete from auth.users where id='bb000000-0000-4000-8000-000000000002';
do $$ begin
  if exists(select 1 from public.banknote_notes where id='note-b') or exists(select 1 from public.banknote_photos where note_id='note-b')
    or exists(select 1 from public.banknote_saved_views where name='Fixture B') then raise exception 'account cascade failed'; end if;
end $$;
select 'Account RLS assertions passed (fixtures rolled back)' as ergebnis;
rollback;
