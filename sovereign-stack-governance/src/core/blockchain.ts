// ─────────────────────────────────────────────────────────────
//  SSG — Blockchain Module
//  Anchors governance decisions and key events to Signum
// ─────────────────────────────────────────────────────────────

import { Ledger, LedgerClientFactory } from '@signumjs/core';
import { generateMasterKeys } from '@signumjs/crypto';
import { Amount } from '@signumjs/util';
import { loadConfig } from './config.js';

let _ledger: Ledger | null = null;

export async function getLedger(): Promise<Ledger> {
  if (_ledger) return _ledger;
  const config = loadConfig();
  _ledger = LedgerClientFactory.createClient({ nodeHost: config.nodeUrl });

  try {
    const info = await _ledger.network.getBlockchainStatus();
    console.log(`[SSG Blockchain] Connected — ${config.network} | Height: ${info.numberOfBlocks}`);
  } catch (err) {
    throw new Error(`[SSG Blockchain] Cannot connect to ${config.nodeUrl}: ${err}`);
  }

  return _ledger;
}

/**
 * Anchor a governance decision on Signum.
 * Creates an immutable on-chain record of protocol decisions.
 */
export async function anchorDecisionOnChain(
  decisionId: string,
  proposalId: string,
  outcome: 'passed' | 'rejected',
  passphrase: string
): Promise<string> {
  const ledger = await getLedger();
  const keys = generateMasterKeys(passphrase);

  const response = await ledger.message.sendMessage({
    message: JSON.stringify({
      ssg: 'v1',
      type: 'protocol_decision',
      decisionId,
      proposalId,
      outcome,
      timestamp: new Date().toISOString(),
    }),
    messageIsText: true,
    feePlanck: Amount.fromSigna(0.01).getPlanck(),
    recipientId: keys.publicKey,
    senderPublicKey: keys.publicKey,
    senderPrivateKey: keys.signPrivateKey,
  });

  console.log(
    `[SSG Blockchain] Decision anchored: ${outcome.toUpperCase()}\n` +
    `  TxID: ${response.transaction}`
  );

  return response.transaction;
}

/**
 * Anchor a slash record on Signum for accountability.
 */
export async function anchorSlashOnChain(
  slashId: string,
  participantId: string,
  offenseType: string,
  passphrase: string
): Promise<string> {
  const ledger = await getLedger();
  const keys = generateMasterKeys(passphrase);

  const response = await ledger.message.sendMessage({
    message: JSON.stringify({
      ssg: 'v1',
      type: 'slash_record',
      slashId,
      participantId,
      offenseType,
      timestamp: new Date().toISOString(),
    }),
    messageIsText: true,
    feePlanck: Amount.fromSigna(0.01).getPlanck(),
    recipientId: keys.publicKey,
    senderPublicKey: keys.publicKey,
    senderPrivateKey: keys.signPrivateKey,
  });

  return response.transaction;
}
