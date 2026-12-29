import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import {
  CIRCLE_CHAINS,
  preflightArcContract,
  preflightArcNetwork,
  preflightArcWallet,
} from "../arc/index.js";
import { fetchIrisAttestation, planCctpTransfer } from "../cctp/index.js";
import {
  buildX402Challenge,
  decodePaymentHeader,
  encodePaymentHeader,
  fetchGatewayInfo,
  MemoryReplayStore,
  verifyEip3009Authorization,
  type SignedX402PaymentPayload,
} from "../gateway/index.js";
import {
  buildCircleW3sContractCall,
  evaluateAgentPolicy,
} from "../wallets/index.js";
import { evaluatePqReadiness } from "../pq/index.js";

function jsonText(data: unknown) {
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(data, null, 2),
      },
    ],
  };
}

export function createArcAgentMcpServer(): McpServer {
  const server = new McpServer({
    name: "arc-agent-rail",
    version: "0.1.0",
  });
  const sharedReplay = new MemoryReplayStore();

  server.tool(
    "arc_preflight_network",
    "Verify live RPC connectivity, chain ID, CCTP domain, and latest block on Circle Arc Testnet or any supported Circle CCTP chain.",
    {
      chainKey: z
        .string()
        .default("arc-testnet")
        .describe(`Chain key (${Object.keys(CIRCLE_CHAINS).join(", ")})`),
      rpcUrl: z.string().url().optional(),
    },
    async ({ chainKey, rpcUrl }) => {
      const result = await preflightArcNetwork(chainKey, { rpcUrl });
      return jsonText(result);
    },
  );

  server.tool(
    "arc_preflight_contract",
    "Inspect contract bytecode, EIP-1967 upgradeability proxy slot, and ERC-20 metadata on Circle Arc or supported EVM chains.",
    {
      address: z.string().describe("Contract address (0x...)"),
      chainKey: z.string().default("arc-testnet"),
      rpcUrl: z.string().url().optional(),
    },
    async ({ address, chainKey, rpcUrl }) => {
      const result = await preflightArcContract(address, chainKey, { rpcUrl });
      return jsonText(result);
    },
  );

  server.tool(
    "arc_preflight_wallet",
    "Check EIP-55 checksum, native gas readiness (USDC on Arc), ERC-20 USDC balance, and Circle Gateway allowance.",
    {
      address: z.string().describe("Wallet address (0x...)"),
      chainKey: z.string().default("arc-testnet"),
      rpcUrl: z.string().url().optional(),
    },
    async ({ address, chainKey, rpcUrl }) => {
      const result = await preflightArcWallet(address, chainKey, { rpcUrl });
      return jsonText(result);
    },
  );

  server.tool(
    "cctp_plan_transfer",
    "Validate and encode a dry-run-safe Circle CCTP v2 depositForBurn transfer across Arc, Base, Avalanche, Arbitrum, OP, and Ethereum.",
    {
      sourceChain: z.string().default("base-sepolia"),
      destinationChain: z.string().default("arc-testnet"),
      amountUsdc: z.string().describe("USDC amount with up to 6 decimals (e.g. 5.25)"),
      recipient: z.string().describe("Destination EVM recipient address"),
      mode: z.enum(["fast", "standard"]).default("fast"),
      maxFeeUsdc: z.string().optional(),
      destinationCaller: z.string().optional(),
    },
    async (args) => {
      const plan = planCctpTransfer(args);
      return jsonText(plan);
    },
  );

  server.tool(
    "cctp_fetch_attestation",
    "Poll Circle Iris v2 API for a signed CCTP v2 burn attestation and build receiveMessage calldata when complete.",
    {
      sourceDomain: z.number().int().min(0).max(31),
      transactionHash: z.string().regex(/^0x[0-9a-fA-F]{64}$/),
      environment: z.enum(["testnet", "mainnet"]).default("testnet"),
    },
    async ({ sourceDomain, transactionHash, environment }) => {
      const res = await fetchIrisAttestation(sourceDomain, transactionHash, {
        environment,
      });
      return jsonText(res);
    },
  );

  server.tool(
    "gateway_fetch_info",
    "Fetch live Circle Gateway API /v1/info metadata for unified USDC nanopayments.",
    {
      environment: z.enum(["testnet", "mainnet"]).default("testnet"),
    },
    async ({ environment }) => {
      const res = await fetchGatewayInfo({ environment });
      return jsonText(res);
    },
  );

  server.tool(
    "x402_build_challenge",
    "Build a Circle Gateway compatible x402 HTTP 402 USDC nanopayment challenge and PAYMENT-REQUIRED header.",
    {
      payTo: z.string(),
      amountUsdc: z.string().describe("USDC amount down to 0.000001"),
      resource: z.string().default("/api/agent-task"),
      chainKey: z.string().default("arc-testnet"),
      description: z.string().optional(),
    },
    async (args) => {
      const challenge = buildX402Challenge(args);
      return jsonText({
        challenge,
        paymentRequiredHeader: encodePaymentHeader({
          x402Version: 2,
          accepts: [challenge],
        }),
      });
    },
  );

  server.tool(
    "x402_verify_eip3009",
    "Cryptographically verify a base64-encoded EIP-3009 TransferWithAuthorization payment header against a Circle x402 challenge with replay protection.",
    {
      payTo: z.string(),
      amountUsdc: z.string(),
      resource: z.string().default("/api/agent-task"),
      chainKey: z.string().default("arc-testnet"),
      paymentSignatureHeader: z.string(),
    },
    async ({ payTo, amountUsdc, resource, chainKey, paymentSignatureHeader }) => {
      const challenge = buildX402Challenge({
        payTo,
        amountUsdc,
        resource,
        chainKey,
      });
      let payment: SignedX402PaymentPayload;
      try {
        payment = decodePaymentHeader<SignedX402PaymentPayload>(
          paymentSignatureHeader,
        );
      } catch {
        return jsonText({ valid: false, reason: "MALFORMED_PAYMENT_HEADER" });
      }
      const verdict = await verifyEip3009Authorization(challenge, payment, {
        replayStore: sharedReplay,
      });
      return jsonText(verdict);
    },
  );

  server.tool(
    "wallet_evaluate_policy",
    "Evaluate an AI agent USDC spend request against per-tx, daily rolling cap, expiry, recipient allowlist, and CCTP domain guardrails, plus optionally preview a Circle W3S contractExecution payload.",
    {
      agentId: z.string(),
      active: z.boolean().default(true),
      maxPerTxUsdc: z.string(),
      dailyCapUsdc: z.string(),
      spentTodayUsdc: z.string().default("0"),
      allowedDomains: z.array(z.number().int().min(0).max(31)),
      allowedRecipients: z.array(z.string()).optional(),
      expiresAtUnix: z.number().int().nonnegative().optional(),
      amountUsdc: z.string(),
      destinationDomain: z.number().int().min(0).max(31),
      recipient: z.string(),
      walletId: z.string().optional(),
      contractAddress: z.string().optional(),
      callData: z.string().optional(),
    },
    async (args) => {
      const decision = evaluateAgentPolicy(
        {
          agentId: args.agentId,
          active: args.active,
          maxPerTxUsdc: args.maxPerTxUsdc,
          dailyCapUsdc: args.dailyCapUsdc,
          spentTodayUsdc: args.spentTodayUsdc,
          allowedDomains: args.allowedDomains,
          allowedRecipients: args.allowedRecipients,
          expiresAtUnix: args.expiresAtUnix,
        },
        {
          amountUsdc: args.amountUsdc,
          destinationDomain: args.destinationDomain,
          recipient: args.recipient,
        },
      );
      const w3sPlan =
        decision.allowed &&
        args.walletId &&
        args.contractAddress &&
        args.callData &&
        args.callData.startsWith("0x")
          ? buildCircleW3sContractCall({
              walletId: args.walletId,
              contractAddress: args.contractAddress,
              callData: args.callData as `0x${string}`,
              idempotencyKey: `arc-agent-${Date.now()}`,
              refId: args.agentId,
            })
          : null;
      return jsonText({ decision, w3sPlan });
    },
  );

  server.tool(
    "arc_pq_readiness",
    "Evaluate post-quantum readiness for a Circle Arc account, CCTP v2 rail, or Gateway x402 integration and return a deterministic PASS/WARN/FAIL score, findings, and migration guidance.",
    {
      address: z.string().optional(),
      chain: z.string().default("arc-testnet"),
      outboundTxCount: z.number().int().nonnegative().default(0),
      isSmartAccount: z.boolean().default(false),
      staticUpgradeAdmin: z.boolean().default(false),
      hardcodedEcrecoverOrBn254: z.boolean().default(false),
      hasHybridReceipts: z.boolean().default(false),
      hasCbom: z.boolean().default(false),
      tlsHybridKex: z.boolean().default(false),
    },
    async (args) => {
      const result = evaluatePqReadiness({ ...args, chain: args.chain ?? "arc-testnet" });
      return jsonText(result);
    },
  );

  return server;
}

export async function runStdioServer(): Promise<void> {
  const server = createArcAgentMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

if (
  process.argv[1] &&
  (process.argv[1].endsWith("server.js") || process.argv[1].endsWith("server.ts"))
) {
  runStdioServer().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
