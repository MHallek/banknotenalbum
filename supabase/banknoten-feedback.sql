-- Banknotenalbum: Feedback. Einmal in Supabase → SQL Editor ausführen.
-- Liest und verändert weder Sammlung, Serien noch Fotos.
begin;

create table if not exists public.banknote_feedback (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  category text not null check (category in ('suggestion', 'bug', 'catalog', 'other')),
  message text not null check (char_length(btrim(message)) between 5 and 2000 and message ~ '[^[:space:]]')
);

alter table public.banknote_feedback enable row level security;
revoke all on table public.banknote_feedback from public, anon, authenticated;
grant insert (category, message) on table public.banknote_feedback to authenticated;

drop policy if exists banknote_feedback_member_insert on public.banknote_feedback;
create policy banknote_feedback_member_insert on public.banknote_feedback
  for insert to authenticated
  with check (
    exists (
      select 1 from public.banknote_members as members
      where members.owner_id = (select auth.uid())
    )
  );

notify pgrst, 'reload schema';
commit;
