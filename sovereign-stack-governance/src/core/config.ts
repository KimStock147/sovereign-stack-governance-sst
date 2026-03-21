// ─────────────────────────────────────────────────────────────
//  Sovereign Stack Governance — Configuration Loader
// ─────────────────────────────────────────────────────────────

import * as dotenv from 'dotenv';
import { SSGConfig, SlashConfig, OffenseType } from '../types/index.js';

dotenv.config();

let _config: SSGConfig | null = null;

export function loadConfig(): SSGConfig {
  if (_config) return _config;

  const network = (process.env.SIGNUM_NETWORK ?? 'testnet') as 'testnet' | 'mainnet';
  const defaultNode =
    network === 'mainnet'
      ? 'https://europe.signum.network'
      : 'https://europe3.testnet.signum.network';

  const slashConfig: Record<OffenseType, SlashConfig> = {
    minor: {
      stakePercent: parseInt(process.env.SLASH_MINOR_STAKE_PERCENT ?? '0', 10),
      reputationDelta: parseInt(process.env.SLASH_MINOR_REPUTATION_DELTA ?? '-10', 10),
    },
    moderate: {
      stakePercent: parseInt(process.env.SLASH_MODERATE_STAKE_PERCENT ?? '10', 10),
      reputationDelta: parseInt(process.env.SLASH_MODERATE_REPUTATION_DELTA ?? '-50', 10),
    },
    severe: {
      stakePercent: parseInt(process.env.SLASH_SEVERE_STAKE_PERCENT ?? '50', 10),
      reputationDelta: parseInt(process.env.SLASH_SEVERE_REPUTATION_DELTA ?? '-200', 10),
    },
    critical: {
      stakePercent: parseInt(process.env.SLASH_CRITICAL_STAKE_PERCENT ?? '100', 10),
      reputationDelta: parseInt(process.env.SLASH_CRITICAL_REPUTATION_DELTA ?? '-999', 10),
    },
  };

  _config = {
    network,
    nodeUrl: process.env.SIGNUM_NODE_URL ?? defaultNode,
    aiReputationCapPercent: parseInt(process.env.AI_REPUTATION_CAP_PERCENT ?? '75', 10),
    minHumanValidators: parseInt(process.env.MIN_HUMAN_VALIDATORS ?? '3', 10),
    minValidatorStakeSST: parseInt(process.env.MIN_VALIDATOR_STAKE_SST ?? '100', 10),
    stakeLockPeriodDays: parseInt(process.env.STAKE_LOCK_PERIOD_DAYS ?? '7', 10),
    slashConfig,
    governanceMinReputation: parseInt(process.env.GOVERNANCE_MIN_REPUTATION ?? '100', 10),
    governanceQuorumPercent: parseInt(process.env.GOVERNANCE_QUORUM_PERCENT ?? '51', 10),
    governanceProposalDurationHours: parseInt(process.env.GOVERNANCE_PROPOSAL_DURATION_HOURS ?? '72', 10),
    disputeMinReputationToFile: parseInt(process.env.DISPUTE_MIN_REPUTATION_TO_FILE ?? '50', 10),
    disputeArbitratorCount: parseInt(process.env.DISPUTE_ARBITRATOR_COUNT ?? '3', 10),
    disputeResolutionHours: parseInt(process.env.DISPUTE_RESOLUTION_HOURS ?? '48', 10),
    baseSIGNAReward: parseInt(process.env.BASE_SIGNA_REWARD ?? '100000000', 10),
    baseSSTReward: parseInt(process.env.BASE_SST_REWARD ?? '10', 10),
  };

  console.log(`[SSG Config] Network: ${_config.network} | Node: ${_config.nodeUrl}`);
  return _config;
}
