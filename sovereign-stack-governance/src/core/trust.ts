// ─────────────────────────────────────────────────────────────
//  SSG — Trust Module
//  Composite trust score combining reputation, stake,
//  validation accuracy, and peer verifications
// ─────────────────────────────────────────────────────────────

import { TrustScore, ParticipantType } from '../types/index.js';
import { getReputation, getAverageHumanReputation, listReputations } from './reputation.js';
import { getStakeForParticipant, getTotalStakedSST } from './staking.js';
import { getValidationsForTarget } from './validation.js';

// Trust component weights (must sum to 1.0)
const WEIGHTS = {
  reputation: 0.40,
  stake: 0.25,
  validation: 0.20,
  verification: 0.15,
};

// ─────────────────────────────────────────────────────────────
//  Compute Trust Score
// ─────────────────────────────────────────────────────────────

/**
 * Compute a composite trust score (0–1) for a participant.
 *
 * Components:
 *  - Reputation (40%): normalized against ecosystem max
 *  - Stake (25%): normalized against total staked SST
 *  - Validation accuracy (20%): % of votes that matched consensus
 *  - Peer verifications (15%): based on verified capability count
 */
export function computeTrustScore(
  participantId: string,
  verifiedCapabilityCount = 0,
  totalCapabilityCount = 0,
  validationTargetIds: string[] = []
): TrustScore {
  // ── Reputation Component ───────────────────────────────────
  let reputationComponent = 0;
  try {
    const rep = getReputation(participantId);
    const maxRep = getMaxReputation();
    reputationComponent = maxRep > 0 ? Math.min(rep.score / maxRep, 1) : 0;
  } catch { /* no reputation yet */ }

  // ── Stake Component ────────────────────────────────────────
  let stakeComponent = 0;
  const stake = getStakeForParticipant(participantId);
  const totalStaked = getTotalStakedSST();
  if (stake && stake.status === 'active' && totalStaked > 0) {
    stakeComponent = Math.min(stake.amountSST / totalStaked, 1);
    // Normalize so a single participant can't dominate (cap at 50%)
    stakeComponent = Math.min(stakeComponent * 2, 1);
  }

  // ── Validation Accuracy Component ─────────────────────────
  let validationComponent = 0;
  if (validationTargetIds.length > 0) {
    let correct = 0;
    let total = 0;

    for (const targetId of validationTargetIds) {
      const records = getValidationsForTarget(targetId);
      const myVote = records.find((r) => r.validatorId === participantId);
      if (!myVote) continue;

      total++;
      // Majority vote = correct (simplified consensus check)
      const approveWeight = records
        .filter((r) => r.vote === 'approve')
        .reduce((s, r) => s + r.weight, 0);
      const rejectWeight = records
        .filter((r) => r.vote === 'reject')
        .reduce((s, r) => s + r.weight, 0);
      const consensus = approveWeight >= rejectWeight ? 'approve' : 'reject';
      if (myVote.vote === consensus) correct++;
    }

    validationComponent = total > 0 ? correct / total : 0;
  }

  // ── Verification Component ─────────────────────────────────
  let verificationComponent = 0;
  if (totalCapabilityCount > 0) {
    verificationComponent = Math.min(verifiedCapabilityCount / totalCapabilityCount, 1);
  }

  // ── Composite ──────────────────────────────────────────────
  const composite =
    reputationComponent * WEIGHTS.reputation +
    stakeComponent * WEIGHTS.stake +
    validationComponent * WEIGHTS.validation +
    verificationComponent * WEIGHTS.verification;

  const trustScore: TrustScore = {
    participantId,
    reputationComponent,
    stakeComponent,
    validationComponent,
    verificationComponent,
    composite: Math.min(composite, 1),
    computedAt: new Date(),
  };

  return trustScore;
}

/**
 * Batch compute trust scores for all participants.
 */
export function computeAllTrustScores(): TrustScore[] {
  const reps = listReputations();
  return reps.map((r) => computeTrustScore(r.participantId));
}

/**
 * Get participants ranked by composite trust score.
 */
export function getTrustLeaderboard(
  type?: ParticipantType,
  limit = 10
): TrustScore[] {
  return computeAllTrustScores()
    .filter((t) => {
      if (!type) return true;
      try {
        const rep = getReputation(t.participantId);
        return rep.participantType === type;
      } catch { return false; }
    })
    .sort((a, b) => b.composite - a.composite)
    .slice(0, limit);
}

// ─── Helpers ────────────────────────────────────────────────

function getMaxReputation(): number {
  const reps = listReputations();
  if (reps.length === 0) return 1;
  return Math.max(...reps.map((r) => r.score), 1);
}
