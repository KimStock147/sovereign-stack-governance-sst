// ─────────────────────────────────────────────────────────────
//  Sovereign Stack Governance (SSG) — Main Entry Point
//  Full end-to-end demo of all SSG modules
// ─────────────────────────────────────────────────────────────

import { loadConfig } from './core/config.js';
import { initReputation, adjustReputation, REPUTATION_DELTAS } from './core/reputation.js';
import { registerStake, executeSlash } from './core/staking.js';
import { submitValidation, tallyValidation, applyValidationReputationOutcomes } from './core/validation.js';
import { computeTrustScore } from './core/trust.js';
import { fileDispute, assignArbitrators, castArbitratorVote, resolveDispute } from './core/dispute.js';
import { createProposal, castVote, finalizeProposal } from './core/governance.js';
import { printHealthReport } from './dashboard/reporting.js';
import {
  onContributionSubmitted,
  onContributionResolved,
  onParticipantRegistered,
  onCapabilityVerified,
} from './integration/hooks.js';

// ─────────────────────────────────────────────────────────────
//  Re-export full public API
// ─────────────────────────────────────────────────────────────

export * from './types/index.js';
export * from './core/config.js';
export * from './core/reputation.js';
export * from './core/staking.js';
export * from './core/validation.js';
export * from './core/trust.js';
export * from './core/dispute.js';
export * from './core/governance.js';
export * from './core/blockchain.js';
export * from './integration/hooks.js';
export * from './dashboard/reporting.js';

// ─────────────────────────────────────────────────────────────
//  Demo
// ─────────────────────────────────────────────────────────────

async function runDemo() {
  console.log('\n╔══════════════════════════════════════════════╗');
  console.log('║   Sovereign Stack Governance — Demo Flow     ║');
  console.log('╚══════════════════════════════════════════════╝\n');

  const config = loadConfig();
  console.log(`Network: ${config.network} | Min Stake: ${config.minValidatorStakeSST} SST\n`);

  // ── 1. Register Participants ───────────────────────────────
  console.log('── Step 1: Register Participants ────────────────');
  const participants = [
    { id: 'alice-001', type: 'human' as const, name: 'Alice', startRep: 250 },
    { id: 'bob-002',   type: 'human' as const, name: 'Bob',   startRep: 200 },
    { id: 'carol-003', type: 'human' as const, name: 'Carol', startRep: 180 },
    { id: 'dave-004',  type: 'human' as const, name: 'Dave',  startRep: 150 },
    { id: 'ai-001',    type: 'ai' as const,    name: 'AI-1',  startRep: 0   },
  ];

  for (const p of participants) {
    onParticipantRegistered(p.id, p.type);
    if (p.startRep > 0) adjustReputation(p.id, p.startRep, 'seed', 'SSG');
  }

  // ── 2. Validator Staking ───────────────────────────────────
  console.log('\n── Step 2: Validator Staking ────────────────────');
  registerStake('alice-001', 'human', 'SIGNA-ALICE-0001', 500);
  registerStake('bob-002',   'human', 'SIGNA-BOB-0002',   300);
  registerStake('carol-003', 'human', 'SIGNA-CAROL-0003', 100);

  // ── 3. SSP Hook — Contribution Flow ───────────────────────
  console.log('\n── Step 3: SSP Integration — Contribution ───────');
  const contributionId = 'contrib-xyz-001';
  onContributionSubmitted('alice-001', 'human');

  submitValidation(contributionId, 'contribution', 'bob-002',   'human', 'approve', 'Strong work.');
  submitValidation(contributionId, 'contribution', 'carol-003', 'human', 'approve', 'Agree.');
  submitValidation(contributionId, 'contribution', 'dave-004',  'human', 'approve', 'LGTM.');
  submitValidation(contributionId, 'contribution', 'ai-001',    'ai',    'approve', 'AI: verified.');

  const tally = tallyValidation(contributionId);
  console.log(`\nContribution decision: ${tally.decision.toUpperCase()}`);
  console.log(`Stake-weighted score: ${(tally.stakeWeightedScore * 100).toFixed(1)}%`);

  onContributionResolved('alice-001', contributionId, 'accepted');

  // ── 4. SSC Hook — Capability Verified ─────────────────────
  console.log('\n── Step 4: SSC Integration — Capability Verified ');
  onCapabilityVerified('alice-001', true);
  onCapabilityVerified('ai-001', true);

  // ── 5. Trust Scores ────────────────────────────────────────
  console.log('\n── Step 5: Trust Score Computation ──────────────');
  for (const p of participants) {
    const trust = computeTrustScore(p.id);
    console.log(
      `  ${p.name.padEnd(8)}: composite=${(trust.composite * 100).toFixed(1)}% ` +
      `rep=${(trust.reputationComponent * 100).toFixed(1)}% ` +
      `stake=${(trust.stakeComponent * 100).toFixed(1)}%`
    );
  }

  // ── 6. Dispute Resolution ──────────────────────────────────
  console.log('\n── Step 6: Dispute Resolution ───────────────────');

  const dispute = fileDispute(
    contributionId,
    'contribution',
    'bob-002',
    'human',
    'Contribution appears to reuse existing work without attribution.',
    'Hash comparison shows 80% similarity to prior submission.'
  );

  assignArbitrators(dispute.id, ['carol-003', 'dave-004', 'alice-001']);
  castArbitratorVote(dispute.id, 'carol-003', 'dismiss', 'Similarity is coincidental.');
  castArbitratorVote(dispute.id, 'dave-004',  'dismiss', 'Reviewed original — different approach.');
  castArbitratorVote(dispute.id, 'alice-001', 'dismiss', 'No evidence of plagiarism.');

  resolveDispute(dispute.id, 'Dispute dismissed — no plagiarism found.');

  // ── 7. Slashing Demo ──────────────────────────────────────
  console.log('\n── Step 7: Slashing Demo ────────────────────────');
  // Simulate a moderate offense (10% stake loss, rep penalty)
  executeSlash('dave-004', 'minor', 'Repeated late validation submissions', 'SSG_system');

  // ── 8. Governance ─────────────────────────────────────────
  console.log('\n── Step 8: Governance Proposal ──────────────────');

  const proposal = createProposal(
    'alice-001',
    'human',
    'SSG-001: Raise minimum validator stake to 250 SST',
    'Increasing the minimum stake will improve validator quality and reduce Sybil risk.',
    'parameter_update'
  );

  castVote(proposal.id, 'alice-001', 'human', 'yes');
  castVote(proposal.id, 'bob-002',   'human', 'yes');
  castVote(proposal.id, 'carol-003', 'human', 'no');
  castVote(proposal.id, 'ai-001',    'ai',    'yes'); // advisory

  const totalEligibleWeight = 250 + 200 + 180; // alice + bob + carol rep
  const decision = finalizeProposal(proposal.id, totalEligibleWeight);
  console.log(`\nProtocol Decision: ${decision.outcome.toUpperCase()}`);
  console.log(`Quorum met: ${decision.quorumMet}`);

  // ── 9. Health Report ──────────────────────────────────────
  printHealthReport();

  console.log('✅ SSG Demo complete.\n');
}

runDemo().catch(console.error);
export * from './core/sst.js';
