-- 0395: Bone Pile's 34-tile set (Steve, Dec 2026: his daughter found Bone
-- Pile "too easy. It's just matching"; "build the 34-tile set for Bone Pile
-- and when we update the app, I want it to start as of today and redo any
-- existing games today"). Nine pictures, sixteen of each on the full pile,
-- meant almost any two free tiles matched. Now the set is built like a real
-- one: 34 types, four of each, and 8 bonus tiles.
--
--   faces        0-8 Bones 1-9, 9-17 Paws 1-9, 18-26 Balls 1-9 (the three
--                suits), 27-30 the doghouses (north, east, south, west), 31-33
--                the collars (red, green, gold): the 34. Then the bonus
--                tiles, each one of a kind: 34-37 the seasons (spring,
--                summer, autumn, winter) and 38-41 the treats (biscuit,
--                cheese, carrot, apple). Any season matches any season, any
--                treat any treat (bone_group: the 34 are their own group,
--                the seasons group 34, the treats 35).
--   by pile      the deal uses the first N groups (bone_config.types_1,
--                types_2, types_3; Admin's, 9 to 36): pile 1 Easy is Bones
--                1-9 (9), pile 2 Medium Bones and Paws (18), pile 3 Hard and
--                free play all 36 groups, so the full pile has four of each
--                type, two of each bonus group's pairs, like the real game.
--                Still dealt by reverse play, so every pile can be cleared.
--   layers       Easy is 1-2 layers, Medium 2-3, Hard 4-5 (Steve: "Medium
--                should be 2-3 layers, and Easy should be 1-2 layers. The
--                randomness is what will entice users to come back"; "I would
--                Hard to have 4-5 layers"): a cap and some of the next layer,
--                'bone:1~K', K a seed picking which spots get the extra tile
--                and how many. Hard is on new tall shapes ('doghouse+:4~K',
--                the same footprints, up to 5 high); free play is the full
--                tall shape. The day picks each pile's shape and K, so the
--                layouts are new every day and the same for everyone.
--   fresh deals  every start deals the tiles fresh (Steve: "it reshuffles
--                ... each time a new start occurs"); the best try counts.
--   the app      bone_start takes p_set (2, this set); an app from before
--                draws nine pictures and matches only equal faces, so it's
--                asked to update. bone_runs.tile_set keeps which set a run
--                was dealt from (1 the nine pictures, 2 this).
--   today        today's piles start over on the new tiles: today's runs on
--                the old set are deleted and any Bones spent on Golden Bones
--                in them go back.
--
-- Run this once, after 0394, in the SQL Editor, then publish the app update.

alter table public.bone_runs add column if not exists tile_set int not null default 1 check (tile_set between 1 and 2);
alter table public.bone_config add column if not exists types_1 int not null default 9 check (types_1 between 9 and 36);
alter table public.bone_config add column if not exists types_2 int not null default 18 check (types_2 between 9 and 36);
alter table public.bone_config add column if not exists types_3 int not null default 36 check (types_3 between 9 and 36);

-- Pile 3's shapes, taller (Steve, Dec 2026: "I would Hard to have 4-5 layers,
-- not only 3"): the same footprints as piles 1 and 2's (so those stay as they
-- are), 144 tiles, stacked up to 5 high: the doghouse's roof and the middle of its
-- wall, the bone's knuckles, the paw's toes and pad. Named with a '+'
-- ('doghouse+'); the old full shapes still lay out the runs dealt on them.
create or replace function public.bone_tall_map(p_base text)
returns text[]
language sql
immutable
as $$
  select case p_base
    when 'doghouse' then array[
      '.....55.....',
      '....4554....',
      '...234432...',
      '..12344321..',
      '.1122222211.',
      '.1123443211.',
      '.1122222211.',
      '.122....221.',
      '.121....121.',
      '.111....111.']
    when 'bone' then array[
      '.12......21.',
      '2332....2332',
      '2453....3542',
      '.2111111112.',
      '...111111...',
      '...111111...',
      '.2111111112.',
      '2453....3542',
      '2332....2332',
      '.12......21.']
    when 'paw' then array[
      '..33....33..',
      '.2552..2552.',
      '..33....33..',
      '............',
      '12..1221..21',
      '23.124421.32',
      '12.135531.21',
      '...124421...',
      '...123321...',
      '....1221....']
  end;
$$;
revoke execute on function public.bone_tall_map(text) from public, anon, authenticated;

create or replace function public.bone_shape_map(p_shape text)
returns text[]
language plpgsql
immutable
as $$
declare
  base text := split_part(coalesce(p_shape, ''), ':', 1);
  tall boolean := right(base, 1) = '+';
  cap_t text := split_part(coalesce(p_shape, ''), ':', 2);
  cap int;
  m text[];
  out text[] := '{}';
  row text;
  ch text;
  nr text;
  k bigint;
  pct int;
  h int;
  total int := 0;
  lr int;
  lc int;
begin
  if tall then
    base := left(base, -1);
  end if;
  m := case when tall then public.bone_tall_map(base) else case base
    when 'doghouse' then array[
      '.....33.....',
      '....3333....',
      '...233332...',
      '..23333332..',
      '.1222222221.',
      '.1223333221.',
      '.1232222321.',
      '.123....321.',
      '.122....221.',
      '.111....111.']
    when 'bone' then array[
      '.22......22.',
      '2332....2332',
      '2332....2332',
      '.2111111112.',
      '...222222...',
      '...222222...',
      '.2111111112.',
      '2332....2332',
      '2332....2332',
      '.22......22.']
    when 'paw' then array[
      '..22....22..',
      '.2332..2332.',
      '..22....22..',
      '............',
      '22..2222..22',
      '33.233332.33',
      '22.233332.22',
      '...233332...',
      '...233332...',
      '....2222....']
  end end;
  if m is null then
    return null;
  end if;
  if cap_t = '' then
    return m;
  end if;
  -- 'N' caps every column at N. 'N~K' also stacks one more tile on some of
  -- the spots that go higher (K a seed: which spots, and how many of them),
  -- so the pile is N layers and some of the next: about 10-40% of the second
  -- layer's spots on Easy (cap 1), 15-60% of the third's on Medium (cap 2),
  -- 25-100% of the tall shapes' fifth on Hard (cap 4). An odd count gives
  -- back the last extra tile, so it always deals.
  if cap_t !~ '^[1-5](~[0-9]{1,9})?$' then
    return null;
  end if;
  cap := split_part(cap_t, '~', 1)::int;
  if position('~' in cap_t) > 0 then
    k := split_part(cap_t, '~', 2)::bigint;
    pct := case cap when 1 then 10 + k % 31 when 2 then 15 + k % 46 else 25 + k % 76 end;
  end if;
  for r in 1 .. array_length(m, 1) loop
    row := m[r];
    nr := '';
    for c in 1 .. length(row) loop
      ch := substr(row, c, 1);
      if ch ~ '^[0-9]$' then
        h := least(ch::int, cap);
        if k is not null and ch::int > cap
           and ((hashtext(k::text || ':' || r || ':' || c)::bigint % 100) + 100) % 100 < pct then
          h := h + 1;
          lr := r;
          lc := c;
        end if;
        total := total + h;
        nr := nr || h::text;
      else
        nr := nr || ch;
      end if;
    end loop;
    out := out || nr;
  end loop;
  if total % 2 = 1 and lr is not null then
    out[lr] := overlay(out[lr] placing (substr(out[lr], lc, 1)::int - 1)::text from lc for 1);
  end if;
  return out;
end;
$$;
revoke execute on function public.bone_shape_map(text) from public, anon, authenticated;

-- Which tiles match: the 34 types each their own group, the four seasons one
-- group (34), the four treats another (35).
create or replace function public.bone_group(f int)
returns int
language sql
immutable
as $$
  select case when f < 34 then f when f < 38 then 34 else 35 end;
$$;
revoke execute on function public.bone_group(int) from public, anon, authenticated;

-- How many groups a pile is dealt from (pile 3 and free play: types_3).
create or replace function public.bone_types_for(p_level int)
returns int
language sql
stable
security definer set search_path = public
as $$
  select case p_level when 1 then c.types_1 when 2 then c.types_2 else c.types_3 end from public.bone_config c where c.id;
$$;
revoke execute on function public.bone_types_for(int) from public, anon, authenticated;

-- The deal, by reverse play, from the first p_types groups: from the full
-- pile, two free cells at a time get the next group (the groups in a seeded
-- order, round and round) and come off; the order they came off in (sol)
-- solves it. A season or treat pair gets the next of its four faces, so the
-- four come out one each. With 9 groups it's the deal 0390 made.
create or replace function public.bone_deal_core(p_shape text, p_seed bigint, p_types int, out faces int[], out sol int[])
language plpgsql
immutable
security definer set search_path = public
as $$
declare
  keys int[] := public.bone_keys(p_shape);
  k int := least(36, greatest(1, coalesce(p_types, 9)));
  n int;
  s bigint;
  ord int[];
  occ int[];
  rem boolean[];
  fl int[];
  cnt int;
  a int;
  b int;
  j int;
  t int;
  g int;
  nb int[];
  ok boolean;
begin
  if keys is null then
    raise exception 'That pile shape doesn''t exist.';
  end if;
  n := array_length(keys, 1);
  for att in 0..19 loop
    s := public.bone_seed(coalesce(p_seed, 0) + att);
    ord := (select array_agg(x order by x) from generate_series(0, k - 1) x);
    for i in reverse k..2 loop
      s := public.bone_next(s);
      j := (s >> 16) % i + 1;
      t := ord[i]; ord[i] := ord[j]; ord[j] := t;
    end loop;
    occ := public.bone_occ(keys, null);
    rem := array_fill(false, array[n]);
    faces := array_fill(-1, array[n]);
    sol := '{}';
    nb := array[0, 0];
    ok := true;
    for p in 0 .. n / 2 - 1 loop
      fl := '{}';
      for i in 1..n loop
        if not rem[i] and public.bone_free(occ, keys[i]) then
          fl := fl || i;
        end if;
      end loop;
      cnt := coalesce(array_length(fl, 1), 0);
      if cnt < 2 then
        ok := false;
        exit;
      end if;
      s := public.bone_next(s);
      j := (s >> 16) % cnt + 1;
      a := fl[j];
      fl[j] := fl[cnt];
      s := public.bone_next(s);
      b := fl[(s >> 16) % (cnt - 1) + 1];
      g := ord[p % k + 1];
      if g < 34 then
        faces[a] := g;
        faces[b] := g;
      else
        faces[a] := case g when 34 then 34 else 38 end + nb[g - 33] % 4;
        faces[b] := case g when 34 then 34 else 38 end + (nb[g - 33] + 1) % 4;
        nb[g - 33] := nb[g - 33] + 2;
      end if;
      rem[a] := true; rem[b] := true;
      occ[keys[a] + 1] := 0; occ[keys[b] + 1] := 0;
      sol := sol || (a - 1) || (b - 1);
    end loop;
    if ok then
      return;
    end if;
  end loop;
  raise exception 'Bone Pile couldn''t deal that pile.';
end;
$$;
revoke execute on function public.bone_deal_core(text, bigint, int) from public, anon, authenticated;

create or replace function public.bone_deal(p_shape text, p_seed bigint, p_types int)
returns int[]
language sql
immutable
security definer set search_path = public
as $$
  select (public.bone_deal_core(p_shape, p_seed, p_types)).faces;
$$;
revoke execute on function public.bone_deal(text, bigint, int) from public, anon, authenticated;

create or replace function public.bone_solution(p_shape text, p_seed bigint, p_types int)
returns int[]
language sql
immutable
security definer set search_path = public
as $$
  select (public.bone_deal_core(p_shape, p_seed, p_types)).sol;
$$;
revoke execute on function public.bone_solution(text, bigint, int) from public, anon, authenticated;

-- The old calls are the nine-group deal.
create or replace function public.bone_deal_core(p_shape text, p_seed bigint, out faces int[], out sol int[])
language sql
immutable
security definer set search_path = public
as $$
  select d.faces, d.sol from public.bone_deal_core(p_shape, p_seed, 9) d;
$$;
revoke execute on function public.bone_deal_core(text, bigint) from public, anon, authenticated;

-- A free pair of one group, as [a, b] (1-based), or null.
create or replace function public.bone_free_pair(p_keys int[], p_faces int[], p_removed boolean[])
returns int[]
language plpgsql
immutable
as $$
declare
  occ int[] := public.bone_occ(p_keys, p_removed);
  seen int[] := array_fill(0, array[36]);
  g int;
begin
  for i in 1 .. coalesce(array_length(p_keys, 1), 0) loop
    if not coalesce(p_removed[i], false) and public.bone_free(occ, p_keys[i]) and p_faces[i] between 0 and 41 then
      g := public.bone_group(p_faces[i]);
      if seen[g + 1] > 0 then
        return array[seen[g + 1], i];
      end if;
      seen[g + 1] := i;
    end if;
  end loop;
  return null;
end;
$$;
revoke execute on function public.bone_free_pair(int[], int[], boolean[]) from public, anon, authenticated;


-- Two of a group match (0390 compared faces).
create or replace function public.bone_replay(r public.bone_runs, p_moves jsonb,
  out removed boolean[], out trace int[], out last_t int,
  out n_sniff int, out n_fetch int, out n_rewind int, out n_zoomies int)
language plpgsql
stable
security definer set search_path = public
as $$
declare
  keys int[] := public.bone_keys(r.shape);
  n int := array_length(keys, 1);
  cp int := coalesce(r.checkpoint, 0);
  nm int;
  occ int[];
  sa int[] := '{}';
  sb int[] := '{}';
  st int[] := '{}';
  top int := 0;
  mv jsonb;
  t int;
  kind text;
  a int;
  b int;
  last_mt int := -1000000;
begin
  begin
    if p_moves is null or jsonb_typeof(p_moves) <> 'array' then
      raise exception 'bad';
    end if;
    nm := jsonb_array_length(p_moves);
    if nm < cp or nm > 2000 then
      raise exception 'bad';
    end if;
    for i in 0 .. cp - 1 loop
      if (p_moves -> i) is distinct from (r.moves -> i) then
        raise exception 'bad';
      end if;
    end loop;
    removed := r.removed;
    occ := public.bone_occ(keys, removed);
    last_t := 0; n_sniff := 0; n_fetch := 0; n_rewind := 0; n_zoomies := 0;
    for i in 0 .. nm - 1 loop
      mv := p_moves -> i;
      if jsonb_typeof(mv) <> 'array' or jsonb_array_length(mv) < 2 then
        raise exception 'bad';
      end if;
      t := (mv ->> 0)::int;
      kind := mv ->> 1;
      if t is null or t < last_t then
        raise exception 'bad';
      end if;
      last_t := t;
      if kind in ('m', 'f') then
        a := (mv ->> 2)::int + 1;
        b := (mv ->> 3)::int + 1;
        if a is null or b is null or t - last_mt < 150 then
          raise exception 'bad';
        end if;
        last_mt := t;
        if i >= cp then
          if a = b or a < 1 or b < 1 or a > n or b > n or removed[a] or removed[b] or public.bone_group(r.faces[a]) <> public.bone_group(r.faces[b])
             or not public.bone_free(occ, keys[a]) or not public.bone_free(occ, keys[b]) then
            raise exception 'bad';
          end if;
          removed[a] := true; removed[b] := true;
          occ[keys[a] + 1] := 0; occ[keys[b] + 1] := 0;
        end if;
        top := top + 1;
        sa[top] := a; sb[top] := b; st[top] := t;
        if kind = 'f' then
          n_fetch := n_fetch + 1;
        end if;
      elsif kind = 'u' then
        if top = 0 then
          raise exception 'bad';
        end if;
        if i >= cp then
          removed[sa[top]] := false; removed[sb[top]] := false;
          occ[keys[sa[top]] + 1] := 1; occ[keys[sb[top]] + 1] := 1;
        end if;
        top := top - 1;
        n_rewind := n_rewind + 1;
      elsif kind = 'h' then
        n_sniff := n_sniff + 1;
      elsif kind = 'z' then
        n_zoomies := n_zoomies + 1;
      else
        raise exception 'bad';
      end if;
    end loop;
  exception when others then
    raise exception 'That pile didn''t add up.';
  end;
  trace := coalesce(st[1:top], '{}');
end;
$$;
revoke execute on function public.bone_replay(public.bone_runs, jsonb) from public, anon, authenticated;

create or replace function public.bone_reshuffle(p_shape text, p_faces int[], p_removed boolean[], p_seed bigint)
returns int[]
language plpgsql
immutable
security definer set search_path = public
as $$
declare
  keys int[] := public.bone_keys(p_shape);
  idx int[] := '{}';
  g int[] := '{}';
  m int;
  s bigint;
  j int;
  t int;
  out int[];
  occ int[];
  fl int[] := '{}';
  a int;
  b int;
begin
  for i in 1 .. array_length(keys, 1) loop
    if not coalesce(p_removed[i], false) then
      idx := idx || i;
    end if;
  end loop;
  m := coalesce(array_length(idx, 1), 0);
  if m < 2 then
    return p_faces;
  end if;
  for att in 1..20 loop
    s := public.bone_seed(p_seed * 7919 + att);
    g := '{}';
    for i in 1..m loop
      g := g || p_faces[idx[i]];
    end loop;
    for i in reverse m..2 loop
      s := public.bone_next(s);
      j := (s >> 16) % i + 1;
      t := g[i]; g[i] := g[j]; g[j] := t;
    end loop;
    out := p_faces;
    for i in 1..m loop
      out[idx[i]] := g[i];
    end loop;
    if public.bone_free_pair(keys, out, p_removed) is not null then
      return out;
    end if;
  end loop;
  -- Make the first two free tiles a pair: the other tile with the first's
  -- group (they come in pairs) swaps with the second.
  occ := public.bone_occ(keys, p_removed);
  for i in 1..m loop
    if public.bone_free(occ, keys[idx[i]]) then
      fl := fl || idx[i];
    end if;
  end loop;
  if coalesce(array_length(fl, 1), 0) < 2 then
    return out;
  end if;
  a := fl[1];
  b := fl[2];
  if public.bone_group(out[a]) = public.bone_group(out[b]) then
    return out;
  end if;
  for i in 1..m loop
    if idx[i] <> a and idx[i] <> b and public.bone_group(out[idx[i]]) = public.bone_group(out[a]) then
      t := out[idx[i]]; out[idx[i]] := out[b]; out[b] := t;
      return out;
    end if;
  end loop;
  return out;
end;
$$;
revoke execute on function public.bone_reshuffle(text, int[], boolean[], bigint) from public, anon, authenticated;

-- Each pile's tile types.
create or replace function public.bone_day_piles(p_day date)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.bone_config;
  s bigint := public.bone_seed(public.bone_day_seed(p_day));
  ord text[] := array['doghouse', 'bone', 'paw'];
  j int;
  t text;
  out jsonb := '[]'::jsonb;
  v_shape text;
  v_lseed bigint;
begin
  select * into c from public.bone_config where id;
  for i in reverse 3..2 loop
    s := public.bone_next(s);
    j := (s >> 16) % i + 1;
    t := ord[i]; ord[i] := ord[j]; ord[j] := t;
  end loop;
  for lv in 1..3 loop
    -- Each pile's layout (0395): Easy one layer and some of a second, Medium
    -- two and some of a third, Hard the tall shape's four and some of its
    -- fifth. Which spots get the extra tile comes from the day, so the
    -- layout is new every day and the same for everyone.
    v_lseed := ((public.bone_day_seed(p_day) + lv * 1000003) % 1000000000 + 1000000000) % 1000000000;
    v_shape := ord[lv] || case when lv < 3 then ':' || lv else '+:4' end || '~' || v_lseed;
    out := out || jsonb_build_array(jsonb_build_object(
      'level', lv,
      'shape', v_shape,
      'seed', v_lseed,
      'time_s', case lv when 1 then c.time_1_s when 2 then c.time_2_s else c.time_s end,
      'types', public.bone_types_for(lv),
      'tiles', jsonb_array_length(public.bone_layout(v_shape))));
  end loop;
  return out;
end;
$$;
revoke execute on function public.bone_day_piles(date) from public, anon, authenticated;

-- The app says which set it draws (p_set); an older one is asked to update.
drop function if exists public.bone_start(date, text, text, int);
create or replace function public.bone_start(p_day date, p_mode text, p_shape text default null, p_level int default null, p_set int default 1)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := public.bone_caller(p_day);
  c public.bone_config;
  v_shape text;
  v_seed bigint;
  v_faces int[];
  v_id bigint;
  v_level int;
  v_time int;
  v_types int;
  pile jsonb;
  x record;
begin
  select * into c from public.bone_config where id;
  if not c.enabled then
    raise exception 'Bone Pile is closed right now.';
  end if;
  -- An app from before 0394 draws nine pictures and matches only equal
  -- faces, so it can't play the 34-tile set.
  if coalesce(p_set, 1) < 2 then
    raise exception 'Update Hound to play Bone Pile''s new tiles.';
  end if;
  if p_mode is null or p_mode not in ('today', 'free') then
    raise exception 'Pick today''s pile or free play.';
  end if;
  for x in select r.id from public.bone_runs r where r.user_id = me and r.finished_at is null loop
    perform public.bone_close_run(x.id);
  end loop;
  v_time := c.time_s;
  v_types := public.bone_types_for(3);
  if p_mode = 'today' then
    v_level := coalesce(p_level, public.bone_next_level(me, p_day));
    if v_level not between 1 and 3 then
      raise exception 'Pick pile 1, 2 or 3.';
    end if;
    if v_level > 1 and not exists (select 1 from public.bone_runs r where r.user_id = me and r.day = p_day and r.mode = 'today'
                                     and r.level = v_level - 1 and r.finished_at is not null) then
      raise exception 'Play pile % first.', v_level - 1;
    end if;
    select p into pile from jsonb_array_elements(public.bone_day_piles(p_day)) p where (p ->> 'level')::int = v_level;
    v_shape := pile ->> 'shape';
    -- A fresh deal every start (0395; Steve: "it reshuffles ... each time a
    -- new start occurs"): the day's layout, new tiles. Every deal clears.
    v_seed := floor(random() * 2147483647)::bigint;
    v_time := (pile ->> 'time_s')::int;
    v_types := (pile ->> 'types')::int;
  else
    if p_shape is not null and public.bone_shape_map(p_shape) is null then
      raise exception 'That pile shape doesn''t exist.';
    end if;
    v_shape := coalesce(p_shape, (array['doghouse', 'bone', 'paw'])[1 + floor(random() * 3)::int]);
    v_seed := floor(random() * 2147483647)::bigint;
    -- Free play's full shapes are the tall ones (0395).
    if position(':' in v_shape) = 0 and right(v_shape, 1) <> '+' then
      v_shape := v_shape || '+';
    end if;
  end if;
  v_faces := public.bone_deal(v_shape, v_seed, v_types);
  insert into public.bone_runs (user_id, day, mode, shape, seed, faces, removed, base_s, time_s, rules, level, tile_set)
    values (me, p_day, p_mode, v_shape, v_seed, v_faces, array_fill(false, array[array_length(v_faces, 1)]), v_time, v_time,
            jsonb_build_object('time_s', v_time, 'combo_s', c.combo_s, 'pair_pts', c.pair_pts, 'combo_cap', c.combo_cap,
              'sec_pts', c.sec_pts, 'zoomies_s', c.zoomies_s, 'golden_s', c.golden_s, 'types', v_types), v_level, 2)
    returning id into v_id;
  return jsonb_build_object('run', v_id, 'shape', v_shape, 'seed', v_seed, 'cells', public.bone_layout(v_shape),
    'faces', to_jsonb(v_faces), 'time_s', v_time, 'level', v_level, 'bag', public.bone_bag(me, p_day),
    'set', 2, 'types', v_types);
end;
$$;
revoke execute on function public.bone_start(date, text, text, int, int) from public, anon;

create or replace function public.admin_bone_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.bone_config;
  today date := current_date;
  ws date := date_trunc('week', current_date)::date;
  since timestamptz := now() - interval '7 days';
begin
  if not coalesce((select p.is_admin from public.profiles p where p.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.bone_config where id;
  return (
    with runs as (
      select r.* from public.bone_runs r where not public.is_test_account(r.user_id)
    )
    select jsonb_build_object(
      'config', jsonb_build_object('enabled', c.enabled, 'time_s', c.time_s, 'time_1_s', c.time_1_s, 'time_2_s', c.time_2_s, 'combo_s', c.combo_s, 'pair_pts', c.pair_pts,
        'combo_cap', c.combo_cap, 'sec_pts', c.sec_pts, 'sniff_per', c.sniff_per, 'dig_per', c.dig_per, 'rewind_per', c.rewind_per,
        'fetch_per', c.fetch_per, 'zoomies_at', c.zoomies_at, 'max_each', c.max_each, 'zoomies_s', c.zoomies_s,
        'golden_prices', to_jsonb(c.golden_prices), 'golden_s', c.golden_s, 'pack_goal', c.pack_goal, 'pushes', c.pushes,
        'types_1', c.types_1, 'types_2', c.types_2, 'types_3', c.types_3),
      'shape_today', (select p ->> 'shape' from jsonb_array_elements(public.bone_day_piles(today)) p where (p ->> 'level')::int = 3),
      -- Each of today's piles: who played it, cleared it, and the average best.
      'piles_today', (select jsonb_agg(p || jsonb_build_object(
          'players', (select count(distinct x.user_id) from runs x where x.day = today and x.mode = 'today' and x.level = (p ->> 'level')::int and x.finished_at is not null),
          'cleared', (select count(distinct x.user_id) from runs x where x.day = today and x.mode = 'today' and x.level = (p ->> 'level')::int and x.cleared),
          'avg', (select coalesce(round(avg(q.s)), 0) from (select max(x.score) as s from runs x where x.day = today and x.mode = 'today'
                    and x.level = (p ->> 'level')::int and x.finished_at is not null group by x.user_id) q))
        order by (p ->> 'level')::int) from jsonb_array_elements(public.bone_day_piles(today)) p),
      -- The last 7 days: of those who played pile 1, how many went on to 2 and 3.
      'went_on_7d', (select jsonb_build_object(
          'p1', count(*) filter (where q.l1), 'p2', count(*) filter (where q.l2), 'p3', count(*) filter (where q.l3))
        from (select x.user_id, x.day, bool_or(x.level = 1) as l1, bool_or(x.level = 2) as l2, bool_or(x.level = 3) as l3
              from runs x where x.mode = 'today' and x.finished_at is not null and x.day > today - 7 group by x.user_id, x.day) q),
      -- Today's runs on the 34-tile set (0394) and on the nine pictures before it.
      'runs_new_set_today', (select count(*) from runs x where x.day = today and x.tile_set >= 2),
      'players_today', (select count(distinct x.user_id) from runs x where x.day = today),
      'players_week', (select count(distinct x.user_id) from runs x where x.day >= ws),
      'players_ever', (select count(distinct x.user_id) from runs x),
      'runs_today', (select count(*) from runs x where x.day = today and x.finished_at is not null),
      'cleared_today', (select count(*) from runs x where x.day = today and x.cleared),
      'free_runs_7d', (select count(*) from runs x where x.started_at >= since and x.mode = 'free'),
      'avg_score_today', (select coalesce(round(avg(x.score)), 0) from runs x where x.day = today and x.mode = 'today' and x.finished_at is not null),
      'best_score_today', (select coalesce(max(x.score), 0) from runs x where x.day = today and x.mode = 'today'),
      'pairs_week', (select coalesce(sum(x.pairs), 0) from runs x where x.day >= ws and x.finished_at is not null),
      'specials_7d', (select jsonb_build_object(
                        'sniff', coalesce(sum((x.used ->> 'sniff')::int), 0), 'dig', coalesce(sum((x.used ->> 'dig')::int), 0),
                        'rewind', coalesce(sum((x.used ->> 'rewind')::int), 0), 'fetch', coalesce(sum((x.used ->> 'fetch')::int), 0),
                        'zoomies', coalesce(sum((x.used ->> 'zoomies')::int), 0), 'gift_digs', coalesce(sum(x.gift_used), 0),
                        'people', count(distinct x.user_id) filter (where x.used <> '{}'::jsonb and x.used::text ~ '[1-9]'))
                      from runs x where x.started_at >= since),
      'golden_7d', (select coalesce(sum(x.golden), 0) from runs x where x.started_at >= since),
      'golden_people_7d', (select count(distinct x.user_id) from runs x where x.started_at >= since and x.golden > 0),
      'golden_bones_7d', (select coalesce(sum(x.golden_bones), 0) from runs x where x.started_at >= since),
      'asks_7d', (select count(*) from public.bone_asks a where a.created_at >= since and not public.is_test_account(a.user_id)),
      'gifts_7d', (select count(*) from public.bone_asks a where a.given_at >= since and not public.is_test_account(a.user_id)),
      'waves_7d', (select count(*) from public.bone_waves w where w.created_at >= since and not public.is_test_account(w.from_id)),
      'dares_7d', (select count(*) from public.bone_dares d where d.created_at >= since and not public.is_test_account(d.from_id)),
      'pass_pushes_7d', (select count(*) from public.daily_push_log l where l.kind = 'bone_pass' and l.sent_at >= since),
      'push_opens_7d', (select count(*) from public.daily_push_log l where l.kind like 'bone_%' and l.sent_at >= since and l.opened_at is not null),
      'packs_week', coalesce((
        select jsonb_agg(jsonb_build_object('club_id', p.club_id, 'name', p.name, 'pairs', p.pairs, 'cleared', p.pairs >= c.pack_goal)
               order by p.pairs desc)
        from (select m.club_id, cl.name, sum(x.pairs)::int as pairs
              from runs x join public.club_members m on m.user_id = x.user_id join public.clubs cl on cl.id = m.club_id
              where x.day between ws and ws + 6 and x.finished_at is not null and cl.removed_at is null
              group by m.club_id, cl.name having sum(x.pairs) > 0
              order by sum(x.pairs) desc limit 10) p), '[]'::jsonb),
      'packs_cleared_week', (select count(*) from (
        select m.club_id from runs x join public.club_members m on m.user_id = x.user_id
        where x.day between ws and ws + 6 and x.finished_at is not null
        group by m.club_id having sum(x.pairs) >= c.pack_goal) q))
  );
end;
$$;
revoke execute on function public.admin_bone_overview() from public, anon;

create or replace function public.admin_set_bone_config(p jsonb)
returns void
language plpgsql
security definer set search_path = public
as $$
declare
  k text;
  v numeric;
  cur public.bone_config;
  nw public.bone_config;
begin
  if not coalesce((select pr.is_admin from public.profiles pr where pr.id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'Nothing to change.';
  end if;
  for k in select jsonb_object_keys(p) loop
    if k in ('enabled', 'pushes') then
      if jsonb_typeof(p -> k) <> 'boolean' then raise exception 'On or off.'; end if;
    elsif k = 'golden_prices' then
      if jsonb_typeof(p -> k) <> 'array' or jsonb_array_length(p -> k) > 10
         or exists (select 1 from jsonb_array_elements(p -> k) e
                    where jsonb_typeof(e) <> 'number' or e::text::numeric < 0 or e::text::numeric > 100000
                       or e::text::numeric <> floor(e::text::numeric)) then
        raise exception 'Golden Bone prices are up to 10 whole numbers of Bones.';
      end if;
    elsif k in ('types_1', 'types_2', 'types_3') then
      if jsonb_typeof(p -> k) <> 'number' or (p ->> k)::numeric <> floor((p ->> k)::numeric) or (p ->> k)::numeric not between 9 and 36 then
        raise exception 'Tile types are a whole number from 9 to 36.';
      end if;
    elsif k in ('time_s', 'time_1_s', 'time_2_s', 'combo_s', 'pair_pts', 'combo_cap', 'sec_pts', 'sniff_per', 'dig_per', 'rewind_per', 'fetch_per',
                'zoomies_at', 'max_each', 'zoomies_s', 'golden_s', 'pack_goal') then
      if jsonb_typeof(p -> k) <> 'number' then raise exception 'Enter a whole number for %.', k; end if;
      v := (p ->> k)::numeric;
      if v <> floor(v) or v < 0 or v > 1000000 then raise exception 'Enter a whole number for %.', k; end if;
    else
      raise exception 'Unknown setting %.', k;
    end if;
  end loop;
  select * into cur from public.bone_config where id;
  nw := jsonb_populate_record(cur, p);
  update public.bone_config set
    enabled = nw.enabled, time_s = nw.time_s, time_1_s = nw.time_1_s, time_2_s = nw.time_2_s, combo_s = nw.combo_s, pair_pts = nw.pair_pts, combo_cap = nw.combo_cap,
    sec_pts = nw.sec_pts, sniff_per = nw.sniff_per, dig_per = nw.dig_per, rewind_per = nw.rewind_per, fetch_per = nw.fetch_per,
    zoomies_at = nw.zoomies_at, max_each = nw.max_each, zoomies_s = nw.zoomies_s, golden_prices = nw.golden_prices,
    golden_s = nw.golden_s, pack_goal = nw.pack_goal, pushes = nw.pushes,
    types_1 = nw.types_1, types_2 = nw.types_2, types_3 = nw.types_3, updated_at = now()
  where id;
end;
$$;
revoke execute on function public.admin_set_bone_config(jsonb) from public, anon;

-- Today's piles start over on the new tiles (Steve: "start it as of today
-- and redo any existing games today"): today's runs on the old set go, and
-- the Bones spent on Golden Bones in them go back. A day either side of UTC
-- covers everyone's today; nothing before today (Dec 13) is touched. Run
-- once, below; returns how many runs it took off.
create or replace function public.bone_redo_old_set_today()
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  n int;
begin
  update public.profiles p set bones_balance = p.bones_balance + g.bones
  from (
    select r.user_id, sum(r.golden_bones)::int as bones
    from public.bone_runs r
    where r.mode = 'today' and r.tile_set < 2 and r.day >= greatest(current_date - 1, date '2026-12-13')
    group by r.user_id having sum(r.golden_bones) > 0
  ) g
  where p.id = g.user_id;
  delete from public.bone_runs r
  where r.mode = 'today' and r.tile_set < 2 and r.day >= greatest(current_date - 1, date '2026-12-13');
  get diagnostics n = row_count;
  return n;
end;
$$;
revoke execute on function public.bone_redo_old_set_today() from public, anon, authenticated;

select public.bone_redo_old_set_today();
