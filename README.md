# Loss Ledger MCP

**Ask your AI assistant where DeFi lenders lost money, who is about to be liquidated, and which markets are stuck.**

An open-source [MCP](https://modelcontextprotocol.io) server that gives Claude, Cursor, Claude Code and any other MCP client 17 read-only tools over 11 subgraphs on [The Graph](https://thegraph.com): Morpho Blue, Morpho Vault V2, Aave V3 on five networks, Compound V3, Aave's bad debt and governance, and Ethereum token mints, burns and dormant wallets.

It is the data behind [Loss Ledger](https://loss-ledger-production.up.railway.app), open to any assistant.

[Español](README.es.md)

---

## What you can ask

### Morpho Blue: losses, stuck markets and who is exposed

> Which Morpho markets lost the most money, and when?
> Where did USDC lenders take losses on Morpho?
> Which markets are stuck at 100% utilization, so lenders cannot withdraw? Since when?
> Which Morpho Vault V2 vaults have money in those stuck markets?
> Which markets show recorded debt far above the principal still owed?
> Show me the market 0x23a7…49c8: who borrows, how much is left to withdraw, which vaults are in it.
> What was liquidated on Morpho this week, and which liquidations left bad debt?
> Did this wallet lose money on Morpho? How much, in which markets and vaults?

Some of this disappears from Morpho's official API when its GraphQL API shuts down on 31 January 2027: realized bad debt per market, liquidations, and the list of borrowers of a market.

### Morpho Vault V2: vault losses and who bore them

> Which Morpho vaults have lost money, and how much compared with the interest they earned?
> Were there vault losses this month? How many holders did each one hit?
> Where does this vault lend its money, and is any of it in a stuck market or one with bad debt?
> Who are the largest holders of this vault, and what share of the losses did each take?

### Aave V3 and Compound V3: liquidation risk

> Which large positions on Aave are close to liquidation right now?
> How many accounts are critical, in danger or in warning on each network?
> What was liquidated on Aave on Base in the last 24 hours?
> Is this wallet at risk on Aave? Has it ever been liquidated? What was its lowest health factor?

Networks: Ethereum, Arbitrum, Base, Optimism and Polygon. Compound V3 on Ethereum.

### Aave V3 Ethereum: bad debt and governance

> Does Aave have bad debt? How much is still outstanding, per asset?
> When was bad debt last created or covered?
> What risk parameters did Aave governance change this month?
> When was the WETH LTV lowered? Which assets were frozen or paused?

### Ethereum tokens: mints, burns and dormant wallets

> How much USDC was minted and burned this week? Who made the largest mints?
> Which tokens are being minted or burned the most?
> Did any old GRT, COMP or AAVE holders move their tokens after years?
> Which dormant wallets moved large amounts this month?

### Anything else in the data

> Show me the schema of the Morpho Vault V2 subgraph.
> Run this query against the Aave Polygon subgraph.

---

## Tools

| Tool | What it answers |
| --- | --- |
| `morpho_markets` | Morpho Blue markets ranked by realized bad debt, or by recorded debt above the principal still owed. Filter by loan asset. |
| `morpho_market` | One market in depth: supply, recorded debt, what lenders can withdraw, stuck since, bad debt, largest borrowers, latest liquidations, vaults with money in it. |
| `morpho_stuck_markets` | Markets at 99.9% utilization or more, how long they have been stuck, lender money inside, last repay and withdrawal, exposed vaults. |
| `morpho_liquidations` | Latest liquidations, with repaid, seized, bad debt and its share of supply. Filter by market, borrower, period or bad debt only. |
| `morpho_wallet` | A wallet's Morpho Blue positions and Vault V2 holdings, with its losses as a lender, unsettled part included. |
| `morpho_vaults` | Vault V2 vaults ranked by losses, or the latest loss events with the drop and holders hit. |
| `morpho_vault` | One vault in depth: value, share price, interest and losses, where the money is and the state of each market, largest holders and their losses. |
| `aave_risk` | Positions below a health factor, ranked by debt in USD, and the number of accounts per risk bucket on each network. |
| `aave_liquidations` | Latest Aave V3 and Compound V3 liquidations with debt repaid, collateral seized and liquidator. |
| `aave_wallet` | A wallet's health factor, debt, collateral, lowest observed health factor and liquidations on every network. |
| `aave_bad_debt` | Aave V3 Ethereum bad debt per asset: created, covered, outstanding, peak, open episode and latest movements. |
| `aave_parameter_changes` | Aave V3 Ethereum risk parameter changes with previous and new value: LTV, liquidation threshold and bonus, caps, reserve factor, freezes and pauses. |
| `token_supply` | Mints and burns of a token: totals, daily series and largest events. Without a token, the most active tokens. |
| `token_awakenings` | Accounts sending a token again after a long time, with days asleep, amount and value. |
| `data_status` | The 11 subgraphs, what each covers and how far behind the chain each is. |
| `subgraph_schema` | The GraphQL schema of a subgraph, with notes on units, for custom queries. |
| `query_subgraph` | A custom read-only GraphQL query, for questions the other tools do not cover. |

Every answer ends with `data_freshness`: the last indexed block of each subgraph used and how many minutes behind the chain it is.

---

## Setup

You need [Node.js](https://nodejs.org) 20 or newer, [Git](https://git-scm.com) (npx uses it to fetch the server from GitHub) and a free API key from The Graph.

1. Create an API key at [thegraph.com/studio/apikeys](https://thegraph.com/studio/apikeys/). The first 100,000 queries each month are free.
2. Add the server to your client, with your key in place of `YOUR_KEY`.

**Claude Desktop.** Settings → Developer → Edit Config, then add:

```json
{
  "mcpServers": {
    "loss-ledger": {
      "command": "npx",
      "args": ["-y", "github:ibanginto14-design/loss-ledger-mcp"],
      "env": { "THE_GRAPH_API_KEY": "YOUR_KEY" }
    }
  }
}
```

Restart Claude Desktop.

**Claude Code**

```bash
claude mcp add loss-ledger -e THE_GRAPH_API_KEY=YOUR_KEY -- npx -y github:ibanginto14-design/loss-ledger-mcp
```

**Cursor.** Add the same `mcpServers` block as Claude Desktop to `~/.cursor/mcp.json`.

**VS Code.** Add it to `.vscode/mcp.json` under `"servers"`, with `"type": "stdio"`.

**From a clone**

```bash
git clone https://github.com/ibanginto14-design/loss-ledger-mcp
cd loss-ledger-mcp
npm install
npm test
```

Then use `"command": "node"` and `"args": ["/path/to/loss-ledger-mcp/bin/loss-ledger-mcp.js"]`.

Keep your key in the client's configuration file. Do not paste it into a chat.

### Cost

The server is free. Queries go to The Graph with your own key, so you pay The Graph only past the free 100,000 queries a month: 2 USD per 100,000 after that. Most tools use one or two queries. Aave tools over all networks use five, and `data_status` eleven.

---

## How to read the numbers

- **Token units.** Amounts are in units of the token named next to them: 1.5 means 1.5 USDC or 1.5 WETH. Amounts of different tokens are never added together.
- **USD.** Fields ending in `_usd` use today's price from [DefiLlama](https://defillama.com), not the price on the day of each event. A null `_usd` means there is no reliable price; the token amount is still exact. Aave USD values come from Aave's own oracle at the account's last event.
- **Realized bad debt** (Morpho Blue) is debt that a liquidation could not cover and that the protocol took from the market's lenders.
- **Debt above principal** (Morpho Blue) is recorded debt above the principal that left the market and has not come back: mostly interest accruing on paper. In stuck or abandoned markets it can be huge and may never be paid. It is not proof of a loss.
- **Stuck** means utilization of 99.9% or more: lenders cannot withdraw until borrowers repay or are liquidated.
- **Vault losses** (Vault V2) are accounting entries, recorded only when someone interacts with the vault. A vault can recover part later.
- **Health factors** (Aave) are read from the protocol at each account's last event. Prices move afterwards.

Every tool's answer includes these notes, so the assistant can explain them.

---

## Data

All 11 subgraphs are published on The Graph Network by the author of this server. The Morpho subgraphs were checked value by value against direct contract reads.

| Subgraph | Covers | Explorer |
| --- | --- | --- |
| Morpho Blue Loss Intelligence | Every Morpho Blue market on Ethereum since launch | [4EnZ2M…PbEiNw](https://thegraph.com/explorer/subgraphs/4EnZ2MTtkdLG9w8XqbP6nEimD8kBmddun1HaZfPbEiNw?chain=arbitrum-one) |
| Morpho Vault V2 Risk Intelligence | Every Morpho Vault V2 on Ethereum | [6up5oA…rxsHiW](https://thegraph.com/explorer/subgraphs/6up5oAbVVpxAqfszzDmsgpnnTST9yknS5ZvQm1rxsHiW?chain=arbitrum-one) |
| Aave V3 and Compound V3, Ethereum | Account risk, liquidations, flows | [AQhBTE…wT5oD3](https://thegraph.com/explorer/subgraphs/AQhBTEUat8EKFz7sntqTo3fMYusJ3BbQbi4uGiwT5oD3?chain=arbitrum-one) |
| Aave V3, Arbitrum | Account risk, liquidations, flows | [C4EGD5…RXijqY](https://thegraph.com/explorer/subgraphs/C4EGD574KuKV8GeAnaTkwjQ5fRtZYAMBMFSyimRXijqY?chain=arbitrum-one) |
| Aave V3, Base | Account risk, liquidations, flows | [Bf9yBD…vL83SF](https://thegraph.com/explorer/subgraphs/Bf9yBDX9XrpNXLkfktdaSYBbfswdxcFkXzdMmBvL83SF?chain=arbitrum-one) |
| Aave V3, Optimism | Account risk, liquidations, flows | [9hdBac…oEvcKu](https://thegraph.com/explorer/subgraphs/9hdBacnHPDmiMCNjdFUcPFgGcPPnYWrofsKvqjoEvcKu?chain=arbitrum-one) |
| Aave V3, Polygon | Account risk, liquidations, flows | [FBVyah…ReXAvK](https://thegraph.com/explorer/subgraphs/FBVyahKnFFc1b6E7CpRHK59whHta3AkLCAgqfpReXAvK?chain=arbitrum-one) |
| Aave V3 Deficit and Recovery | Aave V3 Ethereum core market bad debt | [7P8rxn…Q4BpKx](https://thegraph.com/explorer/subgraphs/7P8rxnUoaFbEXa2vYtopJHhRE8ontaoUndH4M8Q4BpKx?chain=arbitrum-one) |
| Aave V3 Governance Risk Intelligence | Aave V3 Ethereum core market parameter changes | [9tCMX6…ZCpV57](https://thegraph.com/explorer/subgraphs/9tCMX6S4hPFZeg6WXQf5WJFR8ZWuKZfETB2PsuZCpV57?chain=arbitrum-one) |
| Ethereum Token Supply Tracker | Mints and burns of every ERC-20 | [BokoWZ…YjufZF](https://thegraph.com/explorer/subgraphs/BokoWZKVALxpJWLqFyaH9e1sAKDKxgoqt3Y1DFYjufZF?chain=arbitrum-one) |
| Ethereum Dormant Token Activity | Accounts sending a token again after a pause | [7Sv6R9…JcMXDa](https://thegraph.com/explorer/subgraphs/7Sv6R9WdtG5wmq366XUGdA89GavwHDHDWVwvi2JcMXDa?chain=arbitrum-one) |

### Limits

- Morpho covers Morpho Blue and Morpho Vault V2 on Ethereum. MetaMorpho V1 vaults and other networks are not included.
- Aave bad debt and governance cover the Aave V3 Ethereum core market only.
- Aave risk covers accounts that have had at least one event since each subgraph's start, and health factors are as of each account's last event.
- The token trackers cover every ERC-20 from mid-November 2026 (supply) and late November 2026 (dormancy), and GRT, COMP and AAVE since their creation. For most tokens, only pauses of a few weeks can show up for now.
- This version runs on your computer, so it works in clients that support local MCP servers (Claude Desktop, Claude Code, Cursor, VS Code). ChatGPT and Gemini only connect to remote servers.

---

## Configuration

| Variable | Use |
| --- | --- |
| `THE_GRAPH_API_KEY` | Your The Graph API key. Required. `GRAPH_API_KEY` also works. |
| `LOSS_LEDGER_NO_PRICES` | Set to `1` to skip DefiLlama prices. Amounts stay in token units. |
| `LOSS_LEDGER_ENDPOINTS` | JSON mapping a subgraph key to another endpoint, such as a Studio URL or a local Graph Node, for development. |

## Development

```bash
npm install
npm test
```

Tests check the share and loss arithmetic, each tool's output on known data, and the MCP protocol over stdio.

## Disclaimer

On-chain data for research and monitoring. Not financial advice. Check important figures against the transactions linked in each answer.

## License

[MIT](LICENSE). Contact: [@iban_ginto](https://x.com/iban_ginto) on X.
