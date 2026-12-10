/**
 * A copy of config.yaml with only some of its chains, for a test run on those chains alone (docs/full-scale-test.md).
 * Everything above `chains:` is kept as is, so contracts, events and storage match production; the copy is gitignored.
 *
 * Usage: pnpm chains-config 1,10,56 [--out config.test.yaml]   (default out: config.chains-1-10-56.yaml)
 *        then: envio start --config <out>   (or ENVIO_CONFIG=<out>)
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { Command } from 'commander';
import * as R from 'remeda';

import { describeError } from '../src/lib/errors.ts';
import { chainIdListArg } from './lib/cli.ts';

const CHAIN_LINE = /^ {2}- id: (\d+)\b/;

/** `configYaml` with only the `chains:` entries of `chainIds` (in their config order); throws if one is missing. */
export const selectChains = (configYaml: string, chainIds: readonly number[]): string => {
    const lines = configYaml.split('\n');
    const chainsAt = lines.indexOf('chains:');
    if (chainsAt === -1) throw new Error('no top-level `chains:` in the config');
    const kept: string[] = [];
    const found = new Set<number>();
    let keep = false;
    for (const line of lines.slice(chainsAt + 1)) {
        const chain = line.match(CHAIN_LINE);
        if (chain) {
            const id = Number(chain[1]);
            keep = chainIds.includes(id);
            if (keep) found.add(id);
        } else if (line !== '' && !line.startsWith(' ') && !line.startsWith('#')) {
            throw new Error(`unexpected top-level line after \`chains:\`: ${line}`);
        }
        if (keep) kept.push(line);
    }
    const missing = R.filter(chainIds, (id) => !found.has(id));
    if (missing.length > 0) throw new Error(`chains not in the config: ${missing.join(', ')}`);
    return [...lines.slice(0, chainsAt + 1), ...kept].join('\n').replace(/\n*$/, '\n');
};

const main = () => {
    const root = join(dirname(fileURLToPath(import.meta.url)), '..');
    const command = new Command('chains-config')
        .description('Write a copy of config.yaml with only the given chains')
        .argument('<chainIds>', 'comma-separated chain ids', chainIdListArg)
        .option('--out <file>', 'output file, relative to apps/indexer (default: config.chains-<ids>.yaml)')
        .parse();
    const chainIds = command.processedArgs[0] as number[];
    const out = (command.opts<{ out?: string }>().out ?? `config.chains-${chainIds.join('-')}.yaml`).trim();
    if (out === 'config.yaml') command.error('error: --out would overwrite config.yaml');
    writeFileSync(join(root, out), selectChains(readFileSync(join(root, 'config.yaml'), 'utf8'), chainIds));
    console.log(`wrote ${out}: chains ${chainIds.join(', ')}`);
};

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
    try {
        main();
    } catch (error) {
        console.error(describeError(error));
        process.exit(1);
    }
}
