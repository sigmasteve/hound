-- Hound: what each sponsor paid, against what it brought them (Steve, Dec
-- 2026: "add a place for cost/pricing for each challenge that the sponsor
-- participated in ... what they paid and the activity generated. This will
-- help in understanding their value").
--
--   sponsor_deals             a price for one thing a sponsor bought: a
--                             game's campaign, a Global, or neither (a
--                             package, or anything else they paid for), with
--                             its status (agreed, invoiced, paid), dates and a
--                             note. Admin only: a Global's own row is readable
--                             by anyone signed in, so prices never go there.
--   admin_save_sponsor_deal   sets (or changes) one; admin_delete_sponsor_deal.
--   admin_sponsor_value       one sponsor: everything they're on with its price
--                             (or none yet) and what it brought over its whole
--                             run (people reached, views, taps), and the totals:
--                             booked, paid, owed, a person reached, a 1,000
--                             views, a link tap.
--   admin_sponsor_finance     every sponsor: booked, paid, owed and what it
--                             brought; what's owed, oldest invoice first; the
--                             last 12 months booked and paid.
--
-- Amounts are cents, in one currency (USD unless set); counts only, test
-- accounts left out.
--
-- Run this once, after 0370, in the SQL Editor.

create table if not exists public.sponsor_deals (
  id uuid primary key default gen_random_uuid(),
  sponsor_id uuid not null references public.sponsors(id) on delete cascade,
  campaign_id uuid references public.sponsor_campaigns(id) on delete cascade,
  challenge_id uuid references public.challenges(id) on delete cascade,
  label text check (label is null or char_length(label) between 1 and 60),
  amount_cents bigint not null check (amount_cents between 0 and 100000000000),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  status text not null default 'agreed' check (status in ('agreed', 'invoiced', 'paid')),
  invoiced_on date,
  paid_on date,
  note text check (note is null or char_length(note) <= 200),
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (campaign_id is null or challenge_id is null)
);
create unique index if not exists sponsor_deals_campaign on public.sponsor_deals (campaign_id) where campaign_id is not null;
create unique index if not exists sponsor_deals_challenge on public.sponsor_deals (challenge_id) where challenge_id is not null;
create index if not exists sponsor_deals_sponsor on public.sponsor_deals (sponsor_id);
alter table public.sponsor_deals enable row level security;
revoke all on public.sponsor_deals from anon, authenticated;

create or replace function public.admin_save_sponsor_deal(p jsonb)
returns uuid
language plpgsql
security definer set search_path = public
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_sponsor uuid := nullif(p ->> 'sponsorId', '')::uuid;
  v_campaign uuid := nullif(p ->> 'campaignId', '')::uuid;
  v_challenge uuid := nullif(p ->> 'challengeId', '')::uuid;
  v_cents bigint := round(coalesce(nullif(p ->> 'amount', '')::numeric, -1) * 100);
  v_status text := coalesce(nullif(p ->> 'status', ''), 'agreed');
  v_inv date := nullif(p ->> 'invoicedOn', '')::date;
  v_paid date := nullif(p ->> 'paidOn', '')::date;
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  if v_cents < 0 then
    raise exception 'Enter what they paid.';
  end if;
  if v_status not in ('agreed', 'invoiced', 'paid') then
    raise exception 'Agreed, invoiced or paid.';
  end if;
  if not exists (select 1 from public.sponsors s where s.id = v_sponsor) then
    raise exception 'No such sponsor.';
  end if;
  if v_campaign is not null and not exists (select 1 from public.sponsor_campaigns c where c.id = v_campaign and c.sponsor_id = v_sponsor) then
    raise exception 'That game isn''t this sponsor''s.';
  end if;
  if v_challenge is not null and not exists (select 1 from public.challenges c where c.id = v_challenge and c.sponsor_id = v_sponsor and c.is_global) then
    raise exception 'That Global isn''t this sponsor''s.';
  end if;
  if v_status in ('invoiced', 'paid') then
    v_inv := coalesce(v_inv, current_date);
  end if;
  if v_status = 'paid' then
    v_paid := coalesce(v_paid, current_date);
  else
    v_paid := null;
  end if;
  -- One price per game or Global: setting it again changes it.
  if v_id is null then
    select d.id into v_id from public.sponsor_deals d
    where (v_campaign is not null and d.campaign_id = v_campaign) or (v_challenge is not null and d.challenge_id = v_challenge);
  end if;
  if v_id is null then
    insert into public.sponsor_deals (sponsor_id, campaign_id, challenge_id, label, amount_cents, currency, status, invoiced_on, paid_on, note, created_by)
    values (v_sponsor, v_campaign, v_challenge, nullif(btrim(p ->> 'label'), ''), v_cents, coalesce(nullif(upper(p ->> 'currency'), ''), 'USD'),
            v_status, v_inv, v_paid, nullif(btrim(p ->> 'note'), ''), auth.uid())
    returning id into v_id;
  else
    update public.sponsor_deals set
      label = nullif(btrim(p ->> 'label'), ''),
      amount_cents = v_cents,
      currency = coalesce(nullif(upper(p ->> 'currency'), ''), currency),
      status = v_status, invoiced_on = v_inv, paid_on = v_paid,
      note = nullif(btrim(p ->> 'note'), ''),
      updated_at = now()
    where id = v_id and sponsor_id = v_sponsor;
    if not found then
      raise exception 'No such price.';
    end if;
  end if;
  return v_id;
end;
$$;
revoke execute on function public.admin_save_sponsor_deal(jsonb) from public, anon;
grant execute on function public.admin_save_sponsor_deal(jsonb) to authenticated;

create or replace function public.admin_delete_sponsor_deal(p_id uuid)
returns void
language plpgsql
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  delete from public.sponsor_deals where id = p_id;
end;
$$;
revoke execute on function public.admin_delete_sponsor_deal(uuid) from public, anon;
grant execute on function public.admin_delete_sponsor_deal(uuid) to authenticated;

-- What one game campaign or Global brought, over its whole run: people,
-- views, taps (test accounts left out).
create or replace function public.sponsor_item_reach(p_campaign uuid, p_challenge uuid)
returns table (people bigint, views bigint, taps bigint)
language sql
stable
security definer set search_path = public
as $$
  select
    (select count(distinct u) from (
       select x.user_id u from public.sponsor_stats x where p_campaign is not null and x.campaign_id = p_campaign and not public.is_test_account(x.user_id)
       union select v.user_id from public.sponsor_views v where p_challenge is not null and v.challenge_id = p_challenge and not public.is_test_account(v.user_id)
       union select k.user_id from public.sponsor_link_clicks k where p_challenge is not null and k.challenge_id = p_challenge and not public.is_test_account(k.user_id)) z),
    (select coalesce(sum(x.views), 0) from public.sponsor_stats x where p_campaign is not null and x.campaign_id = p_campaign and not public.is_test_account(x.user_id))
      + (select coalesce(sum(v.views), 0) from public.sponsor_views v where p_challenge is not null and v.challenge_id = p_challenge and not public.is_test_account(v.user_id)),
    (select coalesce(sum(x.taps), 0) from public.sponsor_stats x where p_campaign is not null and x.campaign_id = p_campaign and not public.is_test_account(x.user_id))
      + (select count(*) from public.sponsor_link_clicks k where p_challenge is not null and k.challenge_id = p_challenge and not public.is_test_account(k.user_id));
$$;
revoke execute on function public.sponsor_item_reach(uuid, uuid) from public, anon, authenticated;

create or replace function public.admin_sponsor_value(p_sponsor uuid)
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  return (
    with items as (
      -- Every game campaign and Global of theirs, priced or not, and every
      -- payment not tied to one.
      select 'game' as kind, c.id as ref_id, c.surface as name, c.starts_at, coalesce(c.ended_at, c.ends_at) as ends_at,
             d.id as deal_id, d.label, d.amount_cents, d.currency, d.status, d.invoiced_on, d.paid_on, d.note,
             r.people, r.views, r.taps
      from public.sponsor_campaigns c
      left join public.sponsor_deals d on d.campaign_id = c.id
      cross join lateral public.sponsor_item_reach(c.id, null) r
      where c.sponsor_id = p_sponsor
      union all
      select 'global', g.id, g.name, g.starts_at, g.ends_at,
             d.id, d.label, d.amount_cents, d.currency, d.status, d.invoiced_on, d.paid_on, d.note,
             r.people, r.views, r.taps
      from public.challenges g
      left join public.sponsor_deals d on d.challenge_id = g.id
      cross join lateral public.sponsor_item_reach(null, g.id) r
      where g.sponsor_id = p_sponsor and g.is_global
      union all
      select 'other', null, coalesce(d.label, 'Other'), d.created_at, null,
             d.id, d.label, d.amount_cents, d.currency, d.status, d.invoiced_on, d.paid_on, d.note,
             0, 0, 0
      from public.sponsor_deals d
      where d.sponsor_id = p_sponsor and d.campaign_id is null and d.challenge_id is null
    )
    select jsonb_build_object(
      'currency', coalesce((select max(i.currency) from items i), 'USD'),
      'booked', (select coalesce(sum(i.amount_cents), 0) from items i),
      'paid', (select coalesce(sum(i.amount_cents), 0) from items i where i.status = 'paid'),
      'owed', (select coalesce(sum(i.amount_cents), 0) from items i where i.status in ('agreed', 'invoiced')),
      -- What the priced games and Globals brought, each person once.
      'people', (select count(distinct u) from (
          select x.user_id u from public.sponsor_stats x join public.sponsor_deals d on d.campaign_id = x.campaign_id
          where d.sponsor_id = p_sponsor and not public.is_test_account(x.user_id)
          union select v.user_id from public.sponsor_views v join public.sponsor_deals d on d.challenge_id = v.challenge_id
          where d.sponsor_id = p_sponsor and not public.is_test_account(v.user_id)
          union select k.user_id from public.sponsor_link_clicks k join public.sponsor_deals d on d.challenge_id = k.challenge_id
          where d.sponsor_id = p_sponsor and not public.is_test_account(k.user_id)) z),
      'views', (select coalesce(sum(i.views), 0) from items i where i.deal_id is not null),
      'taps', (select coalesce(sum(i.taps), 0) from items i where i.deal_id is not null),
      'items', coalesce((select jsonb_agg(jsonb_build_object(
          'kind', i.kind, 'refId', i.ref_id, 'name', i.name, 'startsAt', i.starts_at, 'endsAt', i.ends_at,
          'dealId', i.deal_id, 'label', i.label, 'amount', i.amount_cents, 'status', i.status,
          'invoicedOn', i.invoiced_on, 'paidOn', i.paid_on, 'note', i.note,
          'people', i.people, 'views', i.views, 'taps', i.taps) order by i.starts_at desc nulls last) from items i), '[]'::jsonb)
    )
  );
end;
$$;
revoke execute on function public.admin_sponsor_value(uuid) from public, anon;
grant execute on function public.admin_sponsor_value(uuid) to authenticated;

create or replace function public.admin_sponsor_finance()
returns jsonb
language plpgsql
stable
security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.profiles pr where pr.id = auth.uid() and pr.is_admin) then
    raise exception 'Only admins can do that.';
  end if;
  return (
    with deals as (
      select d.*, s.name as sponsor_name, s.color, s.logo_url,
        coalesce(c.starts_at, g.starts_at, coalesce(d.invoiced_on::timestamptz, d.created_at)) as on_at,
        coalesce(case c.surface when 'range' then 'Hound Range' when 'fetch_trail' then 'Fetch Trail' end, g.name, d.label, 'Other') as item_name,
        r.people, r.views, r.taps
      from public.sponsor_deals d
      join public.sponsors s on s.id = d.sponsor_id
      left join public.sponsor_campaigns c on c.id = d.campaign_id
      left join public.challenges g on g.id = d.challenge_id
      cross join lateral public.sponsor_item_reach(d.campaign_id, d.challenge_id) r
    )
    select jsonb_build_object(
      'currency', coalesce((select max(currency) from deals), 'USD'),
      'totals', jsonb_build_object(
        'booked', (select coalesce(sum(amount_cents), 0) from deals),
        'paid', (select coalesce(sum(amount_cents), 0) from deals where status = 'paid'),
        'owed', (select coalesce(sum(amount_cents), 0) from deals where status <> 'paid'),
        'overdue', (select coalesce(sum(amount_cents), 0) from deals where status = 'invoiced' and invoiced_on < current_date - 30),
        'sponsors', (select count(distinct sponsor_id) from deals),
        'people', (select coalesce(sum(people), 0) from deals),
        'views', (select coalesce(sum(views), 0) from deals),
        'taps', (select coalesce(sum(taps), 0) from deals)),
      'sponsors', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', x.sponsor_id, 'name', x.name, 'color', x.color, 'logo', x.logo_url,
          'booked', x.booked, 'paid', x.paid, 'owed', x.owed, 'deals', x.n,
          'people', x.people, 'views', x.views, 'taps', x.taps) order by x.booked desc, lower(x.name))
        from (select d.sponsor_id, max(d.sponsor_name) as name, max(d.color) as color, max(d.logo_url) as logo_url,
                     sum(d.amount_cents) as booked,
                     coalesce(sum(d.amount_cents) filter (where d.status = 'paid'), 0) as paid,
                     coalesce(sum(d.amount_cents) filter (where d.status <> 'paid'), 0) as owed,
                     count(*) as n, sum(d.people) as people, sum(d.views) as views, sum(d.taps) as taps
              from deals d group by d.sponsor_id) x), '[]'::jsonb),
      'owedList', coalesce((
        select jsonb_agg(jsonb_build_object(
          'dealId', d.id, 'sponsorId', d.sponsor_id, 'sponsor', d.sponsor_name, 'item', d.item_name,
          'amount', d.amount_cents, 'status', d.status, 'invoicedOn', d.invoiced_on,
          'days', case when d.invoiced_on is not null then current_date - d.invoiced_on end)
          order by d.invoiced_on nulls last, d.created_at)
        from deals d where d.status <> 'paid'), '[]'::jsonb),
      'months', (
        select coalesce(jsonb_agg(jsonb_build_object('month', to_char(m.m, 'YYYY-MM'),
          'booked', (select coalesce(sum(d.amount_cents), 0) from deals d where date_trunc('month', d.on_at) = m.m),
          'paid', (select coalesce(sum(d.amount_cents), 0) from deals d where d.status = 'paid' and date_trunc('month', coalesce(d.paid_on::timestamptz, d.on_at)) = m.m))
          order by m.m), '[]'::jsonb)
        from generate_series(date_trunc('month', now()) - interval '11 months', date_trunc('month', now()), interval '1 month') m(m))
    )
  );
end;
$$;
revoke execute on function public.admin_sponsor_finance() from public, anon;
grant execute on function public.admin_sponsor_finance() to authenticated;

-- Undo, if needed:
--   drop function public.admin_sponsor_finance(), public.admin_sponsor_value(uuid), public.sponsor_item_reach(uuid, uuid),
--     public.admin_delete_sponsor_deal(uuid), public.admin_save_sponsor_deal(jsonb);
--   drop table public.sponsor_deals;
