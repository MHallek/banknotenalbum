-- Im SQL Editor des Projekts ausführen. Bestehende, anders benannte Tabellen bleiben unberührt.
begin;

create table if not exists public.banknote_members (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  onboarded boolean not null default false,
  revision bigint not null default 0
);
create table if not exists public.banknote_series (
  owner_id uuid not null references public.banknote_members(owner_id) on delete cascade,
  id text not null check (id ~ '^[a-zA-Z0-9_-]{1,80}$'),
  key text not null check (char_length(key) between 1 and 900),
  country text not null check (char_length(btrim(country)) between 1 and 120),
  currency text not null check (char_length(btrim(currency)) between 1 and 120),
  name text not null check (char_length(btrim(name)) between 1 and 120),
  expected text[] not null default '{}' check (cardinality(expected) <= 250),
  primary key (owner_id, id),
  unique (owner_id, key)
);
create table if not exists public.banknote_notes (
  owner_id uuid not null,
  id text not null check (id ~ '^[a-zA-Z0-9_-]{1,80}$'),
  series_id text not null,
  data jsonb not null check (
    jsonb_typeof(data) = 'object' and pg_column_size(data) <= 24000 and
    coalesce(jsonb_typeof(data->'denomination') = 'string'
      and (data->>'denomination') ~ '^(0|[1-9][0-9]{0,15})(\.[0-9]{0,5}[1-9])?$'
      and (data->>'denomination') <> '0', false)
  ),
  primary key (owner_id, id),
  foreign key (owner_id, series_id) references public.banknote_series(owner_id, id) on delete cascade
);
create index if not exists banknote_notes_series_idx on public.banknote_notes(owner_id, series_id);
create table if not exists public.banknote_photos (
  owner_id uuid not null,
  note_id text not null,
  side text not null check (side in ('front', 'back')),
  bytes bytea not null check (octet_length(bytes) between 12 and 2097152
    and substring(bytes from 1 for 4) = decode('52494646', 'hex')
    and substring(bytes from 9 for 4) = decode('57454250', 'hex')),
  primary key (owner_id, note_id, side),
  foreign key (owner_id, note_id) references public.banknote_notes(owner_id, id) on delete cascade
);
create table if not exists public.banknote_import_chunks (
  owner_id uuid not null references public.banknote_members(owner_id) on delete cascade,
  job_id uuid not null,
  part integer not null check (part between 0 and 10000),
  kind text not null check (kind in ('series', 'notes', 'photos')),
  payload jsonb not null check (jsonb_typeof(payload) = 'array' and octet_length(payload::text) <= 3200000),
  created_at timestamptz not null default now(),
  primary key (owner_id, job_id, part)
);

alter table public.banknote_members enable row level security;
alter table public.banknote_series enable row level security;
alter table public.banknote_notes enable row level security;
alter table public.banknote_photos enable row level security;
alter table public.banknote_import_chunks enable row level security;
revoke all on public.banknote_members, public.banknote_series, public.banknote_notes,
  public.banknote_photos, public.banknote_import_chunks from public, anon, authenticated;
grant select on public.banknote_members, public.banknote_series, public.banknote_notes to authenticated;
grant select (owner_id, note_id, side) on public.banknote_photos to authenticated;

drop policy if exists banknote_read_own on public.banknote_members;
create policy banknote_read_own on public.banknote_members for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists banknote_read_own on public.banknote_series;
create policy banknote_read_own on public.banknote_series for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists banknote_read_own on public.banknote_notes;
create policy banknote_read_own on public.banknote_notes for select to authenticated using (owner_id = (select auth.uid()));
drop policy if exists banknote_read_own on public.banknote_photos;
create policy banknote_read_own on public.banknote_photos for select to authenticated using (owner_id = (select auth.uid()));

-- Kein Direktzugriff auf Schreiboperationen. Jede schreibende RPC ermittelt den Eigentümer
-- aus der Supabase-Sitzung, nie aus dem Request-Body. Eine Besitzerzeile serialisiert Änderungen.
create or replace function public.banknote_owner(p_lock boolean, p_bump boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if p_bump then
    update public.banknote_members set revision = revision + 1 where owner_id = u;
  elsif p_lock then
    perform 1 from public.banknote_members where owner_id = u for update;
  else
    perform 1 from public.banknote_members where owner_id = u;
  end if;
  if not found then raise exception 'Dieses Konto ist nicht für das Album freigegeben.' using errcode = '42501'; end if;
  return u;
end; $$;

create or replace function public.banknote_start(p_rows jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := public.banknote_owner(true, true);
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 12 then
    raise exception 'Ungültige Vorlagen.';
  end if;
  insert into public.banknote_series(owner_id, id, key, country, currency, name, expected)
  select u, x.id, x.key, x.country, x.currency, x.name, x.expected
  from jsonb_to_recordset(p_rows) x(id text, key text, country text, currency text, name text, expected text[])
  on conflict (owner_id, key) do nothing;
  update public.banknote_members set onboarded = true where owner_id = u;
end; $$;

create or replace function public.banknote_save_series(p_id text, p_key text, p_country text, p_currency text, p_name text, p_expected text[], p_edit boolean)
returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := public.banknote_owner(true, true);
begin
  if p_edit then
    update public.banknote_series set key=p_key, country=p_country, currency=p_currency, name=p_name, expected=p_expected
      where owner_id=u and id=p_id;
    if not found then raise exception 'Diese Serie ist nicht mehr vorhanden.'; end if;
  else
    insert into public.banknote_series(owner_id,id,key,country,currency,name,expected)
      values (u,p_id,p_key,p_country,p_currency,p_name,p_expected);
  end if;
  update public.banknote_members set onboarded = true where owner_id = u;
  return p_id;
exception when unique_violation then
  raise exception 'Diese Serie gibt es bereits. Wähle im Album „Serie bearbeiten“.';
end; $$;

create or replace function public.banknote_delete_series(p_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := public.banknote_owner(true, true);
begin
  if exists (select 1 from public.banknote_notes where owner_id=u and series_id=p_id) then
    raise exception 'Diese Serie enthält noch Scheine. Verschiebe oder lösche sie zuerst.';
  end if;
  delete from public.banknote_series where owner_id=u and id=p_id;
end; $$;

create or replace function public.banknote_save_note(p_id text, p_edit boolean, p_series_id text, p_key text,
  p_country text, p_currency text, p_name text, p_data jsonb, p_photos jsonb)
returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := public.banknote_owner(true, true); sid text; entry record;
begin
  select id into sid from public.banknote_series where owner_id=u and key=p_key;
  if not found then
    sid := p_series_id;
    insert into public.banknote_series(owner_id,id,key,country,currency,name) values (u,sid,p_key,p_country,p_currency,p_name);
  end if;
  if p_edit then
    update public.banknote_notes set series_id=sid, data=p_data where owner_id=u and id=p_id;
    if not found then raise exception 'Dieser Schein ist nicht mehr vorhanden.'; end if;
  else
    insert into public.banknote_notes(owner_id,id,series_id,data) values (u,p_id,sid,p_data);
  end if;
  if jsonb_typeof(p_photos) is distinct from 'object' then raise exception 'Ungültige Fotos.'; end if;
  for entry in select key, value from jsonb_each(p_photos) loop
    if entry.key not in ('front','back') then raise exception 'Ungültige Fotoseite.'; end if;
    if entry.value = 'null'::jsonb then
      delete from public.banknote_photos where owner_id=u and note_id=p_id and side=entry.key;
    else
      insert into public.banknote_photos(owner_id,note_id,side,bytes) values (u,p_id,entry.key,decode(entry.value #>> '{}','base64'))
        on conflict (owner_id,note_id,side) do update set bytes=excluded.bytes;
    end if;
  end loop;
  update public.banknote_members set onboarded=true where owner_id=u;
  return sid;
end; $$;

create or replace function public.banknote_delete_note(p_id text)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := public.banknote_owner(true, true);
begin
  delete from public.banknote_notes where owner_id=u and id=p_id;
end; $$;

create or replace function public.banknote_read_photos(p_note_ids text[])
returns table(note_id text, side text, image text) language plpgsql stable security definer set search_path = '' as $$
declare u uuid := auth.uid();
begin
  if coalesce(cardinality(p_note_ids),0) not between 1 and 4 then raise exception 'Ungültige Fotoabfrage.'; end if;
  return query select p.note_id, p.side, replace(encode(p.bytes,'base64'), chr(10), '')
    from public.banknote_photos p where p.owner_id=u and p.note_id=any(p_note_ids);
end; $$;

-- Übertragung in kleinen HTTP-Requests. Erst der Commit ersetzt das Album in einer Transaktion.
create or replace function public.banknote_stage_import(p_job uuid, p_part integer, p_kind text, p_payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := public.banknote_owner(true, false);
begin
  if p_part = 0 then
    delete from public.banknote_import_chunks where owner_id=u and created_at < now() - interval '24 hours';
  end if;
  insert into public.banknote_import_chunks(owner_id,job_id,part,kind,payload)
    values (u,p_job,p_part,p_kind,p_payload)
    on conflict (owner_id,job_id,part) do update set kind=excluded.kind,payload=excluded.payload,created_at=now();
end; $$;

create or replace function public.banknote_cancel_import(p_job uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := public.banknote_owner(true, false);
begin
  delete from public.banknote_import_chunks where owner_id=u and job_id=p_job;
end; $$;

create or replace function public.banknote_commit_import(p_job uuid, p_parts integer, p_revision bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := public.banknote_owner(true, true);
begin
  if p_revision is null or not exists (select 1 from public.banknote_members where owner_id=u and revision - 1=p_revision) then
    raise exception 'Das Album wurde inzwischen geändert. Prüfe den aktuellen Stand und starte den Import erneut.';
  end if;
  if p_parts is null or p_parts not between 0 and 10001 or
    (select count(*) from public.banknote_import_chunks where owner_id=u and job_id=p_job) <> p_parts or
    exists (select 1 from public.banknote_import_chunks where owner_id=u and job_id=p_job and part >= p_parts) then
    raise exception 'Das Backup wurde nicht vollständig übertragen.';
  end if;
  delete from public.banknote_series where owner_id=u;
  insert into public.banknote_series(owner_id,id,key,country,currency,name,expected)
    select u,x.id,x.key,x.country,x.currency,x.name,x.expected
    from public.banknote_import_chunks c cross join lateral jsonb_to_recordset(c.payload)
      x(id text,key text,country text,currency text,name text,expected text[])
    where c.owner_id=u and c.job_id=p_job and c.kind='series';
  insert into public.banknote_notes(owner_id,id,series_id,data)
    select u,x.id,x.series_id,x.data from public.banknote_import_chunks c
      cross join lateral jsonb_to_recordset(c.payload) x(id text,series_id text,data jsonb)
    where c.owner_id=u and c.job_id=p_job and c.kind='notes';
  insert into public.banknote_photos(owner_id,note_id,side,bytes)
    select u,x.note_id,x.side,decode(x.image,'base64') from public.banknote_import_chunks c
      cross join lateral jsonb_to_recordset(c.payload) x(note_id text,side text,image text)
    where c.owner_id=u and c.job_id=p_job and c.kind='photos';
  update public.banknote_members set onboarded=true where owner_id=u;
  delete from public.banknote_import_chunks where owner_id=u and job_id=p_job;
end; $$;

revoke all on function public.banknote_owner(boolean,boolean) from public, anon, authenticated;
revoke all on function public.banknote_start(jsonb), public.banknote_save_series(text,text,text,text,text,text[],boolean),
  public.banknote_delete_series(text), public.banknote_save_note(text,boolean,text,text,text,text,text,jsonb,jsonb),
  public.banknote_delete_note(text), public.banknote_read_photos(text[]), public.banknote_stage_import(uuid,integer,text,jsonb),
  public.banknote_cancel_import(uuid), public.banknote_commit_import(uuid,integer,bigint) from public, anon, authenticated;
grant execute on function public.banknote_start(jsonb), public.banknote_save_series(text,text,text,text,text,text[],boolean),
  public.banknote_delete_series(text), public.banknote_save_note(text,boolean,text,text,text,text,text,jsonb,jsonb),
  public.banknote_delete_note(text), public.banknote_read_photos(text[]), public.banknote_stage_import(uuid,integer,text,jsonb),
  public.banknote_cancel_import(uuid), public.banknote_commit_import(uuid,integer,bigint) to authenticated;

notify pgrst, 'reload schema';
commit;

-- Separat: Authentication → Users → Add user. Die UUID dieses Kontos kopieren.
-- Anschließend die nächste Zeile mit der echten UUID im SQL Editor ausführen:
-- insert into public.banknote_members(owner_id) values ('DEINE-AUTH-USER-UUID') on conflict do nothing;
