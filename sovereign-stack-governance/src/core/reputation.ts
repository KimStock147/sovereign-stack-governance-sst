// ─────────────────────────────────────────────────────────────
//  SSG — Unified Reputation Module
//  Single source of truth for all reputation across SSP + SSC + SSG
// ─────────────────────────────────────────────────────────────

import {
  ReputationRecord,
  ReputationEvent,
  ParticipantType,
  REPUTATION_DELTAS,
} from '../types/index.js';
import { loadConfig } from './config.js';

const reputationStore = new Map<string, ReputationRecord>();

// ─────────────────────────────────────────────────────────────
//  Initialization
// ─────────────────────────────────────────────────────────────

export function initReputation(
  participantId: string,
  type: ParticipantType,
  startingScore = 0
): ReputationRecord {
  if (reputationStore.has(participantId)) {
    return reputationStore.get(participantId)!;
  }

  const record: ReputationRecord = {
    participantId,
    participantType: type,
    score: startingScore,
    history: [],
    lastUpdated: new Date(),
  };

  reputationStore.set(participantId, record);
  return record;
}

// ─────────────────────────────────────────────────────────────
//  Score Adjustments
// ─────────────────────────────────────────────────────────────

export function adjustReputation(
  participantId: string,
  delta: number,
  reason: string,
  source: ReputationEvent['source'] = 'SSG'
): ReputationRecord {
  let record = reputationStore.get(participantId);
  if (!record) throw new Error(`No reputation record for: ${participantId}`);

  const event: ReputationEvent = { delta, reason, source, timestamp: new Date() };
  record.score += delta;
  record.score = Math.max(0, record.score); // floor at 0

  if (record.participantType === 'ai') {
    record = enforceAICap(record);
  }

  record.history.push(event);
  record.lastUpdated = new Date();
  reputationStore.set(participantId, record);

  console.log(
    `[Reputation][${source}] ${record.participantType.toUpperCase()} ${participantId}: ` +
    `${delta >= 0 ? '+' : ''}${delta} → ${record.score.toFixed(1)}` +
    `${record.cap !== undefined ? ` (cap: ${record.cap.toFixed(1)})` : ''} | ${reason}`
  );

  return record;
}

// ─────────────────────────────────────────────────────────────
//  AI Cap Enforcement
// ─────────────────────────────────────────────────────────────

export function enforceAICap(record: ReputationRecord): ReputationRecord {
  const config = loadConfig();
  const humanAvg = getAverageHumanReputation();
  const cap = humanAvg * (config.aiReputationCapPercent / 100);
  record.cap = cap;
  if (record.score > cap) record.score = cap;
  return record;
}

export function recomputeAllAICaps(): void {
  for (const [id, record] of reputationStore) {
    if (record.participantType === 'ai') {
      reputationStore.set(id, enforceAICap(record));
    }
  }
}

// ─────────────────────────────────────────────────────────────
//  Queries
// ─────────────────────────────────────────────────────────────

export function getReputation(participantId: string): ReputationRecord {
  const record = reputationStore.get(participantId);
  if (!record) throw new Error(`No reputation record for: ${participantId}`);
  return record;
}

export function getAverageHumanReputation(): number {
  const humans = Array.from(reputationStore.values()).filter(
    (r) => r.participantType === 'human'
  );
  if (humans.length === 0) return 0;
  return humans.reduce((sum, r) => sum + r.score, 0) / humans.length;
}

export function listReputations(type?: ParticipantType): ReputationRecord[] {
  const all = Array.from(reputationStore.values());
  return type ? all.filter((r) => r.participantType === type) : all;
}

export function getLeaderboard(
  type?: ParticipantType,
  limit = 10
): ReputationRecord[] {
  return listReputations(type)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

export { REPUTATION_DELTAS };
