// ─────────────────────────────────────────────────────────────
//  Sovereign Stack Governance — Shared Types
// ─────────────────────────────────────────────────────────────

export type ParticipantType = 'human' | 'ai' | 'machine';
export type ValidationVote = 'approve' | 'reject';
export type ContributionStatus = 'pending' | 'validating' | 'accepted' | 'rejected';

// ─────────────────────────────────────────────────────────────
//  Reputation
// ─────────────────────────────────────────────────────────────

export interface ReputationRecord {
  participantId: string;
  participantType: ParticipantType;
  score: number;
  cap?: number;
  history: ReputationEvent[];
  lastUpdated: Date;
}

export interface ReputationEvent {
  delta: number;
  reason: string;
  source: 'SSP' | 'SSC' | 'SSG' | 'manual';
  timestamp: Date;
}

export const REPUTATION_DELTAS = {
  CONTRIBUTION_ACCEPTED: 10,
  CONTRIBUTION_REJECTED: -5,
  VALIDATION_CORRECT: 5,
  VALIDATION_INCORRECT: -2,
  GOVERNANCE_PARTICIPATION: 2,
  DISPUTE_WON: 15,
  DISPUTE_LOST: -10,
  CAPABILITY_VERIFIED: 5,
  CAPABILITY_DISPUTED: -3,
  STAKE_REGISTERED: 3,
} as const;

// ─────────────────────────────────────────────────────────────
//  Staking
// ─────────────────────────────────────────────────────────────

export type StakeStatus = 'active' | 'locked' | 'slashed' | 'withdrawn';

export interface StakeRecord {
  id: string;
  participantId: string;
  participantType: ParticipantType;
  accountId: string;
  amountSST: number;
  status: StakeStatus;
  lockedUntil?: Date;
  stakedAt: Date;
  updatedAt: Date;
  blockchainTxId?: string;
}

// ─────────────────────────────────────────────────────────────
//  Slashing
// ─────────────────────────────────────────────────────────────

export type OffenseType = 'minor' | 'moderate' | 'severe' | 'critical';

export interface SlashConfig {
  stakePercent: number;       // 0–100
  reputationDelta: number;    // always negative
}

export interface SlashRecord {
  id: string;
  participantId: string;
  offenseType: OffenseType;
  reason: string;
  stakeSlashed: number;
  reputationDelta: number;
  executedAt: Date;
  executedBy: string;         // arbitrator or system
}

// ─────────────────────────────────────────────────────────────
//  Validation
// ─────────────────────────────────────────────────────────────

export interface ValidationRecord {
  id: string;
  targetId: string;           // contributionId or capabilityId
  targetType: 'contribution' | 'capability';
  validatorId: string;
  validatorType: ParticipantType;
  vote: ValidationVote;
  rationale?: string;
  weight: number;
  timestamp: Date;
}

export interface ValidationTally {
  decision: 'accepted' | 'rejected' | 'insufficient';
  humanApproveWeight: number;
  humanRejectWeight: number;
  aiApproveWeight: number;
  aiRejectWeight: number;
  humanValidatorCount: number;
  stakeWeightedScore: number;
}

// ─────────────────────────────────────────────────────────────
//  Trust
// ─────────────────────────────────────────────────────────────

export interface TrustScore {
  participantId: string;
  reputationComponent: number;    // 0–1, normalized reputation
  stakeComponent: number;         // 0–1, normalized stake
  validationComponent: number;    // 0–1, validation accuracy
  verificationComponent: number;  // 0–1, peer verifications
  composite: number;              // 0–1, weighted composite
  computedAt: Date;
}

// ─────────────────────────────────────────────────────────────
//  Disputes
// ─────────────────────────────────────────────────────────────

export type DisputeStatus =
  | 'filed'
  | 'under_review'
  | 'resolved_upheld'
  | 'resolved_dismissed'
  | 'expired';

export type DisputeTargetType = 'contribution' | 'capability' | 'validation' | 'slash';

export interface Dispute {
  id: string;
  targetId: string;
  targetType: DisputeTargetType;
  filedBy: string;
  filedByType: ParticipantType;
  reason: string;
  evidence?: string;
  arbitrators: string[];
  votes: DisputeVote[];
  status: DisputeStatus;
  resolution?: string;
  filedAt: Date;
  expiresAt: Date;
  resolvedAt?: Date;
}

export interface DisputeVote {
  arbitratorId: string;
  decision: 'uphold' | 'dismiss';
  rationale?: string;
  timestamp: Date;
}

// ─────────────────────────────────────────────────────────────
//  Governance
// ─────────────────────────────────────────────────────────────

export type ProposalStatus = 'open' | 'passed' | 'rejected' | 'expired';
export type ProposalCategory =
  | 'protocol_change'
  | 'parameter_update'
  | 'slash_appeal'
  | 'capability_policy'
  | 'ecosystem_grant'
  | 'other';

export interface GovernanceProposal {
  id: string;
  title: string;
  description: string;
  category: ProposalCategory;
  proposerId: string;
  proposerType: ParticipantType;
  votes: GovernanceVote[];
  status: ProposalStatus;
  createdAt: Date;
  expiresAt: Date;
  resolvedAt?: Date;
  blockchainTxId?: string;
}

export interface GovernanceVote {
  voterId: string;
  voterType: ParticipantType;
  decision: 'yes' | 'no' | 'abstain';
  weight: number;
  isAdvisory: boolean;        // true for AI votes
  timestamp: Date;
}

export interface ProtocolDecision {
  id: string;
  proposalId: string;
  outcome: 'passed' | 'rejected';
  humanVoteWeight: number;
  aiAdvisoryWeight: number;
  quorumMet: boolean;
  decidedAt: Date;
  blockchainTxId?: string;
}

// ─────────────────────────────────────────────────────────────
//  Dashboard
// ─────────────────────────────────────────────────────────────

export interface EcosystemHealth {
  totalParticipants: number;
  humanCount: number;
  aiCount: number;
  machineCount: number;
  activeValidators: number;
  totalStakedSST: number;
  averageHumanReputation: number;
  averageAIReputation: number;
  openDisputes: number;
  openProposals: number;
  recentDecisions: ProtocolDecision[];
  computedAt: Date;
}

export interface ParticipantSummary {
  participantId: string;
  displayName?: string;
  type: ParticipantType;
  reputationScore: number;
  trustScore: number;
  stakeAmount: number;
  validationCount: number;
  disputesFiled: number;
  disputesWon: number;
}

// ─────────────────────────────────────────────────────────────
//  Config
// ─────────────────────────────────────────────────────────────

export interface SSGConfig {
  network: 'testnet' | 'mainnet';
  nodeUrl: string;
  aiReputationCapPercent: number;
  minHumanValidators: number;
  minValidatorStakeSST: number;
  stakeLockPeriodDays: number;
  slashConfig: Record<OffenseType, SlashConfig>;
  governanceMinReputation: number;
  governanceQuorumPercent: number;
  governanceProposalDurationHours: number;
  disputeMinReputationToFile: number;
  disputeArbitratorCount: number;
  disputeResolutionHours: number;
  baseSIGNAReward: number;
  baseSSTReward: number;
}
