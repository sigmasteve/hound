-- 0464: Translate on comments (Steve, Dec 2026: two Hindi comments on his
-- shared walk had no Translate under them; 0460 only covered chats).
--
-- The same Translate as chats, on the comments under a walk, run, reps or win
-- in the feed: the phone guesses the language, a tap translates into yours.
-- One tap a comment; no Always translate (a comment thread is short). Each
-- translation is kept encrypted like a chat's (chat_encrypt) and counts to the
-- same 200 a day (chat_translate_uses), so the chat-translate Edge Function
-- serves both: it sends kind 'comment' and calls these instead.
--
--   social_comment_translations   a comment in one language, encrypted.
--   comment_translate_need(user, ids, lang)   service only, as chat's.
--   comment_translate_save(user, lang, model, in, out, items)   service only.
--   chat_translate_events takes 'comment_tap' and 'comment_original'.

create table if not exists public.social_comment_translations (
  comment_id uuid not null references public.social_comments (id) on delete cascade,
  lang text not null check (lang ~ '^[a-z]{2,3}$'),
  from_lang text check (from_lang ~ '^[a-z]{2,3}$'),
  body_enc bytea,
  model text,
  created_at timestamptz not null default now(),
  primary key (comment_id, lang)
);
alter table public.social_comment_translations enable row level security;
revoke all on public.social_comment_translations from anon, authenticated;

alter table public.chat_translate_events drop constraint if exists chat_translate_events_kind_check;
alter table public.chat_translate_events add constraint chat_translate_events_kind_check check (kind in (
  'tap', 'original', 'offer_shown', 'offer_yes', 'offer_no', 'auto_on', 'auto_off', 'limit', 'lang_pick',
  'comment_tap', 'comment_original'));

-- Which of these comments the person may read (the item shared with them, the
-- comment not deleted, nobody blocked), what's already kept in their
-- language, and the words still to translate, up to what's left today.
create or replace function public.comment_translate_need(p_user uuid, p_ids uuid[], p_lang text)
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
  n_todo int;
begin
  select * into c from public.chat_translate_config;
  if not c.enabled then return jsonb_build_object('ok', false, 'reason', 'off'); end if;
  if p_lang is null or p_lang !~ '^[a-z]{2,3}$' then return jsonb_build_object('ok', false, 'reason', 'lang'); end if;
  select coalesce(array_agg(m.id), '{}') into ok_ids
  from (select distinct unnest(p_ids[1:40]) as id) i
  join public.social_comments m on m.id = i.id
  where m.deleted_at is null and public.social_can_see(p_user, m.item) and not public.social_blocked(p_user, m.user_id);
  select coalesce(jsonb_agg(jsonb_build_object('id', t.comment_id, 'from', t.from_lang, 'text', public.chat_decrypt(t.body_enc))), '[]'), count(*)
    into kept, n_kept
  from public.social_comment_translations t where t.lang = p_lang and t.comment_id = any(ok_ids);
  if n_kept > 0 then
    insert into public.chat_translate_uses (user_id, day, model, reused) values (p_user, (now() at time zone 'utc')::date, '', n_kept)
      on conflict (user_id, day, model) do update set reused = chat_translate_uses.reused + excluded.reused;
  end if;
  left_n := public.chat_translate_left(p_user);
  select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'text', x.body)), '[]') into need
  from (select m.id, m.body from public.social_comments m
        where m.id = any(ok_ids) and not exists (select 1 from public.social_comment_translations t where t.comment_id = m.id and t.lang = p_lang)
        order by m.created_at desc limit left_n) x;
  select count(*) into n_todo from public.social_comments m
  where m.id = any(ok_ids) and not exists (select 1 from public.social_comment_translations t where t.comment_id = m.id and t.lang = p_lang);
  return jsonb_build_object('ok', true, 'model', c.model, 'kept', kept, 'need', need, 'left', left_n, 'short', left_n < n_todo);
end;
$$;
revoke execute on function public.comment_translate_need(uuid, uuid[], text) from public, anon, authenticated;

create or replace function public.comment_translate_save(p_user uuid, p_lang text, p_model text, p_in int, p_out int, p_items jsonb)
returns int
language plpgsql
security definer set search_path = public
as $$
declare
  n int := 0;
begin
  if p_lang is null or p_lang !~ '^[a-z]{2,3}$' then return 0; end if;
  with src as (
    select (i ->> 'id')::uuid as id, lower(nullif(i ->> 'from', '')) as from_lang, left(i ->> 'text', 2000) as body
    from jsonb_array_elements(coalesce(p_items, '[]')) i
    where i ->> 'id' ~ '^[0-9a-fA-F-]{36}$' and coalesce(i ->> 'text', '') <> ''
  ), ins as (
    insert into public.social_comment_translations (comment_id, lang, from_lang, body_enc, model)
    select s.id, p_lang, case when s.from_lang ~ '^[a-z]{2,3}$' then s.from_lang end, public.chat_encrypt(s.body), p_model
    from src s join public.social_comments m on m.id = s.id
    where m.deleted_at is null and public.social_can_see(p_user, m.item)
    on conflict (comment_id, lang) do nothing
    returning 1
  ) select count(*) into n from ins;
  insert into public.chat_translate_uses (user_id, day, model, made, in_tok, out_tok)
    values (p_user, (now() at time zone 'utc')::date, coalesce(p_model, ''), n, greatest(coalesce(p_in, 0), 0), greatest(coalesce(p_out, 0), 0))
    on conflict (user_id, day, model) do update set made = chat_translate_uses.made + excluded.made,
      in_tok = chat_translate_uses.in_tok + excluded.in_tok, out_tok = chat_translate_uses.out_tok + excluded.out_tok;
  return n;
end;
$$;
revoke execute on function public.comment_translate_save(uuid, text, text, int, int, jsonb) from public, anon, authenticated;

create or replace function public.note_chat_translate(p_kind text)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if auth.uid() is null then return; end if;
  if p_kind not in ('tap', 'original', 'offer_shown', 'offer_yes', 'offer_no', 'limit', 'lang_pick', 'comment_tap', 'comment_original') then return; end if;
  insert into public.chat_translate_events (user_id, kind) values (auth.uid(), p_kind);
end;
$$;
revoke execute on function public.note_chat_translate(text) from public, anon;
grant execute on function public.note_chat_translate(text) to authenticated;
