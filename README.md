# arc-agent-rail

Open-source TypeScript SDK, Model Context Protocol (MCP) server, CLI, and non-custodial Solidity policy guard for autonomous AI agents settling USDC across **Circle Arc**, **CCTP v2**, **Circle Gateway x402 nanopayments**, and **Circle Programmable Wallets**.

Built by **MeshFrontLab**.

## Circle Products Integrated

| Circle Product | Code Location | Capability |
|---|---|---|
| **Arc (`eip155:5042002`)** | `src/arc/constants.ts`, `src/arc/preflight.ts`, `contracts/ArcAgentPolicyGuard.sol` | Live RPC chain ID and block preflight, native 18-decimal USDC gas + 6-decimal ERC-20 (`0x3600...0000`) wallet verification, EIP-1967 proxy inspection, and non-custodial on-chain spend guard |
| **CCTP v2 + Iris API v2** | `src/cctp/index.ts` | Official CCTP v2 domain registry (Ethereum `0`, Avalanche `1`, OP `2`, Arbitrum `3`, Base `6`, Arc `26`), deterministic `TokenMessengerV2.depositForBurn` and `MessageTransmitterV2.receiveMessage` calldata encoders, Fast Transfer (`1000`) vs. Standard (`2000`) finality validation, and Iris v2 attestation polling |
| **Circle Gateway & x402 Nanopayments** | `src/gateway/index.ts`, `examples/x402-arc-server.ts` | Live Circle Gateway `/v1/info` lookup, HTTP `402 Payment Required` challenge builder down to `$0.000001 USDC`, EIP-712 / EIP-3009 `TransferWithAuthorization` cryptographic signature verification (`viem`), crash-safe `FileReplayStore`, and Web Fetch `withArcX402` middleware |
| **Circle Programmable Wallets (W3S)** | `src/wallets/index.ts` | Local agent spend policy evaluator (per-tx cap, 24h rolling cap, expiry, recipient allowlist, CCTP domain allowlist) and dry-run payload builder for `POST /v1/w3s/developer/transactions/contractExecution` plus `GET /v1/w3s/developer/wallets` |

## MCP Tools Exposed (`arc-agent-rail serve`)

| Tool | Purpose |
|---|---|
| `arc_preflight_network` | Verify RPC connectivity, chain ID (`5042002`), CCTP domain (`26`), and block height |
| `arc_preflight_contract` | Inspect contract bytecode, EIP-1967 implementation proxy slot, and ERC-20 metadata |
| `arc_preflight_wallet` | Check EIP-55 checksum, native USDC gas balance on Arc, ERC-20 USDC balance, and Gateway allowance |
| `cctp_plan_transfer` | Build and validate dry-run CCTP v2 `depositForBurn` calldata across Arc, Base, Avalanche, Arbitrum, OP, and Ethereum |
| `cctp_fetch_attestation` | Poll Circle Iris v2 API and emit `receiveMessage` calldata when attested |
| `gateway_fetch_info` | Query Circle Gateway `/v1/info` for unified cross-chain USDC balances |
| `x402_build_challenge` | Generate an x402 v2 HTTP 402 USDC nanopayment challenge and `PAYMENT-REQUIRED` header |
| `x402_verify_eip3009` | Verify an EIP-3009 `TransferWithAuthorization` signature with replay protection |
| `wallet_evaluate_policy` | Enforce agent spend policies before generating a Circle W3S `contractExecution` payload |
| `arc_pq_readiness` | Compute deterministic Circle Arc, CCTP v2, and Gateway x402 post-quantum readiness (`PASS`/`WARN`/`FAIL`) and NIST FIPS 203/204 payload budgets |

## Quick Start

```bash
npm install
npm run typecheck
npm run build
npm test
```

### Run as an MCP Server (Claude Desktop, Cursor, Windsurf)

```json
{
  "mcpServers": {
    "arc-agent-rail": {
      "command": "node",
      "args": ["/path/to/arc-agent-rail/dist/cli/index.js", "serve"]
    }
  }
}
```

### CLI Examples

```bash
# Plan a CCTP v2 Fast Transfer from Base Sepolia (Domain 6) to Arc Testnet (Domain 26)
node dist/cli/index.js plan-cctp --from base-sepolia --to arc-testnet --amount 2.5 --recipient 0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5 --mode fast

# Build an x402 HTTP 402 Circle Gateway nanopayment challenge ($0.001 USDC on Arc Testnet)
node dist/cli/index.js x402-challenge --pay-to 0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5 --amount 0.001 --chain arc-testnet --resource /api/arc-insight

# Evaluate an agent USDC spend policy before signing
node dist/cli/index.js check-policy --amount 1.5 --max-tx 5 --daily-cap 25 --spent 4 --domain 26 --allowed-domains 26,6,1 --recipient 0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5
```

## Smart Contract (`contracts/ArcAgentPolicyGuard.sol`)

`ArcAgentPolicyGuard.sol` is a non-custodial Solidity `^0.8.28` contract designed for Arc Testnet (`5042002`) and EVM chains. Principals register an agent's per-transaction cap, 24-hour rolling cap, expiry timestamp, and allowed CCTP destination domain bitmask, and agents or facilitators record unique EIP-3009 / CCTP payment references on-chain without ever handing custody of funds to the guard contract.

## Interactive Browser Workbench

Open `web/index.html` locally or visit GitHub Pages (`https://cy53rg.github.io/arc-agent-rail/`) to test live Arc Testnet RPC preflight, CCTP v2 Fast Transfer routing, Circle Gateway x402 nanopayment challenges, and agent spend-policy simulations directly in the browser.

## License

MIT

## Post-Quantum Security & Cryptographic Agility (NIST FIPS 203/204)

This repository ships MeshFrontLab's zero-dependency Post-Quantum security layer (`src/pq/index.ts`) and a machine-readable CycloneDX 1.6 Cryptographic Bill of Materials ([cbom.json](cbom.json)):

- **HNDL Defense (NIST FIPS 203):** Native Node.js 24+ hybrid `X25519+ML-KEM-768` + `HKDF-SHA-256` + `AES-256-GCM` envelope encryption with AAD-bound suite headers and algorithm-downgrade rejection.
- **Hybrid Agile Receipts (NIST FIPS 204 + Hash-Based Fallback):** Dual-signed `Ed25519+ML-DSA-65` and zero-dependency `Ed25519+WOTS+-SHA256` envelopes with 32-byte `SHA3-256` `pqCommitment` anchors and payload-size budget guards.
- **Quantum-Readiness Auditing & CI Verification:** Deterministic `PASS / WARN / FAIL` scoring (Circle Arc, CCTP v2, and Gateway x402 quantum-readiness auditing, hybrid Ed25519+ML-DSA-65 / WOTS+-SHA256 receipt co-signing, and X25519+ML-KEM-768 HNDL envelope encryption, exposed via MCP tool `arc_pq_readiness`) backed by automated CI round-trip, 1-bit tamper, downgrade, payload-budget, and `cbom.json` validation tests.
