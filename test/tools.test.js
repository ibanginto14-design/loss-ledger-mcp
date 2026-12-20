import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS, runTool } from '../src/tools/index.js';
import { sharesToAssets, accruedLoss, toUnits, intString, lltvPct } from '../src/units.js';
import { createGraph } from '../src/graph.js';
import { BY_KEY } from '../src/catalog.js';

const tool = name => TOOLS.find(t => t.name === name);
const NOW = 1_800_000_000_000;
const meta = { block: { number: 100, timestamp: String(NOW / 1000 - 120) }, hasIndexingErrors: false };

// answers: list of functions (key, query, variables) -> data, used in order of calls
function env(answers, prices = {}) {
  const calls = [];
  return {
    calls,
    graph: async (sub, query, variables) => {
      calls.push({ key: sub.key, query, variables });
      const data = answers.shift()(sub.key, query, variables);
      return { data: { ...data, _meta: meta }, freshness: { subgraph: sub.key, block: 100, minutes_behind: 2 } };
    },
    prices: async coins => new Map(coins.filter(c => prices[c] != null).map(c => [c, { price: prices[c], symbol: null, decimals: null }])),
    now: () => NOW,
    readSchema: async () => 'type X',
  };
}

test('share and loss arithmetic', () => {
  assert.equal(sharesToAssets(10n ** 12n, 1_000_000n, 10n ** 12n), 1_000_000n);
  assert.equal(sharesToAssets(1n, 1_000_000n, 10n ** 12n), 0n);
  assert.equal(accruedLoss('5', '2000000000000000000', String(3n * 10n ** 36n), String(10n ** 36n)), 5n + 4_000_000_000_000_000_000n);
  assert.equal(toUnits(1_234_567_890n, 6), 1234.57);
  assert.equal(toUnits(-1_500_000n, 6), -1.5);
  assert.equal(intString('1.5e+21'), 1_500_000_000_000_000_000_000n);
  assert.equal(intString('12345.678'), 12345n);
  assert.equal(lltvPct('860000000000000000'), 86);
});

test('every tool has a name, description and run', () => {
  assert.equal(TOOLS.length, 17);
  for (const t of TOOLS) {
    assert.match(t.name, /^[a-z_]+$/);
    assert.ok(t.description.length > 80, t.name);
    assert.equal(typeof t.run, 'function');
  }
});

test('morpho_market computes borrower debt, free liquidity and exposed vaults', async () => {
  const id = '0x' + 'ab'.repeat(32);
  const usdc = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
  const e = env([
    () => ({ market: {
      id, lltv: '915000000000000000', oracle: '0x1', irm: '0x2', createdBlock: '1',
      loanAsset: { id: usdc, symbol: 'USDC', decimals: 6 }, collateralAsset: { id: '0x' + '11'.repeat(20), symbol: 'sdeUSD', decimals: 18 },
      supply: '7380000000000', supplyNormalized: '7380000', totalBorrow: '7380000000000', totalBorrowNormalized: '7380000',
      totalSupplyShares: '7380000000000000000', totalBorrowShares: '7380000000000000000', collateralNormalized: '0',
      utilizationPpm: '1000000', fullSince: String(NOW / 1000 - 10 * 86400), lastBorrowAt: null, lastRepayAt: null, lastWithdrawAt: null,
      openBorrowers: '1', openLenders: '40', lossNormalized: '0', lossEvents: '0', liquidations: '0', worstLossPpm: '0', lastLossAt: null,
      repaidNormalized: '0', grossInterestNormalized: '0', netPrincipalOutNormalized: '7380000', principalStillOwedNormalized: '7380000', interestOwedNormalized: '44818620000',
      positions: [{ user: '0xb0', borrowShares: '7380000000000000000', collateralNormalized: '0', liquidations: '0', repaidInLiquidationsNormalized: '0' }],
      history: [],
    } }),
    () => ({ riskCaps: [{ morphoMarket: id, allocationNormalized: '2500000', allocatedAt: '1', vault: { id: '0xv', name: 'Alpha', curator: '0xc', assetToken: { symbol: 'USDC' } } }] }),
  ], { ['ethereum:' + usdc]: 1 });
  const r = await runTool(tool('morpho_market'), { market_id: id }, e);
  assert.equal(r.market.market, 'sdeUSD/USDC');
  assert.equal(r.market.lltv_pct, 91.5);
  assert.equal(r.state.available_to_withdraw, 0);
  assert.equal(r.state.stuck_days, 9.9986); // measured to the subgraph's last block, 2 minutes before now
  assert.equal(r.top_borrowers[0].owes, 7380000);
  assert.equal(r.debt.debt_above_principal, 44818620000);
  assert.equal(r.vaults_with_money_here[0].allocation, 2500000);
  assert.equal(r.losses.realized_bad_debt_usd, 0);
  assert.equal(r.data_freshness.length, 2);
  assert.deepEqual(e.calls[1].variables.w, { kind: 'MARKET', morphoMarket_in: [id], allocation_gt: '0' });
});

test('morpho_wallet adds unsettled losses and vault losses', async () => {
  const usdc = '0xa0b86991c6218b36c1d19d4a2e9eb0ce3606eb48';
  const e = env([
    () => ({ positions: [{
      market: { id: '0x' + '01'.repeat(32), lltv: '860000000000000000', loanAsset: { id: usdc, symbol: 'USDC', decimals: 6 }, collateralAsset: { id: '0x2', symbol: 'X', decimals: 18 },
        supply: '1000000000', totalSupplyShares: '1000000000000000', totalBorrow: '0', totalBorrowShares: '0', lossIndex: String(10n ** 36n * 2n / 10n ** 6n), utilizationPpm: '0', fullSince: null },
      supplyShares: '500000000000000', borrowShares: '0', collateralNormalized: '0', lostAssets: '1000000', lossIndexPaid: '0', liquidations: '0', repaidInLiquidationsNormalized: '0', updatedAt: '1',
    }] }),
    () => ({ holders: [{ vault: { id: '0xv', name: 'Alpha', curator: '0xc', lossIndex: String(10n ** 36n / 10n ** 12n), sharePrice: '0.5', assetToken: { id: usdc, symbol: 'USDC', decimals: 6 } },
      shares: String(10n ** 18n * 100n), sharesNormalized: '100', lostAssets: '0', lossIndexPaid: '0', depositedNormalized: '100', withdrawnNormalized: '0', firstAt: '1' }] }),
  ], { ['ethereum:' + usdc]: 1 });
  const r = await runTool(tool('morpho_wallet'), { address: '0x' + 'aa'.repeat(20) }, e);
  // 1 USDC settled + 5e14 shares * 2e-6 per share = 1e9 raw = 1000 USDC pending
  assert.equal(r.morpho_blue_positions[0].lost_as_lender, 1001);
  assert.equal(r.morpho_blue_positions[0].supplied_now, 500);
  assert.equal(r.vault_v2_holdings[0].value_now, 50);
  assert.equal(r.vault_v2_holdings[0].share_of_vault_losses, 100);
  assert.equal(r.total_losses_usd, 1101);
});

test('aave_risk merges networks and keeps going when one fails', async () => {
  const answers = [];
  for (let i = 0; i < 5; i++) {
    answers.push(key => {
      if (key === 'aave-base') throw new Error('down');
      return { protocolStats_collection: [{ protocol: 'aave-v3', network: key, totalPositions: '10', criticalPositions: '1', dangerPositions: '2', warningPositions: '3' }],
        positions: [{ user: '0x' + key.length, protocol: 'aave-v3', healthFactor: '1.02', riskLevel: 'CRITICAL', debtUSD: String(key.length * 1000), collateralUSD: '1', liquidationThreshold: '0.8', lastUpdatedTimestamp: String(NOW / 1000 - 7200) }] };
    });
  }
  const r = await runTool(tool('aave_risk'), {}, env(answers));
  assert.equal(r.networks_failed[0].network, 'base');
  assert.equal(r.risk_buckets.length, 4);
  assert.equal(r.positions_at_risk[0].debt_usd, 13000);
  assert.equal(r.positions_at_risk[0].hours_since_update, 2);
});

test('graph client sends the key as a bearer token and reports freshness', async () => {
  let seen;
  const graph = createGraph({ apiKey: 'k', now: () => NOW, fetch: async (url, opt) => { seen = { url, opt }; return { ok: true, status: 200, json: async () => ({ data: { _meta: meta } }) }; } });
  const r = await graph(BY_KEY['morpho-blue'], '{ _meta { block { number } } }');
  assert.equal(seen.url, 'https://gateway.thegraph.com/api/subgraphs/id/4EnZ2MTtkdLG9w8XqbP6nEimD8kBmddun1HaZfPbEiNw');
  assert.equal(seen.opt.headers.authorization, 'Bearer k');
  assert.equal(r.freshness.minutes_behind, 2);
  await assert.rejects(createGraph({ apiKey: null })(BY_KEY['morpho-blue'], '{}'), /THE_GRAPH_API_KEY/);
});
