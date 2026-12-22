-- 0460: Translate in chats (Steve, Dec 2026: "if there is a way for folks to
-- write in their native and we can translate to English, that would be
-- great"; Tr1-Tr5 on the design canvas; his picks: the phone's language,
-- offer Always translate after two taps, one-on-one, groups and club chats,
-- 200 a person a day, nothing changed in what's sent).
--
-- The phone guesses each message's language (src/together/langDetect.ts) and
-- puts a Translate under one that isn't in the reader's. The chat-translate
-- Edge Function does the translating with Claude (Admin's model, Haiku to
-- start) and keeps each translation, encrypted like the message, so the next
-- reader in that language gets it at once and free.
--
--   chat_translate_config   Admin's: on / off, translations a person a day,
--                           the model.
--   chat_translations       a message in one language: its source language
--                           and the words (body_enc, chat_encrypt).
--   chat_translate_uses     a person's day: made (counts to the limit),
--                           reused (already kept), tokens by model.
--   chat_translate_events   taps for Admin: translate, see original, the
--                           offer shown / yes / not now, Always on / off.
--   chat_members.auto_translate   Always translate, a person's own, a chat.
--
--   chat_translate_state(chat)            → { on, auto, left }
--   chat_set_auto_translate(chat, on)
--   note_chat_translate(kind)
--   chat_translate_need(user, ids, lang)  service only: what's kept, and the
--                                         words still to translate (at most
--                                         what's left today)
--   chat_translate_save(...)              service only: keeps them
--   admin_chat_translate_overview(), admin_set_chat_translate_config(p)

create table if not exists public.chat_translate_config (
  id boolean primary key default true check (id),
  enabled boolean not null default true,
  per_day int not null default 200 check (per_day between 0 and 5000),
  model text not null default 'claude-haiku-5-5' check (model in ('claude-haiku-5-5', 'claude-sonnet-5-5', 'claude-opus-5-5')),
  updated_at timestamptz not null default now()
);
insert into public.chat_translate_config (id) values (true) on conflict do nothing;
alter table public.chat_translate_config enable row level security;
revoke all on public.chat_translate_config from anon, authenticated;

create table if not exists public.chat_translations (
  message_id uuid not null references public.chat_messages (id) on delete cascade,
  lang text not null check (lang ~ '^[a-z]{2,3}$'),
  from_lang text check (from_lang ~ '^[a-z]{2,3}$'),
  body_enc bytea,
  model text,
  created_at timestamptz not null default now(),
  primary key (message_id, lang)
);
create index if not exists chat_translations_at on public.chat_translations (created_at desc);
alter table public.chat_translations enable row level security;
revoke all on public.chat_translations from anon, authenticated;

create table if not exists public.chat_translate_uses (
  user_id uuid not null references public.profiles (id) on delete cascade,
  day date not null,
  model text not null default '',
  made int not null default 0,
  reused int not null default 0,
  in_tok int not null default 0,
  out_tok int not null default 0,
  primary key (user_id, day, model)
);
alter table public.chat_translate_uses enable row level security;
revoke all on public.chat_translate_uses from anon, authenticated;

create table if not exists public.chat_translate_events (
  id bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('tap', 'original', 'offer_shown', 'offer_yes', 'offer_no', 'auto_on', 'auto_off', 'limit', 'lang_pick')),
  created_at timestamptz not null default now()
);
create index if not exists chat_translate_events_at on public.chat_translate_events (created_at desc);
alter table public.chat_translate_events enable row level security;
revoke all on public.chat_translate_events from anon, authenticated;

alter table public.chat_members add column if not exists auto_translate boolean not null default false;

-- Today's translations left for a person (UTC days).
create or replace function public.chat_translate_left(p_user uuid)
returns int
language sql
stable
security definer set search_path = public
as $$
  select greatest(0, (select per_day from public.chat_translate_config)
    - coalesce((select sum(made) from public.chat_translate_uses where user_id = p_user and day = (now() at time zone 'utc')::date), 0))::int;
$$;
revoke execute on function public.chat_translate_left(uuid) from public, anon, authenticated;

create or replace function public.chat_translate_state(p_chat uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not public.chat_is_member(p_chat, me) then raise exception 'That chat isn''t yours.'; end if;
  return jsonb_build_object(
    'on', (select enabled from public.chat_translate_config),
    'auto', coalesce((select auto_translate from public.chat_members where chat_id = p_chat and user_id = me), false),
    'left', public.chat_translate_left(me));
end;
$$;
revoke execute on function public.chat_translate_state(uuid) from public, anon;
grant execute on function public.chat_translate_state(uuid) to authenticated;

create or replace function public.chat_set_auto_translate(p_chat uuid, p_on boolean)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  me uuid := auth.uid();
begin
  if me is null then raise exception 'Sign in first.'; end if;
  if not public.chat_is_member(p_chat, me) then raise exception 'That chat isn''t yours.'; end if;
  -- A club chat's member may have no row yet (chat_messages_list makes one).
  insert into public.chat_members (chat_id, user_id, auto_translate) values (p_chat, me, coalesce(p_on, false))
    on conflict (chat_id, user_id) do update set auto_translate = coalesce(p_on, false);
  insert into public.chat_translate_events (user_id, kind) values (me, case when p_on then 'auto_on' else 'auto_off' end);
  return public.chat_translate_state(p_chat);
end;
$$;
revoke execute on function public.chat_set_auto_translate(uuid, boolean) from public, anon;
grant execute on function public.chat_set_auto_translate(uuid, boolean) to authenticated;

create or replace function public.note_chat_translate(p_kind text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  if p_kind not in ('tap', 'original', 'offer_shown', 'offer_yes', 'offer_no', 'limit', 'lang_pick') then return; end if;
  insert into public.chat_translate_events (user_id, kind) values (auth.uid(), p_kind);
end;
$$;
revoke execute on function public.note_chat_translate(text) from public, anon;
grant execute on function public.note_chat_translate(text) to authenticated;

-- For the Edge Function (service role only). The messages the person may
-- read (a member of the chat, not deleted, text or a nudge, not from someone
-- blocked), what's already kept in the language, and the words still to
-- translate, at most what's left of today's. Reused ones count for Admin.
create or replace function public.chat_translate_need(p_user uuid, p_ids uuid[], p_lang text)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
declare
  c public.chat_translate_config;
  left_n int;
  ok_ids uuid[];
  kept jsonb;
  need jsonb;
  n_kept int;
begin
  select * into c from public.chat_translate_config;
  if not c.enabled then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
  if p_lang is null or p_lang !~ '^[a-z]{2,3}$' then return jsonb_build_object('ok', false, 'reason', 'lang'); end if;
  select coalesce(array_agg(m.id), '{}') into ok_ids
  from (select distinct unnest(p_ids[1:40]) as id) i
  join public.chat_messages m on m.id = i.id
  where m.deleted_at is null and m.kind in ('text', 'nudge') and m.body_enc is not null
    and public.chat_is_member(m.chat_id, p_user) and not public.social_blocked(p_user, m.user_id);
  select coalesce(jsonb_agg(jsonb_build_object('id', t.message_id, 'from', t.from_lang, 'text', public.chat_decrypt(t.body_enc))), '[]'), count(*)
    into kept, n_kept
  from public.chat_translations t where t.lang = p_lang and t.message_id = any(ok_ids);
  if n_kept > 0 then
    insert into public.chat_translate_uses (user_id, day, model, reused) values (p_user, (now() at time zone 'utc')::date, '', n_kept)
      on conflict (user_id, day, model) do update set reused = chat_translate_uses.reused + excluded.reused;
  end if;
  left_n := public.chat_translate_left(p_user);
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'text', x.body)), '[]') into need
  from (select m.id, left(public.chat_decrypt(m.body_enc), 1000) as body
        from public.chat_messages m
        where m.id = any(ok_ids) and not exists (select 1 from public.chat_translations t where t.message_id = m.id and t.lang = p_lang)
        order by m.created_at desc limit left_n) x;
  return jsonb_build_object('ok', true, 'model', c.model, 'kept', kept, 'need', need, 'left', left_n,
    'short', left_n < (select count(*) from public.chat_messages m where m.id = any(ok_ids)
                       and not exists (select 1 from public.chat_translations t where t.message_id = m.id and t.lang = p_lang)));
end;
$$;
revoke execute on function public.chat_translate_need(uuid, uuid[], text) from public, anon, authenticated;

-- Keeps what the Edge Function translated (service role only). p_items:
-- [{ id, from, text }]. Only messages the person may read are kept; each
-- new one counts to their day.
create or replace function public.chat_translate_save(p_user uuid, p_lang text, p_model text, p_in int, p_out int, p_items jsonb)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  n int := 0;
begin
  if p_lang is null or p_lang !~ '^[a-z]{2,3}$' then return 0; end if;
  with src as (
    select (i ->> 'id')::uuid as id, lower(nullif(i ->> 'from', '')) as from_lang, left(i ->> 'text', 4000) as body
    from jsonb_array_elements(coalesce(p_items, '[]')) i
    where i ->> 'id' ~ '^[0-9a-fA-F-]{36}$' and coalesce(i ->> 'text', '') <> ''
  ), ins as (
    insert into public.chat_translations (message_id, lang, from_lang, body_enc, model)
    select s.id, p_lang, case when s.from_lang ~ '^[a-z]{2,3}$' then s.from_lang end, public.chat_encrypt(s.body), p_model
    from src s join public.chat_messages m on m.id = s.id
    where m.deleted_at is null and public.chat_is_member(m.chat_id, p_user)
    on conflict (message_id, lang) do nothing
    returning 1
  ) select count(*) into n from ins;
  insert into public.chat_translate_uses (user_id, day, model, made, in_tok, out_tok)
    values (p_user, (now() at time zone 'utc')::date, coalesce(p_model, ''), n, greatest(coalesce(p_in, 0), 0), greatest(coalesce(p_out, 0), 0))
    on conflict (user_id, day, model) do update set made = chat_translate_uses.made + excluded.made,
      in_tok = chat_translate_uses.in_tok + excluded.in_tok, out_tok = chat_translate_uses.out_tok + excluded.out_tok;
  return n;
end;
$$;
revoke execute on function public.chat_translate_save(uuid, text, text, int, int, jsonb) from public, anon, authenticated;

-- Admin → Overview → Fitness → Together: Translate in chats.
create or replace function public.admin_chat_translate_overview()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
declare
  c public.chat_translate_config;
  today date := (now() at time zone 'utc')::date;
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  select * into c from public.chat_translate_config;
  return jsonb_build_object(
    'config', jsonb_build_object('enabled', c.enabled, 'per_day', c.per_day, 'model', c.model),
    'today', (select jsonb_build_object('made', coalesce(sum(made), 0), 'reused', coalesce(sum(reused), 0),
                'people', count(distinct user_id) filter (where made + reused > 0))
              from public.chat_translate_uses u where day = today and not public.is_test_account(u.user_id)),
    'week', (select jsonb_build_object('made', coalesce(sum(made), 0), 'reused', coalesce(sum(reused), 0),
                'people', count(distinct user_id) filter (where made + reused > 0),
                'at_limit', count(distinct user_id) filter (where made >= c.per_day))
              from public.chat_translate_uses u where day > today - 7 and not public.is_test_account(u.user_id)),
    'auto_chats', (select count(*) from public.chat_members m where m.auto_translate and not public.is_test_account(m.user_id)),
    'pairs_7d', coalesce((select jsonb_agg(jsonb_build_object('from', from_lang, 'to', lang, 'n', n) order by n desc)
        from (select coalesce(from_lang, '?') as from_lang, lang, count(*) as n from public.chat_translations
              where created_at > now() - interval '7 days' group by 1, 2 order by 3 desc limit 8) p), '[]'),
    'taps_7d', coalesce((select jsonb_object_agg(kind, n) from (
        select kind, count(*) as n from public.chat_translate_events e
        where created_at > now() - interval '7 days' and not public.is_test_account(e.user_id) group by kind) k), '{}'),
    'cost_30d', (select round(coalesce(sum(
          in_tok * case model when 'claude-opus-5-5' then 4.0 when 'claude-sonnet-5-5' then 2.0 else 0.10 end
        + out_tok * case model when 'claude-opus-5-5' then 20.0 when 'claude-sonnet-5-5' then 10.0 else 0.50 end), 0) / 1000000.0, 4)
      from public.chat_translate_uses where day > today - 30)
  );
end;
$$;
revoke execute on function public.admin_chat_translate_overview() from public, anon;
grant execute on function public.admin_chat_translate_overview() to authenticated;

create or replace function public.admin_set_chat_translate_config(p jsonb)
returns jsonb
language plpgsql
security definer set search_path = public
as $$
begin
  if not coalesce((select is_admin from public.profiles where id = auth.uid()), false) then
    raise exception 'Admins only.';
  end if;
  update public.chat_translate_config set
    enabled = coalesce((p ->> 'enabled')::boolean, enabled),
    per_day = coalesce((p ->> 'per_day')::int, per_day),
    model = coalesce(p ->> 'model', model),
    updated_at = now()
  where id;
  return public.admin_chat_translate_overview();
end;
$$;
revoke execute on function public.admin_set_chat_translate_config(jsonb) from public, anon;
grant execute on function public.admin_set_chat_translate_config(jsonb) to authenticated;
