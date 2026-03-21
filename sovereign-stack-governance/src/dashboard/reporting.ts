// ─────────────────────────────────────────────────────────────
//  SSG — Dashboard & Reporting Module
//  Ecosystem health metrics, leaderboards, and activity summaries
// ─────────────────────────────────────────────────────────────

import {
  EcosystemHealth,
  ParticipantSummary,
  ParticipantType,
} from '../types/index.js';
import {
  listReputations,
  getLeaderboard,
  getAverageHumanReputation,
} from '../core/reputation.js';
import {
  listActiveValidators,
  getTotalStakedSST,
  getStakeForParticipant,
} from '../core/staking.js';
import { listDisputes } from '../core/dispute.js';
import { listProposals, listDecisions } from '../core/governance.js';
import { computeTrustScore } from '../core/trust.js';

// ─────────────────────────────────────────────────────────────
//  Ecosystem Health
// ─────────────────────────────────────────────────────────────

/**
 * Compute a full ecosystem health snapshot.
 */
export function getEcosystemHealth(): EcosystemHealth {
  const reps = listReputations();
  const humanReps = reps.filter((r) => r.participantType === 'human');
  const aiReps = reps.filter((r) => r.participantType === 'ai');
  const machineReps = reps.filter((r) => r.participantType === 'machine');

  const avgHumanRep = getAverageHumanReputation();
  const avgAIRep =
    aiReps.length > 0
      ? aiReps.reduce((s, r) => s + r.score, 0) / aiReps.length
      : 0;

  const openDisputes = listDisputes('filed').length +
    listDisputes('under_review').length;
  const openProposals = listProposals('open').length;
  const recentDecisions = listDecisions()
    .sort((a, b) => b.decidedAt.getTime() - a.decidedAt.getTime())
    .slice(0, 5);

  return {
    totalParticipants: reps.length,
    humanCount: humanReps.length,
    aiCount: aiReps.length,
    machineCount: machineReps.length,
    activeValidators: listActiveValidators().length,
    totalStakedSST: getTotalStakedSST(),
    averageHumanReputation: avgHumanRep,
    averageAIReputation: avgAIRep,
    openDisputes,
    openProposals,
    recentDecisions,
    computedAt: new Date(),
  };
}

// ─────────────────────────────────────────────────────────────
//  Leaderboards
// ─────────────────────────────────────────────────────────────

/**
 * Get the reputation leaderboard.
 */
export function getReputationLeaderboard(
  type?: ParticipantType,
  limit = 10
) {
  return getLeaderboard(type, limit).map((r) => ({
    participantId: r.participantId,
    type: r.participantType,
    score: r.score,
    cap: r.cap,
  }));
}

/**
 * Get the trust score leaderboard.
 */
export function getTrustLeaderboard(limit = 10) {
  const reps = listReputations();
  return reps
    .map((r) => computeTrustScore(r.participantId))
    .sort((a, b) => b.composite - a.composite)
    .slice(0, limit)
    .map((t) => ({
      participantId: t.participantId,
      trustScore: parseFloat(t.composite.toFixed(4)),
      reputationComponent: parseFloat(t.reputationComponent.toFixed(4)),
      stakeComponent: parseFloat(t.stakeComponent.toFixed(4)),
      validationComponent: parseFloat(t.validationComponent.toFixed(4)),
    }));
}

/**
 * Get the validator staking leaderboard.
 */
export function getValidatorLeaderboard(limit = 10) {
  return listActiveValidators()
    .sort((a, b) => b.amountSST - a.amountSST)
    .slice(0, limit)
    .map((s) => ({
      participantId: s.participantId,
      type: s.participantType,
      accountId: s.accountId,
      stakedSST: s.amountSST,
      lockedUntil: s.lockedUntil,
    }));
}

// ─────────────────────────────────────────────────────────────
//  Participant Summary
// ─────────────────────────────────────────────────────────────

/**
 * Get a full summary for a single participant.
 */
export function getParticipantSummary(
  participantId: string,
  displayName?: string
): ParticipantSummary {
  const rep = listReputations().find((r) => r.participantId === participantId);
  const trust = computeTrustScore(participantId);
  const stake = getStakeForParticipant(participantId);
  const disputes = listDisputes().filter((d) => d.filedBy === participantId);
  const wonDisputes = disputes.filter(
    (d) => d.status === 'resolved_upheld'
  ).length;

  return {
    participantId,
    displayName,
    type: rep?.participantType ?? 'human',
    reputationScore: rep?.score ?? 0,
    trustScore: parseFloat(trust.composite.toFixed(4)),
    stakeAmount: stake?.amountSST ?? 0,
    validationCount: 0, // populated by caller with actual data
    disputesFiled: disputes.length,
    disputesWon: wonDisputes,
  };
}

// ─────────────────────────────────────────────────────────────
//  Formatted Report
// ─────────────────────────────────────────────────────────────

/**
 * Print a formatted ecosystem health report to console.
 */
export function printHealthReport(): void {
  const health = getEcosystemHealth();

  console.log('\n╔══════════════════════════════════════════════╗');
  console.log('║      SSG Ecosystem Health Report             ║');
  console.log('╚══════════════════════════════════════════════╝');
  console.log(`  Computed: ${health.computedAt.toISOString()}\n`);

  console.log('── Participants ─────────────────────────────────');
  console.log(`  Total:    ${health.totalParticipants}`);
  console.log(`  Human:    ${health.humanCount}`);
  console.log(`  AI:       ${health.aiCount}`);
  console.log(`  Machine:  ${health.machineCount}`);

  console.log('\n── Validation & Staking ─────────────────────────');
  console.log(`  Active validators: ${health.activeValidators}`);
  console.log(`  Total staked SST:  ${health.totalStakedSST}`);

  console.log('\n── Reputation ───────────────────────────────────');
  console.log(`  Avg Human Rep: ${health.averageHumanReputation.toFixed(1)}`);
  console.log(`  Avg AI Rep:    ${health.averageAIReputation.toFixed(1)}`);

  console.log('\n── Governance ───────────────────────────────────');
  console.log(`  Open proposals: ${health.openProposals}`);
  console.log(`  Open disputes:  ${health.openDisputes}`);

  if (health.recentDecisions.length > 0) {
    console.log('\n── Recent Decisions ─────────────────────────────');
    health.recentDecisions.forEach((d) => {
      console.log(
        `  • ${d.outcome.toUpperCase().padEnd(8)} | ` +
        `proposal: ${d.proposalId.slice(0, 8)}... | ` +
        `${d.decidedAt.toLocaleDateString()}`
      );
    });
  }

  console.log('\n── Reputation Leaderboard (Human) ───────────────');
  getReputationLeaderboard('human', 5).forEach((r, i) => {
    console.log(`  ${i + 1}. ${r.participantId.slice(0, 16)}... → ${r.score.toFixed(1)}`);
  });

  console.log('\n── Trust Leaderboard ────────────────────────────');
  getTrustLeaderboard(5).forEach((t, i) => {
    console.log(
      `  ${i + 1}. ${t.participantId.slice(0, 16)}... → ${(t.trustScore * 100).toFixed(1)}%`
    );
  });

  console.log('');
}
