import { z } from 'zod';
import { META, num, toUnits, pctFromPpm, lltvPct, iso, usd, days, accruedLoss, address, isAddress, symbolVariants, UserError } from '../units.js';
import { coin } from '../prices.js';
import { tokenFilter, priceOf, marketLabel, byUsdThenAmount, sumUsd, USD_NOTE, UNITS_NOTE } from './common.js';

const ETH = 'ethereum';
const ACCOUNTING_NOTE = 'A vault only accounts interest and losses when someone interacts with it: accounted_at says how current the value is. A loss is an accounting entry; the vault may recover part of it later (it then shows as interest).';

const vaultsTool = {
  name: 'morpho_vaults',
  title: 'Morpho Vault V2 vaults ranked by losses',
  description: 'Morpho Vault V2 vaults on Ethereum. view "largest_losses": vaults ranked by total accounted losses, with interest earned, worst single drop, holders and value now. view "recent_losses": the latest loss events, each with the drop as a percentage of the vault and how many holders it hit. Answers "which Morpho vaults lost money?", "how much did depositors of a vault lose?" or "were there vault losses this month?". Optional filter by asset (USDC, WETH… or address).',
  input: {
    view: z.enum(['largest_losses', 'recent_losses']).default('largest_losses'),
    asset: z.string().optional().describe('Vault asset symbol or address'),
    min_drop_pct: z.number().min(0).default(0.1).describe('recent_losses only: ignore drops smaller than this percentage of the vault'),
    limit: z.number().int().min(1).max(50).default(15),
  },
  async run({ view = 'largest_losses', asset, min_drop_pct = 0.1, limit = 15 }, ctx) {
    if (view === 'recent_losses') {
      const w = { lossPpm_gte: String(Math.round(min_drop_pct * 1e4)) };
      if (asset && isAddress(asset)) w.vault_ = { asset: address(asset) };
      const d = await ctx.ask('morpho-vaults', `query($w: VaultLoss_filter!, $n: Int!) {
        vaultLosses(first: $n, where: $w, orderBy: timestamp, orderDirection: desc) {
          vault { id name curator assetToken { id symbol decimals } } timestamp lossNormalized lossPpm assetsBeforeNormalized holderCount transaction
        } ${META} }`, { w, n: asset && !isAddress(asset) ? 500 : limit });
      let list = d.vaultLosses;
      if (asset && !isAddress(asset)) { const s = symbolVariants(asset); list = list.filter(l => s.includes(l.vault.assetToken.symbol)).slice(0, limit); }
      const px = await ctx.prices(list.map(l => coin(ETH, l.vault.assetToken.id)));
      return {
        view, loss_events: list.map(l => {
          const lost = num(l.lossNormalized);
          return { time: iso(l.timestamp), vault: l.vault.id, name: l.vault.name, curator: l.vault.curator, asset: l.vault.assetToken.symbol, lost, lost_usd: usd(lost, priceOf(px, ETH, l.vault.assetToken.id)), drop_pct_of_vault: pctFromPpm(l.lossPpm), vault_value_before: num(l.assetsBeforeNormalized), holders_hit: Number(l.holderCount), tx: l.transaction };
        }),
        notes: [ACCOUNTING_NOTE, UNITS_NOTE, USD_NOTE],
      };
    }
    const w = { loss_gt: '0', ...tokenFilter(asset, 'assetToken', 'asset') };
    const d = await ctx.ask('morpho-vaults', `query($w: Vault_filter!) {
      vaults(first: 1000, where: $w, orderBy: lossNormalized, orderDirection: desc) {
        id name symbol curator assetToken { id symbol decimals } lossNormalized interestNormalized lossEvents worstLossPpm lastLossAt
        totalAssetsNormalized sharePrice holderCount accruedAt
      } ${META} }`, { w });
    const px = await ctx.prices(d.vaults.map(v => coin(ETH, v.assetToken.id)));
    const rows = d.vaults.map(v => {
      const p = priceOf(px, ETH, v.assetToken.id), lost = num(v.lossNormalized), value = num(v.totalAssetsNormalized);
      return { vault: v.id, name: v.name, curator: v.curator, asset: v.assetToken.symbol, total_losses: lost, total_losses_usd: usd(lost, p), interest_earned: num(v.interestNormalized), loss_events: Number(v.lossEvents), worst_single_drop_pct: pctFromPpm(v.worstLossPpm), last_loss_at: iso(v.lastLossAt), value_now: value, value_usd: usd(value, p), share_price: num(v.sharePrice), holders: Number(v.holderCount), accounted_at: iso(v.accruedAt) };
    });
    rows.sort(byUsdThenAmount('total_losses_usd', 'total_losses'));
    return { view, vaults_with_losses: rows.length, ...sumUsd(rows, 'total_losses_usd'), vaults: rows.slice(0, limit), notes: [ACCOUNTING_NOTE, 'Losses are never netted against later gains: compare total_losses with interest_earned.', UNITS_NOTE, USD_NOTE] };
  },
};

const vaultTool = {
  name: 'morpho_vault',
  title: 'One Morpho Vault V2 in depth',
  description: 'Full picture of one Morpho Vault V2 on Ethereum: value and share price, interest earned and losses, where the money is placed (each Morpho Blue market, with whether that market is stuck or has bad debt), largest holders with their share of the losses, and the latest loss events. Answers "is this vault safe?", "where does this vault lend?" or "who lost money in this vault?".',
  input: {
    vault: z.string().describe('Vault address'),
    top_holders: z.number().int().min(0).max(100).default(10),
  },
  async run({ vault, top_holders = 10 }, ctx) {
    const id = address(vault, 'vault');
    const d = await ctx.ask('morpho-vaults', `query($id: ID!, $n: Int!) {
      vault(id: $id) {
        id name symbol owner curator createdAt assetToken { id symbol decimals }
        totalAssets totalAssetsNormalized totalShares sharePrice accruedAt interestNormalized lossNormalized lossEvents worstLossPpm lastLossAt lossIndex holderCount
        caps(first: 200, where: {kind: MARKET, allocation_gt: "0"}, orderBy: allocation, orderDirection: desc) {
          morphoMarket adapter collateralAsset { symbol } lltv allocationNormalized allocatedAt absoluteNormalized relativeFraction
        }
        holders(first: $n, where: {shares_gt: "0"}, orderBy: shares, orderDirection: desc) {
          account shares sharesNormalized depositedNormalized withdrawnNormalized lostAssets lossIndexPaid firstAt
        }
        losses(first: 10, orderBy: timestamp, orderDirection: desc) { timestamp lossNormalized lossPpm assetsBeforeNormalized holderCount transaction }
      } ${META} }`, { id, n: top_holders });
    const v = d.vault;
    if (!v) throw new UserError(`No Morpho Vault V2 at ${id} on Ethereum. Vaults of other versions (MetaMorpho V1) are not covered.`);
    const dec = v.assetToken.decimals;
    const px = await ctx.prices([coin(ETH, v.assetToken.id)]);
    const p = priceOf(px, ETH, v.assetToken.id);
    const ids = [...new Set(v.caps.map(c => c.morphoMarket).filter(Boolean))];
    let status = new Map(), head = null;
    if (ids.length) {
      const m = await ctx.ask('morpho-blue', `query($w: Market_filter!) {
        markets(first: 1000, where: $w) { id loanAsset { symbol } collateralAsset { symbol } utilizationPpm fullSince lossNormalized lastLossAt interestOwedNormalized } ${META} }`, { w: { id_in: ids } });
      head = Number(m._meta.block.timestamp);
      status = new Map(m.markets.map(x => [x.id, x]));
    }
    const value = num(v.totalAssetsNormalized);
    return {
      vault: { address: v.id, name: v.name, symbol: v.symbol, asset: { symbol: v.assetToken.symbol, address: v.assetToken.id }, curator: v.curator, owner: v.owner, created_at: iso(v.createdAt) },
      value: { total_assets: value, total_assets_usd: usd(value, p), share_price: num(v.sharePrice), accounted_at: iso(v.accruedAt), holders: Number(v.holderCount) },
      results: { interest_earned: num(v.interestNormalized), total_losses: num(v.lossNormalized), total_losses_usd: usd(num(v.lossNormalized), p), loss_events: Number(v.lossEvents), worst_single_drop_pct: pctFromPpm(v.worstLossPpm), last_loss_at: iso(v.lastLossAt) },
      where_the_money_is: v.caps.map(c => {
        const s = status.get(c.morphoMarket);
        return {
          market_id: c.morphoMarket, market: s ? marketLabel(s) : (c.collateralAsset?.symbol ?? '?') + '/' + v.assetToken.symbol, lltv_pct: lltvPct(c.lltv),
          allocation: num(c.allocationNormalized), allocated_at: iso(c.allocatedAt), cap: num(c.absoluteNormalized), cap_pct_of_vault: c.relativeFraction == null ? null : num(Number(c.relativeFraction) * 100),
          market_utilization_pct: s ? pctFromPpm(s.utilizationPpm) : null, market_stuck_since: s ? iso(s.fullSince) : null, market_stuck_days: s ? days(s.fullSince, head) : null,
          market_realized_bad_debt: s ? num(s.lossNormalized) : null,
        };
      }),
      top_holders: v.holders.map(h => {
        const lost = toUnits(accruedLoss(h.lostAssets, h.shares, v.lossIndex, h.lossIndexPaid), dec);
        const val = v.sharePrice != null && h.sharesNormalized != null ? num(Number(h.sharesNormalized) * Number(v.sharePrice)) : null;
        return { account: h.account, value_now: val, deposited: num(h.depositedNormalized), withdrawn: num(h.withdrawnNormalized), share_of_losses: lost, holder_since: iso(h.firstAt) };
      }),
      recent_losses: v.losses.map(l => ({ time: iso(l.timestamp), lost: num(l.lossNormalized), drop_pct_of_vault: pctFromPpm(l.lossPpm), vault_value_before: num(l.assetsBeforeNormalized), holders_hit: Number(l.holderCount), tx: l.transaction })),
      notes: [ACCOUNTING_NOTE, 'allocation is updated when the vault moves money in or out of a market, so later interest and losses are not in it.', 'A holder can be another vault or a contract; its own depositors are not visible here. Losses stay with whoever held the shares when they happened.', UNITS_NOTE, USD_NOTE],
    };
  },
};

export default [vaultsTool, vaultTool];
