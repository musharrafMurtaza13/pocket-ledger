import type { LocalStore, OutboxOp } from './localStore';
import { PermanentError, ServerBehindError, TransientError, type Cursor, type PullTable, type Remote } from './remote';

export interface SyncDeps {
  store: LocalStore;
  remote: Remote;
  readFile: (uri: string) => Promise<ArrayBuffer>;
  now?: () => number;
  random?: () => number;
}
export interface SyncResult {
  sent: number;
  blocked: number;
  received: number;
  /** False when the network gave up part way. The rest stays queued. */
  finished: boolean;
  /** Changes left out because the same entry was already changed on another device. */
  dropped: number;
  /** The database still needs its newest SQL file. */
  serverBehind: boolean;
}

// Parents before children, so a pulled entry always finds its account.
const PULL_ORDER: PullTable[] = ['wallets', 'categories', 'counterparties', 'ledger_entries', 'receipts'];
// Small enough to get through on a weak signal. Each page is kept once it arrives.
const PAGE = 200;
// updated_at is set before a transaction commits, so a row can become visible
// slightly late. Re-reading the last two minutes catches it; applying a row twice is harmless.
const OVERLAP_MS = 120_000;

/** 5s, 10s, 20s ... up to 15 minutes, with jitter so two phones do not retry together. */
export function backoffMs(attempts: number, random: () => number = Math.random): number {
  return Math.round(Math.min(5_000 * 2 ** attempts, 900_000) * (0.75 + random() * 0.5));
}

/**
 * Push then pull. Create one per signed-in user. Runs never overlap: a call made
 * during a run gets one more run after it, so an entry saved mid-sync still goes up.
 */
export function createSyncWorker(deps: SyncDeps) {
  const now = deps.now ?? Date.now;
  let running: Promise<SyncResult> | null = null;
  let queued: Promise<SyncResult> | null = null;

  async function send(op: OutboxOp): Promise<void> {
    const item = await deps.store.rowFor(op);
    if (!item) return; // The row was discarded; nothing left to send.
    switch (item.kind) {
      case 'counterparty.insert': return deps.remote.insertCounterparty(item.row);
      case 'counterparty.update': return deps.remote.updateCounterparty(item.row);
      case 'entry.insert': return deps.remote.insertEntries(item.rows);
      case 'entry.notes': return deps.remote.updateNotes(item.row.id, item.row.notes);
      case 'receipt.upload': {
        let bytes: ArrayBuffer;
        try {
          bytes = await deps.readFile(item.row.local_uri ?? '');
        } catch (error) {
          if (error instanceof TransientError) throw error;
          throw new PermanentError('Photo is no longer on this phone', 'FILE_MISSING');
        }
        return deps.remote.uploadReceipt(item.row, bytes);
      }
    }
  }

  /** Returns false when it had to stop early. */
  async function drain(lane: 'data' | 'media', result: SyncResult): Promise<boolean> {
    for (;;) {
      const op = await deps.store.nextOp(lane);
      if (!op) return true;
      if (op.next_attempt_at > now()) return false;
      try {
        await send(op);
        await deps.store.completeOp(op.seq);
        result.sent += 1;
      } catch (error) {
        if (error instanceof PermanentError && error.constraint === 'ledger_entries_one_reversal') {
          // Another device voided the same entry first. Keep theirs, drop ours.
          await deps.store.discardUnsyncedEntry(op.row_id);
          result.dropped += 1;
        } else if (error instanceof PermanentError) {
          // Set aside for the user to see, and carry on with the rest.
          await deps.store.blockOp(op.seq, error.message);
          result.blocked += 1;
        } else {
          result.serverBehind ||= error instanceof ServerBehindError;
          const message = error instanceof Error ? error.message : String(error);
          await deps.store.delayOp(op.seq, now() + backoffMs(op.attempts, deps.random), message);
          return false;
        }
      }
    }
  }

  async function pull(result: SyncResult): Promise<void> {
    for (const table of PULL_ORDER) {
      const saved = await deps.store.cursor(table);
      let after: Cursor | null = saved ? { updated_at: new Date(Date.parse(saved) - OVERLAP_MS).toISOString() } : null;
      for (;;) {
        const rows = await deps.remote.pull(table, after, PAGE);
        result.dropped += await deps.store.applyPulled(table, rows);
        result.received += rows.length;
        const last = rows.at(-1);
        if (!last || rows.length < PAGE) break;
        after = { updated_at: last.updated_at, id: last.id };
      }
    }
  }

  async function runOnce(): Promise<SyncResult> {
    const result: SyncResult = { sent: 0, blocked: 0, received: 0, finished: false, dropped: 0, serverBehind: false };
    const dataDone = await drain('data', result);
    try {
      await pull(result);
    } catch (error) {
      if (error instanceof TransientError) {
        result.serverBehind ||= error instanceof ServerBehindError;
        return result;
      }
      throw error;
    }
    const mediaDone = dataDone && (await drain('media', result));
    result.finished = dataDone && mediaDone;
    return result;
  }

  function start(): Promise<SyncResult> {
    queued = null;
    running = runOnce().finally(() => (running = null));
    return running;
  }

  return {
    sync(): Promise<SyncResult> {
      if (queued) return queued;
      if (!running) return start();
      return (queued = running.then(start, start));
    },
  };
}
