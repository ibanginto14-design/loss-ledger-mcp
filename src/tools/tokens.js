import { z } from 'zod';
import { META, num, round, iso, usd, since, address, isAddress, symbolVariants, DAY, UserError } from '../units.js';
import { coin } from '../prices.js';
import { DEEP_TOKENS } from '../catalog.js';
import { priceOf, byUsdThenAmount, USD_NOTE, UNITS_NOTE } from './common.js';

const ETH = 'ethereum';
const SUPPLY_COVER = 'Covers every ERC-20 on Ethereum from block 26,400,000 (mid-November 2026), and since creation for GRT, COMP and AAVE. history_complete says whether a token\'s totals start at its creation.';
const DORMANT_COVER = 'Covers every ERC-20 on Ethereum from block 26,500,000 (late November 2026), and since creation for GRT, COMP and AAVE. A gap longer than the covered period cannot be seen, so for most tokens only gaps of a few weeks show up for now.';

// A token given by address or symbol, among those the subgraph has seen.
async function resolve(ctx, key, token) {
  if (isAddress(token)) return { id: address(token), alternatives: [] };
  const d = await ctx.ask(key, `query($w: TokenFlow_filter!) {
    tokenFlows(first: 10, where: $w, orderBy: events, orderDirection: desc) { id events token { symbol name } } ${META} }`, { w: { token_: { symbol_in: symbolVariants(token) } } });
  if (!d.tokenFlows.length) throw new UserError(`No token with symbol ${token} has mints or burns in the covered period. Try its address.`);
  return { id: d.tokenFlows[0].id, alternatives: d.tokenFlows.slice(1).map(t => ({ address: t.id, name: t.token.name, events: Number(t.events) })) };
}

const supply = {
  name: 'token_supply',
  title: 'Mints and burns of Ethereum tokens',
  description: 'Mints and burns (transfers from or to the zero address) of ERC-20 tokens on Ethereum. With a token (symbol or address): totals, daily minted, burned and net, and the largest mints and burns in the period. Without a token: the tokens with the most mint and burn activity in the last N days. Answers "how much USDC was minted this week?", "who burned the largest amounts of a token?" or "which tokens are being minted the most?".',
  input: {
    token: z.string().optional().describe('Token symbol or address. Omit for the most active tokens.'),
    days: z.number().int().min(1).max(365).default(30),
    largest: z.number().int().min(0).max(50).default(10).describe('How many of the largest mints and burns to list'),
  },
  async run({ token, days = 30, largest = 10 }, ctx) {
    const from = since(ctx.nowSec(), days);
    if (!token) {
      const d = await ctx.ask('token-supply', `query($w: FlowDay_filter!) {
        flowDays(first: 1000, where: $w, orderBy: events, orderDirection: desc) {
          token { id historyComplete token { symbol name } } mintedNormalized burnedNormalized netNormalized events
        } ${META} }`, { w: { day_gte: String(Math.floor(Number(from) / DAY) * DAY) } });
      const agg = new Map();
      for (const r of d.flowDays) {
        const a = agg.get(r.token.id) || { address: r.token.id, symbol: r.token.token?.symbol ?? null, name: r.token.token?.name ?? null, minted: 0, burned: 0, events: 0 };
        a.minted += Number(r.mintedNormalized || 0); a.burned += Number(r.burnedNormalized || 0); a.events += Number(r.events);
        agg.set(r.token.id, a);
      }
      const px = await ctx.prices([...agg.keys()].map(a => coin(ETH, a)));
      const rows = [...agg.values()].map(a => {
        const p = priceOf(px, ETH, a.address);
        return { ...a, minted: round(a.minted), burned: round(a.burned), net: round(a.minted - a.burned), minted_usd: usd(a.minted, p), burned_usd: usd(a.burned, p), activity_usd: p == null ? null : usd(a.minted + a.burned, p) };
      }).sort(byUsdThenAmount('activity_usd', 'events'));
      return { days, most_active_tokens: rows.slice(0, 20), notes: [SUPPLY_COVER, 'Ranked by minted plus burned value in USD; tokens without a price go after, by number of events.', ...(d.flowDays.length >= 1000 ? ['Built from the 1,000 busiest token-days in the period.'] : []), UNITS_NOTE, USD_NOTE] };
    }
    const { id, alternatives } = await resolve(ctx, 'token-supply', token);
    const d = await ctx.ask('token-supply', `query($id: ID!, $tok: String!, $since: BigInt!, $n: Int!, $days: Int!) {
      tokenFlow(id: $id) {
        id token { symbol name decimals } observedFromBlock historyComplete firstBlock lastBlock mintedNormalized burnedNormalized netNormalized events
        days(first: $days, orderBy: day, orderDirection: desc) { day mintedNormalized burnedNormalized netNormalized events }
      }
      mints: supplyEvents(first: $n, where: {token: $tok, kind: "MINT_SIGNAL", timestamp_gte: $since}, orderBy: amount, orderDirection: desc) { account amountNormalized timestamp tx }
      burns: supplyEvents(first: $n, where: {token: $tok, kind: "BURN_SIGNAL", timestamp_gte: $since}, orderBy: amount, orderDirection: desc) { account amountNormalized timestamp tx }
      ${META} }`, { id, tok: id, since: from, n: largest, days });
    const t = d.tokenFlow;
    if (!t) throw new UserError(`No mints or burns of ${id} in the covered period.`);
    const p = priceOf(await ctx.prices([coin(ETH, id)]), ETH, id);
    const ev = e => ({ time: iso(e.timestamp), account: e.account, amount: num(e.amountNormalized), amount_usd: usd(num(e.amountNormalized), p), tx: e.tx });
    const recent = t.days.filter(x => Number(x.day) >= Number(from) - DAY);
    const sum = f => round(recent.reduce((a, x) => a + Number(x[f] || 0), 0));
    return {
      token: { address: t.id, symbol: t.token.symbol, name: t.token.name, history_complete: t.historyComplete, observed_from_block: Number(t.observedFromBlock), deep_history: Boolean(DEEP_TOKENS[t.id]) },
      totals_since_observed: { minted: num(t.mintedNormalized), burned: num(t.burnedNormalized), net: num(t.netNormalized), events: Number(t.events) },
      period: { days, minted: sum('mintedNormalized'), burned: sum('burnedNormalized'), net: sum('netNormalized'), minted_usd: usd(sum('mintedNormalized'), p), burned_usd: usd(sum('burnedNormalized'), p) },
      daily: recent.map(x => ({ day: iso(x.day).slice(0, 10), minted: num(x.mintedNormalized), burned: num(x.burnedNormalized), net: num(x.netNormalized), events: Number(x.events) })),
      largest_mints: d.mints.map(ev), largest_burns: d.burns.map(ev),
      ...(alternatives.length ? { other_tokens_with_this_symbol: alternatives } : {}),
      notes: [SUPPLY_COVER, 'These are mint and burn signals, not the official supply: rebasing tokens, bridges and tokens that skip Transfer events can differ.', UNITS_NOTE, USD_NOTE],
    };
  },
};

const awakenings = {
  name: 'token_awakenings',
  title: 'Dormant wallets moving tokens again',
  description: 'Accounts on Ethereum that send an ERC-20 after a long time without sending it, with how long they had been inactive for that token, amount, value in USD and recipient. Filter by token, account, minimum days asleep and period; sort by value or by time. Answers "did any old GRT holders wake up?" or "which dormant wallets moved large amounts this week?".',
  input: {
    token: z.string().optional().describe('Token symbol or address'),
    account: z.string().optional().describe('Only this sender'),
    min_days_asleep: z.number().int().min(1).default(7),
    since_days: z.number().min(0).default(30),
    sort: z.enum(['value', 'recent']).default('value'),
    limit: z.number().int().min(1).max(100).default(20),
  },
  async run({ token, account, min_days_asleep = 7, since_days = 30, sort = 'value', limit = 20 }, ctx) {
    const w = { gapDays_gte: String(min_days_asleep), timestamp_gte: since(ctx.nowSec(), since_days) };
    if (account) w.account = address(account, 'account');
    if (token && isAddress(token)) w.token = address(token);
    else if (token) w.tokenInfo_ = { symbol_in: symbolVariants(token) };
    const d = await ctx.ask('token-dormancy', `query($w: Awakening_filter!, $n: Int!) {
      awakenings(first: $n, where: $w, orderBy: timestamp, orderDirection: desc) {
        tokenInfo { id symbol } account recipient amountNormalized gapDays previousAt timestamp tx burn historyComplete
      } ${META} }`, { w, n: sort === 'value' ? 1000 : limit });
    const px = await ctx.prices(d.awakenings.map(a => coin(ETH, a.tokenInfo.id)));
    const rows = d.awakenings.map(a => {
      const amount = num(a.amountNormalized);
      return { time: iso(a.timestamp), token: a.tokenInfo.symbol ?? a.tokenInfo.id, token_address: a.tokenInfo.id, account: a.account, days_asleep: Number(a.gapDays), previous_send_at: iso(a.previousAt), amount, amount_usd: usd(amount, priceOf(px, ETH, a.tokenInfo.id)), recipient: a.recipient, burned: a.burn, tx: a.tx };
    });
    if (sort === 'value') rows.sort(byUsdThenAmount('amount_usd', 'days_asleep'));
    return { awakenings_found: rows.length, awakenings: rows.slice(0, limit), notes: [DORMANT_COVER, 'days_asleep counts time since this account last SENT this token; receiving does not reset it. The first send ever observed is not counted as an awakening.', ...(sort === 'value' && rows.length >= 1000 ? ['Sorted among the latest 1,000 matches.'] : []), UNITS_NOTE, USD_NOTE] };
  },
};

export default [supply, awakenings];
