// ─────────────────────────────────────────────────────────────
//  SSG — SST Token Module
//  Handles all real on-chain Sovereign Stack Token (SST)
//  transfers using the Signum Asset Transfer API.
//
//  SST is a Signum Smart Token (asset). Every minting event
//  is a real on-chain asset transfer from the treasury account
//  to the recipient's Signum account.
//
//  REQUIRED .env variables:
//    SST_ASSET_ID          — Signum asset ID of the SST token
//    SST_TREASURY_ACCOUNT  — Signum account ID of the treasury
//    SST_TREASURY_PASSPHRASE — Passphrase of the treasury account
//
//  DRY-RUN MODE:
//    If SST_ASSET_ID is not set, all minting calls are logged
//    but no on-chain transaction is sent. Safe for testnet
//    development before the token exists.
// ─────────────────────────────────────────────────────────────

import { getLedger } from './blockchain.js';
import { generateMasterKeys } from '@signumjs/crypto';
import { Amount } from '@signumjs/util';
import { loadConfig } from './config.js';

// ── SST Minting Rates (governable via .env) ───────────────────

export interface SSTMintingRates {
  contributionAcceptedHuman:  number;  // default: 10
  contributionAcceptedAI:     number;  // default: 5
  validationCorrect:          number;  // default: 2
  capabilityVerified:         number;  // default: 3
  nodeUptimePerEpoch:         number;  // default: 5  (Phase 4)
  meshRelayBatch:             number;  // default: 1  (Phase 4)
  disputeFilingBond:          number;  // default: 5  (held, not burned, until resolution)
}

export function loadMintingRates(): SSTMintingRates {
  return {
    contributionAcceptedHuman: parseInt(process.env.SST_RATE_CONTRIBUTION_HUMAN  ?? '10', 10),
    contributionAcceptedAI:    parseInt(process.env.SST_RATE_CONTRIBUTION_AI     ?? '5',  10),
    validationCorrect:         parseInt(process.env.SST_RATE_VALIDATION_CORRECT  ?? '2',  10),
    capabilityVerified:        parseInt(process.env.SST_RATE_CAPABILITY_VERIFIED ?? '3',  10),
    nodeUptimePerEpoch:        parseInt(process.env.SST_RATE_NODE_UPTIME         ?? '5',  10),
    meshRelayBatch:            parseInt(process.env.SST_RATE_MESH_RELAY_BATCH    ?? '1',  10),
    disputeFilingBond:         parseInt(process.env.SST_RATE_DISPUTE_BOND        ?? '5',  10),
  };
}

// ── SST Transfer Record ───────────────────────────────────────

export interface SSTTransferRecord {
  id:             string;
  recipientId:    string;          // Sovereign Stack participant ID
  recipientAccount: string;        // Signum account ID
  amountSST:      number;
  reason:         MintReason;
  referenceId:    string;          // contributionId, capabilityId, etc.
  txId?:          string;          // Signum transaction ID (undefined = dry-run)
  dryRun:         boolean;
  timestamp:      Date;
}

export type MintReason =
  | 'contribution_accepted'
  | 'validation_correct'
  | 'capability_verified'
  | 'node_uptime'
  | 'mesh_relay_batch'
  | 'dispute_bond_held'
  | 'dispute_bond_returned'
  | 'dispute_bond_burned';

// In-memory ledger (replace with DB in production)
const transferLedger = new Map<string, SSTTransferRecord>();

// ── Core Transfer Function ────────────────────────────────────

/**
 * Transfer SST from the treasury to a recipient.
 *
 * If SST_ASSET_ID is not configured, runs in dry-run mode —
 * the transfer is logged and recorded but no on-chain
 * transaction is sent.
 *
 * @returns SSTTransferRecord with txId if on-chain, or dryRun:true
 */
export async function transferSST(
  recipientId:      string,
  recipientAccount: string,
  amountSST:        number,
  reason:           MintReason,
  referenceId:      string
): Promise<SSTTransferRecord> {

  const assetId    = process.env.SST_ASSET_ID;
  const treasury   = process.env.SST_TREASURY_ACCOUNT;
  const passphrase = process.env.SST_TREASURY_PASSPHRASE;
  const isDryRun   = !assetId || !treasury || !passphrase;

  const id = `sst-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  if (isDryRun) {
    // ── Dry-run mode ──────────────────────────────────────────
    const record: SSTTransferRecord = {
      id,
      recipientId,
      recipientAccount,
      amountSST,
      reason,
      referenceId,
      txId:      undefined,
      dryRun:    true,
      timestamp: new Date(),
    };

    transferLedger.set(id, record);

    console.log(
      `[SST] DRY-RUN — ${reason}\n` +
      `  Recipient: ${recipientAccount}\n` +
      `  Amount:    ${amountSST} SST\n` +
      `  Ref:       ${referenceId}\n` +
      `  (Set SST_ASSET_ID, SST_TREASURY_ACCOUNT, SST_TREASURY_PASSPHRASE to go live)`
    );

    return record;
  }

  // ── Live on-chain transfer ────────────────────────────────
  try {
    const ledger = await getLedger();
    const keys   = generateMasterKeys(passphrase);

    // Signum asset quantities are in QNT (smallest unit).
    // SST has 2 decimal places, so 1 SST = 100 QNT.
    const quantityQNT = (amountSST * 100).toString();

    const response = await ledger.asset.transferAsset({
      assetId,
      quantity:          quantityQNT,
      recipientId:       recipientAccount,
      senderPublicKey:   keys.publicKey,
      senderPrivateKey:  keys.signPrivateKey,
      feePlanck:         Amount.fromSigna(0.01).getPlanck(),
      attachment: {
        message: JSON.stringify({
          sst:  'v1',
          type: reason,
          ref:  referenceId,
          ts:   new Date().toISOString(),
        }),
        messageIsText: true,
      },
    });

    const record: SSTTransferRecord = {
      id,
      recipientId,
      recipientAccount,
      amountSST,
      reason,
      referenceId,
      txId:      response.transaction,
      dryRun:    false,
      timestamp: new Date(),
    };

    transferLedger.set(id, record);

    console.log(
      `[SST] ✓ Transferred ${amountSST} SST — ${reason}\n` +
      `  Recipient: ${recipientAccount}\n` +
      `  TxID:      ${response.transaction}\n` +
      `  Ref:       ${referenceId}`
    );

    return record;

  } catch (err) {
    console.error(`[SST] Transfer failed — ${reason} for ${recipientAccount}: ${err}`);
    throw err;
  }
}

// ── Named Minting Helpers ─────────────────────────────────────

/**
 * Mint SST for an accepted contribution.
 * Called by SSP after contribution resolves as accepted.
 */
export async function mintForContribution(
  recipientId:      string,
  recipientAccount: string,
  contributorType:  'human' | 'ai',
  contributionId:   string
): Promise<SSTTransferRecord> {
  const rates  = loadMintingRates();
  const amount = contributorType === 'human'
    ? rates.contributionAcceptedHuman
    : rates.contributionAcceptedAI;

  return transferSST(
    recipientId,
    recipientAccount,
    amount,
    'contribution_accepted',
    contributionId
  );
}

/**
 * Mint SST for a correct validation vote.
 * Called by SSG after a contribution resolves and votes are tallied.
 */
export async function mintForValidation(
  validatorId:      string,
  validatorAccount: string,
  targetId:         string
): Promise<SSTTransferRecord> {
  const rates = loadMintingRates();

  return transferSST(
    validatorId,
    validatorAccount,
    rates.validationCorrect,
    'validation_correct',
    targetId
  );
}

/**
 * Mint SST for a peer-verified capability.
 * Called by SSC after a capability receives a 'verified' verdict.
 */
export async function mintForCapabilityVerification(
  ownerId:      string,
  ownerAccount: string,
  capabilityId: string
): Promise<SSTTransferRecord> {
  const rates = loadMintingRates();

  return transferSST(
    ownerId,
    ownerAccount,
    rates.capabilityVerified,
    'capability_verified',
    capabilityId
  );
}

/**
 * Mint SST for node uptime (Phase 4 — called per 7-day epoch).
 */
export async function mintForNodeUptime(
  nodeId:      string,
  nodeAccount: string,
  epochId:     string
): Promise<SSTTransferRecord> {
  const rates = loadMintingRates();

  return transferSST(
    nodeId,
    nodeAccount,
    rates.nodeUptimePerEpoch,
    'node_uptime',
    epochId
  );
}

/**
 * Mint SST for a mesh relay batch (Phase 4 — per 100 messages relayed).
 */
export async function mintForMeshRelay(
  nodeId:      string,
  nodeAccount: string,
  batchId:     string
): Promise<SSTTransferRecord> {
  const rates = loadMintingRates();

  return transferSST(
    nodeId,
    nodeAccount,
    rates.meshRelayBatch,
    'mesh_relay_batch',
    batchId
  );
}

// ── Dispute Bond ──────────────────────────────────────────────

/**
 * Hold a dispute filing bond from the filer.
 * Phase 4: this will lock SST in escrow. For now, records the hold.
 */
export async function holdDisputeBond(
  filerId:      string,
  filerAccount: string,
  disputeId:    string
): Promise<SSTTransferRecord> {
  const rates = loadMintingRates();
  // Bond moves from filer → treasury escrow.
  // Recorded as 'dispute_bond_held'; returned or burned on resolution.
  console.log(`[SST] Dispute bond held: ${rates.disputeFilingBond} SST from ${filerAccount} for dispute ${disputeId}`);

  return transferSST(
    filerId,
    filerAccount,
    rates.disputeFilingBond,
    'dispute_bond_held',
    disputeId
  );
}

/**
 * Return the dispute bond to the filer (dispute upheld).
 */
export async function returnDisputeBond(
  filerId:      string,
  filerAccount: string,
  disputeId:    string
): Promise<SSTTransferRecord> {
  const rates = loadMintingRates();

  return transferSST(
    filerId,
    filerAccount,
    rates.disputeFilingBond,
    'dispute_bond_returned',
    disputeId
  );
}

/**
 * Burn the dispute bond (dispute dismissed — frivolous filing).
 * Burned SST is sent to a known burn address, permanently removing
 * it from circulation.
 */
export async function burnDisputeBond(
  filerId:   string,
  disputeId: string
): Promise<SSTTransferRecord> {
  const rates       = loadMintingRates();
  const burnAddress = process.env.SST_BURN_ADDRESS ?? 'SIGNA-BURN-0000-0000-00000';

  console.log(`[SST] Burning ${rates.disputeFilingBond} SST — frivolous dispute ${disputeId}`);

  return transferSST(
    filerId,
    burnAddress,
    rates.disputeFilingBond,
    'dispute_bond_burned',
    disputeId
  );
}

// ── Supply Tracking ───────────────────────────────────────────

/**
 * Get the total SST transferred by this node (in-memory).
 * Full supply tracking requires querying the Signum asset directly.
 */
export function getLocalTransferTotal(): number {
  return Array.from(transferLedger.values())
    .filter(r => !r.dryRun && r.reason !== 'dispute_bond_held')
    .reduce((sum, r) => sum + r.amountSST, 0);
}

/**
 * Get full on-chain SST supply by querying the Signum asset.
 * Returns null if SST_ASSET_ID is not configured.
 */
export async function getOnChainSupply(): Promise<number | null> {
  const assetId = process.env.SST_ASSET_ID;
  if (!assetId) return null;

  try {
    const ledger = await getLedger();
    const asset  = await ledger.asset.getAsset({ assetId });

    // quantityQNT is total minted; divide by 100 for SST with 2 decimals
    return parseInt(asset.quantityQNT, 10) / 100;
  } catch (err) {
    console.error(`[SST] Could not fetch on-chain supply: ${err}`);
    return null;
  }
}

export function getTransferLedger(): SSTTransferRecord[] {
  return Array.from(transferLedger.values());
}

export function getTransfersForRecipient(recipientId: string): SSTTransferRecord[] {
  return Array.from(transferLedger.values())
    .filter(r => r.recipientId === recipientId);
}
