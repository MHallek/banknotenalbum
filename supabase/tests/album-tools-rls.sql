-- Auf einem Testprojekt mit allen bisherigen Migrationen + album-werkzeuge.sql.
-- Nur fiktive Daten; alles wird zurückgerollt. Der Test simuliert verifizierte JWT-Claims.
begin;
insert into auth.users (id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values
 ('bc000000-0000-4000-8000-000000000001','authenticated','authenticated','tools-test-a@example.invalid',now(),'{}','{}',now(),now()),
 ('bc000000-0000-4000-8000-000000000002','authenticated','authenticated','tools-test-b@example.invalid',now(),'{}','{}',now(),now());
insert into auth.sessions (id,user_id,created_at,updated_at) values
 ('bc000000-0000-4000-8000-000000000011','bc000000-0000-4000-8000-000000000001',now(),now());
insert into public.banknote_series(owner_id,id,key,country,currency,name,expected) values
 ('bc000000-0000-4000-8000-000000000001','private-a','key-a','Test','Fixture','A','{1}'),
 ('bc000000-0000-4000-8000-000000000002','private-b','key-b','Test','Fixture','B','{1}');
insert into public.banknote_notes(owner_id,id,series_id,data) values
 ('bc000000-0000-4000-8000-000000000001','note-a','private-a','{"denomination":"1"}'),
 ('bc000000-0000-4000-8000-000000000002','note-b','private-b','{"denomination":"1"}');

set local role authenticated;
select set_config('request.jwt.claims','{"role":"authenticated","sub":"bc000000-0000-4000-8000-000000000001","session_id":"bc000000-0000-4000-8000-000000000011","aal":"aal1"}',true);
do $$
declare a constant uuid := 'bc000000-0000-4000-8000-000000000001';
  b constant uuid := 'bc000000-0000-4000-8000-000000000002';
  op constant uuid := 'bc000000-0000-4000-8000-000000000021';
  j constant uuid := 'bc000000-0000-4000-8000-000000000031';
  r bigint;
  w jsonb := jsonb_build_object('p_id',op::text,'p_mode','existing','p_series_id','private-a','p_key','key-a',
    'p_country','Test','p_currency','Fixture','p_name','A','p_data','{"denomination":"1"}'::jsonb,'p_photos','{}'::jsonb);
begin
  begin perform public.banknote_approve_email('tools-test-new@example.invalid'); raise exception 'email proof without password'; exception when sqlstate 'PT401' then null; end;
  begin perform public.banknote_sync_new(b,op,w); raise exception 'cross account write'; exception when insufficient_privilege then null; end;
  begin perform public.banknote_stage_merge(b,j,0,'notes','[]'); raise exception 'cross account stage'; exception when insufficient_privilege then null; end;
  begin perform 1 from public.banknote_own_photos(b,array['note-b']); raise exception 'cross account photos'; exception when insufficient_privilege then null; end;
  if public.banknote_sync_new(a,op,w)<>'private-a' or public.banknote_sync_new(a,op,w)<>'private-a' then raise exception 'sync receipt mismatch'; end if;
  if (select count(*) from public.banknote_notes where id=op::text)<>1 then raise exception 'sync created duplicate'; end if;
  begin perform public.banknote_sync_new(a,op,w||'{"p_data":{"denomination":"2"}}'::jsonb); raise exception 'retry overwrote a note'; exception when sqlstate 'PT409' then null; end;
  select revision into r from public.banknote_members where owner_id=a;
  perform public.banknote_stage_merge(a,j,0,'notes','[{"id":"note-a","series_id":"private-a","data":{"denomination":"2"}}]');
  begin perform public.banknote_commit_merge(j,1,r,a); raise exception 'import overwrote existing row'; exception when unique_violation then null; end;
  if (select data->>'denomination' from public.banknote_notes where id='note-a')<>'1' then raise exception 'existing note changed'; end if;
  perform public.banknote_cancel_import(j);
  perform public.banknote_stage_merge(a,j,0,'notes','[{"id":"note-merge","series_id":"private-a","data":{"denomination":"3"}}]');
  begin perform public.banknote_commit_merge(j,1,r-1,a); raise exception 'stale preview succeeded'; exception when sqlstate 'PT409' then null; end;
  perform public.banknote_commit_merge(j,1,r,a);
  if not exists(select 1 from public.banknote_notes where id='note-merge') then raise exception 'additive import missing'; end if;
end; $$;
select set_config('request.jwt.claims',jsonb_build_object('role','authenticated','sub','bc000000-0000-4000-8000-000000000001',
  'session_id','bc000000-0000-4000-8000-000000000011','aal','aal1','amr',jsonb_build_array(jsonb_build_object('method','password','timestamp',floor(extract(epoch from now()))::bigint)))::text,true);
select public.banknote_approve_email('tools-test-new@example.invalid');
do $$ begin
  begin perform public.banknote_approve_email('tools-test-other@example.invalid'); raise exception 'password proof reused'; exception when sqlstate 'PT409' then null; end;
end; $$;
reset role;
do $$
declare a constant uuid := 'bc000000-0000-4000-8000-000000000001';
begin
  begin update auth.users set email='tools-test-other@example.invalid' where id=a; raise exception 'unapproved address changed'; exception when insufficient_privilege then null; end;
  update auth.users set email='tools-test-new@example.invalid' where id=a;
  if not found then raise exception 'approved address not changed'; end if;
  if exists(select 1 from banknote_private.email_approvals where owner_id=a) then raise exception 'approval not consumed'; end if;
  begin update auth.users set email='tools-test-a@example.invalid' where id=a; raise exception 'approval not one-time'; exception when insufficient_privilege then null; end;
end; $$;
select 'Offline, Merge und Passwort-Nachweis: SQL-Test bestanden' as ergebnis;
rollback;
