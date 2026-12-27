-- Banknotenalbum · Serienarchiv und Sammelziele
-- Einmalig im SQL Editor des BEREITS eingerichteten Supabase-Projekts ausführen.
-- Erweitert die Serien-Tabelle. Löscht und überschreibt keine vorhandenen Scheine, Fotos oder Soll-Nennwerte.
-- Wiederholbar. Ein normales Backup vor dem Update ist trotzdem empfehlenswert.
begin;

alter table public.banknote_series add column if not exists archive jsonb not null default '{}'::jsonb;
alter table public.banknote_series add column if not exists edit_token uuid not null default pg_catalog.gen_random_uuid();

create or replace function public.banknote_valid_archive_values(p_values jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
begin
  if jsonb_typeof(p_values) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_values) not between 1 and 250 then return false; end if;
  return not exists (
    select 1 from jsonb_array_elements(p_values) as x(value)
      where jsonb_typeof(x.value) <> 'string' or x.value #>> '{}' = '0'
        or (x.value #>> '{}') !~ '^(0|[1-9][0-9]{0,15})([.][0-9]{0,5}[1-9])?$'
  ) and jsonb_array_length(p_values) = (select count(distinct v.value) from jsonb_array_elements(p_values) as v(value));
end; $$;

create or replace function public.banknote_archive_series_row()
returns trigger language plpgsql set search_path = '' as $$
declare previous jsonb; ref jsonb;
begin
  if jsonb_typeof(new.archive) is distinct from 'object' or (new.archive - 'baseline' - 'reference') <> '{}'::jsonb then
    raise exception 'Das Serienarchiv ist ungültig.';
  end if;
  if tg_op = 'UPDATE' then
    -- Eine bereits gesicherte Liste ist nicht durch einen späteren Zieleintrag überschreibbar.
    if old.archive ? 'baseline' then
      new.archive := new.archive || jsonb_build_object('baseline', old.archive->'baseline');
    end if;
    if old.archive ? 'reference' then
      new.archive := new.archive || jsonb_build_object('reference', old.archive->'reference');
    end if;
    previous := to_jsonb(old.expected);
    if row(new.key, new.country, new.currency, new.name, new.expected, new.archive)
      is distinct from row(old.key, old.country, old.currency, old.name, old.expected, old.archive) then
      new.edit_token := pg_catalog.gen_random_uuid();
    end if;
  end if;
  if not (new.archive ? 'baseline') then
    if not public.banknote_valid_archive_values(previous) then previous := to_jsonb(new.expected); end if;
    if public.banknote_valid_archive_values(previous) then
      new.archive := new.archive || jsonb_build_object('baseline', previous);
    end if;
  elsif not public.banknote_valid_archive_values(new.archive->'baseline') then
    raise exception 'Die gesicherte Zielliste ist ungültig.';
  end if;
  if new.archive ? 'reference' then
    ref := new.archive->'reference';
    if jsonb_typeof(ref) is distinct from 'object' or not public.banknote_valid_archive_values(ref->'values') then
      raise exception 'Die Nennwertliste der Ausgabe ist ungültig.';
    end if;
    if ref->>'kind' = 'manual' and (ref - 'kind' - 'values') = '{}'::jsonb then
      return new;
    end if;
    if coalesce((ref->>'kind' = 'catalog') and (ref - 'kind' - 'values' - 'catalogId' - 'coverage' - 'source') = '{}'::jsonb
      and (ref->>'catalogId') ~ '^[a-z0-9-]+:[a-z0-9-]+$' and char_length(ref->>'catalogId') <= 120
      and ref->>'coverage' in ('entry','partial','overview') and ref->>'source' ~ '^https://[^[:space:]]+$'
      and char_length(ref->>'source') <= 2048, false) then
      return new;
    end if;
    raise exception 'Die Herkunft der Nennwertliste ist ungültig.';
  end if;
  return new;
end; $$;

drop trigger if exists banknote_series_archive_before_write on public.banknote_series;
create trigger banknote_series_archive_before_write before insert or update on public.banknote_series
  for each row execute function public.banknote_archive_series_row();

create or replace function public.banknote_save_series_archive(
  p_id text, p_key text, p_country text, p_currency text, p_name text, p_expected text[],
  p_edit boolean, p_token uuid, p_reference jsonb
)
returns text language plpgsql security definer set search_path = '' as $$
declare u uuid := public.banknote_owner(true, true);
  reference_patch jsonb := case when p_reference is null then '{}'::jsonb else jsonb_build_object('reference',p_reference) end;
begin
  if p_expected is null or (cardinality(p_expected) > 0 and not public.banknote_valid_archive_values(to_jsonb(p_expected))) then
    raise exception 'Die Nennwerte des Sammelziels sind ungültig.';
  end if;
  if p_edit then
    update public.banknote_series
      set key=p_key, country=p_country, currency=p_currency, name=p_name, expected=p_expected, archive=archive || reference_patch
      where owner_id=u and id=p_id and edit_token=p_token;
    if not found then
      raise sqlstate 'PT409' using message = 'Die Serie wurde inzwischen geändert. Dein Entwurf wurde nicht gespeichert.';
    end if;
  else
    insert into public.banknote_series(owner_id,id,key,country,currency,name,expected,archive)
      values (u,p_id,p_key,p_country,p_currency,p_name,p_expected,reference_patch);
  end if;
  update public.banknote_members set onboarded=true where owner_id=u;
  return p_id;
exception when unique_violation then
  raise exception 'Diese Serie gibt es bereits. Wähle im Album „Serie bearbeiten“.';
end; $$;

create or replace function public.banknote_start(p_rows jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := public.banknote_owner(true, true);
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 12 then
    raise exception 'Ungültige Vorlagen.';
  end if;
  insert into public.banknote_series(owner_id, id, key, country, currency, name, expected, archive)
  select u, x.id, x.key, x.country, x.currency, x.name, x.expected, coalesce(x.archive, '{}'::jsonb)
  from jsonb_to_recordset(p_rows) x(id text, key text, country text, currency text, name text, expected text[], archive jsonb)
  on conflict (owner_id, key) do nothing;
  update public.banknote_members set onboarded = true where owner_id = u;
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
  insert into public.banknote_series(owner_id,id,key,country,currency,name,expected,archive)
    select u,x.id,x.key,x.country,x.currency,x.name,x.expected,coalesce(x.archive,'{}'::jsonb)
    from public.banknote_import_chunks c cross join lateral jsonb_to_recordset(c.payload)
      x(id text,key text,country text,currency text,name text,expected text[],archive jsonb)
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

revoke all on function public.banknote_valid_archive_values(jsonb), public.banknote_archive_series_row(),
  public.banknote_save_series_archive(text,text,text,text,text,text[],boolean,uuid,jsonb)
  from public, anon, authenticated;
grant execute on function public.banknote_save_series_archive(text,text,text,text,text,text[],boolean,uuid,jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
