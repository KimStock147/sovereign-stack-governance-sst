// ─────────────────────────────────────────────────────────────
//  SSG — Staking Module
//  Validator staking, stake-weighted votes, and slashing
// ─────────────────────────────────────────────────────────────

import { v4 as uuidv4 } from 'uuid';
import {
  StakeRecord,
  StakeStatus,
  SlashRecord,
  OffenseType,
  ParticipantType,
} from '../types/index.js';
import { loadConfig } from './config.js';
import { adjustReputation, getReputation } from './reputation.js';

const stakeStore = new Map<string, StakeRecord>();
const slashStore = new Map<string, SlashRecord>();

// ─────────────────────────────────────────────────────────────
//  Staking
// ─────────────────────────────────────────────────────────────

/**
 * Register a validator stake.
 * Minimum stake enforced from config (default: 100 SST).
 */
export function registerStake(
  participantId: string,
  participantType: ParticipantType,
  accountId: string,
  amountSST: number,
  txId?: string
): StakeRecord {
  const config = loadConfig();

  if (amountSST < config.minValidatorStakeSST) {
    throw new Error(
      `Minimum stake is ${config.minValidatorStakeSST} SST. Provided: ${amountSST} SST.`
    );
  }

  // Check for existing active stake
  const existing = getStakeForParticipant(participantId);
  if (existing && existing.status === 'active') {
    throw new Error(
      `Participant ${participantId} already has an active stake. ` +
      `Top up via increaseStake() instead.`
    );
  }

  const lockUntil = new Date(
    Date.now() + config.stakeLockPeriodDays * 24 * 60 * 60 * 1000
  );

  const record: StakeRecord = {
    id: uuidv4(),
    participantId,
    participantType,
    accountId,
    amountSST,
    status: 'active',
    lockedUntil: lockUntil,
    stakedAt: new Date(),
    updatedAt: new Date(),
    blockchainTxId: txId,
  };

  stakeStore.set(participantId, record);

  // Small reputation bonus for staking commitment
  try {
    adjustReputation(participantId, 3, 'validator_stake_registered', 'SSG');
  } catch {
    // Reputation may not exist yet if staking before first contribution
  }

  console.log(
    `[Staking] ${participantType.toUpperCase()} ${accountId} staked ${amountSST} SST\n` +
    `  Locked until: ${lockUntil.toISOString()}`
  );

  return record;
}

/**
 * Increase an existing stake.
 */
export function increaseStake(
  participantId: string,
  additionalSST: number
): StakeRecord {
  const record = getStakeForParticipant(participantId);
  if (!record) throw new Error(`No stake found for: ${participantId}`);
  if (record.status !== 'active') {
    throw new Error(`Cannot increase a ${record.status} stake.`);
  }

  record.amountSST += additionalSST;
  record.updatedAt = new Date();
  stakeStore.set(participantId, record);

  console.log(
    `[Staking] ${participantId} increased stake by ${additionalSST} SST → total: ${record.amountSST} SST`
  );

  return record;
}

/**
 * Withdraw stake (only after lock period expires).
 */
export function withdrawStake(participantId: string): StakeRecord {
  const record = getStakeForParticipant(participantId);
  if (!record) throw new Error(`No stake found for: ${participantId}`);

  if (record.status === 'slashed') {
    throw new Error('Cannot withdraw a slashed stake.');
  }

  if (record.lockedUntil && record.lockedUntil > new Date()) {
    throw new Error(
      `Stake is locked until ${record.lockedUntil.toISOString()}. Cannot withdraw yet.`
    );
  }

  record.status = 'withdrawn';
  record.updatedAt = new Date();
  stakeStore.set(participantId, record);

  console.log(`[Staking] ${participantId} withdrew ${record.amountSST} SST`);
  return record;
}

// ─────────────────────────────────────────────────────────────
//  Slashing
// ─────────────────────────────────────────────────────────────

/**
 * Execute a slash against a participant.
 * Offense type determines stake% lost and reputation penalty.
 *
 * Offense types:
 *  minor    → reputation penalty only (0% stake by default)
 *  moderate → 10% stake + reputation penalty
 *  severe   → 50% stake + heavy reputation penalty
 *  critical → 100% stake (full slash) + near-total reputation wipe
 */
export function executeSlash(
  participantId: string,
  offenseType: OffenseType,
  reason: string,
  executedBy: string
): SlashRecord {
  const config = loadConfig();
  const slashCfg = config.slashConfig[offenseType];
  const stake = getStakeForParticipant(participantId);

  let stakeSlashed = 0;

  if (stake && stake.status === 'active' && slashCfg.stakePercent > 0) {
    stakeSlashed = Math.floor(stake.amountSST * (slashCfg.stakePercent / 100));
    stake.amountSST -= stakeSlashed;
    stake.updatedAt = new Date();

    if (stake.amountSST <= 0) {
      stake.amountSST = 0;
      stake.status = 'slashed';
    }

    stakeStore.set(participantId, stake);
  }

  // Apply reputation penalty
  adjustReputation(
    participantId,
    slashCfg.reputationDelta,
    `slash_${offenseType}: ${reason}`,
    'SSG'
  );

  const record: SlashRecord = {
    id: uuidv4(),
    participantId,
    offenseType,
    reason,
    stakeSlashed,
    reputationDelta: slashCfg.reputationDelta,
    executedAt: new Date(),
    executedBy,
  };

  slashStore.set(record.id, record);

  console.log(
    `[Slash] ${offenseType.toUpperCase()} offense against ${participantId}\n` +
    `  Reason:     ${reason}\n` +
    `  Stake lost: ${stakeSlashed} SST\n` +
    `  Rep delta:  ${slashCfg.reputationDelta}\n` +
    `  By:         ${executedBy}`
  );

  return record;
}

// ─────────────────────────────────────────────────────────────
//  Stake-Weighted Validation Score
// ─────────────────────────────────────────────────────────────

/**
 * Get the stake-weighted influence of a validator.
 * Validators with more stake carry proportionally more weight.
 */
export function getStakeWeight(participantId: string): number {
  const stake = getStakeForParticipant(participantId);
  if (!stake || stake.status !== 'active') return 1; // base weight if no stake

  const config = loadConfig();
  const minStake = config.minValidatorStakeSST;

  // Logarithmic scaling prevents whales from dominating
  return 1 + Math.log10(stake.amountSST / minStake + 1);
}

/**
 * Check if a participant qualifies as a validator.
 */
export function isQualifiedValidator(participantId: string): boolean {
  const config = loadConfig();
  const stake = getStakeForParticipant(participantId);

  if (!stake || stake.status !== 'active') return false;
  if (stake.amountSST < config.minValidatorStakeSST) return false;

  try {
    const rep = getReputation(participantId);
    return rep.score >= config.governanceMinReputation;
  } catch {
    return false;
  }
}

// ─────────────────────────────────────────────────────────────
//  Queries
// ─────────────────────────────────────────────────────────────

export function getStakeForParticipant(
  participantId: string
): StakeRecord | undefined {
  return stakeStore.get(participantId);
}

export function listActiveValidators(): StakeRecord[] {
  return Array.from(stakeStore.values()).filter((s) => s.status === 'active');
}

export function getTotalStakedSST(): number {
  return listActiveValidators().reduce((sum, s) => sum + s.amountSST, 0);
}

export function getSlashHistory(participantId?: string): SlashRecord[] {
  const all = Array.from(slashStore.values());
  return participantId
    ? all.filter((s) => s.participantId === participantId)
    : all;
}
