// ─────────────────────────────────────────────────────────────
//  SSG — Core Tests
// ─────────────────────────────────────────────────────────────

import {
  initReputation,
  adjustReputation,
  getReputation,
  getAverageHumanReputation,
  REPUTATION_DELTAS,
} from '../src/core/reputation';

import {
  registerStake,
  executeSlash,
  getStakeForParticipant,
  getStakeWeight,
} from '../src/core/staking';

// ─────────────────────────────────────────────────────────────
//  Reputation Tests
// ─────────────────────────────────────────────────────────────

describe('Reputation', () => {
  const id = 'test-rep-' + Date.now();

  beforeEach(() => { initReputation(id, 'human', 100); });

  it('initializes with correct score', () => {
    expect(getReputation(id).score).toBe(100);
  });

  it('increases on accepted contribution', () => {
    adjustReputation(id, REPUTATION_DELTAS.CONTRIBUTION_ACCEPTED, 'test', 'SSG');
    expect(getReputation(id).score).toBe(100 + REPUTATION_DELTAS.CONTRIBUTION_ACCEPTED);
  });

  it('floors at 0 on negative delta', () => {
    const lowId = 'low-rep-' + Date.now();
    initReputation(lowId, 'human', 2);
    adjustReputation(lowId, -999, 'massive_penalty', 'SSG');
    expect(getReputation(lowId).score).toBe(0);
  });

  it('caps AI reputation at % of human average', () => {
    const h1 = 'cap-human-a-' + Date.now();
    const h2 = 'cap-human-b-' + Date.now();
    const ai = 'cap-ai-' + Date.now();

    initReputation(h1, 'human', 200);
    initReputation(h2, 'human', 200);
    initReputation(ai, 'ai', 0);

    adjustReputation(ai, 9999, 'overflow', 'SSG');

    const rep = getReputation(ai);
    expect(rep.cap).toBeDefined();
    expect(rep.score).toBeLessThanOrEqual(rep.cap!);
  });
});

// ─────────────────────────────────────────────────────────────
//  Staking Tests
// ─────────────────────────────────────────────────────────────

describe('Staking', () => {
  const id = 'staker-' + Date.now();

  beforeEach(() => {
    initReputation(id, 'human', 150);
  });

  it('registers a valid stake', () => {
    registerStake(id, 'human', 'SIGNA-TEST', 100);
    const stake = getStakeForParticipant(id);
    expect(stake).toBeDefined();
    expect(stake!.amountSST).toBe(100);
    expect(stake!.status).toBe('active');
  });

  it('rejects stake below minimum', () => {
    const lowId = 'low-staker-' + Date.now();
    initReputation(lowId, 'human', 100);
    expect(() => registerStake(lowId, 'human', 'SIGNA-LOW', 50)).toThrow();
  });

  it('stake weight is > 1 for staked validators', () => {
    const w = getStakeWeight(id);
    expect(w).toBeGreaterThan(1);
  });

  it('slash reduces stake and reputation', () => {
    const slashId = 'slashable-' + Date.now();
    initReputation(slashId, 'human', 200);
    registerStake(slashId, 'human', 'SIGNA-SLASH', 200);

    const beforeRep = getReputation(slashId).score;
    const beforeStake = getStakeForParticipant(slashId)!.amountSST;

    executeSlash(slashId, 'moderate', 'test_offense', 'SSG_test');

    const afterRep = getReputation(slashId).score;
    const afterStake = getStakeForParticipant(slashId)!.amountSST;

    expect(afterRep).toBeLessThan(beforeRep);
    expect(afterStake).toBeLessThan(beforeStake);
  });
});
