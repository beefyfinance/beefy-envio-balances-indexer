import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { selectChains } from './chainsConfig.ts';

const yaml = [
    'name: test',
    'contracts:',
    '  - name: A',
    'chains:',
    '  - id: 42161 # arbitrum',
    '    start_block: 1',
    '    contracts:',
    '      - name: A',
    '        address:',
    '          - 0x01',
    '',
    '  - id: 1 # ethereum',
    '    start_block: 2',
    '    contracts:',
    '      - name: A',
    '        address:',
    '          - 0x02',
    '  - id: 10 # optimism',
    '    start_block: 3',
    '',
].join('\n');

describe('selectChains', () => {
    it('keeps the header and only the chosen chains, in config order', () => {
        expect(selectChains(yaml, [10, 1])).toBe(
            [
                'name: test',
                'contracts:',
                '  - name: A',
                'chains:',
                '  - id: 1 # ethereum',
                '    start_block: 2',
                '    contracts:',
                '      - name: A',
                '        address:',
                '          - 0x02',
                '  - id: 10 # optimism',
                '    start_block: 3',
                '',
            ].join('\n')
        );
    });

    it('refuses a chain the config does not have', () => {
        expect(() => selectChains(yaml, [1, 56])).toThrow('chains not in the config: 56');
    });

    it('refuses a top-level key after chains, which the copy would drop', () => {
        expect(() => selectChains(`${yaml}storage:\n`, [1])).toThrow('unexpected top-level line');
    });

    it('works on the real config.yaml', () => {
        const config = readFileSync(join(import.meta.dirname, '..', 'config.yaml'), 'utf8');
        const selected = selectChains(config, [1, 10, 56]);
        expect(selected.match(/^ {2}- id: \d+/gm)).toEqual(['  - id: 56', '  - id: 1', '  - id: 10']);
        expect(selected.slice(0, selected.indexOf('chains:'))).toBe(config.slice(0, config.indexOf('chains:')));
    });
});
