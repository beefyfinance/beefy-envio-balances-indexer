# Indexer checks

Checks of an indexing run of [apps/indexer](../../apps/indexer/README.md): against the chain, the Beefy API catalog and
the timeline read path. They live outside the indexer because they need `@beefy/clickhouse`, and Envio Cloud installs the
indexer's folder on its own: every dependency in its `package.json` must resolve without the workspace.

They read the indexer's `config.yaml` and `schema.graphql` from its folder and reuse its `scripts/lib` (CLI arguments,
configuration). Run them from this folder, or from the repo root as `pnpm --filter @beefy/indexer-checks <script>`.

| script | env file | does |
|---|---|---|
| `pnpm correctness` | `apps/indexer/.env` | stored rows against the chain at a fixed block |
| `pnpm integrity` | none (defaults: local ClickHouse) | ClickHouse tables against the Beefy API catalog and invariants |
| `pnpm watch-timeline` | `apps/worker/.env` | times one transaction from the chain to the API |

## Correctness

After an indexing run, compare what is stored with the chain at a fixed block:

```bash
pnpm correctness --chain 9745 --schema raw_plasma --rpc http://localhost:8546 --config config.yaml
```

It checks every `TokenSupply` and `Balance` row against `totalSupply()` / `balanceOf()`, share-token, boost and CLM
events against the chain's own logs, a sample of event rows against receipts and blocks, `ClmPoolState` against
re-reads, and contract / token coverage. The block defaults to the indexer's last fully processed block
(`envio_chains.progress_block`); exit code 1 on any failure. Needs `psql` and an archive-capable RPC.

The checks run in Postgres. The tables Envio stores in ClickHouse only (TimelineEvent, ContractLink, the event tables)
are first copied for the chain from `ENVIO_CLICKHOUSE_*` into a scratch schema `<schema>__ch_<chain>`, dropped at the
end; only the tables the selected checks (`--only`) read are copied. Without ClickHouse, the checks reading them fail.

## Integrity

After a sync, check the ClickHouse tables against the Beefy API catalog and the internal invariants:

```bash
pnpm integrity --chains 8453,42161 [--sample 20]
```

It reads `ENVIO_CLICKHOUSE_*` (defaults: local ClickHouse) and `BEEFY_API_URL` (default https://api.beefy.finance),
and exits 1 on errors (missing active products, missing links or share tokens, ledger drift).

