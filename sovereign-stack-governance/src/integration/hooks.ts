// ─────────────────────────────────────────────────────────────
//  SSG — Integration Hooks
//  Called by SSP and SSC to route all governance through SSG.
//  This is the bridge layer — import these in SSP and SSC.
// ─────────────────────────────────────────────────────────────

import {
  adjustReputation,
  initReputation,
  getReputation,
  recomputeAllAICaps,
  REPUTATION_DELTAS,
} from '../core/reputation.js';
import {
  submitValidation,
  tallyValidation,
  applyValidationReputationOutcomes,
} from '../core/validation.js';
import {
  createProposal,
  castVote,
  finalizeProposal,
} from '../core/governance.js';
import {
  registerStake,
  isQualifiedValidator,
} from '../core/staking.js';
import {
  fileDispute,
} from '../core/dispute.js';
import { ParticipantType, ProposalCategory } from '../types/index.js';

// ─────────────────────────────────────────────────────────────
//  SSP Hooks — called by Sovereign Stack Protocol
// ─────────────────────────────────────────────────────────────

/**
 * SSP calls this when a contribution is submitted.
 * Ensures the contributor has a reputation record in SSG.
 */
export function onContributionSubmitted(
  contributorId: string,
  contributorType: ParticipantType
): void {
  try {
    getReputation(contributorId);
  } catch {
    initReputation(contributorId, contributorType);
  }
}

/**
 * SSP calls this to submit a validation vote through SSG.
 */
export function onValidationSubmitted(
  contributionId: string,
  validatorId: string,
  validatorType: ParticipantType,
  vote: 'approve' | 'reject',
  rationale?: string
) {
  return submitValidation(
    contributionId,
    'contribution',
    validatorId,
    validatorType,
    vote,
    rationale
  );
}

/**
 * SSP calls this to tally votes and get a decision.
 */
export function onValidationTallied(contributionId: string) {
  return tallyValidation(contributionId);
}

/**
 * SSP calls this after a contribution is resolved.
 * Applies reputation outcomes to all validators.
/**
 * SSP calls this when a contribution is resolved (accepted or rejected).
 * Adjusts contributor reputation and — on acceptance — mints SST.
 */
export async function onContributionResolved(
  contributorId:   string,
  contributionId:  string,
  decision:        'accepted' | 'rejected',
  contributorAccount?: string,
  contributorType?: ParticipantType
): Promise<void> {
  const delta =
    decision === 'accepted'
      ? REPUTATION_DELTAS.CONTRIBUTION_ACCEPTED
      : REPUTATION_DELTAS.CONTRIBUTION_REJECTED;

  adjustReputation(contributorId, delta, `contribution_${decision}`, 'SSP');
  applyValidationReputationOutcomes(contributionId, decision);
  recomputeAllAICaps();

  // ── SST minting on acceptance ─────────────────────────────
  if (decision === 'accepted' && contributorAccount) {
    try {
      const { mintForContribution } = await import('../core/sst.js');
      await mintForContribution(
        contributorId,
        contributorAccount,
        (contributorType ?? 'human') as 'human' | 'ai',
        contributionId
      );
    } catch (err) {
      console.error(`[Hooks] SST mint failed for contribution ${contributionId}: ${err}`);
    }
  }
}

// ─────────────────────────────────────────────────────────────
//  SSC Hooks — called by Sovereign Stack Capabilities
// ─────────────────────────────────────────────────────────────

/**
 * SSC calls this when a participant registers.
 */
export function onParticipantRegistered(
  participantId: string,
  participantType: ParticipantType
): void {
  try {
    getReputation(participantId);
  } catch {
    initReputation(participantId, participantType);
  }
}

/**
 * SSC calls this when a capability is peer-verified.
 * Adjusts reputation and — on verified verdict — mints SST to capability owner.
 */
export async function onCapabilityVerified(
  participantId:    string,
  verifiedByHuman:  boolean,
  capabilityId?:    string,
  ownerAccount?:    string
): Promise<void> {
  const delta = verifiedByHuman
    ? REPUTATION_DELTAS.CAPABILITY_VERIFIED
    : REPUTATION_DELTAS.CAPABILITY_DISPUTED;

  adjustReputation(
    participantId,
    delta,
    verifiedByHuman ? 'capability_verified' : 'capability_disputed',
    'SSC'
  );

  // ── SST minting for verified capabilities ─────────────────
  if (verifiedByHuman && capabilityId && ownerAccount) {
    try {
      const { mintForCapabilityVerification } = await import('../core/sst.js');
      await mintForCapabilityVerification(
        participantId,
        ownerAccount,
        capabilityId
      );
    } catch (err) {
      console.error(`[Hooks] SST mint failed for capability ${capabilityId}: ${err}`);
    }
  }
}

/**
 * SSC calls this to submit a capability validation through SSG.
 */
export function onCapabilityValidationSubmitted(
  capabilityId:  string,
  validatorId:   string,
  validatorType: ParticipantType,
  vote:          'approve' | 'reject'
) {
  return submitValidation(capabilityId, 'capability', validatorId, validatorType, vote);
}

// ─────────────────────────────────────────────────────────────
//  Validation Reward Hook — SST for correct validators
// ─────────────────────────────────────────────────────────────

/**
 * Called after a contribution resolves to reward validators whose
 * votes matched the consensus outcome with SST.
 *
 * @param correctValidators — array of {id, accountId} for validators who voted correctly
 * @param targetId          — the contribution or capability ID that was validated
 */
export async function onValidatorsRewarded(
  correctValidators: Array<{ id: string; accountId: string }>,
  targetId:          string
): Promise<void> {
  const { mintForValidation } = await import('../core/sst.js');

  for (const validator of correctValidators) {
    try {
      await mintForValidation(validator.id, validator.accountId, targetId);
    } catch (err) {
      console.error(`[Hooks] SST validation reward failed for ${validator.id}: ${err}`);
    }
  }
}

// ─────────────────────────────────────────────────────────────
//  Shared Hooks — used by both SSP and SSC
// ─────────────────────────────────────────────────────────────

export function onGovernanceProposalCreated(
  proposerId:   string,
  proposerType: ParticipantType,
  title:        string,
  description:  string,
  category:     ProposalCategory = 'other'
) {
  return createProposal(proposerId, proposerType, title, description, category);
}

export function onGovernanceVoteCast(
  proposalId: string,
  voterId:    string,
  voterType:  ParticipantType,
  decision:   'yes' | 'no' | 'abstain'
) {
  return castVote(proposalId, voterId, voterType, decision);
}

export function onGovernanceProposalFinalized(
  proposalId:               string,
  totalEligibleHumanWeight: number
) {
  return finalizeProposal(proposalId, totalEligibleHumanWeight);
}

export function onDisputeFiled(
  targetId:    string,
  targetType:  'contribution' | 'capability' | 'validation' | 'slash',
  filedBy:     string,
  filedByType: ParticipantType,
  reason:      string,
  evidence?:   string
) {
  return fileDispute(targetId, targetType, filedBy, filedByType, reason, evidence);
}

export function onValidatorStaked(
  participantId:   string,
  participantType: ParticipantType,
  accountId:       string,
  amountSST:       number,
  txId?:           string
) {
  return registerStake(participantId, participantType, accountId, amountSST, txId);
}

export function checkValidatorQualified(participantId: string): boolean {
  return isQualifiedValidator(participantId);
}

// ─────────────────────────────────────────────────────────────
//  Physical Layer Hooks — Phase 4
// ─────────────────────────────────────────────────────────────

export function onMeshRelayContribution(
  nodeId:      string,
  relayCount:  number,
  anchorTxId?: string
): void {
  console.log(`[SSG Physical Hook] Mesh relay: ${nodeId} relayed ${relayCount} message(s). (Phase 4 stub)`);
}

export function onHFHeartbeat(
  nodeId:        string,
  frequencyMHz:  number,
  signalReport?: string
): void {
  console.log(`[SSG Physical Hook] HF heartbeat: ${nodeId} on ${frequencyMHz} MHz. (Phase 4 stub)`);
}

export function onRadioOnlyActivated(
  nodeId:        string,
  trigger:       'seizure' | 'hardware_failure' | 'battery_critical' | 'manual',
  meshAlertSent: boolean
): void {
  console.log(`[SSG Physical Hook] Radio-Only activated: ${nodeId} (${trigger}). (Phase 4 stub)`);
}

export function onNetworkRestored(
  nodeId:                    string,
  radioOnlyDurationMinutes:  number
): void {
  console.log(`[SSG Physical Hook] Network restored: ${nodeId} after ${radioOnlyDurationMinutes} min. (Phase 4 stub)`);
}
