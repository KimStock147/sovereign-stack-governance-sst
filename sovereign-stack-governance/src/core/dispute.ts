// ─────────────────────────────────────────────────────────────
//  SSG — Dispute Resolution Module
//  File, arbitrate, and resolve disputes across SSP + SSC + SSG
// ─────────────────────────────────────────────────────────────

import { v4 as uuidv4 } from 'uuid';
import {
  Dispute,
  DisputeVote,
  DisputeStatus,
  DisputeTargetType,
  ParticipantType,
} from '../types/index.js';
import { loadConfig } from './config.js';
import { getReputation, adjustReputation, REPUTATION_DELTAS } from './reputation.js';
import { executeSlash } from './staking.js';

const disputeStore = new Map<string, Dispute>();

// ─────────────────────────────────────────────────────────────
//  File a Dispute
// ─────────────────────────────────────────────────────────────

/**
 * File a dispute against a contribution, capability, validation, or slash.
 * Requires minimum reputation to prevent spam.
 */
export function fileDispute(
  targetId: string,
  targetType: DisputeTargetType,
  filedBy: string,
  filedByType: ParticipantType,
  reason: string,
  evidence?: string
): Dispute {
  const config = loadConfig();

  // Reputation gate
  try {
    const rep = getReputation(filedBy);
    if (rep.score < config.disputeMinReputationToFile) {
      throw new Error(
        `Insufficient reputation to file a dispute. ` +
        `Required: ${config.disputeMinReputationToFile}, Have: ${rep.score}`
      );
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Insufficient')) throw err;
    throw new Error(`Filer ${filedBy} has no reputation record.`);
  }

  // Check for duplicate open dispute on same target by same filer
  const existing = Array.from(disputeStore.values()).find(
    (d) =>
      d.targetId === targetId &&
      d.filedBy === filedBy &&
      d.status === 'filed'
  );
  if (existing) {
    throw new Error(
      `An open dispute already exists for target ${targetId} by ${filedBy}.`
    );
  }

  const now = new Date();
  const dispute: Dispute = {
    id: uuidv4(),
    targetId,
    targetType,
    filedBy,
    filedByType,
    reason,
    evidence,
    arbitrators: [],
    votes: [],
    status: 'filed',
    filedAt: now,
    expiresAt: new Date(now.getTime() + config.disputeResolutionHours * 60 * 60 * 1000),
  };

  disputeStore.set(dispute.id, dispute);

  console.log(
    `[Dispute] Filed by ${filedByType.toUpperCase()} ${filedBy}\n` +
    `  Target: ${targetType} ${targetId}\n` +
    `  Reason: ${reason}\n` +
    `  ID:     ${dispute.id}`
  );

  return dispute;
}

// ─────────────────────────────────────────────────────────────
//  Assign Arbitrators
// ─────────────────────────────────────────────────────────────

/**
 * Assign arbitrators to a dispute and move it to under_review.
 * Arbitrators should be qualified validators with no conflict of interest.
 */
export function assignArbitrators(
  disputeId: string,
  arbitratorIds: string[]
): Dispute {
  const config = loadConfig();
  const dispute = getDispute(disputeId);

  if (dispute.status !== 'filed') {
    throw new Error(`Dispute ${disputeId} is not in 'filed' state.`);
  }

  if (arbitratorIds.length < config.disputeArbitratorCount) {
    throw new Error(
      `Requires ${config.disputeArbitratorCount} arbitrators. Provided: ${arbitratorIds.length}`
    );
  }

  // Arbitrators cannot be the dispute filer
  if (arbitratorIds.includes(dispute.filedBy)) {
    throw new Error('The dispute filer cannot serve as an arbitrator.');
  }

  dispute.arbitrators = arbitratorIds;
  dispute.status = 'under_review';
  disputeStore.set(disputeId, dispute);

  console.log(
    `[Dispute] ${disputeId} assigned ${arbitratorIds.length} arbitrators → under_review`
  );

  return dispute;
}

// ─────────────────────────────────────────────────────────────
//  Arbitrator Voting
// ─────────────────────────────────────────────────────────────

/**
 * Cast an arbitrator vote on a dispute.
 */
export function castArbitratorVote(
  disputeId: string,
  arbitratorId: string,
  decision: 'uphold' | 'dismiss',
  rationale?: string
): DisputeVote {
  const dispute = getDispute(disputeId);

  if (dispute.status !== 'under_review') {
    throw new Error(`Dispute ${disputeId} is not under review.`);
  }

  if (!dispute.arbitrators.includes(arbitratorId)) {
    throw new Error(`${arbitratorId} is not an assigned arbitrator for dispute ${disputeId}.`);
  }

  if (dispute.votes.some((v) => v.arbitratorId === arbitratorId)) {
    throw new Error(`Arbitrator ${arbitratorId} has already voted on dispute ${disputeId}.`);
  }

  const vote: DisputeVote = {
    arbitratorId,
    decision,
    rationale,
    timestamp: new Date(),
  };

  dispute.votes.push(vote);
  disputeStore.set(disputeId, dispute);

  console.log(
    `[Dispute] Arbitrator ${arbitratorId} voted "${decision}" on dispute ${disputeId}`
  );

  // Auto-resolve if all arbitrators have voted
  if (dispute.votes.length >= dispute.arbitrators.length) {
    return vote; // caller should invoke resolveDispute()
  }

  return vote;
}

// ─────────────────────────────────────────────────────────────
//  Resolution
// ─────────────────────────────────────────────────────────────

/**
 * Resolve a dispute based on arbitrator votes (simple majority).
 *
 * If upheld:
 *  - Filer gains reputation (DISPUTE_WON)
 *  - Offender may be slashed (if targetType supports it)
 *
 * If dismissed:
 *  - Filer loses reputation (DISPUTE_LOST) — discourages frivolous disputes
 */
export function resolveDispute(
  disputeId: string,
  resolution: string,
  offenderId?: string
): Dispute {
  const dispute = getDispute(disputeId);

  if (dispute.status !== 'under_review') {
    throw new Error(`Dispute ${disputeId} cannot be resolved from status: ${dispute.status}`);
  }

  const upholdVotes = dispute.votes.filter((v) => v.decision === 'uphold').length;
  const dismissVotes = dispute.votes.filter((v) => v.decision === 'dismiss').length;
  const outcome = upholdVotes > dismissVotes ? 'resolved_upheld' : 'resolved_dismissed';

  dispute.status = outcome as DisputeStatus;
  dispute.resolution = resolution;
  dispute.resolvedAt = new Date();
  disputeStore.set(disputeId, dispute);

  // Reputation consequences
  if (outcome === 'resolved_upheld') {
    adjustReputation(dispute.filedBy, REPUTATION_DELTAS.DISPUTE_WON, 'dispute_won', 'SSG');

    // Slash the offender if identified and offense was severe
    if (offenderId && dispute.targetType === 'validation') {
      executeSlash(offenderId, 'moderate', `dispute_upheld: ${dispute.reason}`, 'SSG_dispute');
    }
  } else {
    adjustReputation(dispute.filedBy, REPUTATION_DELTAS.DISPUTE_LOST, 'dispute_dismissed', 'SSG');
  }

  console.log(
    `[Dispute] ${disputeId} resolved: ${outcome.toUpperCase()}\n` +
    `  Uphold: ${upholdVotes} | Dismiss: ${dismissVotes}\n` +
    `  Resolution: ${resolution}`
  );

  return dispute;
}

/**
 * Expire disputes that have passed their deadline without resolution.
 */
export function sweepExpiredDisputes(): number {
  const now = new Date();
  let count = 0;

  for (const [id, dispute] of disputeStore) {
    if (
      (dispute.status === 'filed' || dispute.status === 'under_review') &&
      dispute.expiresAt < now
    ) {
      dispute.status = 'expired';
      disputeStore.set(id, dispute);
      count++;
    }
  }

  if (count > 0) console.log(`[Dispute] Swept ${count} expired disputes.`);
  return count;
}

// ─────────────────────────────────────────────────────────────
//  Queries
// ─────────────────────────────────────────────────────────────

export function getDispute(disputeId: string): Dispute {
  const d = disputeStore.get(disputeId);
  if (!d) throw new Error(`Dispute not found: ${disputeId}`);
  return d;
}

export function listDisputes(status?: DisputeStatus): Dispute[] {
  const all = Array.from(disputeStore.values());
  return status ? all.filter((d) => d.status === status) : all;
}

export function getDisputesByParticipant(participantId: string): Dispute[] {
  return Array.from(disputeStore.values()).filter(
    (d) => d.filedBy === participantId || d.arbitrators.includes(participantId)
  );
}
