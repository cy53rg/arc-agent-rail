# Circle Developer Grants Application Pack (Questbook)

Target Portal: `https://circle.questbook.app/`
Active Cohorts Verified (2026-12-27):
- `Circle 2026 Cohort 2` (Grant ID `6a302954f9f18823355227c4`, accepting applications)
- `Cohort 2 - Circle Developer Grants Fall 2026 Batch` (Grant ID `6992785dfb7e884efacadb1e`, $100,000 USDC committed, accepting applications)

---

## Core Fields (Copy-Paste Ready)

- **Project Name:** `arc-agent-rail`
- **TL;DR:** `Post-quantum hardened open-source TypeScript SDK, 10-tool MCP server, CLI, and non-custodial Solidity policy guard enabling autonomous AI agents to settle USDC safely across Circle Arc, CCTP v2, Circle Gateway x402 nanopayments, and Programmable Wallets with NIST FIPS 203/204 hybrid PQ protection.`
- **Funding Ask:** `$15,000 USDC` (milestone-based across 3 concrete 30-day deliverables)
- **Company Legal Entity Name:** `Meshfront Ltd`
- **Company Doing-Business-As (DBA) Name:** `MeshFrontLab`
- **Is your business incorporated?:** `Yes (Meshfront Ltd)`
- **Where is your business incorporated?:** `Nigeria`
- **Where is your business located?:** `Global remote (incorporated in Nigeria)`
- **Where are you and your founders located?:** `Global remote (Nigeria)`
- **Project GitHub URL:** `https://github.com/cy53rg/arc-agent-rail`
- **Project Website / Live Workbench:** `https://cy53rg.github.io/arc-agent-rail/`
- **Project X Handle:** `@o_optiq` (`https://x.com/o_optiq`)
- **Applicant Name:** `Genesis Solomon Dawah`
- **Applicant Email / Circle Developer Console Email:** `genesissolomondwh@gmail.com` (register/sign in at `https://console.circle.com` with this email before submitting)
- **Applicant Payout Address (EIP-55):** `0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5`
- **Conflict of Interest:** `No`
- **Are you funded? / Stage of funding / Investors / Total raised:** `Bootstrapped / Self-funded ($0 external equity raised)`
- **Are you live on Arc?:** `Testnet integration and preflight tooling live (Arc Testnet chainId 5042002, CCTP Domain 26); mainnet deployment scheduled for Milestone 1.`
- **Do you plan to launch on Arc?:** `Yes. Arc is the primary settlement and policy-guard hub for arc-agent-rail.`
- **Which other chain(s) are you currently live on?:** `Celo Mainnet (Chain ID 42220, MeshFrontLab/celo-preflight contract 0xBa5eA9218D11BA02Ea2Df7d1eD70e991843c252C with 18 confirmed mainnet transactions), BNB Chain (cy53rg/agentlaunch-mcp), plus CCTP v2 testnet support for Base Sepolia, Avalanche Fuji, Arbitrum Sepolia, OP Sepolia, and Ethereum Sepolia.`
- **Have you deployed any smart contracts?:** `Yes. On Celo Mainnet we deployed CeloPreflightRegistry (0xBa5eA9218D11BA02Ea2Df7d1eD70e991843c252C, Sourcify exact_match verified). In this repo we ship contracts/ArcAgentPolicyGuard.sol (Solidity 0.8.28) ready for Arc Testnet (5042002) deployment.`
- **Smart Contract Addresses:** `Celo Mainnet prior deployment: 0xBa5eA9218D11BA02Ea2Df7d1eD70e991843c252C. Arc Testnet Circle contracts integrated: USDC 0x3600000000000000000000000000000000000000, TokenMessengerV2 0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA, MessageTransmitterV2 0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275, GatewayWallet 0x0077777d7EBA4688BDeF3E311b846F25870A19B9.`
- **Seeking smart contract audit funding?:** `No (focused on core developer SDK, MCP tooling, and Arc deployment).`
- **Prior audit summary:** `N/A`

---

## Problem, Solution & Circle Product Integration

### What problem are you solving and why is it important?
Autonomous AI agents using MCP (Model Context Protocol) and x402 APIs are beginning to pay for compute, data, and cross-chain services in USDC. However, agent builders currently face three operational blockers:
1. No unified, dry-run-safe preflight layer verifying Arc RPC chain IDs, native USDC gas balances, EIP-1967 proxy upgradeability, and Gateway allowances before an agent signs a live transaction.
2. Fragmented CCTP v2 and Circle Gateway wiring: agents must manually pack `bytes32` recipients, select Fast Transfer (`1000`) vs. Standard (`2000`) finality thresholds, poll Circle Iris API v2, and construct EIP-3009 `TransferWithAuthorization` signatures with replay protection.
3. Missing non-custodial spend guardrails: without deterministic per-transaction caps, 24-hour rolling USDC budgets, recipient allowlists, and CCTP domain bitmasks, a prompt-injected agent can drain a developer-controlled wallet in seconds.

### What is your solution to that problem?
`arc-agent-rail` is a single MIT-licensed TypeScript SDK, stdio MCP server (`9` tools), CLI, interactive browser workbench, and Solidity policy guard (`contracts/ArcAgentPolicyGuard.sol`) purpose-built around Circle's agentic commerce stack:
- **Arc Preflight (`src/arc/preflight.ts`, `src/arc/constants.ts`)**: Verifies Arc Testnet (`eip155:5042002`, Domain `26`), checks native 18-decimal USDC gas readiness and 6-decimal ERC-20 USDC (`0x3600000000000000000000000000000000000000`) balances, inspects EIP-1967 proxies, and reads Gateway allowances.
- **CCTP v2 + Iris API v2 (`src/cctp/index.ts`)**: Encodes deterministic `TokenMessengerV2.depositForBurn` and `MessageTransmitterV2.receiveMessage` calldata across Arc (`26`), Base (`6`), Avalanche (`1`), Arbitrum (`3`), OP (`2`), and Ethereum (`0`), blocks cross-environment mistakes, and polls Circle Iris v2 (`/v2/messages/{sourceDomain}?transactionHash=...`).
- **Circle Gateway & x402 EIP-3009 Nanopayments (`src/gateway/index.ts`)**: Queries Circle Gateway `/v1/info`, builds HTTP `402 Payment Required` challenges down to `$0.000001 USDC`, verifies real EIP-712 / EIP-3009 `TransferWithAuthorization` signatures via `viem`, enforces crash-safe nonce replay protection (`FileReplayStore`), and wraps any Web Fetch/Next.js/Hono route with `withArcX402()`.
- **Circle Programmable Wallets Policy Guard (`src/wallets/index.ts` + `contracts/ArcAgentPolicyGuard.sol`)**: Evaluates per-tx caps, rolling 24h budgets, expiry, recipient allowlists, and CCTP domain bitmasks before generating dry-run `POST /v1/w3s/developer/transactions/contractExecution` payloads or querying `GET /v1/w3s/developer/wallets`.
- **Post-Quantum Security Layer (`src/pq/index.ts`, `cbom.json`)**: Adds native NIST FIPS 203 (`X25519+ML-KEM-768` + `AES-256-GCM`) HNDL-resistant envelope encryption for sensitive settlement logs, hybrid NIST FIPS 204 (`Ed25519+ML-DSA-65`) + zero-dependency `WOTS+-SHA256` receipt co-signing with 32-byte `SHA3-256` `pqCommitment` anchors, deterministic `arc_pq_readiness` MCP scoring (`PASS / WARN / FAIL`), CycloneDX 1.6 `cbom.json`, and automated CI tamper/downgrade/budget tests.

### Which Circle products are currently integrated?
- **Arc** (`src/arc/constants.ts`, `src/arc/preflight.ts`, `contracts/ArcAgentPolicyGuard.sol`)
- **USDC** (Arc ERC-20 `0x3600000000000000000000000000000000000000` + multi-chain native USDC registries)
- **CCTP v2 & Iris API v2** (`src/cctp/index.ts`)
- **Circle Gateway / x402 Nanopayments** (`src/gateway/index.ts`, `examples/x402-arc-server.ts`)
- **Circle Programmable Wallets (W3S)** (`src/wallets/index.ts`)

### Which Circle products do you plan to integrate next?
- Live `@circle-fin/x402-batching` production facilitator relay on Arc Mainnet
- Circle Developer-Controlled Wallets SDK end-to-end signing adapter with automated Arc Testnet faucet top-ups
- EURC multi-currency agent rails and StableFX settlement quotes on Arc

### Current Traction & Prior Execution
- MeshFrontLab maintains public MIT-licensed AI agent and blockchain infrastructure packages (`MeshFrontLab/celo-preflight`, `MeshFrontLab/prompt-lint`, `MeshFrontLab/secret-sweep`, `MeshFrontLab/envguard`, `MeshFrontLab/mapin`, `cy53rg/agentlaunch-mcp`).
- Live mainnet contract execution track record: `CeloPreflightRegistry` (`0xBa5eA9218D11BA02Ea2Df7d1eD70e991843c252C`, Sourcify exact match, 18 confirmed mainnet transactions).
- `arc-agent-rail` ships today with full TypeScript strict build, automated Vitest suite (testing live EIP-712/EIP-3009 signatures, replay rejection, CCTP v2 calldata, Arc preflight, and W3S policy evaluation), GitHub Actions CI, and a live browser workbench on GitHub Pages.

### Founder Names, Roles, Bios
- **Genesis Solomon Dawah (Founder & Lead Engineer, Meshfront Ltd / MeshFrontLab):** Full-stack TypeScript, Solidity, and AI agent infrastructure engineer focused on verifiable developer security tooling, Model Context Protocol (MCP) servers, and autonomous on-chain payment rails.

---

## Technical Roadmap & Milestones ($15,000 USDC Ask)

- **Milestone 1 (Days 1 to 30, $5,000 USDC): Arc Testnet Contract Deployment, npm v1.0 & Live CCTP v2 Relay**
  - Deploy and verify `ArcAgentPolicyGuard.sol` on Arc Testnet (`5042002`) with live recorded spend receipts.
  - Publish `arc-agent-rail` v1.0 to npm (`npx -y arc-agent-rail serve`) and register in public MCP directories.
  - Add automated Base Sepolia <-> Arc Testnet CCTP v2 Fast Transfer CLI execution and live Iris v2 polling tests.
- **Milestone 2 (Days 31 to 60, $5,000 USDC): Circle Gateway Batching & Programmable Wallets Live Signer**
  - Wire full `@circle-fin/x402-batching` facilitator settlement and Circle W3S Developer-Controlled Wallets signing adapter (`ENTITY_SECRET_CIPHERTEXT` handling with strict dry-run confirmation).
  - Ship Next.js, Hono, and Express copy-paste starter templates plus Python MCP client bridge.
  - Add Redis/SQLite replay backends for multi-instance production x402 APIs.
- **Milestone 3 (Days 61 to 90, $5,000 USDC): Arc Mainnet Launch, EURC Support & Builder Onboarding**
  - Deploy `ArcAgentPolicyGuard.sol` on Arc Mainnet once open, add EURC support, and publish interactive Circle Agent Stack integration tutorials.
  - Onboard at least 15 open-source agent repositories or x402 endpoints using `arc-agent-rail` preflight/policy checks with verifiable on-chain testnet/mainnet receipts.

---

## Architecture Diagram

```
[Claude / Cursor / Autonomous AI Agent]
                 |  (MCP JSON-RPC stdio / TypeScript SDK / CLI)
                 v
+-------------------------------------------------------------------+
|                        arc-agent-rail                             |
|  1. Arc Preflight (src/arc/preflight.ts)                          |
|     -> Chain ID 5042002, native USDC gas, EIP-1967 proxy checks   |
|  2. CCTP v2 + Iris v2 (src/cctp/index.ts)                         |
|     -> depositForBurn / receiveMessage + Iris attestation poll    |
|  3. Circle Gateway x402 (src/gateway/index.ts)                    |
|     -> HTTP 402 + EIP-3009 verify + FileReplayStore               |
|  4. W3S Policy Guard (src/wallets/index.ts + ArcAgentPolicyGuard) |
|     -> Per-tx cap, 24h cap, recipient & CCTP domain allowlists    |
+-------------------------------------------------------------------+
        |                    |                    |
        v                    v                    v
  [Arc Testnet RPC]   [Circle Iris & Gateway]  [Circle W3S API]
```

---

## Code Screenshots & Verbatim Transcript (Google Drive Links, View + Download Enabled)

- **Root Grant Assets Folder:** `https://drive.google.com/drive/folders/1Pqzq_-_iaGac3QnJ-FPhChG73r-_ScZP?usp=sharing`
- **Code Screenshots (Google Drive Folder Link):** `https://drive.google.com/drive/folders/1WULenyQRil3g1fRJbODY3voTEHQPbpV3?usp=sharing`
  1. `01-circle-arc-constants-and-preflight.png`: Circle Arc Testnet (`chainId 5042002`, USDC `0x3600...0000`, `TokenMessengerV2`, `GatewayWallet`, `preflightArcNetwork`, `preflightArcWallet`).
  2. `02-circle-cctp-v2-and-iris-api.png`: Circle CCTP v2 + Iris API v2 (`planCctpTransfer`, `depositForBurn`, `fetchIrisAttestation`, `receiveMessage`).
  3. `03-circle-gateway-x402-eip3009.png`: Circle Gateway & x402 EIP-3009 (`buildX402Challenge`, `verifyEip3009Authorization`, `FileReplayStore`, `withArcX402`, `fetchGatewayInfo`).
  4. `04-circle-programmable-wallets-w3s.png`: Circle Programmable Wallets W3S (`evaluateAgentPolicy`, `buildCircleW3sContractCall`, `listCircleDeveloperWallets`).
  5. `05-solidity-arc-agent-policy-guard.png`: Non-custodial Solidity 0.8.28 policy guard (`contracts/ArcAgentPolicyGuard.sol`).
  6. `06-architecture-and-mcp-overview.png`: Full architecture diagram and 9-tool MCP matrix.
- **Video Transcript (Google Drive Folder Link):** `https://drive.google.com/drive/folders/1qUk9CIJrC5Fn6oY1-W2lv8PQPAfEVxVL?usp=sharing`

---

## 90-Second Video Demo Script & Verbatim Transcript (Questbook Custom Field 33)

> Record a 90-second screen capture showing the terminal running `npm test` (23/23 passing) + CLI commands and opening `https://cy53rg.github.io/arc-agent-rail/`, then use the shared Google Drive transcript folder above (`arc-agent-rail-video-transcript.txt`):

"Hello Circle Grants team. This is a walkthrough of arc-agent-rail by MeshFrontLab, an open-source TypeScript SDK, MCP server, CLI, and Solidity policy guard built for autonomous AI agents settling USDC across four Circle products: Arc, CCTP v2, Circle Gateway x402 nanopayments, and Circle Programmable Wallets.

First, in src/arc/constants.ts and src/arc/preflight.ts, we integrate Circle Arc Testnet on chain ID 5042002 and CCTP domain 26 with automatic fallback RPC transport, inspecting native USDC gas readiness, the Arc USDC ERC-20 contract at 0x3600000000000000000000000000000000000000, EIP-1967 proxy upgradeability, and Circle Gateway wallet allowances.

Second, in src/cctp/index.ts, we integrate Circle CCTP v2 and Circle Iris API v2. Running plan-cctp encodes deterministic TokenMessengerV2 depositForBurn calldata from Base Sepolia domain 6, Avalanche Fuji domain 1, Arbitrum Sepolia domain 3, or OP Sepolia domain 2 directly to Arc Testnet domain 26 in Fast Transfer mode with minFinalityThreshold 1000, and fetchIrisAttestation polls iris-api-sandbox.circle.com/v2/messages to emit MessageTransmitterV2 receiveMessage calldata.

Third, in src/gateway/index.ts and examples/x402-arc-server.ts, we integrate Circle Gateway and x402 EIP-3009 nanopayments down to 0.000001 USDC. Our withArcX402 middleware returns HTTP 402 challenges targeting the Circle Gateway wallet contract at 0x0077777d7EBA4688BDeF3E311b846F25870A19B9, cryptographically verifies TransferWithAuthorization EIP-712 signatures with viem, rejects malformed or replayed payloads, and persists used nonces via FileReplayStore.

Fourth, in src/wallets/index.ts, src/arc/policy-guard.ts, and contracts/ArcAgentPolicyGuard.sol, we integrate Circle Programmable Wallets W3S developer contractExecution endpoints with a non-custodial spend policy guard enforcing per-transaction caps, 24-hour rolling USDC budgets, recipient allowlists, and CCTP domain bitmasks before any transaction is issued.

Finally, all nine tools are exposed over stdio MCP in src/mcp/server.ts, verified end-to-end across 23 passing Vitest tests including real InMemoryTransport MCP tool execution, compiled cleanly with solc 0.8.28, and interactive in our live browser workbench at cy53rg.github.io/arc-agent-rail. Thank you."
