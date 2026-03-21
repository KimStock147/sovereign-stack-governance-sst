// ─────────────────────────────────────────────────────────────
//  SSG — Governance Module (Authoritative)
//  Replaces SSP's governance module. SSP imports from here.
//  Stake-weighted + reputation-weighted voting.
// ─────────────────────────────────────────────────────────────

import { v4 as uuidv4 } from 'uuid';
import {
  GovernanceProposal,
  GovernanceVote,
  ProtocolDecision,
  ProposalCategory,
  ParticipantType,
} from '../types/index.js';
import { loadConfig } from './config.js';
import { getReputation, adjustReputation, REPUTATION_DELTAS } from './reputation.js';
import { getStakeWeight } from './staking.js';

const proposalStore = new Map<string, GovernanceProposal>();
const decisionStore = new Map<string, ProtocolDecision>();

const AI_ADVISORY_WEIGHT_FACTOR = 0.10;

// ─────────────────────────────────────────────────────────────
//  Proposals
// ─────────────────────────────────────────────────────────────

export function createProposal(
  proposerId: string,
  proposerType: ParticipantType,
  title: string,
  description: string,
  category: ProposalCategory = 'other'
): GovernanceProposal {
  const config = loadConfig();

  const rep = getReputation(proposerId);
  if (rep.score < config.governanceMinReputation) {
    throw new Error(
      `Insufficient reputation to propose. ` +
      `Required: ${config.governanceMinReputation}, Have: ${rep.score}`
    );
  }

  const now = new Date();
  const proposal: GovernanceProposal = {
    id: uuidv4(),
    title,
    description,
    category,
    proposerId,
    proposerType,
    votes: [],
    status: 'open',
    createdAt: now,
    expiresAt: new Date(
      now.getTime() + config.governanceProposalDurationHours * 60 * 60 * 1000
    ),
  };

  proposalStore.set(proposal.id, proposal);

  console.log(
    `[Governance] Proposal created: "${title}"\n` +
    `  ID:       ${proposal.id}\n` +
    `  Category: ${category}\n` +
    `  Proposer: ${proposerType.toUpperCase()} ${proposerId}`
  );

  return proposal;
}

// ─────────────────────────────────────────────────────────────
//  Voting
// ─────────────────────────────────────────────────────────────

/**
 * Cast a vote on a governance proposal.
 *
 * Vote weight = reputation × stake multiplier
 * AI votes are advisory (multiplied by AI_ADVISORY_WEIGHT_FACTOR)
 */
export function castVote(
  proposalId: string,
  voterId: string,
  voterType: ParticipantType,
  decision: 'yes' | 'no' | 'abstain'
): GovernanceVote {
  const config = loadConfig();
  const proposal = getProposal(proposalId);

  if (proposal.status !== 'open') {
    throw new Error(`Proposal ${proposalId} is not open.`);
  }

  if (new Date() > proposal.expiresAt) {
    throw new Error(`Proposal ${proposalId} has expired.`);
  }

  if (proposal.votes.some((v) => v.voterId === voterId)) {
    throw new Error(`Voter ${voterId} has already voted on proposal ${proposalId}.`);
  }

  // Reputation check for humans
  if (voterType === 'human') {
    const rep = getReputation(voterId);
    if (rep.score < config.governanceMinReputation) {
      throw new Error(
        `Insufficient reputation to vote. Required: ${config.governanceMinReputation}`
      );
    }
  }

  const rep = getReputation(voterId);
  const stakeMultiplier = getStakeWeight(voterId);
  const baseWeight = rep.score * stakeMultiplier;

  const isAdvisory = voterType === 'ai';
  const weight = isAdvisory ? baseWeight * AI_ADVISORY_WEIGHT_FACTOR : baseWeight;

  const vote: GovernanceVote = {
    voterId,
    voterType,
    decision,
    weight,
    isAdvisory,
    timestamp: new Date(),
  };

  proposal.votes.push(vote);
  proposalStore.set(proposalId, proposal);

  adjustReputation(voterId, REPUTATION_DELTAS.GOVERNANCE_PARTICIPATION, 'governance_vote', 'SSG');

  console.log(
    `[Governance] ${voterType.toUpperCase()} ${voterId} voted "${decision}" ` +
    `on "${proposal.title}" (weight: ${weight.toFixed(2)}, advisory: ${isAdvisory})`
  );

  return vote;
}

// ─────────────────────────────────────────────────────────────
//  Finalization
// ─────────────────────────────────────────────────────────────

/**
 * Finalize a proposal and record the protocol decision.
 * Quorum is measured on human vote weight only.
 */
export function finalizeProposal(
  proposalId: string,
  totalEligibleHumanWeight: number,
  blockchainTxId?: string
): ProtocolDecision {
  const config = loadConfig();
  const proposal = getProposal(proposalId);

  if (proposal.status !== 'open') {
    throw new Error(`Proposal ${proposalId} is already finalized.`);
  }

  const humanVotes = proposal.votes.filter((v) => !v.isAdvisory);
  const aiVotes = proposal.votes.filter((v) => v.isAdvisory);

  const humanYes = sumVoteWeight(humanVotes, 'yes');
  const humanNo = sumVoteWeight(humanVotes, 'no');
  const totalHumanVoted = humanYes + humanNo;
  const aiAdvisory = sumVoteWeight(aiVotes, 'yes') - sumVoteWeight(aiVotes, 'no');

  const quorumMet =
    totalEligibleHumanWeight > 0 &&
    (totalHumanVoted / totalEligibleHumanWeight) * 100 >= config.governanceQuorumPercent;

  let outcome: 'passed' | 'rejected';
  if (!quorumMet) {
    outcome = 'rejected';
    proposal.status = 'rejected';
  } else {
    outcome = humanYes >= humanNo ? 'passed' : 'rejected';
    proposal.status = outcome;
  }

  proposal.resolvedAt = new Date();
  if (blockchainTxId) proposal.blockchainTxId = blockchainTxId;
  proposalStore.set(proposalId, proposal);

  const decision: ProtocolDecision = {
    id: uuidv4(),
    proposalId,
    outcome,
    humanVoteWeight: totalHumanVoted,
    aiAdvisoryWeight: aiAdvisory,
    quorumMet,
    decidedAt: new Date(),
    blockchainTxId,
  };

  decisionStore.set(decision.id, decision);

  console.log(
    `[Governance] Proposal "${proposal.title}" → ${outcome.toUpperCase()}\n` +
    `  Human: yes=${humanYes.toFixed(1)} | no=${humanNo.toFixed(1)}\n` +
    `  AI Advisory: ${aiAdvisory.toFixed(1)}\n` +
    `  Quorum: ${quorumMet ? 'MET' : 'NOT MET'}`
  );

  return decision;
}

// ─────────────────────────────────────────────────────────────
//  Queries
// ─────────────────────────────────────────────────────────────

export function getProposal(proposalId: string): GovernanceProposal {
  const p = proposalStore.get(proposalId);
  if (!p) throw new Error(`Proposal not found: ${proposalId}`);
  return p;
}

export function listProposals(
  status?: GovernanceProposal['status']
): GovernanceProposal[] {
  const all = Array.from(proposalStore.values());
  return status ? all.filter((p) => p.status === status) : all;
}

export function getDecision(decisionId: string): ProtocolDecision {
  const d = decisionStore.get(decisionId);
  if (!d) throw new Error(`Decision not found: ${decisionId}`);
  return d;
}

export function listDecisions(): ProtocolDecision[] {
  return Array.from(decisionStore.values());
}

// ─── Helpers ────────────────────────────────────────────────

function sumVoteWeight(
  votes: GovernanceVote[],
  decision: 'yes' | 'no' | 'abstain'
): number {
  return votes
    .filter((v) => v.decision === decision)
    .reduce((sum, v) => sum + v.weight, 0);
}
