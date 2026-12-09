import { createRequire } from 'node:module';
import { dirname } from 'node:path';

/** The indexer app's directory, where its config.yaml and schema.graphql are, wherever these tools run from. */
export const INDEXER_DIR = dirname(createRequire(import.meta.url).resolve('@beefy/indexer/package.json'));
