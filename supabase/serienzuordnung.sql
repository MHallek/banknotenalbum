-- Banknotenalbum: Schein- und Serienzuordnung. Nach schema.sql und serienarchiv.sql ausführen.
-- Legt nur zwei Funktionen an. Vorhandene Einträge, Fotos und Regeln werden nicht verändert.
begin;

-- Verwendet dieselbe Besitzerprüfung und Sperre wie die vorhandenen Schreibroutinen.
create or replace function public.banknote_save_note_assignment(
  p_id text, p_from text, p_mode text, p_series_id text, p_key text,
  p_country text, p_currency text, p_name text, p_data jsonb, p_photos jsonb
) returns text language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.banknote_owner(true, false);
  target public.banknote_series%rowtype;
begin
  if p_from is not null and not exists (select 1 from public.banknote_notes
    where owner_id = u and id = p_id and series_id = p_from) then
    raise sqlstate 'PT409' using message = 'Der Schein wurde verschoben oder gelöscht. Öffne ihn erneut im Album.';
  end if;
  select * into target from public.banknote_series where owner_id = u and key = p_key;
  if p_mode = 'existing' then
    if target.id is distinct from p_series_id or target.id is null or left(target.id, 11) = 'unassigned_' then
      raise sqlstate 'PT409' using message = 'Diese Serie wurde geändert oder gelöscht. Wähle sie erneut aus.';
    end if;
  elsif p_mode = 'new' then
    if p_series_id is null or left(p_series_id, 11) = 'unassigned_' or lower(btrim(p_name)) = 'ohne serie' then
      raise exception 'Ungültiger Name für eine neue Serie.';
    end if;
    if target.id is not null then
      raise sqlstate 'PT409' using message = 'Diese Serie gibt es bereits. Wähle sie unter „Meine Serien“ aus.';
    end if;
  elsif p_mode = 'unassigned' then
    if left(p_series_id, 11) is distinct from 'unassigned_' or p_name is distinct from 'Ohne Serie' then
      raise exception 'Ungültige Ablage für nicht zugeordnete Scheine.';
    end if;
    if target.id is not null and left(target.id, 11) <> 'unassigned_' then
      raise exception 'Es gibt bereits eine reguläre Serie namens „Ohne Serie“. Benenne diese zuerst um oder wähle sie ausdrücklich aus.';
    end if;
  else
    raise exception 'Ungültige Serienauswahl.';
  end if;
  return public.banknote_save_note(p_id, p_from is not null, p_series_id, p_key, p_country,
    p_currency, p_name, p_data, p_photos);
end; $$;

-- Anlage und Verschieben laufen in einer Transaktion. Die ID des Scheins bleibt gleich;
-- Fotos sind an diese ID gebunden. Sammelziele der Quellserien bleiben unverändert.
create or replace function public.banknote_create_series_with_notes(
  p_id text, p_key text, p_country text, p_currency text, p_name text,
  p_expected text[], p_reference jsonb, p_moves jsonb
) returns text language plpgsql security definer set search_path = '' as $$
declare
  u uuid := public.banknote_owner(true, false);
  scope_key jsonb := p_key::jsonb;
  expected_count integer;
  moved_count integer;
  target_id text;
begin
  if p_id is null or left(p_id, 11) = 'unassigned_' or lower(btrim(p_name)) = 'ohne serie' then
    raise exception 'Ungültiger Name für eine neue Serie.';
  end if;
  if jsonb_typeof(p_moves) is distinct from 'object' or octet_length(p_moves::text) > 180000 then
    raise exception 'Ungültige Scheinauswahl.';
  end if;
  select count(*) into expected_count from jsonb_each_text(p_moves);
  if expected_count < 1 or expected_count > 1000 then raise exception 'Wähle zwischen 1 und 1.000 Scheinen.'; end if;

  target_id := public.banknote_save_series_archive(p_id, p_key, p_country, p_currency, p_name, p_expected, false, null, p_reference);
  update public.banknote_notes as n set series_id = target_id
    from jsonb_each_text(p_moves) as selected(note_id, source_id)
    join public.banknote_series as source on source.owner_id = u and source.id = selected.source_id
    where n.owner_id = u and n.id = selected.note_id and n.series_id = source.id and source.id <> target_id
      and (source.key::jsonb ->> 0) = (scope_key ->> 0) and (source.key::jsonb ->> 1) = (scope_key ->> 1);
  get diagnostics moved_count = row_count;
  if moved_count <> expected_count then
    raise sqlstate 'PT409' using message = 'Mindestens ein Schein wurde inzwischen geändert oder passt nicht zu Land und Währung. Es wurde nichts gespeichert.';
  end if;
  return target_id;
end; $$;

revoke all on function public.banknote_save_note_assignment(text,text,text,text,text,text,text,text,jsonb,jsonb),
  public.banknote_create_series_with_notes(text,text,text,text,text,text[],jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.banknote_save_note_assignment(text,text,text,text,text,text,text,text,jsonb,jsonb),
  public.banknote_create_series_with_notes(text,text,text,text,text,text[],jsonb,jsonb) to authenticated;
notify pgrst, 'reload schema';
commit;
