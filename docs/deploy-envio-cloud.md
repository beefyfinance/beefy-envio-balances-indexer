# Deploying the indexer on Envio Cloud

How `apps/indexer` runs on Envio Cloud (Envio's hosted service), and how a deployment becomes the version the API serves.
The version lifecycle itself is in [architecture.md](architecture.md#versions-and-operations); Envio's behaviour is in
[envio-notes.md](envio-notes.md). "UNVERIFIED" means not confirmed with Envio or by a deployment yet.

## Before the first deployment

Settled:

- **External ClickHouse.** A hosted indexer writes to the databarn ClickHouse through `ENVIO_CLICKHOUSE_*` (tested).
- **Plan.** Every plan covers our 14 chains. Environment variables need a paid plan (the Development plan takes none).
- **Processes.** Assume one worker process per chain, so the cross-chain clamp of
  [multi-process](envio-notes.md#multi-process) does not apply and our `ENVIO_PG_MAX_CONNECTIONS` is not used.
- **Row cap.** Assume Envio does not pass `?max_rows_to_read=0` from `ENVIO_CLICKHOUSE_HOST` to ClickHouse. The cap is
  lifted on the indexer's ClickHouse user instead, by whatever manages databarn's access: on databarn it comes from the
  shared `envio_profile`, and `ALTER USER <the indexer's user> MODIFY SETTING max_rows_to_read = 0` overrides it for
  that user alone, keeping the profile ([Restart past 1M rows](envio-notes.md#running)).

Still open: the Node version of the build (Node 24+, we develop on 26; UNVERIFIED whether it is pinned).

## Indexer setup

Install the Envio Deployments GitHub App on the repository, then add the indexer:

| Setting | Value |
|---|---|
| root directory | `apps/indexer` |
| config file | `config.yaml` |
| deployment branch | `prod` (`pnpm run deploy` at the repo root fast-forwards it to `origin/main`) |
| auto-deploy | on, with the database step below done before each push; off to deploy each commit by hand |

Envio uploads only `apps/indexer` and installs it with pnpm 10.32 without our lockfile. The `envio-cloud-build` CI job
builds it the same way, so a dependency that only resolves in the workspace fails CI first. The checks that need the
workspace live in [tools/indexer-checks](../tools/indexer-checks/README.md).

## Environment variables

Envio accepts only `ENVIO_`-prefixed variables, with no commas in values. Set them on the indexer (they are the
defaults of new deployments):

| Variable | Value |
|---|---|
| `ENVIO_API_TOKEN` | HyperSync token |
| `ENVIO_RPC_URL_<chainId>` | one per chain in config.yaml, rpc.beefy.com: archive `eth_call` for the contract reads, and hyperevm syncs over it |
| `ENVIO_CLICKHOUSE_HOST` | databarn URL (the row cap is lifted on the user, above) |
| `ENVIO_CLICKHOUSE_DATABASE` | `<CLICKHOUSE_ENVIO_DATABASE_PREFIX><N>`, a new N per deployment (below) |
| `ENVIO_CLICKHOUSE_USERNAME`, `ENVIO_CLICKHOUSE_PASSWORD` | the indexer's ClickHouse user |

HyperRPC (Envio's RPC) cannot replace rpc.beefy.com there: it serves no `eth_call` or other state reads (`-32601`).
Envio also advises against it as an `rpc` entry on chains HyperSync covers, which is all of ours. The HyperSync token
is what speeds up sync.

The other indexer settings (`BEEFY_API_URL`, `RPC_*`, `HEAD_PRICE_*`, see `apps/indexer/.env.example`) cannot be set on
Envio Cloud and keep their defaults. Renaming one with an `ENVIO_` prefix is the way to tune it there.

## Deploying a version

Every push to `prod` is a new deployment that indexes from the start blocks, while the previous one keeps serving. Each
needs its own ClickHouse database, because Envio owns the database it writes to
([constraint 5](envio-notes.md#constraints)). Version N:

1. Set the indexer's `ENVIO_CLICKHOUSE_DATABASE` to `<prefix><N>`. Running deployments keep their own value.
2. `pnpm run deploy` at the repo root (or deploy the commit by hand with auto-deploy off).
3. Register the version: `deploy <N> <prefix><N>` (the `packages/clickhouse` CLI, with the pipeline user). The worker
   fills its tables as Envio indexes.
4. When the deployment has synced: `readiness <N>`, then `ready <N>`.
5. `switch <N>`: the API serves N, and the previous version is retired. Promote the deployment in Envio's dashboard
   too, so its production endpoint matches.
6. `cleanup` (daily in the worker, 48 h grace) drops the retired version's tables, then its Envio database. Delete the
   old Envio deployment after that.

A deployment started with a database name that an earlier run used refuses to start rather than write over it: envio
3.19+ refuses when ClickHouse holds indexed data its Postgres schema does not ("Stranded"), and each deployment starts
from an empty Postgres (UNVERIFIED on Envio Cloud). The fix is step 1, then restarting the deployment.

Rolling back: `switch <old> --force` while the old version is retired and not yet dropped.
