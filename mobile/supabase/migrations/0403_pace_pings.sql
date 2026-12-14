-- Hound: pace pings on recorded runs (Steve, Dec 2026: "audible pings for
-- pace in Hound recorded runs in general ... with the ability to mute").
-- The pings are the phone's (record/pacePings.ts); this keeps the counts for
-- Admin → Overview → Fitness → Record & reps: who's heard a split, how many,
-- and who muted them.
--
-- Run this once, after 0402, in the SQL Editor.

create table if not exists public.pace_pings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  muted boolean not null default false,
  splits int not null default 0,
  muted_at timestamptz,
  last_split_at timestamptz
);
alter table public.pace_pings enable row level security;
revoke all on public.pace_pings from anon, authenticated;

-- A split announced (p_split), or the bell (p_muted).
create or replace function public.note_pace_ping(p_split boolean default false, p_muted boolean default null)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  insert into public.pace_pings (user_id, muted, splits, muted_at, last_split_at)
  values (auth.uid(), coalesce(p_muted, false), case when p_split then 1 else 0 end,
          case when p_muted then now() end, case when p_split then now() end)
  on conflict (user_id) do update set
    muted = coalesce(p_muted, public.pace_pings.muted),
    muted_at = case when p_muted then now() else public.pace_pings.muted_at end,
    splits = public.pace_pings.splits + case when p_split then 1 else 0 end,
    last_split_at = case when p_split then now() else public.pace_pings.last_split_at end;
end;
$$;
revoke execute on function public.note_pace_ping(boolean, boolean) from public, anon;
grant execute on function public.note_pace_ping(boolean, boolean) to authenticated;

create or replace function public.admin_pace_pings_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  return (
    select jsonb_build_object(
      'heard', count(*) filter (where pp.splits > 0),
      'heard7d', count(*) filter (where pp.last_split_at > now() - interval '7 days'),
      'splits', coalesce(sum(pp.splits), 0),
      'muted', count(*) filter (where pp.muted))
    from public.pace_pings pp
    where not public.is_test_account(pp.user_id)
  );
end;
$$;
revoke execute on function public.admin_pace_pings_overview() from public, anon;
grant execute on function public.admin_pace_pings_overview() to authenticated;
