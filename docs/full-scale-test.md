# Full-scale test: Ethereum, Optimism, BNB Chain over NodeReal

A real-size run of the indexer before Envio Cloud: three of our largest chains synced from their start blocks to the
head over paid RPC (NodeReal), then checked against the chain, then restarted. It runs `apps/indexer` as in
production, with `config.yaml` cut to chains 1, 10 and 56 (`pnpm chains-config`) and an RPC-only sync, so no HyperSync
token is needed. It writes to its own Postgres schema and ClickHouse database, nothing another run uses.

What it should tell us:

- time to the head per chain, and NodeReal's usage (compute units) for it;
- whether NodeReal handles our address filters at `MAX_PARTITION_SIZE=250` and the address-free queries near the head
  ([client-side filtering](envio-notes.md#rpc-sync-cost-model));
- whether a restart past 1M rows resumes ([Restart past 1M rows](envio-notes.md#running));
- `correctness` and `integrity` on a complete history.

## Before the run

In `apps/indexer/.env`:

| Variable | Value |
|---|---|
| `ENVIO_RPC_URL_1`, `ENVIO_RPC_URL_10`, `ENVIO_RPC_URL_56` | the NodeReal dashboard's URLs (archive) for each chain |
| `ENVIO_CLICKHOUSE_HOST` | `https://…` (Cloudflare refuses `http://` on port 443) |
| `ENVIO_PG_HOST`, `ENVIO_PG_PORT` | the local Postgres: `localhost` and `55433` (devcontainer and `pnpm infra:start`) |

In the devcontainer, `localhost:55433` is a forward to the `postgres` service that does not survive a restart of that
service: when it refuses connections, use `postgres` and `5432`, or reopen the container.

The launcher picks the schema (`beefy_nodereal`) and the database (`envio_dev_mrt_nodereal_1`); override them with
`FULL_SCALE_PG_SCHEMA` and `FULL_SCALE_CLICKHOUSE_DATABASE`. The indexer's ClickHouse user may create databases
matching `envio_dev_mrt_*` only.

Lift the row cap before the restart: `ALTER USER <the indexer's user> MODIFY SETTING max_rows_to_read = 0`, as a
ClickHouse administrator ([deploy-envio-cloud.md](deploy-envio-cloud.md#before-the-first-deployment)). Without it, the
restart fails once the chains hold more than 1M rows, which is a finding too. Its profile also caps `max_result_rows`
(100 000), `max_execution_time` (120 s) and `max_partitions_per_insert_block` (100), the last two as `MAX` constraints:
watch the run's errors for them.

Probe each URL before the first run ([Choosing an RPC](envio-notes.md#rpc-sync-cost-model)): `eth_chainId`,
`eth_getLogs` at the start block with the chain's static addresses, a full old block, an old transaction and an
archive `eth_call`. NodeReal accepts `eth_getLogs` ranges up to 50 000 blocks and at most 50 000 results per answer;
Envio's ranges stay at or below 10 000.

## Running

```bash
cd apps/indexer
scripts/full-scale-test.sh -r 2>&1 | tee full-scale-test.log    # -r: from scratch; without it, resume
```

`-r` clears the test's own schema and database only. Progress per chain:

```bash
psql -h localhost -p 55433 -U postgres -d envio-dev \
  -c 'select id, progress_block, source_block, events_processed from beefy_nodereal.envio_chains order by id'
```

Rate limits show as `The RPC provider is rate limiting requests` and are retried; if they dominate, put the
[RPC pacer](../apps/indexer/README.md#rate-limited-rpcs) in front of NodeReal.

**Restart**: once past 1M rows (or at the head), stop the run (Ctrl-C) and start it again without `-r`. It should log
`Successfully resumed indexing state!` with the progress of each chain.

## Checks

At the head, from `tools/indexer-checks`, with the test's database and NodeReal (archive state, logs):

```bash
export ENVIO_PG_SCHEMA=beefy_nodereal ENVIO_CLICKHOUSE_DATABASE=envio_dev_mrt_nodereal_1
for chain in 1 10 56; do pnpm correctness --chain $chain --config config.chains-1-10-56.yaml; done
pnpm integrity --chains 1,10,56
```

`correctness` reads `apps/indexer/.env` (its `ENVIO_RPC_URL_<chain>`, so NodeReal) for what is not exported; `integrity`
reads only the environment: export `ENVIO_CLICKHOUSE_*` first (`set -a; . ../../apps/indexer/.env; set +a`, then the
line above). Expect every check to pass; `integrity` may still list products created after the run's last block.

## Cleanup

Drop the test's data when done: `DROP DATABASE envio_dev_mrt_nodereal_1` on ClickHouse (the indexer's user may), and
`DROP SCHEMA beefy_nodereal CASCADE` on the local Postgres.
