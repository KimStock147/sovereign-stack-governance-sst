#!/usr/bin/env ts-node
// ─────────────────────────────────────────────────────────────
//  SST Token Genesis Script
//  Run this ONCE to create the Sovereign Stack Token (SST)
//  on the Signum blockchain.
//
//  This is the founding transaction. The account that runs
//  this script becomes the permanent, on-chain origin of SST.
//  That account ID will be visible in the token's history
//  forever.
//
//  BEFORE RUNNING:
//  1. Create your Signum account at https://signum.network
//  2. Fund it with at least 150 SIGNA (token creation fee ~150 SIGNA)
//  3. Set environment variables below or in .env
//  4. Run on TESTNET first: SIGNUM_NETWORK=testnet npx ts-node scripts/create-sst-token.ts
//  5. Verify the token on testnet explorer
//  6. Run on MAINNET: SIGNUM_NETWORK=mainnet npx ts-node scripts/create-sst-token.ts
//
//  AFTER RUNNING:
//  Copy the printed ASSET_ID into your .env as SST_ASSET_ID
//  Set SST_TREASURY_ACCOUNT to your founding account ID
//  Set SST_TREASURY_PASSPHRASE to your passphrase
//
//  WARNING: Keep your passphrase offline and secure.
//  The treasury account is the origin of all SST minting.
// ─────────────────────────────────────────────────────────────

import * as dotenv from 'dotenv';
import { LedgerClientFactory } from '@signumjs/core';
import { generateMasterKeys }  from '@signumjs/crypto';
import { Amount }              from '@signumjs/util';

dotenv.config();

// ── Token Parameters ──────────────────────────────────────────
const TOKEN_NAME        = 'SovereignStackToken';
const TOKEN_DESCRIPTION = 'Sovereign Stack Token (SST) — earned through honest contribution to the Sovereign Stack community communications network. Conceived by Kim Stock. Sovereign Stack Initiative. Public Domain.';
const TOKEN_DECIMALS    = 2;                         // 1 SST = 100 QNT
const TOKEN_MAX_SUPPLY  = 100_000_000;               // 100 million SST
const INITIAL_QUANTITY  = TOKEN_MAX_SUPPLY * Math.pow(10, TOKEN_DECIMALS); // in QNT

// ── Network Config ────────────────────────────────────────────
const NETWORK    = (process.env.SIGNUM_NETWORK ?? 'testnet') as 'testnet' | 'mainnet';
const NODE_URLS  = {
  testnet: 'https://europe3.testnet.signum.network',
  mainnet: 'https://europe.signum.network',
};
const NODE_URL   = process.env.SIGNUM_NODE_URL ?? NODE_URLS[NETWORK];
const PASSPHRASE = process.env.SST_TREASURY_PASSPHRASE;

// ─────────────────────────────────────────────────────────────
//  Main
// ─────────────────────────────────────────────────────────────

async function createSSTToken(): Promise<void> {

  if (!PASSPHRASE) {
    console.error(`
ERROR: SST_TREASURY_PASSPHRASE is not set.

Set it in your .env file or as an environment variable:
  SST_TREASURY_PASSPHRASE="your twelve word passphrase here"

This should be the passphrase of your founding Signum account.
Keep it offline and secure after running this script.
`);
    process.exit(1);
  }

  console.log(`
╔══════════════════════════════════════════════════════════════╗
║           SST TOKEN GENESIS                                  ║
║           Sovereign Stack Initiative                         ║
╚══════════════════════════════════════════════════════════════╝

  Network:      ${NETWORK.toUpperCase()}
  Node:         ${NODE_URL}
  Token:        ${TOKEN_NAME}
  Max Supply:   ${TOKEN_MAX_SUPPLY.toLocaleString()} SST
  Decimals:     ${TOKEN_DECIMALS}
  Description:  ${TOKEN_DESCRIPTION.slice(0, 60)}...

  ⚠️  This creates the SST token on ${NETWORK.toUpperCase()}.
  ⚠️  This action is IRREVERSIBLE.
`);

  // Confirm mainnet run
  if (NETWORK === 'mainnet') {
    console.log('  You are running on MAINNET. This creates the REAL SST token.');
    console.log('  The founding account will be permanently visible on-chain.');
    console.log('  Press Ctrl+C within 10 seconds to cancel.\n');
    await new Promise(resolve => setTimeout(resolve, 10_000));
    console.log('  Proceeding with mainnet token creation...\n');
  }

  // ── Connect ──────────────────────────────────────────────────
  const ledger = LedgerClientFactory.createClient({ nodeHost: NODE_URL });

  try {
    const status = await ledger.network.getBlockchainStatus();
    console.log(`  ✓ Connected to Signum ${NETWORK}`);
    console.log(`    Block height: ${status.numberOfBlocks}\n`);
  } catch (err) {
    console.error(`  ✗ Cannot connect to ${NODE_URL}: ${err}`);
    process.exit(1);
  }

  // ── Keys ─────────────────────────────────────────────────────
  const keys = generateMasterKeys(PASSPHRASE);
  console.log(`  Founding account public key: ${keys.publicKey}`);

  // ── Check balance ─────────────────────────────────────────────
  try {
    const account = await ledger.account.getAccount({ accountId: keys.publicKey });
    const balanceSIGNA = parseInt(account.balanceNQT ?? '0') / 100_000_000;
    console.log(`  Account balance: ${balanceSIGNA.toFixed(2)} SIGNA`);

    if (balanceSIGNA < 150) {
      console.error(`
  ✗ Insufficient balance. Token creation requires approximately 150 SIGNA.
    Current balance: ${balanceSIGNA.toFixed(2)} SIGNA
    Please fund your account before running this script.
`);
      process.exit(1);
    }
    console.log(`  ✓ Balance sufficient\n`);
  } catch (err) {
    console.warn(`  ⚠ Could not verify balance: ${err}`);
    console.warn(`    Proceeding — ensure you have at least 150 SIGNA.\n`);
  }

  // ── Create token ──────────────────────────────────────────────
  console.log('  Creating SST token on Signum...\n');

  try {
    const response = await ledger.asset.issueAsset({
      name:             TOKEN_NAME,
      description:      TOKEN_DESCRIPTION,
      quantityQNT:      INITIAL_QUANTITY.toString(),
      decimals:         TOKEN_DECIMALS,
      feePlanck:        Amount.fromSigna(150).getPlanck(),  // Token creation fee
      senderPublicKey:  keys.publicKey,
      senderPrivateKey: keys.signPrivateKey,
    });

    console.log(`
╔══════════════════════════════════════════════════════════════╗
║  ✓  SST TOKEN CREATED SUCCESSFULLY                           ║
╚══════════════════════════════════════════════════════════════╝

  Token Name:     ${TOKEN_NAME}
  Transaction ID: ${response.transaction}
  Network:        ${NETWORK.toUpperCase()}

  ══════════════════════════════════════════════════════════════
  NEXT STEPS — copy these values into your .env file:
  ══════════════════════════════════════════════════════════════

  SST_ASSET_ID=${response.transaction}
  SST_TREASURY_ACCOUNT=${keys.publicKey}
  SST_TREASURY_PASSPHRASE=<your passphrase — keep offline>

  ══════════════════════════════════════════════════════════════
  VERIFY YOUR TOKEN:
  ══════════════════════════════════════════════════════════════

  Testnet explorer: https://testnet.explorer.signum.network/tx/${response.transaction}
  Mainnet explorer: https://explorer.signum.network/tx/${response.transaction}

  ══════════════════════════════════════════════════════════════
  IMPORTANT:
  - The asset ID above is your SST_ASSET_ID.
  - This account is the permanent founding origin of SST.
  - Store your passphrase offline, in multiple secure locations.
  - The treasury account holds all SST until minted to earners.
  - Never use this account for anything other than SST treasury.
  ══════════════════════════════════════════════════════════════
`);

  } catch (err) {
    console.error(`\n  ✗ Token creation failed: ${err}\n`);
    process.exit(1);
  }
}

createSSTToken().catch(console.error);
