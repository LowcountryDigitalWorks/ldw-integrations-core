# LDW Integrations Core

Experimental provider-neutral integration gateway and reusable connector foundation. This is a source candidate, not a production-ready MCP server, authentication service, secret store or deployment. No package release is authorized; licensing is pending.

## Scope

- Digest- and origin-bound synthetic connector manifests with a narrow GET-only operation model.
- Trusted-host authorization and credential callbacks; strict request/response validation and output projection.
- Durable admission and terminal audit contracts, duplicate rejection and fail-closed uncertain receipts.
- Local SQLite adapter and Cloudflare Durable Objects storage adapter; synthetic tests only.

The host must authenticate identity, supply approved manifests and credentials, enforce outbound network restrictions, and govern durable recovery. This library alone does not establish those boundaries. A timeout or uncertain reply is not proof an external effect did not occur. Never automatically replay an uncertain request. No real credentials or customer data belong in this repository.

## Local qualification

Use Node.js 22.16.0 or later. Run `npm test` (no dependencies to install). The portable harness smoke test uses a local SQLite facade; it does not substitute for native Workers tests.

The test-only `first.capnp` and `restart.capnp` configurations use standalone workerd, with no listening sockets and outbound connections denied. They are NOT deployment configurations. The tested runtime is workerd 2026-12-02 (release v1.20261202.1). Verify the official release archive, run in a disposable non-root network-isolated and resource-capped environment, bind a fresh private scratch directory at `/state`, run `workerd test first.capnp` and then `workerd test restart.capnp` with the same state, and discard the scratch directory. Do not use live data, production namespaces or credentials. Check actual process exit codes and test results. The earlier qualification used synthetic callbacks and simulated lost receipts over real storage RPC, not actual transport-fault or hosted-runtime equivalence.

## Repository boundary

Reusable source and synthetic tests belong here. Organization-specific deployment wiring and connector policy are separate. No historical archives, operational receipts, or environment-specific configurations are included. Security acceptance, hosted behavior, production identity, egress policy, recovery and MCP interoperability remain unqualified. This repository is not licensed for redistribution until a license is selected.
