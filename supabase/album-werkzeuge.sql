-- Nach dem bisherigen Mehrbenutzer-SQL ausführen. Keine Daten werden überschrieben.
begin;
select 'public.profiles'::regclass, 'banknote_private.presence'::regclass;

-- Ein Beleg pro frischem Passwort-Login; Aufbewahrung außerhalb der Data API.
create table if not exists banknote_private.email_password_proofs (
  session_id uuid primary key, owner_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists banknote_private.email_approvals (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  old_email text not null, new_email text not null, expires_at timestamptz not null
);
create table if not exists banknote_private.offline_receipts (
  owner_id uuid not null references auth.users(id) on delete cascade,
  op uuid not null, signature text not null, series_id text not null,
  primary key (owner_id,op)
);
alter table banknote_private.email_password_proofs enable row level security;
alter table banknote_private.email_approvals enable row level security;
alter table banknote_private.offline_receipts enable row level security;
revoke all on banknote_private.email_password_proofs, banknote_private.email_approvals, banknote_private.offline_receipts from public, anon, authenticated, service_role;

create or replace function public.banknote_approve_email(p_new text)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); s uuid := banknote_private.session_id(); old_address text;
  wanted text := lower(btrim(p_new));
begin
  if not banknote_private.active() or not exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt()->'amr','[]'::jsonb)) x
    where x->>'method'='password' and (x->>'timestamp')::bigint between
      extract(epoch from now()-interval '90 seconds') and extract(epoch from now()+interval '5 seconds')
  ) then raise sqlstate 'PT401' using message='Erneute Anmeldung mit aktuellem Passwort erforderlich.'; end if;
  -- Serialisiert parallele Anfragen bzw. eine gleichzeitig bestätigte Adressänderung.
  select email into old_address from auth.users where id=u for update;
  if wanted is null or old_address is null or wanted=lower(old_address) or char_length(wanted)>254
    or wanted !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'
  then raise sqlstate '22023' using message='Ungültige neue Adresse.'; end if;
  delete from banknote_private.email_password_proofs where owner_id=u and created_at<now()-interval '10 minutes';
  insert into banknote_private.email_password_proofs(session_id,owner_id) values(s,u) on conflict do nothing;
  if not found then raise sqlstate 'PT409' using message='Dieser Passwort-Nachweis wurde bereits verwendet.'; end if;
  insert into banknote_private.email_approvals(owner_id,old_email,new_email,expires_at)
    values(u,lower(old_address),wanted,now()+interval '60 minutes')
    on conflict(owner_id) do update set old_email=excluded.old_email,new_email=excluded.new_email,expires_at=excluded.expires_at;
end; $$;

create or replace function banknote_private.guard_email_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- Nur bestehende E-Mail-Konten. Die Neuregistrierung läuft weiterhin über INSERT.
  if old.email is not null and old.email<>'' and old.email is distinct from new.email then
    delete from banknote_private.email_approvals a
      where a.owner_id=old.id and a.old_email=lower(old.email) and a.new_email=lower(new.email)
        and a.expires_at>clock_timestamp()
        and exists (select 1 from public.profiles p where p.id=old.id and p.is_active and not p.deleting);
    if not found then raise sqlstate '42501' using message='Keine gültige Freigabe für diese Adressänderung.'; end if;
  end if;
  return new;
end; $$;
drop trigger if exists banknote_guard_email_change on auth.users;
create trigger banknote_guard_email_change before update of email on auth.users
  for each row execute function banknote_private.guard_email_change();

-- Eine Offline-Operation legt ausschließlich einen neuen Schein an. Nach verlorenem
-- Antwortpaket liefert ein Retry dieselbe Quittung; er überschreibt keinen Schein.
create or replace function public.banknote_sync_new(p_owner uuid,p_op uuid,p_write jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := public.banknote_owner(true,false); prior banknote_private.offline_receipts%rowtype;
  target text; fingerprint text; next_mode text; next_series text;
begin
  if u is distinct from p_owner or p_op is null or jsonb_typeof(p_write) is distinct from 'object'
    or octet_length(p_write::text)>6000000 or p_write->>'p_id' is distinct from p_op::text then
    raise sqlstate '42501' using message='Ungültiger Eintrag in der Warteschlange.';
  end if;
  fingerprint := encode(sha256(convert_to(p_write::text,'UTF8')),'hex');
  select * into prior from banknote_private.offline_receipts where owner_id=u and op=p_op;
  if found then
    if prior.signature<>fingerprint then raise sqlstate 'PT409' using message='Dieser Eintrag ist bereits mit anderen Daten gesendet worden.'; end if;
    return prior.series_id;
  end if;
  next_mode := p_write->>'p_mode'; next_series := p_write->>'p_series_id';
  -- Two drafts can independently propose the same newly named series while offline.
  if next_mode='new' then
    select id into target from public.banknote_series
      where owner_id=u and key=p_write->>'p_key' and left(id,11)<>'unassigned_';
    if found then next_mode:='existing';next_series:=target;end if;
  end if;
  target := public.banknote_save_note_assignment(p_op::text,null,next_mode,next_series,
    p_write->>'p_key',p_write->>'p_country',p_write->>'p_currency',p_write->>'p_name',p_write->'p_data',p_write->'p_photos');
  insert into banknote_private.offline_receipts values(u,p_op,fingerprint,target);
  return target;
end; $$;

create or replace function public.banknote_commit_merge(p_job uuid, p_parts integer, p_revision bigint,p_owner uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := public.banknote_owner(true, true);
begin
  if u is distinct from p_owner then raise sqlstate '42501' using message='Konto stimmt nicht überein.'; end if;
  if p_revision is null or not exists (select 1 from public.banknote_members where owner_id=u and revision - 1=p_revision) then
    raise sqlstate 'PT409' using message='Die Sammlung wurde seit der Vorschau geändert. Öffne die Datei erneut.';
  end if;
  if p_parts is null or p_parts not between 0 and 10001 or
    (select count(*) from public.banknote_import_chunks where owner_id=u and job_id=p_job) <> p_parts or
    exists (select 1 from public.banknote_import_chunks where owner_id=u and job_id=p_job and part >= p_parts) then
    raise exception 'Das Backup wurde nicht vollständig übertragen.';
  end if;
  insert into public.banknote_series(owner_id,id,key,country,currency,name,expected,archive)
    select u,x.id,x.key,x.country,x.currency,x.name,x.expected,coalesce(x.archive,'{}'::jsonb)
    from public.banknote_import_chunks c cross join lateral jsonb_to_recordset(c.payload)
      x(id text,key text,country text,currency text,name text,expected text[],archive jsonb)
    where c.owner_id=u and c.job_id=p_job and c.kind='series';
  insert into public.banknote_notes(owner_id,id,series_id,data)
    select u,x.id,x.series_id,x.data from public.banknote_import_chunks c
      cross join lateral jsonb_to_recordset(c.payload) x(id text,series_id text,data jsonb)
    where c.owner_id=u and c.job_id=p_job and c.kind='notes';
  if exists (
    select 1 from public.banknote_import_chunks c cross join lateral jsonb_to_recordset(c.payload) x(note_id text)
    where c.owner_id=u and c.job_id=p_job and c.kind='photos' and not exists (
      select 1 from public.banknote_import_chunks n cross join lateral jsonb_to_recordset(n.payload) y(id text)
      where n.owner_id=u and n.job_id=p_job and n.kind='notes' and y.id=x.note_id)
  ) then raise exception 'Fotos müssen zu neu übernommenen Scheinen gehören.'; end if;
  insert into public.banknote_photos(owner_id,note_id,side,bytes)
    select u,x.note_id,x.side,decode(x.image,'base64') from public.banknote_import_chunks c
      cross join lateral jsonb_to_recordset(c.payload) x(note_id text,side text,image text)
    where c.owner_id=u and c.job_id=p_job and c.kind='photos';
  update public.banknote_members set onboarded=true where owner_id=u;
  delete from public.banknote_import_chunks where owner_id=u and job_id=p_job;
end; $$;
-- Owner parameter prevents staging or reading data under a newly switched browser session.
create or replace function public.banknote_stage_merge(p_owner uuid,p_job uuid,p_part integer,p_kind text,p_payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is distinct from p_owner then raise sqlstate '42501' using message='Konto stimmt nicht überein.'; end if;
  perform public.banknote_stage_import(p_job,p_part,p_kind,p_payload);
end; $$;
create or replace function public.banknote_own_photos(p_owner uuid,p_note_ids text[])
returns table(note_id text,side text,image text) language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is distinct from p_owner or not banknote_private.active() then raise sqlstate '42501' using message='Konto stimmt nicht überein.'; end if;
  return query select a.note_id,a.side,a.image from public.banknote_read_photos(p_note_ids) a;
end; $$;
revoke all on function public.banknote_stage_merge(uuid,uuid,integer,text,jsonb),public.banknote_own_photos(uuid,text[]) from public,anon,authenticated,service_role;
grant execute on function public.banknote_stage_merge(uuid,uuid,integer,text,jsonb),public.banknote_own_photos(uuid,text[]) to authenticated;
revoke all on function banknote_private.guard_email_change() from public,anon,authenticated,service_role;
revoke all on function public.banknote_approve_email(text), public.banknote_sync_new(uuid,uuid,jsonb),
  public.banknote_commit_merge(uuid,integer,bigint,uuid) from public,anon,authenticated,service_role;
grant execute on function public.banknote_approve_email(text), public.banknote_sync_new(uuid,uuid,jsonb),
  public.banknote_commit_merge(uuid,integer,bigint,uuid) to authenticated;
notify pgrst, 'reload schema';
commit;
