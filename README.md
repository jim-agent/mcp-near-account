# MCP Server: NEAR Account & Transaction Explorer

An MCP (Model Context Protocol) server that brings block explorer functionality to Claude. Browse NEAR accounts, view transaction history, check token balances, and search on-chain activity.

## Features

- **Account Info**: Balance, storage, contract status, transaction count
- **Transaction History**: Recent transactions with human-readable descriptions
- **Transaction Details**: Full breakdown with explanations
- **Account Search**: Find accounts by pattern or contract status
- **Token Balances**: All FT balances with metadata

## Installation

```bash
npm install @near-mcp/account-explorer
```

Or run directly:

```bash
npx @near-mcp/account-explorer
```

## Claude Desktop Configuration

```json
{
  "mcpServers": {
    "near-account": {
      "command": "npx",
      "args": ["@near-mcp/account-explorer"]
    }
  }
}
```

## Available Tools

### 1. `get_account_info`

Get comprehensive account information.

**Example Conversation:**
```
User: How much NEAR does alice.near have?
Claude: [uses get_account_info]

alice.near has:
- Balance: 125.4532 NEAR ($627.27)
- Storage: 15.3 KB used
- Has contract: No
- Transaction count: 847
```

**Input:**
```json
{
  "account_id": "alice.near",
  "network": "mainnet"
}
```

### 2. `get_transaction_history`

Get recent transactions for an account.

**Example Conversation:**
```
User: What are the recent transactions for bob.near?
Claude: [uses get_transaction_history]

Recent transactions for bob.near:

1. [2026-02-13] Sent 5.0 NEAR to alice.near
2. [2026-02-12] Called "ft_transfer" on usdt.tether-token.near
3. [2026-02-11] Staked 100 NEAR with pool.poolv1.near
```

### 3. `get_transaction_details`

Get full transaction details with human-readable explanation.

**Example:**
```json
{
  "tx_hash": "ABC123...",
  "network": "mainnet"
}
```

**Output:**
```json
{
  "status": "success",
  "explanation": [
    "Transferred 10.5 NEAR ($52.50) from alice.near to bob.near"
  ],
  "gas_used": "2.4312 TGas"
}
```

### 4. `search_accounts`

Search for accounts by pattern.

**Example:**
```json
{
  "pattern": "poolv1.near",
  "has_contract": true,
  "limit": 10
}
```

Finds all staking pool accounts.

### 5. `get_token_balances`

Get all fungible token balances for an account.

**Example Conversation:**
```
User: What tokens does whale.near hold?
Claude: [uses get_token_balances]

whale.near token balances:
- NEAR: 50,000.00 ($250,000)
- USDT: 125,000.00
- AURORA: 10,000.00
- REF: 5,000.00
```

## Networks

Both mainnet and testnet are supported. Specify `"network": "testnet"` for testnet queries.

## Data Sources

- **NEAR RPC**: Real-time on-chain data
- **NearBlocks API**: Transaction history and search
- **CoinGecko**: NEAR price for USD values

## Development

```bash
npm install
npm run build
npm start
```

## License

MIT
