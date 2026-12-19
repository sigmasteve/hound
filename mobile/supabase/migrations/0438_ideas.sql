-- Ideas for Hound (Steve, Dec 2026: "I want to create a mechanism to ask for
-- feedback on what features or capabilities the users would like to see
-- within hound"; "Build both", the Id1-Id6 row of the design canvas).
--
-- A board inside the app: anyone suggests (one box and a topic), Steve
-- approves before anyone else sees it, people heart what they want, each
-- idea carries one of five labels, and when one ships everyone who hearted
-- it gets a push and the person who suggested it gets Bones. Once a month at
-- most, a one-tap question on Today ("What should Hound build next?").
--
--   idea_config        the switch, the Bones for a shipped idea, its push
--   ideas              a suggestion; approved_at null = waiting for Steve
--   idea_votes         one heart per idea per person
--   idea_questions     the monthly question and its options
--   idea_answers       one answer per question per person
--   idea_taps          what people opened and tapped, for Admin
--   idea_moments       a shipped idea's moment for the one who suggested it

create table if not exists public.idea_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  ship_bones int not null default 250 check (ship_bones between 0 and 5000),
  ship_push boolean not null default true,
  per_day int not null default 5 check (per_day between 1 and 50),
  updated_at timestamptz not null default now()
);
insert into public.idea_config (id) values (true) on conflict do nothing;
alter table public.idea_config enable row level security;
revoke all on public.idea_config from anon, authenticated;

create table if not exists public.ideas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  body text not null check (char_length(body) between 3 and 280),
  -- A short title Steve can set; the board shows the body when it's null.
  title text check (title is null or char_length(title) between 3 and 80),
  topic text not null check (topic in ('game', 'move', 'fasting', 'friends', 'hound', 'broken')),
  -- 'bug' is a "Something's broken" report: Steve's, never on the board.
  status text not null default 'new'
    check (status in ('new', 'thinking', 'planned', 'building', 'shipped', 'bug', 'hidden')),
  approved_at timestamptz,
  merged_into uuid references public.ideas (id) on delete set null,
  reply text check (reply is null or char_length(reply) <= 400),
  reply_at timestamptz,
  game text,
  shipped_at timestamptz,
  paid_bones int not null default 0,
  created_at timestamptz not null default now()
);
create index if not exists ideas_board on public.ideas (status) where approved_at is not null and merged_into is null;
create index if not exists ideas_user on public.ideas (user_id, created_at desc);
alter table public.ideas enable row level security;
revoke all on public.ideas from anon, authenticated;

create table if not exists public.idea_votes (
  idea_id uuid not null references public.ideas (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (idea_id, user_id)
);
create index if not exists idea_votes_user on public.idea_votes (user_id);
alter table public.idea_votes enable row level security;
revoke all on public.idea_votes from anon, authenticated;

create table if not exists public.idea_questions (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(text) between 3 and 120),
  options jsonb not null check (jsonb_typeof(options) = 'array' and jsonb_array_length(options) between 2 and 4),
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_at timestamptz not null default now()
);
alter table public.idea_questions enable row level security;
revoke all on public.idea_questions from anon, authenticated;

create table if not exists public.idea_answers (
  question_id uuid not null references public.idea_questions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  option int not null check (option between 0 and 3),
  created_at timestamptz not null default now(),
  primary key (question_id, user_id)
);
alter table public.idea_answers enable row level security;
revoke all on public.idea_answers from anon, authenticated;

create table if not exists public.idea_taps (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null default (now() at time zone 'utc')::date,
  action text not null,
  n int not null default 1,
  primary key (user_id, day, action)
);
alter table public.idea_taps enable row level security;
revoke all on public.idea_taps from anon, authenticated;

create table if not exists public.idea_moments (
  idea_id uuid primary key references public.ideas (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  bones int not null default 0,
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
alter table public.idea_moments enable row level security;
revoke all on public.idea_moments from anon, authenticated;

-- ── Reading the board ──

create or replace function public.idea_hearts(p_idea uuid)
returns int
language sql
stable
security definer set search_path = public
as $$
  select count(*)::int from public.idea_votes v where v.idea_id = p_idea;
$$;
revoke execute on function public.idea_hearts(uuid) from public, anon, authenticated;

create or replace function public.idea_json(p_viewer uuid, i public.ideas)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'id', i.id,
    'title', coalesce(i.title, i.body),
    'body', i.body,
    'topic', i.topic,
    'game', i.game,
    'status', case when i.approved_at is null and i.status <> 'bug' then 'waiting' else i.status end,
    'hearts', public.idea_hearts(i.id),
    'voted', exists (select 1 from public.idea_votes v where v.idea_id = i.id and v.user_id = p_viewer),
    'mine', i.user_id = p_viewer,
    'by', coalesce(public.board_username(i.user_id), public.board_name(p_viewer, i.user_id)),
    'reply', i.reply,
    'reply_at', i.reply_at,
    'created_at', i.created_at,
    'shipped_at', i.shipped_at,
    -- Up to three friends who want it, by first name.
    'friends', coalesce((
      select jsonb_agg(f.n) from (
        select split_part(coalesce(nullif(btrim(p.name), ''), p.username, 'A friend'), ' ', 1) as n
        from public.idea_votes v
        join public.profiles p on p.id = v.user_id
        join public.friendships fr on fr.status = 'accepted'
          and ((fr.requester_id = p_viewer and fr.recipient_id = v.user_id)
            or (fr.recipient_id = p_viewer and fr.requester_id = v.user_id))
        where v.idea_id = i.id
        order by v.created_at desc limit 3) f), '[]'::jsonb));
$$;
revoke execute on function public.idea_json(uuid, public.ideas) from public, anon, authenticated;

-- The board: 'top' (most hearts), 'new' (newest) or 'shipped'. Plus your own
-- ideas that aren't on it yet (waiting for Steve, or a broken-thing report).
create or replace function public.ideas_board(p_tab text default 'top')
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.idea_config;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into c from public.idea_config;
  return jsonb_build_object(
    'enabled', c.enabled,
    'ideas', coalesce((
      select jsonb_agg(public.idea_json(me, x) order by
               case when p_tab = 'new' then extract(epoch from x.approved_at) else 0 end desc,
               case when p_tab = 'shipped' then extract(epoch from x.shipped_at) else 0 end desc,
               public.idea_hearts(x.id) desc, x.approved_at desc)
      from (select i.* from public.ideas i
            where i.approved_at is not null and i.merged_into is null
              and i.status not in ('hidden', 'bug')
              and case when p_tab = 'shipped' then i.status = 'shipped' else i.status <> 'shipped' end
            order by case when p_tab = 'new' then i.approved_at end desc nulls last,
                     public.idea_hearts(i.id) desc
            limit 100) x), '[]'::jsonb),
    'mine', coalesce((
      select jsonb_agg(public.idea_json(me, i) order by i.created_at desc)
      from public.ideas i
      where i.user_id = me and i.merged_into is null and i.status <> 'hidden'
        and (i.approved_at is null)), '[]'::jsonb));
end;
$$;
revoke execute on function public.ideas_board(text) from public, anon;
grant execute on function public.ideas_board(text) to authenticated;

-- Ideas like the one being typed, so people heart one instead of adding a copy.
create or replace function public.idea_similar(p_text text)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  with words as (
    select distinct lower(w) as w
    from regexp_split_to_table(coalesce(p_text, ''), '[^[:alnum:]]+') w
    where char_length(w) >= 4
      and lower(w) not in ('that', 'this', 'with', 'have', 'would', 'could', 'should', 'like', 'want',
                           'hound', 'there', 'their', 'when', 'what', 'make', 'from', 'more', 'some')
  ), hits as (
    select i.id, (select count(*) from words where i.body ilike '%' || words.w || '%'
                                            or coalesce(i.title, '') ilike '%' || words.w || '%') as score,
           public.idea_hearts(i.id) as hearts
    from public.ideas i
    where i.approved_at is not null and i.merged_into is null and i.status not in ('hidden', 'bug')
  ), top3 as (
    select * from hits where score >= 1 order by score desc, hearts desc limit 3
  )
  select coalesce(jsonb_agg(public.idea_json(auth.uid(), i) order by t.score desc, t.hearts desc), '[]'::jsonb)
  from top3 t join public.ideas i on i.id = t.id;
$$;
revoke execute on function public.idea_similar(text) from public, anon;
grant execute on function public.idea_similar(text) to authenticated;

-- Suggest. A "Something's broken" report goes to Steve as a bug, never onto
-- the board. Your own heart is on your idea from the start.
create or replace function public.idea_submit(p_body text, p_topic text, p_game text default null)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  c public.idea_config;
  t text;
  v_id uuid;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into c from public.idea_config;
  if not c.enabled then raise exception 'Ideas are closed right now.'; end if;
  if p_topic not in ('game', 'move', 'fasting', 'friends', 'hound', 'broken') then raise exception 'Pick what it''s about.'; end if;
  if char_length(trim(coalesce(p_body, ''))) < 3 then raise exception 'Say a little more.'; end if;
  if char_length(trim(p_body)) > 280 then raise exception 'Keep it under 280 characters.'; end if;
  if (select count(*) from public.ideas where user_id = me and created_at > now() - interval '1 day') >= c.per_day then
    raise exception 'That''s plenty for today. Thank you! Try again tomorrow.';
  end if;
  t := public.social_clean(p_body);
  insert into public.ideas (user_id, body, topic, game, status)
    values (me, t, p_topic, nullif(btrim(coalesce(p_game, '')), ''), case when p_topic = 'broken' then 'bug' else 'new' end)
    returning id into v_id;
  if p_topic <> 'broken' then
    insert into public.idea_votes (idea_id, user_id) values (v_id, me) on conflict do nothing;
  end if;
  perform public.note_idea('submit');
  return jsonb_build_object('id', v_id, 'bug', p_topic = 'broken');
end;
$$;
revoke execute on function public.idea_submit(text, text, text) from public, anon;
grant execute on function public.idea_submit(text, text, text) to authenticated;

create or replace function public.idea_vote(p_idea uuid, p_on boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not exists (select 1 from public.ideas i where i.id = p_idea and i.approved_at is not null
                   and i.merged_into is null and i.status not in ('hidden', 'bug')) then
    raise exception 'That idea isn''t on the board.';
  end if;
  if p_on then
    insert into public.idea_votes (idea_id, user_id) values (p_idea, me) on conflict do nothing;
  else
    delete from public.idea_votes where idea_id = p_idea and user_id = me;
  end if;
  return jsonb_build_object('hearts', public.idea_hearts(p_idea), 'voted', p_on);
end;
$$;
revoke execute on function public.idea_vote(uuid, boolean) from public, anon;
grant execute on function public.idea_vote(uuid, boolean) to authenticated;

create or replace function public.note_idea(p_action text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  if p_action not in ('board', 'suggest_open', 'submit', 'detail', 'question_seen', 'question_close',
                      'moment_seen', 'moment_try', 'moment_share', 'howto_bulb', 'push_open') then
    return;
  end if;
  insert into public.idea_taps (user_id, day, action) values (auth.uid(), (now() at time zone 'utc')::date, p_action)
  on conflict (user_id, day, action) do update set n = public.idea_taps.n + 1;
end;
$$;
revoke execute on function public.note_idea(text) from public, anon;
grant execute on function public.note_idea(text) to authenticated;

-- ── Today: the monthly question, and your idea shipping ──

create or replace function public.idea_question_results(p_q uuid)
returns jsonb
language sql
stable
security definer set search_path = public
as $$
  select jsonb_build_object(
    'total', (select count(*) from public.idea_answers a where a.question_id = p_q and not public.is_test_account(a.user_id)),
    'counts', (select coalesce(jsonb_agg(coalesce(n, 0) order by o), '[]'::jsonb)
               from generate_series(0, (select jsonb_array_length(q.options) - 1 from public.idea_questions q where q.id = p_q)) o
               left join (select a.option, count(*)::int n from public.idea_answers a
                          where a.question_id = p_q and not public.is_test_account(a.user_id) group by a.option) x on x.option = o));
$$;
revoke execute on function public.idea_question_results(uuid) from public, anon, authenticated;

-- What Today shows: your shipped idea's moment first, else the running
-- question (with the results once you've answered).
create or replace function public.ideas_today()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  q public.idea_questions;
  mine int;
  m record;
begin
  if me is null then return '{}'::jsonb; end if;
  if not (select enabled from public.idea_config) then return '{}'::jsonb; end if;
  select mo.idea_id, mo.bones, coalesce(i.title, i.body) as title, public.idea_hearts(i.id) as hearts
    into m
    from public.idea_moments mo join public.ideas i on i.id = mo.idea_id
    where mo.user_id = me and mo.seen_at is null
    order by mo.created_at desc limit 1;
  if found then
    return jsonb_build_object('moment', jsonb_build_object('id', m.idea_id, 'title', m.title, 'bones', m.bones, 'hearts', m.hearts));
  end if;
  select * into q from public.idea_questions where starts_at <= now() and ends_at > now()
    order by starts_at desc limit 1;
  if not found then return '{}'::jsonb; end if;
  select a.option into mine from public.idea_answers a where a.question_id = q.id and a.user_id = me;
  return jsonb_build_object('question', jsonb_build_object(
    'id', q.id, 'text', q.text, 'options', q.options, 'answer', mine,
    'results', case when mine is null then null else public.idea_question_results(q.id) end));
end;
$$;
revoke execute on function public.ideas_today() from public, anon;
grant execute on function public.ideas_today() to authenticated;

create or replace function public.idea_answer(p_question uuid, p_option int)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
  q public.idea_questions;
begin
  if me is null then raise exception 'Sign in first.'; end if;
  select * into q from public.idea_questions where id = p_question and starts_at <= now() and ends_at > now();
  if not found then raise exception 'That question has closed.'; end if;
  if p_option < 0 or p_option >= jsonb_array_length(q.options) then raise exception 'Pick one of the answers.'; end if;
  insert into public.idea_answers (question_id, user_id, option) values (p_question, me, p_option)
    on conflict (question_id, user_id) do nothing;
  return jsonb_build_object('answer', (select option from public.idea_answers where question_id = p_question and user_id = me),
                            'results', public.idea_question_results(p_question));
end;
$$;
revoke execute on function public.idea_answer(uuid, int) from public, anon;
grant execute on function public.idea_answer(uuid, int) to authenticated;

create or replace function public.idea_moment_seen(p_idea uuid)
returns void
language sql
security definer set search_path = public
as $$
  update public.idea_moments set seen_at = now() where idea_id = p_idea and user_id = auth.uid() and seen_at is null;
$$;
revoke execute on function public.idea_moment_seen(uuid) from public, anon;
grant execute on function public.idea_moment_seen(uuid) to authenticated;

-- ── Shipping: Bones to whoever suggested it, a push to everyone who hearted ──

create or replace function public.idea_push(p_user uuid, p_title text, p_body text, p_data jsonb)
returns boolean
language plpgsql
security definer set search_path = public
as $$
begin
  if public.is_test_account(p_user) then return false; end if;
  if not coalesce((select p.alert_news_push_enabled from public.profiles p where p.id = p_user), true) then return false; end if;
  begin
    perform net.http_post(
      url := public.edge_function_url('send-board-push'),
      headers := jsonb_build_object(
        'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key'),
        'Content-Type', 'application/json'),
      body := jsonb_build_object('recipient_id', p_user, 'title', p_title, 'body', p_body,
        'data', coalesce(p_data, '{}'::jsonb)));
  exception when others then
    null;
  end;
  return true;
end;
$$;
revoke execute on function public.idea_push(uuid, text, text, jsonb) from public, anon, authenticated;

create or replace function public.idea_ship(p_idea uuid)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  c public.idea_config;
  i public.ideas;
  v_title text;
  n int := 0;
  r record;
begin
  select * into c from public.idea_config;
  select * into i from public.ideas where id = p_idea for update;
  if not found or i.shipped_at is not null then return 0; end if;
  update public.ideas set shipped_at = now(), status = 'shipped' where id = p_idea;
  v_title := coalesce(i.title, i.body);
  if not public.is_test_account(i.user_id) and c.ship_bones > 0 then
    update public.profiles set bones_balance = bones_balance + c.ship_bones where id = i.user_id;
    insert into public.activity_events (user_id, kind, score_points, xp_points, bones_points)
      values (i.user_id, 'idea_shipped', 0, 0, c.ship_bones);
    update public.ideas set paid_bones = c.ship_bones where id = p_idea;
  end if;
  insert into public.idea_moments (idea_id, user_id, bones)
    values (p_idea, i.user_id, case when public.is_test_account(i.user_id) then 0 else c.ship_bones end)
    on conflict do nothing;
  if c.ship_push then
    for r in select v.user_id from public.idea_votes v where v.idea_id = p_idea loop
      if public.idea_push(r.user_id,
           'You asked for it: ' || left(v_title, 60) || case when char_length(v_title) > 60 then '…' else '' end,
           case when r.user_id = i.user_id then 'Your idea is in Hound now. Thank you!' else 'It''s in Hound now. Thanks for the heart.' end,
           jsonb_build_object('type', 'ideas', 'idea_id', p_idea)) then
        n := n + 1;
      end if;
    end loop;
  end if;
  return n;
end;
$$;
revoke execute on function public.idea_ship(uuid) from public, anon, authenticated;

-- ── Admin ──

create or replace function public.admin_ideas_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.idea_config;
  wk timestamptz := now() - interval '7 days';
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.idea_config;
  return jsonb_build_object(
    'config', to_jsonb(c) - 'id',
    'week', jsonb_build_object(
      'ideas', (select count(*) from public.ideas i where i.created_at > wk and not public.is_test_account(i.user_id)),
      'people', (select count(distinct i.user_id) from public.ideas i where i.created_at > wk and not public.is_test_account(i.user_id)),
      'hearts', (select count(*) from public.idea_votes v where v.created_at > wk and not public.is_test_account(v.user_id)),
      'answers', (select count(*) from public.idea_answers a where a.created_at > wk and not public.is_test_account(a.user_id))),
    'totals', jsonb_build_object(
      'ideas', (select count(*) from public.ideas i where i.status <> 'bug' and not public.is_test_account(i.user_id)),
      'on_board', (select count(*) from public.ideas i where i.approved_at is not null and i.merged_into is null and i.status not in ('hidden', 'bug')),
      'shipped', (select count(*) from public.ideas i where i.status = 'shipped'),
      'bugs', (select count(*) from public.ideas i where i.status = 'bug'),
      'voters', (select count(distinct v.user_id) from public.idea_votes v where not public.is_test_account(v.user_id))),
    -- Waiting for Steve: new suggestions and broken-thing reports.
    'waiting', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'body', i.body, 'topic', i.topic, 'game', i.game,
               'bug', i.status = 'bug', 'by', coalesce(public.board_username(i.user_id), p.name),
               'user_id', i.user_id, 'created_at', i.created_at) order by i.created_at)
      from public.ideas i join public.profiles p on p.id = i.user_id
      where i.approved_at is null and i.merged_into is null and i.status in ('new', 'bug')), '[]'::jsonb),
    -- The board, each idea's hearts split by who's asking: everyone, active
    -- this week, new this month.
    'board', coalesce((
      select jsonb_agg(x order by (x->>'hearts')::int desc) from (
        select jsonb_build_object('id', i.id, 'title', coalesce(i.title, i.body), 'body', i.body, 'topic', i.topic,
          'status', i.status, 'reply', i.reply, 'shipped_at', i.shipped_at, 'created_at', i.created_at,
          'hearts', count(v.user_id) filter (where not public.is_test_account(v.user_id)),
          'active', count(v.user_id) filter (where p.last_active_at > now() - interval '7 days' and not public.is_test_account(v.user_id)),
          'new', count(v.user_id) filter (where p.created_at > now() - interval '30 days' and not public.is_test_account(v.user_id))) x
        from public.ideas i
        left join public.idea_votes v on v.idea_id = i.id
        left join public.profiles p on p.id = v.user_id
        where i.approved_at is not null and i.merged_into is null and i.status not in ('hidden', 'bug')
        group by i.id) s), '[]'::jsonb),
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object('id', q.id, 'text', q.text, 'options', q.options,
               'starts_at', q.starts_at, 'ends_at', q.ends_at, 'live', q.starts_at <= now() and q.ends_at > now(),
               'results', public.idea_question_results(q.id)) order by q.starts_at desc)
      from (select * from public.idea_questions order by starts_at desc limit 6) q), '[]'::jsonb),
    'taps', coalesce((
      select jsonb_object_agg(t.action, jsonb_build_object('n', t.n, 'people', t.people))
      from (select action, sum(n)::int as n, count(distinct user_id)::int as people from public.idea_taps
            where day > (now() at time zone 'utc')::date - 30 and not public.is_test_account(user_id)
            group by action) t), '{}'::jsonb),
    'bones_paid', (select coalesce(sum(paid_bones), 0) from public.ideas));
end;
$$;
revoke execute on function public.admin_ideas_overview() from public, anon;
grant execute on function public.admin_ideas_overview() to authenticated;

-- One idea: approve, label, title, reply, merge into another, hide.
create or replace function public.admin_idea_set(p_idea uuid, p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  i public.ideas;
  v_into uuid;
  pushed int := 0;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into i from public.ideas where id = p_idea;
  if not found then raise exception 'No such idea.'; end if;
  if p ? 'merge_into' then
    v_into := (p->>'merge_into')::uuid;
    if v_into = p_idea or not exists (select 1 from public.ideas where id = v_into and merged_into is null) then
      raise exception 'Pick another idea to merge into.';
    end if;
    insert into public.idea_votes (idea_id, user_id, created_at)
      select v_into, v.user_id, v.created_at from public.idea_votes v where v.idea_id = p_idea
      on conflict do nothing;
    insert into public.idea_votes (idea_id, user_id) values (v_into, i.user_id) on conflict do nothing;
    update public.ideas set merged_into = v_into, approved_at = coalesce(approved_at, now()) where id = p_idea;
    return jsonb_build_object('ok', true, 'merged', true);
  end if;
  if coalesce((p->>'approve')::boolean, false) and i.approved_at is null then
    update public.ideas set approved_at = now(), status = case when status = 'bug' then 'new' else status end where id = p_idea;
  end if;
  if p ? 'title' then
    update public.ideas set title = nullif(btrim(p->>'title'), '') where id = p_idea;
  end if;
  if p ? 'reply' then
    update public.ideas set reply = nullif(btrim(p->>'reply'), ''),
                            reply_at = case when nullif(btrim(p->>'reply'), '') is null then null else now() end
      where id = p_idea;
  end if;
  if p ? 'status' then
    if p->>'status' not in ('new', 'thinking', 'planned', 'building', 'shipped', 'hidden', 'bug') then
      raise exception 'Unknown label.';
    end if;
    if p->>'status' = 'shipped' then
      update public.ideas set approved_at = coalesce(approved_at, now()) where id = p_idea;
      pushed := public.idea_ship(p_idea);
    else
      update public.ideas set status = p->>'status',
        shipped_at = case when p->>'status' = 'shipped' then shipped_at else null end
        where id = p_idea;
    end if;
  end if;
  return jsonb_build_object('ok', true, 'pushed', pushed);
end;
$$;
revoke execute on function public.admin_idea_set(uuid, jsonb) from public, anon;
grant execute on function public.admin_idea_set(uuid, jsonb) to authenticated;

create or replace function public.admin_set_idea_config(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.idea_config set
    enabled = coalesce((p->>'enabled')::boolean, enabled),
    ship_bones = coalesce((p->>'ship_bones')::int, ship_bones),
    ship_push = coalesce((p->>'ship_push')::boolean, ship_push),
    per_day = coalesce((p->>'per_day')::int, per_day),
    updated_at = now()
  where id;
  return (select to_jsonb(c) - 'id' from public.idea_config c);
end;
$$;
revoke execute on function public.admin_set_idea_config(jsonb) from public, anon;
grant execute on function public.admin_set_idea_config(jsonb) to authenticated;

-- A new question ends any running one; it runs p_days (default 30).
create or replace function public.admin_idea_question(p_text text, p_options jsonb, p_days int default 30)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_id uuid;
  opts jsonb;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select coalesce(jsonb_agg(btrim(o)), '[]'::jsonb) into opts
    from jsonb_array_elements_text(coalesce(p_options, '[]'::jsonb)) o where btrim(o) <> '';
  if jsonb_array_length(opts) not between 2 and 4 then raise exception 'Give two to four answers.'; end if;
  update public.idea_questions set ends_at = now() where starts_at <= now() and ends_at > now();
  insert into public.idea_questions (text, options, ends_at)
    values (btrim(p_text), opts, now() + make_interval(days => greatest(1, least(coalesce(p_days, 30), 60))))
    returning id into v_id;
  return v_id;
end;
$$;
revoke execute on function public.admin_idea_question(text, jsonb, int) from public, anon;
grant execute on function public.admin_idea_question(text, jsonb, int) to authenticated;

create or replace function public.admin_idea_question_end(p_question uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.idea_questions set ends_at = now() where id = p_question and ends_at > now();
end;
$$;
revoke execute on function public.admin_idea_question_end(uuid) from public, anon;
grant execute on function public.admin_idea_question_end(uuid) to authenticated;
