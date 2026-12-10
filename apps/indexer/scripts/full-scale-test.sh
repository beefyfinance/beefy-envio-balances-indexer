#!/usr/bin/env bash
# Full-scale test of the indexer on Ethereum, Optimism and BNB Chain over NodeReal (docs/full-scale-test.md):
# config.yaml cut to these chains, RPC-only sync, its own Postgres schema and ClickHouse database.
#
# Usage, from apps/indexer: scripts/full-scale-test.sh [envio start options, e.g. -r]
# The RPCs are the ENVIO_RPC_URL_<chainId> of apps/indexer/.env, as for any run: put the NodeReal URLs there.
set -euo pipefail
cd "$(dirname "$0")/.."

CHAINS=(1 10 56)

config="config.chains-$(IFS=-; echo "${CHAINS[*]}").yaml"
node scripts/chainsConfig.ts "$(IFS=,; echo "${CHAINS[*]}")" --out "$config"

export ENVIO_CONFIG="$config"
# a schema and a database no other run uses: envio owns both (docs/envio-notes.md, constraint 5)
export ENVIO_PG_SCHEMA="${FULL_SCALE_PG_SCHEMA:-beefy_nodereal}"
export ENVIO_CLICKHOUSE_DATABASE="${FULL_SCALE_CLICKHOUSE_DATABASE:-envio_dev_mrt_nodereal_1}"
# RPC only (no HyperSync token needed); ENVIO_RPC_FOR=fallback syncs over HyperSync and keeps NodeReal for the reads
export ENVIO_RPC_FOR="${ENVIO_RPC_FOR:-sync}"
export MAX_PARTITION_SIZE="${MAX_PARTITION_SIZE:-250}"
export ENVIO_PG_MAX_CONNECTIONS="${ENVIO_PG_MAX_CONNECTIONS:-8}"
export TUI_OFF="${TUI_OFF:-true}"

echo "chains ${CHAINS[*]}: config $ENVIO_CONFIG, schema $ENVIO_PG_SCHEMA, ClickHouse $ENVIO_CLICKHOUSE_DATABASE, rpc for $ENVIO_RPC_FOR"
exec pnpm exec envio start "$@"
