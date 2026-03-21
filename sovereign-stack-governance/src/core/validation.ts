// ─────────────────────────────────────────────────────────────
//  SSG — Validation Module
//  Stake-weighted, reputation-weighted validation with quorum
// ─────────────────────────────────────────────────────────────

import { v4 as uuidv4 } from 'uuid';
import {
  ValidationRecord,
  ValidationTally,
  ValidationVote,
  ParticipantType,
} from '../types/index.js';
import { getReputation, adjustReputation, REPUTATION_DELTAS } from './reputation.js';
import { getStakeWeight, isQualifiedValidator } from './staking.js';
import { loadConfig } from './config.js';

const validationStore = new Map<string, ValidationRecord[]>();

// ─────────────────────────────────────────────────────────────
//  Submit Validation
// ─────────────────────────────────────────────────────────────

/**
 * Submit a validation vote.
 * Weight = reputation score × stake multiplier (logarithmic).
 * AI votes are advisory — counted but not binding for quorum.
 */
export function submitValidation(
  targetId: string,
  targetType: 'contribution' | 'capability',
  validatorId: string,
  validatorType: ParticipantType,
  vote: ValidationVote,
  rationale?: string
): ValidationRecord {
  // Prevent double-voting
  const existing = getValidationsForTarget(targetId);
  if (existing.some((v) => v.validatorId === validatorId)) {
    throw new Error(`Validator ${validatorId} has already voted on ${targetId}.`);
  }

  // Compute weight: reputation × stake multiplier
  let reputationScore = 1;
  try {
    reputationScore = getReputation(validatorId).score || 1;
  } catch { /* unregistered participant gets base weight */ }

  const stakeMultiplier = getStakeWeight(validatorId);
  const weight = reputationScore * stakeMultiplier;

  const record: ValidationRecord = {
    id: uuidv4(),
    targetId,
    targetType,
    validatorId,
    validatorType,
    vote,
    rationale,
    weight,
    timestamp: new Date(),
  };

  const records = validationStore.get(targetId) ?? [];
  records.push(record);
  validationStore.set(targetId, records);

  console.log(
    `[Validation] ${validatorType.toUpperCase()} ${validatorId} voted "${vote}" ` +
    `on ${targetType} ${targetId} (weight: ${weight.toFixed(2)})`
  );

  return record;
}

// ─────────────────────────────────────────────────────────────
//  Tally
// ─────────────────────────────────────────────────────────────

/**
 * Tally votes for a target.
 * Human votes are binding. AI votes are advisory.
 * Includes stake-weighted composite score.
 */
export function tallyValidation(targetId: string): ValidationTally {
  const config = loadConfig();
  const records = getValidationsForTarget(targetId);

  const humanRecords = records.filter((r) => r.validatorType === 'human');
  const aiRecords = records.filter((r) => r.validatorType === 'ai');

  if (humanRecords.length < config.minHumanValidators) {
    return {
      decision: 'insufficient',
      humanApproveWeight: 0,
      humanRejectWeight: 0,
      aiApproveWeight: 0,
      aiRejectWeight: 0,
      humanValidatorCount: humanRecords.length,
      stakeWeightedScore: 0,
    };
  }

  const humanApproveWeight = sumWeight(humanRecords, 'approve');
  const humanRejectWeight = sumWeight(humanRecords, 'reject');
  const aiApproveWeight = sumWeight(aiRecords, 'approve');
  const aiRejectWeight = sumWeight(aiRecords, 'reject');

  const decision =
    humanApproveWeight >= humanRejectWeight ? 'accepted' : 'rejected';

  // Stake-weighted composite (includes AI as minor factor)
  const totalWeight = humanApproveWeight + humanRejectWeight +
    (aiApproveWeight + aiRejectWeight) * 0.1;
  const approveWeight = humanApproveWeight + aiApproveWeight * 0.1;
  const stakeWeightedScore = totalWeight > 0 ? approveWeight / totalWeight : 0;

  console.log(
    `[Validation] Tally for ${targetId}: ${decision.toUpperCase()}\n` +
    `  Human:  approve=${humanApproveWeight.toFixed(1)} | reject=${humanRejectWeight.toFixed(1)}\n` +
    `  AI Adv: approve=${aiApproveWeight.toFixed(1)} | reject=${aiRejectWeight.toFixed(1)}\n` +
    `  Stake-weighted score: ${(stakeWeightedScore * 100).toFixed(1)}%`
  );

  return {
    decision,
    humanApproveWeight,
    humanRejectWeight,
    aiApproveWeight,
    aiRejectWeight,
    humanValidatorCount: humanRecords.length,
    stakeWeightedScore,
  };
}

// ─────────────────────────────────────────────────────────────
//  Post-Decision Reputation Adjustment
// ─────────────────────────────────────────────────────────────

/**
 * After a validation decision, reward validators who voted correctly
 * and penalize those who voted against consensus.
 */
export function applyValidationReputationOutcomes(
  targetId: string,
  finalDecision: 'accepted' | 'rejected'
): void {
  const records = getValidationsForTarget(targetId);
  const winningVote: ValidationVote =
    finalDecision === 'accepted' ? 'approve' : 'reject';

  for (const record of records) {
    const delta =
      record.vote === winningVote
        ? REPUTATION_DELTAS.VALIDATION_CORRECT
        : REPUTATION_DELTAS.VALIDATION_INCORRECT;

    try {
      adjustReputation(
        record.validatorId,
        delta,
        `validation_${record.vote === winningVote ? 'correct' : 'incorrect'}`,
        'SSG'
      );
    } catch { /* participant may not have reputation record */ }
  }
}

// ─────────────────────────────────────────────────────────────
//  Queries
// ─────────────────────────────────────────────────────────────

export function getValidationsForTarget(targetId: string): ValidationRecord[] {
  return validationStore.get(targetId) ?? [];
}

// ─── Helpers ────────────────────────────────────────────────

function sumWeight(records: ValidationRecord[], vote: ValidationVote): number {
  return records
    .filter((r) => r.vote === vote)
    .reduce((sum, r) => sum + r.weight, 0);
}
