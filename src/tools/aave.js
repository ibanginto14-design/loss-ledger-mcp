import { z } from 'zod';
import { META, num, round, toUnits, iso, usd, since, address, intString } from '../units.js';
import { coin } from '../prices.js';
import { AAVE_NETWORKS, aaveSubgraph } from '../catalog.js';
import { tokenFilter, priceOf, infoOf, byUsdThenAmount, sumUsd, USD_NOTE, UNITS_NOTE } from './common.js';

const NETWORK = z.enum(['all', ...AAVE_NETWORKS]).default('all').describe('ethereum, arbitrum, base, optimism, polygon, or all');
const PROTOCOL = z.enum(['aave-v3', 'compound-v3']).optional().describe('Compound V3 is only tracked on Ethereum');
const networksFor = n => (n && n !== 'all' ? [n] : AAVE_NETWORKS);
const HF_NOTE = 'Health factors are read from the protocol at the account\'s last event (updated_at). Prices move afterwards, so a position can be safer or riskier now; below 1 it can be liquidated. Accounts that have not had an event are not in the data.';
const BUCKETS = 'Buckets: critical < 1.05, danger < 1.1 (counted with high, < 1.2), warning < 1.5 (counted with caution, < 2).';

async function eachNetwork(ctx, network, fn) {
  const nets = networksFor(network);
  const results = await Promise.allSettled(nets.map(n => fn(n, aaveSubgraph(n).key)));
  const ok = [], failed = [];
  results.forEach((r, i) => (r.status === 'fulfilled' ? ok.push([nets[i], r.value]) : failed.push({ network: nets[i], error: String(r.reason?.message || r.reason).slice(0, 200) })));
  if (!ok.length && failed.length) throw new Error(failed.map(f => f.network + ': ' + f.error).join('; '));
  return { ok, failed };
}

// symbol and decimals for raw amounts: the subgraph's reserve list first, then DefiLlama.
function tokenInfo(assets, px, chain, addr) {
  const a = assets.get(addr);
  const i = infoOf(px, chain, addr);
  return { symbol: a?.symbol ?? i?.symbol ?? null, decimals: a?.decimals ?? i?.decimals ?? null, price: i?.price ?? null };
}

const risk = {
  name: 'aave_risk',
  title: 'Aave V3 and Compound V3 positions close to liquidation',
  description: 'Borrowers close to liquidation on Aave V3 (Ethereum, Arbitrum, Base, Optimism, Polygon) and Compound V3 (Ethereum), ranked by debt in USD, plus how many accounts sit in each risk bucket per network. Answers "which big Aave positions are about to be liquidated?", "how much debt is at risk on Base?" or "how many risky accounts are there on each network?".',
  input: {
    network: NETWORK, protocol: PROTOCOL,
    max_health_factor: z.number().positive().default(1.1).describe('Only positions with a health factor below this'),
    min_debt_usd: z.number().min(0).default(1000),
    limit: z.number().int().min(1).max(50).default(15),
  },
  async run({ network = 'all', protocol, max_health_factor = 1.1, min_debt_usd = 1000, limit = 15 }, ctx) {
    const nowS = ctx.nowSec();
    const { ok, failed } = await eachNetwork(ctx, network, async (n, key) => {
      const w = { hasDebt: true, healthFactor_lt: String(max_health_factor), debtUSD_gte: String(min_debt_usd), ...(protocol ? { protocol } : {}) };
      return ctx.ask(key, `query($w: Position_filter!, $n: Int!) {
        protocolStats_collection(first: 10) { protocol network totalPositions criticalPositions dangerPositions warningPositions }
        positions(first: $n, where: $w, orderBy: debtUSD, orderDirection: desc) {
          user protocol healthFactor riskLevel debtUSD collateralUSD liquidationThreshold lastUpdatedTimestamp
        } ${META} }`, { w, n: limit });
    });
    const counts = [], positions = [];
    for (const [n, d] of ok) {
      for (const s of d.protocolStats_collection) if (!protocol || s.protocol === protocol) counts.push({ network: n, protocol: s.protocol, accounts_tracked: Number(s.totalPositions), critical: Number(s.criticalPositions), danger: Number(s.dangerPositions), warning: Number(s.warningPositions) });
      for (const p of d.positions) positions.push({ network: n, protocol: p.protocol, user: p.user, health_factor: num(p.healthFactor), risk_level: p.riskLevel, debt_usd: num(p.debtUSD), collateral_usd: num(p.collateralUSD), liquidation_threshold_pct: num(Number(p.liquidationThreshold) * 100), updated_at: iso(p.lastUpdatedTimestamp), hours_since_update: round((nowS - Number(p.lastUpdatedTimestamp)) / 3600) });
    }
    positions.sort((a, b) => b.debt_usd - a.debt_usd);
    return {
      filters: { network, protocol: protocol ?? 'all', max_health_factor, min_debt_usd },
      risk_buckets: counts, positions_at_risk: positions.slice(0, limit), ...(failed.length ? { networks_failed: failed } : {}),
      notes: [HF_NOTE, BUCKETS, 'USD values are at the protocol\'s own oracle price at the last event.'],
    };
  },
};

const liquidations = {
  name: 'aave_liquidations',
  title: 'Aave V3 and Compound V3 liquidations',
  description: 'Latest liquidations on Aave V3 (Ethereum, Arbitrum, Base, Optimism, Polygon) and Compound V3 (Ethereum), with debt repaid, collateral seized, liquidator and transaction. Optional filters: network, protocol, borrower, last N days. Answers "what was liquidated on Aave today?" or "was this wallet liquidated?".',
  input: {
    network: NETWORK, protocol: PROTOCOL,
    user: z.string().optional().describe('Only this borrower address'),
    since_days: z.number().min(0).default(7),
    limit: z.number().int().min(1).max(100).default(20),
  },
  async run({ network = 'all', protocol, user, since_days = 7, limit = 20 }, ctx) {
    const w = { timestamp_gte: since(ctx.nowSec(), since_days), ...(protocol ? { protocol } : {}), ...(user ? { user: address(user, 'user') } : {}) };
    const { ok, failed } = await eachNetwork(ctx, network, (n, key) => ctx.ask(key, `query($w: LiquidationCall_filter!, $n: Int!) {
      liquidationCalls(first: $n, where: $w, orderBy: timestamp, orderDirection: desc) {
        user protocol debtAsset debtToCover collateralAsset liquidatedCollateral liquidator timestamp transactionHash
      }
      aaveReserveAssets(first: 1000) { reserve symbol decimals } ${META} }`, { w, n: limit }));
    const rows = [];
    for (const [n, d] of ok) {
      const chain = aaveSubgraph(n).chain;
      const assets = new Map(d.aaveReserveAssets.map(a => [a.reserve, a]));
      const px = await ctx.prices(d.liquidationCalls.flatMap(l => [coin(chain, l.debtAsset), coin(chain, l.collateralAsset)]));
      for (const l of d.liquidationCalls) {
        const debt = tokenInfo(assets, px, chain, l.debtAsset), col = tokenInfo(assets, px, chain, l.collateralAsset);
        const repaid = toUnits(intString(l.debtToCover), debt.decimals), seized = toUnits(intString(l.liquidatedCollateral), col.decimals);
        rows.push({ time: iso(l.timestamp), network: n, protocol: l.protocol, user: l.user, debt_asset: debt.symbol ?? l.debtAsset, debt_repaid: repaid ?? l.debtToCover, debt_repaid_usd: usd(repaid, debt.price), collateral_asset: col.symbol ?? l.collateralAsset, collateral_seized: seized ?? l.liquidatedCollateral, collateral_seized_usd: usd(seized, col.price), liquidator: l.liquidator, tx: l.transactionHash });
      }
    }
    rows.sort((a, b) => (a.time < b.time ? 1 : -1));
    return { liquidations: rows.slice(0, limit), ...(failed.length ? { networks_failed: failed } : {}), notes: ['If a token\'s decimals are unknown the amount is left in raw units (as a string).', UNITS_NOTE, USD_NOTE] };
  },
};

const wallet = {
  name: 'aave_wallet',
  title: 'Aave V3 and Compound V3 risk history of one wallet',
  description: 'One address on Aave V3 (Ethereum, Arbitrum, Base, Optimism, Polygon) and Compound V3 (Ethereum): current health factor, debt and collateral, lowest health factor ever observed, how many times it was liquidated and its latest liquidations. Answers "is this wallet at risk on Aave?" or "has this address been liquidated?".',
  input: { address: z.string(), network: NETWORK },
  async run({ address: a, network = 'all' }, ctx) {
    const user = address(a);
    const { ok, failed } = await eachNetwork(ctx, network, (n, key) => ctx.ask(key, `query($u: Bytes!) {
      positions(first: 10, where: {user: $u}) { protocol hasDebt healthFactor riskLevel debtUSD collateralUSD liquidationThreshold lastUpdatedTimestamp }
      aaveRiskHistories(first: 10, where: {user: $u}) { protocol observations minimumObservedHealthFactor liquidationEvents lastLiquidationTimestamp latestRiskCategory firstObservedTimestamp lastObservedTimestamp }
      liquidationCalls(first: 10, where: {user: $u}, orderBy: timestamp, orderDirection: desc) { protocol debtAsset debtToCover collateralAsset liquidatedCollateral timestamp transactionHash }
      aaveReserveAssets(first: 1000) { reserve symbol decimals } ${META} }`, { u: user }));
    const out = [];
    for (const [n, d] of ok) {
      if (!d.positions.length && !d.aaveRiskHistories.length && !d.liquidationCalls.length) continue;
      const chain = aaveSubgraph(n).chain;
      const assets = new Map(d.aaveReserveAssets.map(x => [x.reserve, x]));
      const px = await ctx.prices(d.liquidationCalls.flatMap(l => [coin(chain, l.debtAsset), coin(chain, l.collateralAsset)]));
      out.push({
        network: n,
        positions: d.positions.map(p => ({ protocol: p.protocol, has_debt: p.hasDebt, health_factor: p.hasDebt ? num(p.healthFactor) : null, risk_level: p.riskLevel, debt_usd: num(p.debtUSD), collateral_usd: num(p.collateralUSD), updated_at: iso(p.lastUpdatedTimestamp) })),
        history: d.aaveRiskHistories.map(h => ({ protocol: h.protocol, events_observed: Number(h.observations), lowest_health_factor: num(h.minimumObservedHealthFactor), times_liquidated: Number(h.liquidationEvents), last_liquidated_at: iso(h.lastLiquidationTimestamp), latest_risk: h.latestRiskCategory, first_seen: iso(h.firstObservedTimestamp), last_seen: iso(h.lastObservedTimestamp) })),
        latest_liquidations: d.liquidationCalls.map(l => {
          const debt = tokenInfo(assets, px, chain, l.debtAsset), col = tokenInfo(assets, px, chain, l.collateralAsset);
          return { time: iso(l.timestamp), protocol: l.protocol, debt_asset: debt.symbol ?? l.debtAsset, debt_repaid: toUnits(intString(l.debtToCover), debt.decimals) ?? l.debtToCover, collateral_asset: col.symbol ?? l.collateralAsset, collateral_seized: toUnits(intString(l.liquidatedCollateral), col.decimals) ?? l.liquidatedCollateral, tx: l.transactionHash };
        }),
      });
    }
    return { address: user, networks_with_activity: out, ...(failed.length ? { networks_failed: failed } : {}), notes: [HF_NOTE, 'Risk history only covers events the subgraph observed: lowest_health_factor is the lowest seen at those moments, not between them.'] };
  },
};

const deficit = {
  name: 'aave_bad_debt',
  title: 'Aave V3 bad debt (deficit) on Ethereum',
  description: 'Bad debt recorded by the Aave V3 Ethereum core market, per asset: how much was created when liquidations left debt with no collateral behind it, how much has been covered, how much is still outstanding, the peak, the open episode if any, and the latest movements. Answers "does Aave have bad debt?", "how much USDC deficit is outstanding?" or "when was the last deficit covered?".',
  input: {
    asset: z.string().optional().describe('Asset symbol or address. Omit for all.'),
    movements: z.number().int().min(0).max(100).default(10).describe('How many of the latest deficit movements to include'),
  },
  async run({ asset, movements = 10 }, ctx) {
    const w = tokenFilter(asset, 'token', 'id');
    const d = await ctx.ask('aave-deficit', `query($w: Reserve_filter!) {
      reserves(first: 500, where: $w) {
        id token { symbol decimals } createdNormalized coveredNormalized outstandingNormalized peakNormalized episodesCount lastTimestamp
        current { openedAt active createdNormalized coveredNormalized outstandingNormalized coveragePpm }
      } ${META} }`, { w });
    const mw = asset ? { reserve_in: d.reserves.map(r => r.id) } : {};
    const m = movements && (!asset || d.reserves.length) ? await ctx.ask('aave-deficit', `query($w: Movement_filter!, $n: Int!) {
      movements(first: $n, where: $w, orderBy: timestamp, orderDirection: desc) { reserve { id token { symbol } } kind borrower caller amountNormalized afterNormalized timestamp tx } ${META} }`, { w: mw, n: movements }) : { movements: [] };
    const px = await ctx.prices(d.reserves.map(r => coin('ethereum', r.id)));
    const rows = d.reserves.map(r => {
      const p = priceOf(px, 'ethereum', r.id), out = num(r.outstandingNormalized), created = num(r.createdNormalized);
      return { asset: r.token.symbol, address: r.id, outstanding: out, outstanding_usd: usd(out, p), created_total: created, created_total_usd: usd(created, p), covered_total: num(r.coveredNormalized), peak: num(r.peakNormalized), episodes: Number(r.episodesCount), open_episode: r.current?.active ? { since: iso(r.current.openedAt), outstanding: num(r.current.outstandingNormalized), covered_pct: num(Number(r.current.coveragePpm) / 1e4) } : null, last_change: iso(r.lastTimestamp) };
    });
    rows.sort(byUsdThenAmount('outstanding_usd', 'outstanding'));
    return {
      market: 'Aave V3 Ethereum core market', ...sumUsd(rows, 'outstanding_usd'),
      reserves: rows,
      latest_movements: m.movements.map(x => ({ time: iso(x.timestamp), asset: x.reserve.token.symbol, kind: x.kind === 'CREATED' ? 'bad debt created' : 'bad debt covered', amount: num(x.amountNormalized), outstanding_after: num(x.afterNormalized), borrower: x.borrower, caller: x.caller, tx: x.tx })),
      notes: ['total_usd is the outstanding bad debt at today\'s prices.', 'Only the Aave V3 Ethereum core market is covered, not other Aave markets or networks.', UNITS_NOTE, USD_NOTE],
    };
  },
};

const PARAMS = ['ltv', 'liquidationThreshold', 'liquidationBonus', 'supplyCap', 'borrowCap', 'reserveFactor', 'liquidationProtocolFee', 'pendingLtv', 'active', 'frozen', 'paused', 'borrowing', 'flashLoans', 'flashPremiumTotal', 'flashPremiumToProtocol'];

function value(unit, key, v) {
  if (v == null) return null;
  if (unit === 'BOOL') return v === '1';
  if (unit === 'BPS') return key === 'liquidationBonus' ? round(Number(v) / 100 - 100) + '%' : round(Number(v) / 100) + '%';
  return Number(v) === 0 && /Cap$/.test(key) ? 'no cap' : Number(v);
}

const governance = {
  name: 'aave_parameter_changes',
  title: 'Aave V3 risk parameter changes on Ethereum',
  description: 'Changes to the risk settings of the Aave V3 Ethereum core market, newest first: LTV, liquidation threshold, liquidation bonus, supply and borrow caps, reserve factor, fees, and freezes or pauses of assets, each with the previous and new value. Answers "what did Aave governance change this month?", "when was the WETH LTV lowered?" or "which assets were frozen?".',
  input: {
    asset: z.string().optional().describe('Asset symbol or address'),
    parameter: z.enum(PARAMS).optional(),
    since_days: z.number().min(0).default(30),
    limit: z.number().int().min(1).max(100).default(25),
  },
  async run({ asset, parameter, since_days = 30, limit = 25 }, ctx) {
    const w = { timestamp_gte: since(ctx.nowSec(), since_days), ...tokenFilter(asset, 'token', 'token'), ...(parameter ? { key: parameter } : {}) };
    const d = await ctx.ask('aave-governance', `query($w: ParameterChange_filter!, $n: Int!) {
      parameterChanges(first: $n, where: $w, orderBy: timestamp, orderDirection: desc) {
        key unit eventName token { id symbol } previous value timestamp transaction
      } ${META} }`, { w, n: limit });
    return {
      market: 'Aave V3 Ethereum core market',
      changes: d.parameterChanges.map(c => ({ time: iso(c.timestamp), asset: c.token?.symbol ?? (c.token ? c.token.id : 'whole market'), parameter: c.key, from: value(c.unit, c.key, c.previous), to: value(c.unit, c.key, c.value), event: c.eventName, tx: c.transaction })),
      notes: ['Percentages: ltv, liquidationThreshold and reserveFactor are shares of the asset value; liquidationBonus is the extra collateral a liquidator receives. Caps are whole tokens; 0 means no cap. from is null when the previous value is unknown.'],
    };
  },
};

export default [risk, liquidations, wallet, deficit, governance];
