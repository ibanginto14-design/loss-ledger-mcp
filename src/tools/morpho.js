import { z } from 'zod';
import { META, num, toUnits, pctFromPpm, lltvPct, iso, usd, days, since, sharesToAssets, accruedLoss, address, bytes32, UserError } from '../units.js';
import { coin } from '../prices.js';
import { tokenFilter, priceOf, marketLabel, byUsdThenAmount, sumUsd, USD_NOTE, UNITS_NOTE } from './common.js';

const ETH = 'ethereum';
const ASSETS = 'loanAsset { id symbol decimals } collateralAsset { id symbol decimals }';
const STUCK_NOTE = 'A market at 100% utilization has lent out everything lenders supplied, so lenders cannot withdraw until borrowers repay or are liquidated. stuck_since is the start of the current unbroken period at 99.9% or more.';
const DEBT_NOTE = 'recorded_debt is what the contract says borrowers owe, interest included. principal_still_owed_at_least is a lower bound of the money that left the market as loans and has not come back. debt_above_principal is the rest, mostly interest accruing on paper: in a stuck or abandoned market it can be huge and may never be paid. It is not proof of a loss.';

async function exposedVaults(ctx, marketIds) {
  if (!marketIds.length) return new Map();
  const d = await ctx.ask('morpho-vaults', `query($w: RiskCap_filter!) {
    riskCaps(first: 1000, where: $w, orderBy: allocation, orderDirection: desc) {
      morphoMarket allocationNormalized allocatedAt vault { id name curator assetToken { symbol } }
    } ${META} }`, { w: { kind: 'MARKET', morphoMarket_in: marketIds, allocation_gt: '0' } });
  const out = new Map();
  for (const c of d.riskCaps) {
    const list = out.get(c.morphoMarket) || [];
    list.push({ vault: c.vault.id, name: c.vault.name, curator: c.vault.curator, allocation: num(c.allocationNormalized), asset: c.vault.assetToken?.symbol ?? null, allocated_at: iso(c.allocatedAt) });
    out.set(c.morphoMarket, list);
  }
  return out;
}

const markets = {
  name: 'morpho_markets',
  title: 'Morpho Blue markets ranked by bad debt or by debt above principal',
  description: 'Ranks Morpho Blue markets on Ethereum. rank_by "realized_loss": markets with the most realized bad debt, the debt written off and taken from lenders at liquidation. rank_by "debt_above_principal": markets whose recorded debt is far above the principal still owed, which shows interest piling up on paper in stuck or abandoned markets. Answers questions like "which Morpho markets lost the most money?", "where did USDC lenders lose money on Morpho?" or "which markets show debt that will never be repaid?". Optional filter by loan asset (symbol like USDC or a token address).',
  input: {
    rank_by: z.enum(['realized_loss', 'debt_above_principal']).default('realized_loss').describe('realized_loss (default) or debt_above_principal'),
    loan_asset: z.string().optional().describe('Loan token symbol (USDC, WETH…) or address. Omit for all markets.'),
    limit: z.number().int().min(1).max(50).default(15),
  },
  async run({ rank_by = 'realized_loss', loan_asset, limit = 15 }, ctx) {
    const loss = rank_by === 'realized_loss';
    const w = { ...tokenFilter(loan_asset, 'loanAsset', 'loanToken'), ...(loss ? { loss_gt: '0' } : { interestOwed_gt: '0' }) };
    const d = await ctx.ask('morpho-blue', `query($w: Market_filter!) {
      markets(first: 1000, where: $w, orderBy: ${loss ? 'lossNormalized' : 'interestOwedNormalized'}, orderDirection: desc) {
        id lltv ${ASSETS} supplyNormalized totalBorrowNormalized lossNormalized lossEvents liquidations worstLossPpm lastLossAt
        netPrincipalOutNormalized principalStillOwedNormalized interestOwedNormalized utilizationPpm fullSince
      } ${META} }`, { w });
    const head = Number(d._meta.block.timestamp);
    const px = await ctx.prices(d.markets.map(m => coin(ETH, m.loanAsset.id)));
    const rows = d.markets.map(m => {
      const p = priceOf(px, ETH, m.loanAsset.id);
      const base = { market_id: m.id, market: marketLabel(m), loan_asset: m.loanAsset.symbol, lltv_pct: lltvPct(m.lltv) };
      if (loss) {
        const bad = num(m.lossNormalized);
        return { ...base, realized_bad_debt: bad, realized_bad_debt_usd: usd(bad, p), loss_events: Number(m.lossEvents), liquidations: Number(m.liquidations), worst_single_loss_pct_of_supply: pctFromPpm(m.worstLossPpm), last_loss_at: iso(m.lastLossAt), supply_now: num(m.supplyNormalized) };
      }
      const above = num(m.interestOwedNormalized);
      return { ...base, recorded_debt: num(m.totalBorrowNormalized), principal_still_owed_at_least: num(m.principalStillOwedNormalized), debt_above_principal: above, debt_above_principal_usd: usd(above, p), realized_bad_debt: num(m.lossNormalized), utilization_pct: pctFromPpm(m.utilizationPpm), stuck_since: iso(m.fullSince), stuck_days: days(m.fullSince, head) };
    });
    const key = loss ? 'realized_bad_debt_usd' : 'debt_above_principal_usd';
    rows.sort(byUsdThenAmount(key, loss ? 'realized_bad_debt' : 'debt_above_principal'));
    return {
      rank_by, loan_asset: loan_asset ?? 'all', markets_found: rows.length,
      ...sumUsd(rows, key), markets: rows.slice(0, limit),
      notes: [loss ? 'realized_bad_debt is debt that liquidations could not cover and that Morpho Blue took from the market\'s lenders.' : DEBT_NOTE, UNITS_NOTE, USD_NOTE,
        ...(rows.length >= 1000 ? ['Only the first 1,000 matching markets were read.'] : [])],
    };
  },
};

const market = {
  name: 'morpho_market',
  title: 'One Morpho Blue market in depth',
  description: 'Full picture of one Morpho Blue market on Ethereum: supply and recorded debt, how much lenders can withdraw now, whether it is stuck at 100% utilization and since when, recorded debt against principal still owed, realized bad debt, largest borrowers, latest liquidations and the Morpho Vault V2 vaults with money in it. Needs the 32-byte market id (get it from morpho_markets, morpho_stuck_markets or morpho_vault).',
  input: {
    market_id: z.string().describe('Morpho Blue market id: 0x followed by 64 hex characters'),
    top_borrowers: z.number().int().min(0).max(50).default(10),
  },
  async run({ market_id, top_borrowers = 10 }, ctx) {
    const id = bytes32(market_id, 'market_id');
    const d = await ctx.ask('morpho-blue', `query($id: ID!, $n: Int!) {
      market(id: $id) {
        id lltv oracle irm createdBlock ${ASSETS}
        supply supplyNormalized totalBorrow totalBorrowNormalized totalSupplyShares totalBorrowShares collateralNormalized
        utilizationPpm fullSince lastBorrowAt lastRepayAt lastWithdrawAt openBorrowers openLenders
        lossNormalized lossEvents liquidations worstLossPpm lastLossAt repaidNormalized grossInterestNormalized
        netPrincipalOutNormalized principalStillOwedNormalized interestOwedNormalized
        positions(first: $n, where: {borrowShares_gt: "0"}, orderBy: borrowShares, orderDirection: desc) {
          user borrowShares collateralNormalized liquidations repaidInLiquidationsNormalized
        }
        history(first: 5, orderBy: timestamp, orderDirection: desc) {
          timestamp borrower liquidator repaidNormalized seizedNormalized lossNormalized lossPpm tx
        }
      } ${META} }`, { id, n: top_borrowers });
    const m = d.market;
    if (!m) throw new UserError(`No Morpho Blue market with id ${id} on Ethereum.`);
    const head = Number(d._meta.block.timestamp);
    const dec = m.loanAsset.decimals;
    const px = await ctx.prices([coin(ETH, m.loanAsset.id), coin(ETH, m.collateralAsset?.id)]);
    const p = priceOf(px, ETH, m.loanAsset.id);
    const free = BigInt(m.supply) - BigInt(m.totalBorrow);
    const vaults = (await exposedVaults(ctx, [id])).get(id) || [];
    const supply = num(m.supplyNormalized);
    return {
      market: { market_id: m.id, market: marketLabel(m), loan_asset: { symbol: m.loanAsset.symbol, address: m.loanAsset.id }, collateral_asset: m.collateralAsset ? { symbol: m.collateralAsset.symbol, address: m.collateralAsset.id } : null, lltv_pct: lltvPct(m.lltv), oracle: m.oracle, irm: m.irm, created_block: Number(m.createdBlock) },
      state: {
        supplied_by_lenders: supply, supplied_usd: usd(supply, p),
        recorded_debt: num(m.totalBorrowNormalized),
        available_to_withdraw: free > 0n ? toUnits(free, dec) : 0,
        utilization_pct: pctFromPpm(m.utilizationPpm),
        stuck_since: iso(m.fullSince), stuck_days: days(m.fullSince, head),
        collateral_posted: num(m.collateralNormalized),
        open_borrowers: Number(m.openBorrowers), open_lenders: Number(m.openLenders),
        last_borrow_at: iso(m.lastBorrowAt), last_repay_at: iso(m.lastRepayAt), last_withdraw_at: iso(m.lastWithdrawAt),
      },
      debt: { recorded_debt: num(m.totalBorrowNormalized), principal_still_owed_at_least: num(m.principalStillOwedNormalized), debt_above_principal: num(m.interestOwedNormalized), net_principal_out_at_least: num(m.netPrincipalOutNormalized) },
      losses: { realized_bad_debt: num(m.lossNormalized), realized_bad_debt_usd: usd(num(m.lossNormalized), p), loss_events: Number(m.lossEvents), liquidations: Number(m.liquidations), repaid_in_liquidations: num(m.repaidNormalized), worst_single_loss_pct_of_supply: pctFromPpm(m.worstLossPpm), last_loss_at: iso(m.lastLossAt) },
      top_borrowers: m.positions.map(b => ({ borrower: b.user, owes: toUnits(sharesToAssets(b.borrowShares, m.totalBorrow, m.totalBorrowShares), dec), collateral: num(b.collateralNormalized), times_liquidated: Number(b.liquidations), repaid_in_liquidations: num(b.repaidInLiquidationsNormalized) })),
      recent_liquidations: m.history.map(l => ({ time: iso(l.timestamp), borrower: l.borrower, liquidator: l.liquidator, repaid: num(l.repaidNormalized), seized_collateral: num(l.seizedNormalized), bad_debt: num(l.lossNormalized), bad_debt_pct_of_supply: pctFromPpm(l.lossPpm), tx: l.tx })),
      vaults_with_money_here: vaults,
      notes: [STUCK_NOTE, DEBT_NOTE, 'owes is computed from borrow shares and can include interest. A borrower can be a contract or another protocol.', UNITS_NOTE, USD_NOTE],
    };
  },
};

const stuck = {
  name: 'morpho_stuck_markets',
  title: 'Morpho Blue markets where lenders cannot withdraw',
  description: 'Lists Morpho Blue markets on Ethereum at 99.9% utilization or more, where lenders cannot take their money out, with how long they have been stuck, how much lenders have inside, when anyone last repaid or withdrew, and which Morpho Vault V2 vaults have money there. Answers "which Morpho markets are stuck?", "where are lenders trapped?" or "which vaults are exposed to frozen markets?".',
  input: {
    min_days: z.number().min(0).default(0).describe('Only markets stuck for at least this many days'),
    min_supply_usd: z.number().min(0).default(1000).describe('Skip markets with less lender money than this, in USD at today\'s price. Markets without a price are kept.'),
    limit: z.number().int().min(1).max(50).default(20),
  },
  async run({ min_days = 0, min_supply_usd = 1000, limit = 20 }, ctx) {
    const d = await ctx.ask('morpho-blue', `query {
      markets(first: 1000, where: {utilizationPpm_gte: "999000", supply_gt: "0"}, orderBy: fullSince, orderDirection: asc) {
        id lltv ${ASSETS} supplyNormalized totalBorrowNormalized utilizationPpm fullSince lastBorrowAt lastRepayAt lastWithdrawAt
        openBorrowers openLenders lossNormalized interestOwedNormalized principalStillOwedNormalized
      } ${META} }`);
    const head = Number(d._meta.block.timestamp);
    const px = await ctx.prices(d.markets.map(m => coin(ETH, m.loanAsset.id)));
    let rows = d.markets.map(m => {
      const supply = num(m.supplyNormalized);
      return {
        market_id: m.id, market: marketLabel(m), lltv_pct: lltvPct(m.lltv),
        lenders_money: supply, lenders_money_usd: usd(supply, priceOf(px, ETH, m.loanAsset.id)),
        recorded_debt: num(m.totalBorrowNormalized), principal_still_owed_at_least: num(m.principalStillOwedNormalized),
        utilization_pct: pctFromPpm(m.utilizationPpm), stuck_since: iso(m.fullSince), stuck_days: days(m.fullSince, head),
        last_repay_at: iso(m.lastRepayAt), last_withdraw_at: iso(m.lastWithdrawAt), last_borrow_at: iso(m.lastBorrowAt),
        open_lenders: Number(m.openLenders), open_borrowers: Number(m.openBorrowers), realized_bad_debt: num(m.lossNormalized),
      };
    }).filter(r => (r.stuck_days ?? 0) >= min_days && (r.lenders_money_usd == null || r.lenders_money_usd >= min_supply_usd));
    rows.sort(byUsdThenAmount('lenders_money_usd', 'lenders_money'));
    const total = sumUsd(rows, 'lenders_money_usd');
    rows = rows.slice(0, limit);
    const vaults = await exposedVaults(ctx, rows.map(r => r.market_id));
    for (const r of rows) r.vaults_with_money_here = vaults.get(r.market_id) || [];
    return {
      stuck_markets_found: total.priced + total.unpriced, lenders_money_total_usd: total.total_usd, markets_without_price: total.unpriced,
      markets: rows, notes: [STUCK_NOTE, DEBT_NOTE, UNITS_NOTE, USD_NOTE],
    };
  },
};

const liquidations = {
  name: 'morpho_liquidations',
  title: 'Morpho Blue liquidations',
  description: 'Latest liquidations on Morpho Blue (Ethereum), optionally for one market, one borrower, only those that left bad debt, or only the last N days. Each row has what the liquidator repaid, the collateral seized, the bad debt left behind and its share of the market\'s supply, with the transaction. Answers "what was liquidated on Morpho this week?" or "which liquidations caused losses?".',
  input: {
    market_id: z.string().optional().describe('Only this market (0x + 64 hex)'),
    borrower: z.string().optional().describe('Only this borrower address'),
    with_bad_debt_only: z.boolean().default(false),
    since_days: z.number().min(0).optional().describe('Only the last N days'),
    limit: z.number().int().min(1).max(100).default(20),
  },
  async run({ market_id, borrower, with_bad_debt_only = false, since_days, limit = 20 }, ctx) {
    const w = {};
    if (market_id) w.market = bytes32(market_id, 'market_id');
    if (borrower) w.borrower = address(borrower, 'borrower');
    if (with_bad_debt_only) w.loss_gt = '0';
    if (since_days != null) w.timestamp_gte = since(ctx.nowSec(), since_days);
    const d = await ctx.ask('morpho-blue', `query($w: Liquidation_filter!, $n: Int!) {
      liquidations(first: $n, where: $w, orderBy: timestamp, orderDirection: desc) {
        timestamp tx borrower liquidator market { id lltv } ${ASSETS}
        repaidNormalized seizedNormalized lossNormalized lossPpm supplyBeforeNormalized
      } ${META} }`, { w, n: limit });
    const px = await ctx.prices(d.liquidations.flatMap(l => [coin(ETH, l.loanAsset.id), coin(ETH, l.collateralAsset?.id)]));
    const rows = d.liquidations.map(l => {
      const repaid = num(l.repaidNormalized), seized = num(l.seizedNormalized), bad = num(l.lossNormalized);
      const p = priceOf(px, ETH, l.loanAsset.id);
      return {
        time: iso(l.timestamp), market_id: l.market.id, market: marketLabel(l), borrower: l.borrower, liquidator: l.liquidator,
        repaid, repaid_usd: usd(repaid, p), seized_collateral: seized, seized_usd: usd(seized, priceOf(px, ETH, l.collateralAsset?.id)),
        bad_debt: bad, bad_debt_usd: usd(bad, p), bad_debt_pct_of_supply: pctFromPpm(l.lossPpm), tx: l.tx,
      };
    });
    return { liquidations: rows, notes: ['repaid is in the loan token, seized_collateral in the collateral token.', UNITS_NOTE, USD_NOTE] };
  },
};

const wallet = {
  name: 'morpho_wallet',
  title: 'Morpho positions and losses of one wallet',
  description: 'Everything one address has on Morpho on Ethereum: Morpho Blue positions (supplied, borrowed, collateral, times liquidated and losses taken as a lender, unrealized part included) and Morpho Vault V2 holdings (current value, deposits, withdrawals and its share of each vault loss). Answers "did this wallet lose money on Morpho?" or "what does this address have on Morpho?".',
  input: { address: z.string().describe('Wallet or contract address') },
  async run({ address: a }, ctx) {
    const user = address(a);
    const [blue, vaults] = await Promise.all([
      ctx.ask('morpho-blue', `query($w: Position_filter!) {
        positions(first: 1000, where: $w) {
          market { id lltv ${ASSETS} supply totalSupplyShares totalBorrow totalBorrowShares lossIndex utilizationPpm fullSince }
          supplyShares borrowShares collateralNormalized lostAssets lossIndexPaid liquidations repaidInLiquidationsNormalized updatedAt
        } ${META} }`, { w: { user } }),
      ctx.ask('morpho-vaults', `query($w: Holder_filter!) {
        holders(first: 1000, where: $w) {
          vault { id name curator lossIndex sharePrice assetToken { id symbol decimals } }
          shares sharesNormalized lostAssets lossIndexPaid depositedNormalized withdrawnNormalized firstAt
        } ${META} }`, { w: { account: user } }),
    ]);
    const px = await ctx.prices([...blue.positions.map(p => coin(ETH, p.market.loanAsset.id)), ...vaults.holders.map(h => coin(ETH, h.vault.assetToken.id))]);
    const markets = blue.positions.map(p => {
      const m = p.market, dec = m.loanAsset.decimals, price = priceOf(px, ETH, m.loanAsset.id);
      const lost = toUnits(accruedLoss(p.lostAssets, p.supplyShares, m.lossIndex, p.lossIndexPaid), dec);
      const supplied = toUnits(sharesToAssets(p.supplyShares, m.supply, m.totalSupplyShares), dec);
      const borrowed = toUnits(sharesToAssets(p.borrowShares, m.totalBorrow, m.totalBorrowShares), dec);
      return {
        market_id: m.id, market: marketLabel(m), supplied_now: supplied, supplied_usd: usd(supplied, price), borrowed_now: borrowed, borrowed_usd: usd(borrowed, price),
        collateral: num(p.collateralNormalized), lost_as_lender: lost, lost_as_lender_usd: usd(lost, price),
        times_liquidated: Number(p.liquidations), repaid_in_liquidations: num(p.repaidInLiquidationsNormalized),
        market_utilization_pct: pctFromPpm(m.utilizationPpm), market_stuck_since: iso(m.fullSince), last_change: iso(p.updatedAt),
      };
    }).filter(r => r.supplied_now || r.borrowed_now || r.collateral || r.lost_as_lender || r.times_liquidated);
    const holdings = vaults.holders.map(h => {
      const v = h.vault, dec = v.assetToken.decimals, price = priceOf(px, ETH, v.assetToken.id);
      const value = v.sharePrice != null && h.sharesNormalized != null ? num(Number(h.sharesNormalized) * Number(v.sharePrice)) : null;
      const lost = toUnits(accruedLoss(h.lostAssets, h.shares, v.lossIndex, h.lossIndexPaid), dec);
      return { vault: v.id, name: v.name, curator: v.curator, asset: v.assetToken.symbol, value_now: value, value_usd: usd(value, price), deposited: num(h.depositedNormalized), withdrawn: num(h.withdrawnNormalized), share_of_vault_losses: lost, share_of_vault_losses_usd: usd(lost, price), holder_since: iso(h.firstAt) };
    }).filter(r => r.value_now || r.deposited || r.share_of_vault_losses);
    const lossUsd = [...markets.map(r => r.lost_as_lender_usd), ...holdings.map(r => r.share_of_vault_losses_usd)].filter(x => x != null).reduce((a, b) => a + b, 0);
    return {
      address: user, total_losses_usd: Math.round(lossUsd * 100) / 100,
      morpho_blue_positions: markets, vault_v2_holdings: holdings,
      notes: ['lost_as_lender is the wallet\'s share of bad debt in markets it supplied, including losses not yet settled on its position. Money deposited through a vault shows under vault_v2_holdings, not as a market position.', 'value_now uses the share price at the vault\'s last accounted operation.', 'Vaults other than Morpho Vault V2 (for example MetaMorpho V1) are not covered.', UNITS_NOTE, USD_NOTE],
    };
  },
};

export default [markets, market, stuck, liquidations, wallet];
