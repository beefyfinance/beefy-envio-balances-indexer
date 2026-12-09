/**
 * Helpers for `createTestIndexer` simulate tests.
 *
 * Items that reach no handler fail the run, so dynamic contracts must be registered first with a factory event.
 * Do not put test-only addresses in config.yaml.
 */

import { createTestIndexer as createEnvioTestIndexer, type TestIndexer, type TimelineEvent } from 'envio';
import * as R from 'remeda';

type ProcessResult = { changes: ReadonlyArray<Record<string, unknown>> };

type SimulateItem = { block?: { number?: number }; transaction?: { hash?: string; transactionIndex?: number } };

/**
 * Gives each distinct transaction hash of a block its own `transactionIndex`. Since envio 3.18 the simulator puts an
 * event at index 0 unless told otherwise and refuses two events of one block at one index with different hashes. The
 * field is typed only when selected, and config.yaml does not select it, so handlers never see it. An item without a
 * block number is in the previous item's block, as in the simulator.
 */
export const withTransactionIndexes = <T>(items: readonly T[]): T[] => {
    let block: number | undefined;
    const indexOf = new Map<string, number>();
    const nextIn = new Map<number | undefined, number>();
    return items.map((item) => {
        const { block: itemBlock, transaction } = item as SimulateItem;
        block = itemBlock?.number ?? block;
        if (transaction?.hash === undefined || transaction.transactionIndex !== undefined) return item;
        const key = `${block}:${transaction.hash.toLowerCase()}`;
        let index = indexOf.get(key);
        if (index === undefined) {
            index = nextIn.get(block) ?? 0;
            nextIn.set(block, index + 1);
            indexOf.set(key, index);
        }
        return { ...item, transaction: { ...transaction, transactionIndex: index } };
    });
};

/** envio's `createTestIndexer`, with {@link withTransactionIndexes} applied to every chain's `simulate` items. */
export const createTestIndexer = (): TestIndexer => {
    const indexer = createEnvioTestIndexer();
    const process: TestIndexer['process'] = (config) =>
        indexer.process({
            ...config,
            chains: R.mapValues(config.chains, (chain) => {
                const { simulate } = chain as { simulate?: readonly unknown[] };
                return simulate ? { ...chain, simulate: withTransactionIndexes(simulate) } : chain;
            }) as typeof config.chains,
        });
    return new Proxy(indexer, { get: (target, key) => (key === 'process' ? process : Reflect.get(target, key)) });
};

/** Every row `set` for `entity` across the processed blocks, in processing order. */
export const rowsOf = <T = Record<string, unknown>>(result: ProcessResult, entity: string): T[] =>
    result.changes.flatMap((change) => (change[entity] as { sets?: T[] } | undefined)?.sets ?? []);

/**
 * BALANCE `TimelineEvent` rows (the running balance step function) in processing order: `contract` is the share token
 * (or the boost), `sharesAfter` the account's balance after the change.
 */
export const balanceRowsOf = (result: ProcessResult) =>
    rowsOf<TimelineEvent>(result, 'TimelineEvent').filter(({ kind }) => kind === 'BALANCE');

/** Latest `set` per id for `entity` (current state after the run). */
export const latestById = <T extends { id: string }>(result: ProcessResult, entity: string): Map<string, T> =>
    new Map(rowsOf<T>(result, entity).map((row) => [row.id, row]));

/** Contract registrations (`contractRegister` → `chain.<Contract>.add`). */
export const registrationsOf = (result: ProcessResult) =>
    result.changes.flatMap(
        (change) =>
            (change.addresses as { sets?: Array<{ address: string; contract: string }> } | undefined)?.sets ?? []
    );

export const ZERO = '0x0000000000000000000000000000000000000000' as const;
export const USER_A = '0x94b32bdb9ff47f3239f04514bce862c7d95600ca' as const;
export const USER_B = '0x515e02402b7a3f67551763206d12cbde2d98766f' as const;
export const USER_C = '0x6f19da51d488926c007b9ebaa5968291a2ec6a62' as const;
export const EOA = '0x1111111111111111111111111111111111111111' as const;

/** 32-byte fake transaction hash built from a short tag (`hash(1)` → 0x00…01). */
export const hash = (tag: number) => `0x${tag.toString(16).padStart(64, '0')}` as const;

export const tx = (tag: number, from: `0x${string}` = EOA) => ({ hash: hash(tag), from });
