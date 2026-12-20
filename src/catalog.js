// The 11 subgraphs this server reads, all published on The Graph Network.
// `id` is the subgraph ID: the gateway always serves its current version.

export const SUBGRAPHS = [
  {
    key: 'morpho-blue', id: '4EnZ2MTtkdLG9w8XqbP6nEimD8kBmddun1HaZfPbEiNw', version: 'v0.3.1',
    chain: 'ethereum', schema: 'morpho-blue.graphql',
    name: 'Morpho Blue Loss Intelligence for Ethereum',
    covers: 'Every Morpho Blue market on Ethereum since launch (block 18,883,124): realized bad debt, liquidations, recorded debt against principal still owed, markets stuck at 100% utilization, borrower and lender positions, and each lender\'s share of every loss.',
  },
  {
    key: 'morpho-vaults', id: '6up5oAbVVpxAqfszzDmsgpnnTST9yknS5ZvQm1rxsHiW', version: 'v0.3.0',
    chain: 'ethereum', schema: 'morpho-vaults.graphql',
    name: 'Morpho Vault V2 Risk Intelligence for Ethereum',
    covers: 'Every Morpho Vault V2 on Ethereum (from block 23,375,073): value, share price, accounted losses and how they split among holders, holder balances, how much each vault has placed in every Morpho Blue market, risk limits, roles and daily flows.',
  },
  {
    key: 'aave-ethereum', id: 'AQhBTEUat8EKFz7sntqTo3fMYusJ3BbQbi4uGiwT5oD3', version: 'v5.1.0',
    chain: 'ethereum', network: 'ethereum', schema: 'aave.graphql',
    name: 'Aave V3 and Compound V3 Risk Intelligence, Ethereum',
    covers: 'Aave V3 and Compound V3 on Ethereum: health factor of every account touched by an event, risk buckets, liquidations, per-reserve daily flows and liquidators.',
  },
  {
    key: 'aave-arbitrum', id: 'C4EGD574KuKV8GeAnaTkwjQ5fRtZYAMBMFSyimRXijqY', version: 'v5.1.0',
    chain: 'arbitrum', network: 'arbitrum', schema: 'aave.graphql',
    name: 'Aave V3 Risk Intelligence, Arbitrum',
    covers: 'Aave V3 on Arbitrum: account health factors, risk buckets, liquidations and daily flows.',
  },
  {
    key: 'aave-base', id: 'Bf9yBDX9XrpNXLkfktdaSYBbfswdxcFkXzdMmBvL83SF', version: 'v5.1.0',
    chain: 'base', network: 'base', schema: 'aave.graphql',
    name: 'Aave V3 Risk Intelligence, Base',
    covers: 'Aave V3 on Base: account health factors, risk buckets, liquidations and daily flows.',
  },
  {
    key: 'aave-optimism', id: '9hdBacnHPDmiMCNjdFUcPFgGcPPnYWrofsKvqjoEvcKu', version: 'v5.1.0',
    chain: 'optimism', network: 'optimism', schema: 'aave.graphql',
    name: 'Aave V3 Risk Intelligence, Optimism',
    covers: 'Aave V3 on Optimism: account health factors, risk buckets, liquidations and daily flows.',
  },
  {
    key: 'aave-polygon', id: 'FBVyahKnFFc1b6E7CpRHK59whHta3AkLCAgqfpReXAvK', version: 'v5.1.0',
    chain: 'polygon', network: 'polygon', schema: 'aave.graphql',
    name: 'Aave V3 Risk Intelligence, Polygon',
    covers: 'Aave V3 on Polygon: account health factors, risk buckets, liquidations and daily flows.',
  },
  {
    key: 'aave-deficit', id: '7P8rxnUoaFbEXa2vYtopJHhRE8ontaoUndH4M8Q4BpKx', version: 'v0.2.0',
    chain: 'ethereum', schema: 'aave-deficit.graphql',
    name: 'Aave V3 Deficit and Recovery for Ethereum',
    covers: 'Bad debt (deficit) recorded by the Aave V3 Ethereum core market per reserve: created, covered, still outstanding, peak, and every episode and movement.',
  },
  {
    key: 'aave-governance', id: '9tCMX6S4hPFZeg6WXQf5WJFR8ZWuKZfETB2PsuZCpV57', version: 'v0.2.0',
    chain: 'ethereum', schema: 'aave-governance.graphql',
    name: 'Aave V3 Governance Risk Intelligence for Ethereum',
    covers: 'Every risk parameter change in the Aave V3 Ethereum core market: LTV, liquidation threshold and bonus, supply and borrow caps, reserve factor, freezes, pauses and fees, with the previous value.',
  },
  {
    key: 'token-supply', id: 'BokoWZKVALxpJWLqFyaH9e1sAKDKxgoqt3Y1DFYjufZF', version: 'v0.2.0',
    chain: 'ethereum', schema: 'token-supply.graphql',
    name: 'Ethereum Token Supply Tracker',
    covers: 'Mints and burns (transfers from or to the zero address) of every ERC-20 on Ethereum from block 26,400,000, and since creation for GRT, COMP and AAVE.',
  },
  {
    key: 'token-dormancy', id: '7Sv6R9WdtG5wmq366XUGdA89GavwHDHDWVwvi2JcMXDa', version: 'v0.2.0',
    chain: 'ethereum', schema: 'token-dormancy.graphql',
    name: 'Ethereum Dormant Token Activity',
    covers: 'Accounts that send an ERC-20 after at least 24 hours without sending it, for every token on Ethereum from block 26,500,000, and since creation for GRT, COMP and AAVE.',
  },
];

export const BY_KEY = Object.fromEntries(SUBGRAPHS.map(s => [s.key, s]));
export const AAVE_NETWORKS = ['ethereum', 'arbitrum', 'base', 'optimism', 'polygon'];
export const aaveSubgraph = network => BY_KEY['aave-' + network];

// Tokens tracked since creation by token-supply and token-dormancy.
export const DEEP_TOKENS = {
  '0xc944e90c64b2c07662a292be6244bdf05cda44a7': 'GRT',
  '0xc00e94cb662c3520282e6f5717214004a7f26888': 'COMP',
  '0x7fc66500c84a76ad7e9c93437bfc5ac33e2ddae9': 'AAVE',
};
