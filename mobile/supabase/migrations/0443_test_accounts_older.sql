-- Test accounts, easier to catch (Steve, Dec 2026, two robot accounts in
-- Resend's log getting "Hound hasn't seen you today" and "Hound misses you":
-- "These look like test accounts, they shouldnt receive emails").
--
-- 0319's "look like a robot's" list only went back 30 days, so a robot from
-- an older pre-launch report never showed and kept getting the daily emails
-- (0437 skips marked accounts only). It now goes back to the start, and
-- admin_set_test_accounts marks a list at once (Mark all on the card).

create or replace function public.admin_test_accounts()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  return jsonb_build_object(
    'marked', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'email', p.email, 'created_at', p.created_at,
        'marked_at', p.test_marked_at, 'platform', p.app_platform, 'version', p.app_version
      ) order by p.test_marked_at desc nulls last)
      from public.profiles p where p.is_test
    ), '[]'::jsonb),
    'maybe', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', p.id, 'name', p.name, 'email', p.email, 'created_at', p.created_at,
        'platform', p.app_platform, 'version', p.app_version
      ) order by p.created_at desc)
      from public.profiles p
      where not p.is_test and not p.is_admin and not coalesce(p.is_default_friend, false)
        and p.email ~* '^[a-z]+\.?[a-z]*\.[0-9]{5}@gmail\.com$'
        and not exists (select 1 from public.daily_step_totals d where d.user_id = p.id and d.steps > 0)
    ), '[]'::jsonb)
  );
end;
$$;

revoke execute on function public.admin_test_accounts() from public, anon;
grant execute on function public.admin_test_accounts() to authenticated;

-- Mark (or unmark) several at once, each the way admin_set_test_account does
-- it (out of running Globals as it's marked). Returns how many changed and
-- how many Globals they left.
create or replace function public.admin_set_test_accounts(p_users uuid[], p_test boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  u uuid;
  r jsonb;
  v_n int := 0;
  v_left int := 0;
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin) then
    raise exception 'Admins only.';
  end if;
  foreach u in array coalesce(p_users, '{}') loop
    if exists (select 1 from public.profiles p where p.id = u and p.is_test is distinct from p_test) then
      r := public.admin_set_test_account(u, p_test);
      v_n := v_n + 1;
      v_left := v_left + coalesce((r ->> 'left_globals')::int, 0);
    end if;
  end loop;
  return jsonb_build_object('changed', v_n, 'left_globals', v_left);
end;
$$;

revoke execute on function public.admin_set_test_accounts(uuid[], boolean) from public, anon;
grant execute on function public.admin_set_test_accounts(uuid[], boolean) to authenticated;
