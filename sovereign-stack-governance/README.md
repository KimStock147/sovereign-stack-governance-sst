# Sovereign Stack Governance (SSG)

> *The authoritative governance engine of the Sovereign Stack — managing reputation, trust, staking, dispute resolution, and protocol decisions for a censorship-resistant community network.*

Part of the [Sovereign Stack](https://github.com/[your-org]/sovereign-stack-blueprint) — a censorship-resistant community communications network built on the Signum blockchain.

---

## Where SSG sits

```
┌────────────────────────────────────────────┐
│          GOVERNANCE LAYER                  │
│  SSP · SSC · SSG (this repo) · SSI         │
├────────────────────────────────────────────┤
│          SIGNUM BLOCKCHAIN                 │
├────────────────────────────────────────────┤
│          PHYSICAL LAYER (Phase 4)          │
│  Starlink · HF JS8Call · LoRa Meshtastic   │
└────────────────────────────────────────────┘
```

SSG is the single source of truth for reputation and trust across the entire Sovereign Stack. Both SSP and SSC route their reputation events here via the integration hooks. In Phase 4, physical layer events — mesh relays, HF heartbeats, Red Alert triggers — will also flow through SSG as on-chain contribution records.

---

## Core Responsibilities

- **Reputation** — authoritative scores for all participants; AI cap enforced and recomputed continuously
- **Trust scores** — composite 0–1 score: reputation (40%) + stake (25%) + validation accuracy (20%) + peer verification (15%)
- **Staking** — SST token stake management with logarithmic vote weight multiplier
- **Slashing** — four-tier offense system (minor / moderate / severe / critical)
- **Dispute resolution** — file, assign arbitrators, vote, resolve, apply consequences
- **Governance** — proposals, voting, quorum enforcement, on-chain decision anchoring
- **Integration hooks** — `onContributionResolved`, `onCapabilityVerified`, `onValidationComplete` for SSP and SSC

---

## Human-AI Governance Model

SSG structurally enforces human sovereignty:

| Participant | Vote Weight | Quorum Contribution | Reputation Cap |
|---|---|---|---|
| Human | Full reputation × stake | Yes | None |
| AI | 10% of reputation × stake | No | 75% of human avg |

Quorum is calculated on eligible human vote weight only. AI votes are advisory — they influence but never determine outcomes.

---

## Reputation Deltas

All reputation events from SSP and SSC are tagged with their source and processed here:

| Event | Delta | Source |
|---|---|---|
| Contribution accepted | +10 | SSP |
| Contribution rejected | −5 | SSP |
| Validation correct | +5 | SSP |
| Validation incorrect | −2 | SSP |
| Capability verified | +5 | SSC |
| Capability disputed | −3 | SSC |
| Governance participation | +2 | SSG |
| Dispute won | +15 | SSG |
| Dispute lost | −10 | SSG |
| Stake registered | +3 | SSG |

---

## Slashing

| Offense | Stake Lost | Reputation Penalty | Example |
|---|---|---|---|
| minor | 0% | −10 | Repeated late validation |
| moderate | 10% | −50 | Provably incorrect validation |
| severe | 50% | −200 | Coordinated attack |
| critical | 100% | −999 | Malicious double-signing |

All slash thresholds are configurable via `.env` or programmatic config.

---

## Integration Hooks

SSP and SSC call these hooks rather than managing reputation themselves:

```typescript
import { SSGHooks } from './src/integration/hooks';

// Called by SSP when a contribution resolves
SSGHooks.onContributionResolved(contributionId, decision, contributorId, validatorVotes);

// Called by SSC when a capability is verified or disputed
SSGHooks.onCapabilityVerified(capabilityId, ownerId, verdict);

// Called by SSP when validation completes
SSGHooks.onValidationComplete(targetId, validatorId, vote, wasCorrect);
```

---

## Quick Start

```bash
git clone https://github.com/[your-org]/sovereign-stack-governance
cd sovereign-stack-governance
npm install
cp .env.example .env
npm start
npm test
```

Or via the SDK (SSG is the engine behind `SovereignStack`):

```bash
npm install @signum/sovereign-stack
npx sstack demo
```

---

## Phase 4 — Physical Layer Events

In Phase 4, SSG will receive and process events from the physical layer:

- **Mesh relay contributions** — LoRa relay logs anchored via Meshtastic
- **HF heartbeat records** — identity presence events from JS8Call
- **Red Alert participation** — nodes that stayed online during network stress earn reputation
- **Uptime records** — long-running nodes build validator reputation over time

These will be first-class contribution types, earning SIGNA + SST rewards through the same SSP/SSG flow as governance layer contributions.

---

## Configuration

Key parameters (all configurable via `.env` or programmatic init):

| Parameter | Default |
|---|---|
| `AI_REPUTATION_CAP_PERCENT` | 75 |
| `MIN_VALIDATOR_STAKE_SST` | 100 |
| `STAKE_LOCK_PERIOD_DAYS` | 7 |
| `GOVERNANCE_MIN_REPUTATION` | 100 |
| `GOVERNANCE_QUORUM_PERCENT` | 51 |
| `DISPUTE_MIN_REPUTATION_TO_FILE` | 50 |
| `DISPUTE_ARBITRATOR_COUNT` | 3 |

---

## License

MIT
