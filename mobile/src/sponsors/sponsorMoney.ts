import { supabase } from '../lib/supabase';

// What a sponsor paid against what it brought them (0371; Steve, Dec 2026:
// "add a place for cost/pricing for each challenge that the sponsor
// participated in ... This will help in understanding their value"). A
// price for each thing they bought: a game's campaign, a Global, or a
// payment on its own (a package). Admin only. Amounts are cents.

export type DealStatus = 'agreed' | 'invoiced' | 'paid';
export const DEAL_STATUS_WORD: Record<DealStatus, string> = { agreed: 'Agreed', invoiced: 'Invoiced', paid: 'Paid' };

export interface ValueItem {
  kind: 'game' | 'global' | 'other';
  refId: string | null;
  name: string;
  startsAt: string | null;
  endsAt: string | null;
  dealId: string | null;
  label: string | null;
  amount: number | null;
  status: DealStatus | null;
  invoicedOn: string | null;
  paidOn: string | null;
  note: string | null;
  people: number;
  views: number;
  taps: number;
}

export interface SponsorValue {
  currency: string;
  booked: number;
  paid: number;
  owed: number;
  people: number;
  views: number;
  taps: number;
  items: ValueItem[];
}

export interface FinanceSponsor {
  id: string;
  name: string;
  color: string;
  logo: string | null;
  booked: number;
  paid: number;
  owed: number;
  deals: number;
  people: number;
  views: number;
  taps: number;
}

export interface SponsorFinance {
  currency: string;
  totals: { booked: number; paid: number; owed: number; overdue: number; sponsors: number; people: number; views: number; taps: number };
  sponsors: FinanceSponsor[];
  owedList: { dealId: string; sponsorId: string; sponsor: string; item: string; amount: number; status: DealStatus; invoicedOn: string | null; days: number | null }[];
  months: { month: string; booked: number; paid: number }[];
}

export interface DealInput {
  id?: string | null;
  sponsorId: string;
  campaignId?: string | null;
  challengeId?: string | null;
  label?: string | null;
  amount: number; // dollars
  status: DealStatus;
  invoicedOn?: string | null;
  paidOn?: string | null;
  note?: string | null;
}

const n = (v: unknown) => Number(v ?? 0) || 0;
const missing = (m: string) => /admin_sponsor_(value|finance)|sponsor_deal/.test(m);

export async function getSponsorValue(sponsorId: string): Promise<SponsorValue | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_sponsor_value', { p_sponsor: sponsorId });
  if (error) {
    if (missing(error.message)) return null; // before 0371
    throw new Error(error.message);
  }
  const d = (data ?? {}) as any;
  return {
    currency: String(d.currency ?? 'USD'),
    booked: n(d.booked),
    paid: n(d.paid),
    owed: n(d.owed),
    people: n(d.people),
    views: n(d.views),
    taps: n(d.taps),
    items: ((d.items ?? []) as any[]).map((i) => ({
      kind: i.kind,
      refId: i.refId ?? null,
      name: String(i.name ?? ''),
      startsAt: i.startsAt ?? null,
      endsAt: i.endsAt ?? null,
      dealId: i.dealId ?? null,
      label: i.label ?? null,
      amount: i.amount == null ? null : n(i.amount),
      status: i.status ?? null,
      invoicedOn: i.invoicedOn ?? null,
      paidOn: i.paidOn ?? null,
      note: i.note ?? null,
      people: n(i.people),
      views: n(i.views),
      taps: n(i.taps),
    })),
  };
}

export async function getSponsorFinance(): Promise<SponsorFinance | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.rpc('admin_sponsor_finance');
  if (error) {
    if (missing(error.message)) return null;
    throw new Error(error.message);
  }
  const d = (data ?? {}) as any;
  const t = d.totals ?? {};
  return {
    currency: String(d.currency ?? 'USD'),
    totals: { booked: n(t.booked), paid: n(t.paid), owed: n(t.owed), overdue: n(t.overdue), sponsors: n(t.sponsors), people: n(t.people), views: n(t.views), taps: n(t.taps) },
    sponsors: ((d.sponsors ?? []) as any[]).map((x) => ({
      id: String(x.id),
      name: String(x.name),
      color: x.color ?? '#1f9e8f',
      logo: x.logo ?? null,
      booked: n(x.booked),
      paid: n(x.paid),
      owed: n(x.owed),
      deals: n(x.deals),
      people: n(x.people),
      views: n(x.views),
      taps: n(x.taps),
    })),
    owedList: ((d.owedList ?? []) as any[]).map((x) => ({
      dealId: String(x.dealId),
      sponsorId: String(x.sponsorId),
      sponsor: String(x.sponsor),
      item: String(x.item),
      amount: n(x.amount),
      status: x.status,
      invoicedOn: x.invoicedOn ?? null,
      days: x.days == null ? null : n(x.days),
    })),
    months: ((d.months ?? []) as any[]).map((m) => ({ month: String(m.month), booked: n(m.booked), paid: n(m.paid) })),
  };
}

export async function saveSponsorDeal(x: DealInput): Promise<string> {
  if (!supabase) throw new Error('No connection.');
  const { data, error } = await supabase.rpc('admin_save_sponsor_deal', {
    p: {
      id: x.id ?? null,
      sponsorId: x.sponsorId,
      campaignId: x.campaignId ?? null,
      challengeId: x.challengeId ?? null,
      label: x.label ?? null,
      amount: x.amount,
      status: x.status,
      invoicedOn: x.invoicedOn ?? null,
      paidOn: x.paidOn ?? null,
      note: x.note ?? null,
    },
  });
  if (error) throw new Error(missing(error.message) ? 'Run 0371_sponsor_money.sql to set prices.' : error.message);
  return String(data);
}

export async function deleteSponsorDeal(id: string): Promise<void> {
  if (!supabase) throw new Error('No connection.');
  const { error } = await supabase.rpc('admin_delete_sponsor_deal', { p_id: id });
  if (error) throw new Error(error.message);
}

// ── Words ──

// "$1,250" (whole dollars) or "$250.50"; another currency after the number.
export function money(cents: number, currency = 'USD'): string {
  const v = cents / 100;
  const s = v.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(v) ? 0 : 2, maximumFractionDigits: 2 });
  return currency === 'USD' ? `$${s}` : `${s} ${currency}`;
}

// Cost per one of something, with cents: "$1.24"; "–" when there's none.
export function per(cents: number, count: number, currency = 'USD', scale = 1): string {
  if (count <= 0 || cents <= 0) return '–';
  const v = (cents / 100 / count) * scale;
  const s = v.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return currency === 'USD' ? `$${s}` : `${s} ${currency}`;
}

// The value of a price: a person reached, a 1,000 views, a link tap.
export function valueLines(cents: number, people: number, views: number, taps: number, currency = 'USD') {
  return {
    perPerson: per(cents, people, currency),
    perThousand: per(cents, views, currency, 1000),
    perTap: per(cents, taps, currency),
  };
}
