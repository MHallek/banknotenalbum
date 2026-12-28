-- Nach schema.sql, serienarchiv.sql und serienzuordnung.sql ausführen.
begin;
create table if not exists public.banknote_saved_views (
  owner_id uuid not null references public.banknote_members(owner_id) on delete cascade,
  id uuid not null default gen_random_uuid(), name text not null check (char_length(btrim(name)) between 1 and 80),
  filters jsonb not null check (jsonb_typeof(filters) = 'object' and octet_length(filters::text) <= 8192),
  primary key (owner_id, id)
);
alter table public.banknote_saved_views alter column owner_id set default auth.uid();
alter table public.banknote_saved_views enable row level security;
revoke all on public.banknote_saved_views from public, anon, authenticated;
grant select, delete on public.banknote_saved_views to authenticated;
grant insert (name, filters) on public.banknote_saved_views to authenticated;
drop policy if exists saved_views_own on public.banknote_saved_views;
create policy saved_views_own on public.banknote_saved_views to authenticated
using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));

create table if not exists public.banknote_last_action (
  owner_id uuid primary key references public.banknote_members(owner_id) on delete cascade,
  token text not null, entries jsonb not null
);
alter table public.banknote_last_action enable row level security;
revoke all on public.banknote_last_action from public, anon, authenticated;

-- Only metadata is journalled, not photo blobs. One transaction = one undo step.
create or replace function public.banknote_journal_note()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  action text := coalesce(current_setting('banknote.note_action',true),'');
  entry jsonb;
  token text := pg_current_xact_id()::text;
begin
  if tg_op = 'DELETE' then
    delete from public.banknote_last_action where owner_id=old.owner_id;
    return old;
  end if;
  if old.data ? 'deletedAt' and action not in ('restore','undo') then
    if new.series_id is distinct from old.series_id or new.data is distinct from old.data then
      raise sqlstate 'PT409' using message = 'Dieser Schein liegt im Papierkorb. Stelle ihn zuerst wieder her.';
    end if;
  end if;
  if action = '' then
    -- Older versions of the regular note form do not send workshop fields.
    new.data := new.data || (select coalesce(jsonb_object_agg(key,value),'{}'::jsonb) from jsonb_each(old.data)
      where key in ('tags','favorite','purchaseCents','location','lentTo','insurance','grade') and not (new.data ? key));
  end if;
  if action <> 'undo' and (old.data is distinct from new.data or old.series_id is distinct from new.series_id) then
    entry := jsonb_build_object(old.id,jsonb_build_object('before',old.data,'after',new.data,'from',old.series_id,'to',new.series_id));
    insert into public.banknote_last_action as h(owner_id,token,entries) values (old.owner_id,token,entry)
    on conflict (owner_id) do update set token=excluded.token, entries=case when h.token=excluded.token
      then h.entries || excluded.entries else excluded.entries end;
  end if;
  return new;
end; $$;
drop trigger if exists banknote_note_journal on public.banknote_notes;
create trigger banknote_note_journal before update or delete on public.banknote_notes
for each row execute function public.banknote_journal_note();

create or replace function public.banknote_workshop_action(p_action text,p_ids text[],p_revision bigint default null,
  p_target text default null,p_patch jsonb default '{}'::jsonb)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.banknote_owner(true,false);
  affected integer;
  wanted integer := coalesce(cardinality(p_ids),0);
  target public.banknote_series%rowtype;
begin
  if p_revision is not null and p_revision is distinct from (select revision from public.banknote_members where owner_id=u) then
    raise sqlstate 'PT409' using message = 'Die Sammlung wurde geändert. Prüfe die Auswahl bitte erneut.';
  end if;
  if wanted not between 1 and 200 or wanted <> (select count(distinct id) from unnest(p_ids) as ids(id)) then
    raise exception 'Wähle zwischen 1 und 200 verschiedene Scheine.';
  end if;
  if p_action is null or p_action not in ('trash','restore','purge','move','tags','details') then raise exception 'Unbekannte Aktion.'; end if;
  perform set_config('banknote.note_action', p_action, true);
  if p_action = 'purge' then
    delete from public.banknote_notes where owner_id=u and id=any(p_ids) and data ? 'deletedAt';
  elsif p_action = 'restore' then
    update public.banknote_notes set data=data-'deletedAt' where owner_id=u and id=any(p_ids) and data ? 'deletedAt';
  elsif p_action = 'trash' then
    update public.banknote_notes set data=jsonb_set(data,'{deletedAt}',to_jsonb(clock_timestamp()))
       where owner_id=u and id=any(p_ids) and not (data ? 'deletedAt');
  elsif p_action = 'move' then
    select * into target from public.banknote_series where owner_id=u and id=p_target and left(id,11) <> 'unassigned_';
    if not found then raise exception 'Wähle eine vorhandene Zielserie.'; end if;
    update public.banknote_notes n set series_id=target.id from public.banknote_series s
      where n.owner_id=u and n.id=any(p_ids) and not (n.data ? 'deletedAt') and s.owner_id=u and s.id=n.series_id
        and (s.key::jsonb ->> 0) = (target.key::jsonb ->> 0) and (s.key::jsonb ->> 1) = (target.key::jsonb ->> 1);
  else
    if jsonb_typeof(p_patch) is distinct from 'object' or octet_length(p_patch::text) > 4096
      or exists (select 1 from jsonb_each(p_patch) where
        key not in ('tags','favorite','purchaseCents','location','lentTo','insurance','grade') or
        (key in ('location','lentTo','insurance') and value <> 'null'::jsonb and (jsonb_typeof(value) <> 'string' or char_length(value#>>'{}') > 160)) or
        (key = 'favorite' and jsonb_typeof(value) <> 'boolean') or
        (key = 'grade' and value not in ('null'::jsonb,'"UNC"'::jsonb)) or
        (key = 'purchaseCents' and value <> 'null'::jsonb and (jsonb_typeof(value) <> 'number' or (value#>>'{}') !~ '^[0-9]{1,11}$')) or
        (key = 'tags' and jsonb_typeof(value) <> 'array')) then raise exception 'Ungültige Angaben.'; end if;
    if p_patch ? 'tags' and (jsonb_array_length(p_patch->'tags') > 25 or exists
      (select 1 from jsonb_array_elements(p_patch->'tags') as tags(value) where jsonb_typeof(value) <> 'string' or char_length(btrim(value#>>'{}')) not between 1 and 40)) then
      raise exception 'Ungültige Tags.';
    end if;
    if p_action='tags' then
      if p_patch <> jsonb_build_object('tags',p_patch->'tags') or not (p_patch ? 'tags') then raise exception 'Ungültige Tags.'; end if;
      if exists (select 1 from public.banknote_notes n where n.owner_id=u and n.id=any(p_ids)
        and (select count(distinct lower(btrim(t))) from jsonb_array_elements_text(coalesce(n.data->'tags','[]'::jsonb) || (p_patch->'tags')) as items(t)) > 25) then
        raise exception 'Maximal 25 Tags pro Schein. Entferne zuerst ein paar Tags.';
      end if;
      update public.banknote_notes n set data=jsonb_set(n.data,'{tags}',(select coalesce(jsonb_agg(t order by pos),'[]'::jsonb)
        from (select distinct on (lower(btrim(t))) btrim(t) as t, pos from
          jsonb_array_elements_text(coalesce(n.data->'tags','[]'::jsonb) || (p_patch->'tags')) with ordinality as tags(t,pos)
          order by lower(btrim(t)), pos) q)) where n.owner_id=u and n.id=any(p_ids) and not (n.data ? 'deletedAt');
    else
      if wanted <> 1 then raise exception 'Details können nur für einen Schein bearbeitet werden.'; end if;
      update public.banknote_notes n set data=(n.data - array(select key from jsonb_each(p_patch) where value='null'::jsonb)) || jsonb_strip_nulls(p_patch)
      where n.owner_id=u and n.id=any(p_ids) and not (n.data ? 'deletedAt');
    end if;
  end if;
  get diagnostics affected = row_count;
  if affected <> wanted then raise sqlstate 'PT409' using message = 'Nicht alle Scheine sind verfügbar oder mit der Zielserie kompatibel. Nichts wurde geändert.'; end if;
  perform public.banknote_owner(true,true);
  return affected;
end; $$;

create or replace function public.banknote_undo_state()
returns text language sql security definer set search_path = '' as $$
  select token from public.banknote_last_action where owner_id=public.banknote_owner(false,false);
$$;

create or replace function public.banknote_undo_note_action(p_token text)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.banknote_owner(true,false);
  saved jsonb;
  affected integer;
begin
  select entries into saved from public.banknote_last_action where owner_id=u and token=p_token;
  if not found then raise sqlstate 'PT409' using message = 'Die Änderung ist nicht mehr die letzte Aktion. Lade die Sammlung neu.'; end if;
  perform set_config('banknote.note_action','undo',true);
  update public.banknote_notes n set data=j.value->'before',series_id=j.value->>'from'
  from jsonb_each(saved) j where n.owner_id=u and n.id=j.key and n.data=j.value->'after' and n.series_id=j.value->>'to'
     and exists (select 1 from public.banknote_series s where s.owner_id=u and s.id=j.value->>'from');
  get diagnostics affected = row_count;
  if affected <> (select count(*) from jsonb_each(saved)) then raise sqlstate 'PT409' using message = 'Ein Schein oder seine frühere Serie wurde verändert. Nichts wurde rückgängig gemacht.'; end if;
  delete from public.banknote_last_action where owner_id=u;
  perform public.banknote_owner(true,true);
  return affected;
end; $$;

-- Also protect the delete button of previously published clients from hard deletes.
create or replace function public.banknote_delete_note(p_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.banknote_workshop_action('trash', array[p_id]);
end; $$;
revoke all on function public.banknote_journal_note(), public.banknote_workshop_action(text,text[],bigint,text,jsonb),
  public.banknote_undo_state(), public.banknote_undo_note_action(text) from public, anon, authenticated;
grant execute on function public.banknote_workshop_action(text,text[],bigint,text,jsonb),
  public.banknote_undo_state(), public.banknote_undo_note_action(text) to authenticated;
notify pgrst, 'reload schema';
commit;
