-- 0396: a friend's Dig adds time too (Steve, Dec 2026: "add the +30 seconds to
-- a friend's Dig"). Ask your pack gave only a reshuffle, so it did nothing
-- once the clock had run out, and the clock kept running while you waited.
-- Now a Dig a friend gave you adds the Golden Bone's seconds (the run's
-- golden_s, Admin's "Golden Bone: seconds added", 30) when it's used: the
-- clock's limit counts each one (bone_limit_s), and the shuffle hands the
-- phone the new clock. Your own Digs still only reshuffle.
--
-- Run this once, after 0395, in the SQL Editor.

-- The clock: the pile's own, plus each Golden Bone's and each friend's Dig's
-- seconds, plus Zoomies'.
create or replace function public.bone_limit_s(r public.bone_runs, p_zoomies int)
returns int
language sql
immutable
as $$
  select r.base_s + (r.golden + coalesce(r.gift_used, 0)) * coalesce((r.rules ->> 'golden_s')::int, 30)
         + coalesce(p_zoomies, 0) * coalesce((r.rules ->> 'zoomies_s')::int, 20);
$$;
revoke execute on function public.bone_limit_s(public.bone_runs, int) from public, anon, authenticated;

-- A friend's Dig, when used, counts on the clock straight away.
create or replace function public.bone_shuffle(p_run bigint, p_moves jsonb, p_kind text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  r public.bone_runs := public.bone_open_run(p_run);
  prices int[] := (select c.golden_prices from public.bone_config c where c.id);
  rp record;
  bag jsonb;
  dig int := coalesce((r.used ->> 'dig')::int, 0);
  v_gift_used int := r.gift_used;
  v_golden int := r.golden;
  v_golden_bones int := r.golden_bones;
  price int;
  balance int;
  v_faces int[];
  v_time int;
begin
  if p_kind is null or p_kind not in ('dig', 'golden') then
    raise exception 'A Dig or a Golden Bone.';
  end if;
  select * into rp from public.bone_replay(r, p_moves);
  perform public.bone_check_times(r, rp.last_t, public.bone_limit_s(r, rp.n_zoomies));
  perform public.bone_check_bag(r, rp.n_sniff, rp.n_fetch, rp.n_rewind, rp.n_zoomies);
  if p_kind = 'dig' then
    if r.gift_digs > r.gift_used then
      v_gift_used := v_gift_used + 1;
    else
      bag := public.bone_bag(r.user_id, r.day, r.id);
      if dig >= (bag ->> 'dig')::int then
        raise exception 'No Digs left today.';
      end if;
      dig := dig + 1;
    end if;
  else
    if r.golden >= coalesce(array_length(prices, 1), 0) then
      raise exception 'No more Golden Bones this pile.';
    end if;
    price := prices[r.golden + 1];
    select p.bones_balance into balance from public.profiles p where p.id = r.user_id for update;
    if coalesce(balance, 0) < price then
      raise exception 'Not enough Bones.';
    end if;
    update public.profiles set bones_balance = bones_balance - price where id = r.user_id;
    balance := balance - price;
    v_golden := v_golden + 1;
    v_golden_bones := v_golden_bones + price;
  end if;
  v_faces := public.bone_reshuffle(r.shape, r.faces, rp.removed, r.seed * 1000 + r.shuffles + 1);
  r.golden := v_golden;
  r.gift_used := v_gift_used;
  v_time := public.bone_limit_s(r, rp.n_zoomies);
  update public.bone_runs set faces = v_faces, removed = rp.removed, moves = p_moves, checkpoint = jsonb_array_length(p_moves),
    shuffles = shuffles + 1, gift_used = v_gift_used, golden = v_golden, golden_bones = v_golden_bones,
    time_s = v_time,
    used = jsonb_build_object('sniff', rp.n_sniff, 'dig', dig, 'rewind', rp.n_rewind, 'fetch', rp.n_fetch, 'zoomies', rp.n_zoomies)
  where id = r.id;
  return jsonb_build_object('faces', to_jsonb(v_faces), 'removed', to_jsonb(rp.removed), 'time_s', v_time,
    'bag', public.bone_bag(r.user_id, r.day), 'bones', balance, 'golden', v_golden, 'price_next', prices[v_golden + 1]);
end;
$$;
revoke execute on function public.bone_shuffle(bigint, jsonb, text) from public, anon;
grant execute on function public.bone_shuffle(bigint, jsonb, text) to authenticated;
