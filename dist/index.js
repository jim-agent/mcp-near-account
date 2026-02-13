#!/usr/bin/env node
/**
 * MCP Server: NEAR Account & Transaction Explorer
 *
 * Provides Claude with block explorer functionality:
 * - Account info and balances
 * - Transaction history and details
 * - Token balances
 * - Account search
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema, } from '@modelcontextprotocol/sdk/types.js';
// API Endpoints
const APIS = {
    rpc: {
        mainnet: 'https://rpc.mainnet.near.org',
        testnet: 'https://rpc.testnet.near.org',
    },
    indexer: {
        mainnet: 'https://api.nearblocks.io/v1',
        testnet: 'https://api-testnet.nearblocks.io/v1',
    },
    prices: 'https://api.coingecko.com/api/v3/simple/price',
};
class AccountExplorerServer {
    constructor() {
        this.priceCache = { timestamp: 0 };
        this.server = new Server({ name: 'near-account-explorer', version: '1.0.0' }, { capabilities: { tools: {} } });
        this.setupHandlers();
    }
    async rpcCall(method, params, network = 'mainnet') {
        const response = await fetch(APIS.rpc[network], {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                jsonrpc: '2.0',
                id: 'account-explorer',
                method,
                params,
            }),
        });
        const data = await response.json();
        if (data.error)
            throw new Error(data.error.message || JSON.stringify(data.error));
        return data.result;
    }
    async getNearPrice() {
        // Cache for 5 minutes
        if (Date.now() - this.priceCache.timestamp < 5 * 60 * 1000 && this.priceCache.near) {
            return this.priceCache.near;
        }
        try {
            const response = await fetch(`${APIS.prices}?ids=near&vs_currencies=usd`);
            const data = await response.json();
            this.priceCache = { near: data.near?.usd || 5.0, timestamp: Date.now() };
            return this.priceCache.near;
        }
        catch {
            return 5.0; // Fallback
        }
    }
    formatNear(yoctoNear) {
        const near = BigInt(yoctoNear) / BigInt('1000000000000000000000000');
        const remainder = BigInt(yoctoNear) % BigInt('1000000000000000000000000');
        const decimal = remainder.toString().padStart(24, '0').slice(0, 4);
        return `${near}.${decimal}`;
    }
    setupHandlers() {
        this.server.setRequestHandler(ListToolsRequestSchema, async () => {
            const tools = [
                {
                    name: 'get_account_info',
                    description: 'Get comprehensive NEAR account information including balance, storage, and transaction count',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            account_id: {
                                type: 'string',
                                description: 'NEAR account ID (e.g., "alice.near" or "abc123...def")',
                            },
                            network: {
                                type: 'string',
                                enum: ['mainnet', 'testnet'],
                                description: 'Network to query (default: mainnet)',
                            },
                        },
                        required: ['account_id'],
                    },
                },
                {
                    name: 'get_transaction_history',
                    description: 'Get recent transaction history for a NEAR account',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            account_id: {
                                type: 'string',
                                description: 'NEAR account ID',
                            },
                            limit: {
                                type: 'number',
                                description: 'Number of transactions to return (default: 10, max: 25)',
                            },
                            network: {
                                type: 'string',
                                enum: ['mainnet', 'testnet'],
                            },
                        },
                        required: ['account_id'],
                    },
                },
                {
                    name: 'get_transaction_details',
                    description: 'Get full details of a transaction with human-readable explanation',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            tx_hash: {
                                type: 'string',
                                description: 'Transaction hash',
                            },
                            network: {
                                type: 'string',
                                enum: ['mainnet', 'testnet'],
                            },
                        },
                        required: ['tx_hash'],
                    },
                },
                {
                    name: 'search_accounts',
                    description: 'Search for NEAR accounts by pattern or criteria',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            pattern: {
                                type: 'string',
                                description: 'Account name pattern to search (e.g., "*.poolv1.near" for staking pools)',
                            },
                            has_contract: {
                                type: 'boolean',
                                description: 'Filter to only accounts with deployed contracts',
                            },
                            limit: {
                                type: 'number',
                                description: 'Max results (default: 10)',
                            },
                        },
                    },
                },
                {
                    name: 'get_token_balances',
                    description: 'Get all fungible token (FT) balances for an account with USD values',
                    inputSchema: {
                        type: 'object',
                        properties: {
                            account_id: {
                                type: 'string',
                                description: 'NEAR account ID',
                            },
                            network: {
                                type: 'string',
                                enum: ['mainnet', 'testnet'],
                            },
                        },
                        required: ['account_id'],
                    },
                },
            ];
            return { tools };
        });
        this.server.setRequestHandler(CallToolRequestSchema, async (request) => {
            const { name, arguments: args } = request.params;
            try {
                switch (name) {
                    case 'get_account_info':
                        return await this.getAccountInfo(args);
                    case 'get_transaction_history':
                        return await this.getTransactionHistory(args);
                    case 'get_transaction_details':
                        return await this.getTransactionDetails(args);
                    case 'search_accounts':
                        return await this.searchAccounts(args);
                    case 'get_token_balances':
                        return await this.getTokenBalances(args);
                    default:
                        return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true };
                }
            }
            catch (error) {
                const message = error instanceof Error ? error.message : String(error);
                return { content: [{ type: 'text', text: `Error: ${message}` }], isError: true };
            }
        });
    }
    async getAccountInfo(args) {
        const network = args.network || 'mainnet';
        // Get account from RPC
        const account = await this.rpcCall('query', {
            request_type: 'view_account',
            finality: 'final',
            account_id: args.account_id,
        }, network);
        const nearPrice = await this.getNearPrice();
        const nearBalance = this.formatNear(account.amount);
        const usdValue = parseFloat(nearBalance) * nearPrice;
        // Check if account has a contract
        const hasContract = account.code_hash !== '11111111111111111111111111111111';
        // Get tx count from indexer
        let txCount = 'N/A';
        try {
            const indexerRes = await fetch(`${APIS.indexer[network]}/account/${args.account_id}/txns/count`);
            const countData = await indexerRes.json();
            txCount = countData.txns?.[0]?.count || 'N/A';
        }
        catch { /* Indexer might not have all accounts */ }
        return {
            content: [{
                    type: 'text',
                    text: JSON.stringify({
                        account_id: args.account_id,
                        network,
                        balance: {
                            near: `${nearBalance} NEAR`,
                            usd: `$${usdValue.toFixed(2)}`,
                        },
                        storage: {
                            usage_bytes: account.storage_usage,
                            usage_human: `${(account.storage_usage / 1024).toFixed(2)} KB`,
                        },
                        has_contract: hasContract,
                        code_hash: hasContract ? account.code_hash : null,
                        transaction_count: txCount,
                        explorer_url: `https://${network === 'testnet' ? 'testnet.' : ''}nearblocks.io/address/${args.account_id}`,
                    }, null, 2),
                }],
        };
    }
    async getTransactionHistory(args) {
        const network = args.network || 'mainnet';
        const limit = Math.min(args.limit || 10, 25);
        const response = await fetch(`${APIS.indexer[network]}/account/${args.account_id}/txns?page=1&per_page=${limit}`);
        const data = await response.json();
        const transactions = (data.txns || []).map((tx) => {
            const action = tx.actions?.[0] || {};
            const actionKind = action.action || 'Unknown';
            let description = actionKind;
            let amount = null;
            if (actionKind === 'TRANSFER') {
                const nearAmount = this.formatNear(action.args?.deposit || '0');
                amount = `${nearAmount} NEAR`;
                const direction = tx.signer_account_id === args.account_id ? 'Sent' : 'Received';
                description = `${direction} ${amount}`;
            }
            else if (actionKind === 'FUNCTION_CALL') {
                description = `Called ${action.args?.method_name || 'method'} on ${tx.receiver_account_id}`;
            }
            else if (actionKind === 'STAKE') {
                const stakeAmount = this.formatNear(action.args?.stake || '0');
                description = `Staked ${stakeAmount} NEAR`;
            }
            return {
                hash: tx.transaction_hash,
                timestamp: tx.block_timestamp ? new Date(parseInt(tx.block_timestamp) / 1000000).toISOString() : null,
                from: tx.signer_account_id,
                to: tx.receiver_account_id,
                action: actionKind,
                description,
                amount,
                status: tx.outcomes?.status || 'unknown',
            };
        });
        return {
            content: [{
                    type: 'text',
                    text: JSON.stringify({
                        account_id: args.account_id,
                        network,
                        transaction_count: transactions.length,
                        transactions,
                        explorer_url: `https://${network === 'testnet' ? 'testnet.' : ''}nearblocks.io/address/${args.account_id}?tab=txns`,
                    }, null, 2),
                }],
        };
    }
    async getTransactionDetails(args) {
        const network = args.network || 'mainnet';
        const response = await fetch(`${APIS.indexer[network]}/txns/${args.tx_hash}`);
        const data = await response.json();
        const tx = data.txns?.[0];
        if (!tx) {
            throw new Error('Transaction not found');
        }
        // Build human-readable explanation
        const explanations = [];
        const nearPrice = await this.getNearPrice();
        for (const action of tx.actions || []) {
            const kind = action.action;
            const actArgs = action.args || {};
            switch (kind) {
                case 'TRANSFER': {
                    const amount = this.formatNear(actArgs.deposit || '0');
                    const usd = (parseFloat(amount) * nearPrice).toFixed(2);
                    explanations.push(`Transferred ${amount} NEAR ($${usd}) from ${tx.signer_account_id} to ${tx.receiver_account_id}`);
                    break;
                }
                case 'FUNCTION_CALL': {
                    explanations.push(`Called function "${actArgs.method_name}" on contract ${tx.receiver_account_id}`);
                    if (actArgs.deposit && actArgs.deposit !== '0') {
                        const deposit = this.formatNear(actArgs.deposit);
                        explanations.push(`  └─ Attached ${deposit} NEAR to the call`);
                    }
                    break;
                }
                case 'STAKE': {
                    const stake = this.formatNear(actArgs.stake || '0');
                    explanations.push(`Staked ${stake} NEAR with validator ${tx.receiver_account_id}`);
                    break;
                }
                case 'ADD_KEY':
                    explanations.push(`Added new access key to account ${tx.receiver_account_id}`);
                    break;
                case 'DELETE_KEY':
                    explanations.push(`Removed access key from account ${tx.receiver_account_id}`);
                    break;
                case 'CREATE_ACCOUNT':
                    explanations.push(`Created new account: ${tx.receiver_account_id}`);
                    break;
                case 'DEPLOY_CONTRACT':
                    explanations.push(`Deployed smart contract to ${tx.receiver_account_id}`);
                    break;
                default:
                    explanations.push(`${kind} action on ${tx.receiver_account_id}`);
            }
        }
        const gasUsed = tx.outcomes_agg?.gas_used
            ? `${(parseFloat(tx.outcomes_agg.gas_used) / 1e12).toFixed(4)} TGas`
            : 'N/A';
        return {
            content: [{
                    type: 'text',
                    text: JSON.stringify({
                        transaction_hash: args.tx_hash,
                        network,
                        status: tx.outcomes?.status || 'unknown',
                        block: {
                            height: tx.included_in_block_hash,
                            timestamp: tx.block_timestamp ? new Date(parseInt(tx.block_timestamp) / 1000000).toISOString() : null,
                        },
                        signer: tx.signer_account_id,
                        receiver: tx.receiver_account_id,
                        gas_used: gasUsed,
                        actions_count: tx.actions?.length || 0,
                        explanation: explanations,
                        explorer_url: `https://${network === 'testnet' ? 'testnet.' : ''}nearblocks.io/txns/${args.tx_hash}`,
                    }, null, 2),
                }],
        };
    }
    async searchAccounts(args) {
        const limit = Math.min(args.limit || 10, 25);
        // NearBlocks search API
        let searchUrl = `${APIS.indexer.mainnet}/search`;
        const params = new URLSearchParams();
        if (args.pattern) {
            params.set('keyword', args.pattern);
        }
        const response = await fetch(`${searchUrl}?${params.toString()}`);
        const data = await response.json();
        let accounts = data.accounts || [];
        // Filter by has_contract if specified
        if (typeof args.has_contract === 'boolean') {
            accounts = accounts.filter((acc) => args.has_contract
                ? acc.code_hash && acc.code_hash !== '11111111111111111111111111111111'
                : !acc.code_hash || acc.code_hash === '11111111111111111111111111111111');
        }
        accounts = accounts.slice(0, limit);
        return {
            content: [{
                    type: 'text',
                    text: JSON.stringify({
                        query: {
                            pattern: args.pattern || null,
                            has_contract: args.has_contract ?? null,
                        },
                        results_count: accounts.length,
                        accounts: accounts.map((acc) => ({
                            account_id: acc.account_id,
                            has_contract: acc.code_hash && acc.code_hash !== '11111111111111111111111111111111',
                        })),
                        note: 'Use get_account_info for detailed information about each account',
                    }, null, 2),
                }],
        };
    }
    async getTokenBalances(args) {
        const network = args.network || 'mainnet';
        const response = await fetch(`${APIS.indexer[network]}/account/${args.account_id}/ft`);
        const data = await response.json();
        const tokens = (data.tokens || []).map((token) => {
            const decimals = parseInt(token.ft_meta?.decimals || '18');
            const rawBalance = BigInt(token.amount || '0');
            const divisor = BigInt(10 ** decimals);
            const balance = Number(rawBalance) / Number(divisor);
            return {
                token: token.ft_meta?.symbol || token.contract,
                name: token.ft_meta?.name || 'Unknown',
                contract: token.contract,
                balance: balance.toFixed(6),
                decimals,
                icon: token.ft_meta?.icon || null,
            };
        });
        // Also get NEAR balance
        const nearPrice = await this.getNearPrice();
        try {
            const account = await this.rpcCall('query', {
                request_type: 'view_account',
                finality: 'final',
                account_id: args.account_id,
            }, network);
            const nearBalance = parseFloat(this.formatNear(account.amount));
            tokens.unshift({
                token: 'NEAR',
                name: 'NEAR Protocol',
                contract: 'native',
                balance: nearBalance.toFixed(6),
                decimals: 24,
                usd_value: (nearBalance * nearPrice).toFixed(2),
            });
        }
        catch { /* Account might not exist */ }
        return {
            content: [{
                    type: 'text',
                    text: JSON.stringify({
                        account_id: args.account_id,
                        network,
                        token_count: tokens.length,
                        tokens,
                        note: 'USD values shown for NEAR only. Other token prices not available.',
                    }, null, 2),
                }],
        };
    }
    async run() {
        const transport = new StdioServerTransport();
        await this.server.connect(transport);
        console.error('NEAR Account Explorer MCP server running on stdio');
    }
}
const server = new AccountExplorerServer();
server.run().catch(console.error);
