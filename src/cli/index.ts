#!/usr/bin/env node
import {
  CIRCLE_CHAINS,
  preflightArcContract,
  preflightArcNetwork,
  preflightArcWallet,
} from "../arc/index.js";
import { fetchIrisAttestation, planCctpTransfer } from "../cctp/index.js";
import {
  buildX402Challenge,
  encodePaymentHeader,
  fetchGatewayInfo,
} from "../gateway/index.js";
import { runStdioServer } from "../mcp/server.js";
import { evaluateAgentPolicy } from "../wallets/index.js";

function getFlag(args: string[], name: string, fallback?: string): string | undefined {
  const idx = args.indexOf(name);
  if (idx === -1 || idx + 1 >= args.length) return fallback;
  return args[idx + 1];
}

function printUsage(): void {
  console.log(
    [
      "arc-agent-rail CLI (MeshFrontLab)",
      "",
      "Commands:",
      "  serve                                         Start stdio MCP server",
      "  chains                                        List configured Circle Arc & CCTP chains",
      "  preflight-network [--chain arc-testnet]       Verify RPC chainId and latest block",
      "  preflight-contract <addr> [--chain key]       Inspect bytecode, EIP-1967 proxy, and ERC-20 metadata",
      "  preflight-wallet <addr> [--chain key]         Check native gas, USDC balance, and Gateway allowance",
      "  plan-cctp --from <chain> --to <chain> --amount <usdc> --recipient <addr> [--mode fast|standard]",
      "  iris-status --domain <id> --tx <0xhash> [--env testnet|mainnet]",
      "  gateway-info [--env testnet|mainnet]          Query Circle Gateway /v1/info",
      "  x402-challenge --pay-to <addr> --amount <usdc> [--chain arc-testnet] [--resource /api/task]",
      "  check-policy --amount <usdc> --max-tx <usdc> --daily-cap <usdc> --spent <usdc> --domain <id> --allowed-domains 26,6,1 --recipient <addr>",
    ].join("\n"),
  );
}

async function main(): Promise<void> {
  const [, , cmd, ...rest] = process.argv;
  if (!cmd || cmd === "--help" || cmd === "-h") {
    printUsage();
    return;
  }

  if (cmd === "serve") {
    await runStdioServer();
    return;
  }

  if (cmd === "chains") {
    console.log(JSON.stringify(CIRCLE_CHAINS, null, 2));
    return;
  }

  if (cmd === "preflight-network") {
    const chain = getFlag(rest, "--chain", "arc-testnet")!;
    const rpcUrl = getFlag(rest, "--rpc");
    console.log(JSON.stringify(await preflightArcNetwork(chain, { rpcUrl }), null, 2));
    return;
  }

  if (cmd === "preflight-contract") {
    const addr = rest[0];
    if (!addr) throw new Error("Missing contract address.");
    const chain = getFlag(rest, "--chain", "arc-testnet")!;
    const rpcUrl = getFlag(rest, "--rpc");
    console.log(JSON.stringify(await preflightArcContract(addr, chain, { rpcUrl }), null, 2));
    return;
  }

  if (cmd === "preflight-wallet") {
    const addr = rest[0];
    if (!addr) throw new Error("Missing wallet address.");
    const chain = getFlag(rest, "--chain", "arc-testnet")!;
    const rpcUrl = getFlag(rest, "--rpc");
    console.log(JSON.stringify(await preflightArcWallet(addr, chain, { rpcUrl }), null, 2));
    return;
  }

  if (cmd === "plan-cctp") {
    const plan = planCctpTransfer({
      sourceChain: getFlag(rest, "--from", "base-sepolia")!,
      destinationChain: getFlag(rest, "--to", "arc-testnet")!,
      amountUsdc: getFlag(rest, "--amount", "1.00")!,
      recipient: getFlag(rest, "--recipient") ?? "",
      mode: (getFlag(rest, "--mode", "fast") as "fast" | "standard"),
      maxFeeUsdc: getFlag(rest, "--max-fee"),
    });
    console.log(JSON.stringify(plan, null, 2));
    if (!plan.valid) process.exitCode = 1;
    return;
  }

  if (cmd === "iris-status") {
    const domain = Number(getFlag(rest, "--domain", "6"));
    const tx = getFlag(rest, "--tx") ?? "";
    const env = (getFlag(rest, "--env", "testnet") as "testnet" | "mainnet");
    console.log(JSON.stringify(await fetchIrisAttestation(domain, tx, { environment: env }), null, 2));
    return;
  }

  if (cmd === "gateway-info") {
    const env = (getFlag(rest, "--env", "testnet") as "testnet" | "mainnet");
    console.log(JSON.stringify(await fetchGatewayInfo({ environment: env }), null, 2));
    return;
  }

  if (cmd === "x402-challenge") {
    const challenge = buildX402Challenge({
      payTo: getFlag(rest, "--pay-to") ?? "",
      amountUsdc: getFlag(rest, "--amount", "0.001")!,
      chainKey: getFlag(rest, "--chain", "arc-testnet")!,
      resource: getFlag(rest, "--resource", "/api/agent-task")!,
    });
    console.log(
      JSON.stringify(
        {
          challenge,
          paymentRequiredHeader: encodePaymentHeader({
            x402Version: 2,
            accepts: [challenge],
          }),
        },
        null,
        2,
      ),
    );
    return;
  }

  if (cmd === "check-policy") {
    const allowed = (getFlag(rest, "--allowed-domains", "26,6,1") ?? "26")
      .split(",")
      .map((s) => Number(s.trim()))
      .filter((n) => !Number.isNaN(n));
    const res = evaluateAgentPolicy(
      {
        agentId: getFlag(rest, "--agent", "agent-01")!,
        active: true,
        maxPerTxUsdc: getFlag(rest, "--max-tx", "5")!,
        dailyCapUsdc: getFlag(rest, "--daily-cap", "25")!,
        spentTodayUsdc: getFlag(rest, "--spent", "0")!,
        allowedDomains: allowed,
      },
      {
        amountUsdc: getFlag(rest, "--amount", "1")!,
        destinationDomain: Number(getFlag(rest, "--domain", "26")),
        recipient: getFlag(rest, "--recipient") ?? "",
      },
    );
    console.log(JSON.stringify(res, null, 2));
    if (!res.allowed) process.exitCode = 1;
    return;
  }

  throw new Error(`Unknown command: ${cmd}`);
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
