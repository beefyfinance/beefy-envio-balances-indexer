# Deploying the indexer on Envio Cloud

How `apps/indexer` runs on Envio Cloud (Envio's hosted service), and how a deployment becomes the version the API serves.
The version lifecycle itself is in [architecture.md](architecture.md#versions-and-operations); Envio's behaviour is in
[envio-notes.md](envio-notes.md). "UNVERIFIED" means not confirmed with Envio or by a deployment yet.

## Before the first deployment

Confirm with Envio:

1. **External ClickHouse.** The event tables are ClickHouse only (`storage.clickhouse.default: true`) and must land in
   the databarn ClickHouse, next to the price tables the worker joins. Envio documents hosted ClickHouse on the
   Dedicated plan only. Can a hosted indexer write to our ClickHouse through `ENVIO_CLICKHOUSE_*`? If not, Envio Cloud
   does not fit and the indexer is self-hosted (`pnpm start`).
2. **Plan.** We index 14 chains. Published plans allow 5 to 15 chains per deployment, and the Development plan takes
   no environment variables at all, which we need.
3. **Processes.** `ENVIO_PG_*` is managed by Envio. How many Postgres connections does a deployment get, and so how
   many worker processes ([multi-process](envio-notes.md#multi-process))?
4. **Node.** The build runs on Node 24+ (we develop on 26). Is the version pinned or selectable?
5. **ClickHouse settings in the URL.** Is `?max_rows_to_read=0` on `ENVIO_CLICKHOUSE_HOST` passed through
   ([Restart past 1M rows](envio-notes.md#running))?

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
| `ENVIO_RPC_URL_<chainId>` | one per chain in config.yaml, rpc.beefy.com (archive state; hyperevm syncs over it) |
| `ENVIO_CLICKHOUSE_HOST` | databarn URL with `?max_rows_to_read=0` |
| `ENVIO_CLICKHOUSE_DATABASE` | `<CLICKHOUSE_ENVIO_DATABASE_PREFIX><N>`, a new N per deployment (below) |
| `ENVIO_CLICKHOUSE_USERNAME`, `ENVIO_CLICKHOUSE_PASSWORD` | the indexer's ClickHouse user |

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
