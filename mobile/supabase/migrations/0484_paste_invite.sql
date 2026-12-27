-- 0484: an invite that survives the install (Steve, Dec 2026, toward the
-- Jan 1 launch: "anything else that can get someone to be connected in
-- under 30 seconds"). The website's invite pages copy their link when Get
-- Hound is tapped, the welcome screen's Paste (or a friend's, challenge's
-- or club's link tapped signed out) keeps it on the phone, and it's used
-- the moment they sign in: the friend added, the challenge or club joined
-- with the existing calls (add_friend_by_code, join_by_code,
-- join_club_by_code), and a new account takes the fast lane (Health and a
-- username) straight to it. Nothing here matches a phone to an invite: the
-- phone only says what it did, for Admin.
--
--   note_paste_invite(kind, how, result, lane)
--   admin_paste_invite_overview()

create table public.paste_invites (
  id bigserial primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at timestamptz not null default now(),
  kind text not null check (kind in ('friend', 'challenge', 'club')),
  how text not null check (how in ('paste', 'link')),
  result text not null check (result in ('used', 'failed')),
  -- A new account that took the fast lane with it.
  lane boolean not null default false
);
create index paste_invites_at on public.paste_invites (at);
alter table public.paste_invites enable row level security;
revoke all on public.paste_invites from public, anon, authenticated;
revoke all on sequence public.paste_invites_id_seq from public, anon, authenticated;

create or replace function public.note_paste_invite(p_kind text, p_how text, p_result text, p_lane boolean)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first.';
  end if;
  if p_kind not in ('friend', 'challenge', 'club') or p_how not in ('paste', 'link') or p_result not in ('used', 'failed') then
    return;
  end if;
  -- A few a person a day at most: it's a count, not a log.
  if (select count(*) from public.paste_invites where user_id = auth.uid() and at > now() - interval '1 day') >= 10 then
    return;
  end if;
  insert into public.paste_invites (user_id, kind, how, result, lane)
  values (auth.uid(), p_kind, p_how, p_result, coalesce(p_lane, false));
end;
$$;
revoke execute on function public.note_paste_invite(text, text, text, boolean) from public, anon;
grant execute on function public.note_paste_invite(text, text, text, boolean) to authenticated;

-- The last 30 days: invites used and failed, by kind and by how they came
-- in, the fast lane, and of the new accounts how many came in on one.
create or replace function public.admin_paste_invite_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  out jsonb;
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  with rows as (
    select i.* from public.paste_invites i
    where i.at > now() - interval '30 days' and not public.is_test_account(i.user_id)
  ),
  fresh as (
    select p.id from public.profiles p
    where p.created_at > now() - interval '30 days' and not public.is_test_account(p.id)
  )
  select jsonb_build_object(
    'days', 30,
    'used', (select count(*) from rows where result = 'used'),
    'failed', (select count(*) from rows where result = 'failed'),
    'lane', (select count(*) from rows where result = 'used' and lane),
    'by_kind', coalesce((
      select jsonb_agg(jsonb_build_object('kind', kind, 'used', n) order by n desc)
      from (select kind, count(*) n from rows where result = 'used' group by kind) k
    ), '[]'::jsonb),
    'by_how', coalesce((
      select jsonb_agg(jsonb_build_object('how', how, 'used', n) order by n desc)
      from (select how, count(*) n from rows where result = 'used' group by how) h
    ), '[]'::jsonb),
    'new_people', (select count(*) from fresh),
    'new_connected', (select count(distinct r.user_id) from rows r join fresh f on f.id = r.user_id where r.result = 'used')
  ) into out;
  return out;
end;
$$;
revoke execute on function public.admin_paste_invite_overview() from public, anon;
grant execute on function public.admin_paste_invite_overview() to authenticated;
