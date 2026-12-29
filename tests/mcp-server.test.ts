import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createArcAgentMcpServer } from "../src/mcp/server.js";

const PAY_TO = "0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5";

function parseToolJson(result: unknown): Record<string, unknown> {
  const content = (result as { content?: Array<{ type: string; text?: string }> }).content ?? [];
  const text = content.find((c) => c.type === "text")?.text ?? "{}";
  return JSON.parse(text) as Record<string, unknown>;
}

describe("arc-agent-rail MCP server end-to-end", () => {
  it("lists all 10 Circle Arc, CCTP v2, Gateway x402, W3S, and PQ tools and executes them over InMemoryTransport", async () => {
    const server = createArcAgentMcpServer();
    const client = new Client({ name: "test-client", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();

    await Promise.all([
      server.connect(serverTransport),
      client.connect(clientTransport),
    ]);

    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name).sort();
    expect(names).toEqual([
      "arc_pq_readiness",
      "arc_preflight_contract",
      "arc_preflight_network",
      "arc_preflight_wallet",
      "cctp_fetch_attestation",
      "cctp_plan_transfer",
      "gateway_fetch_info",
      "wallet_evaluate_policy",
      "x402_build_challenge",
      "x402_verify_eip3009",
    ]);

    const cctpRes = parseToolJson(
      await client.callTool({
        name: "cctp_plan_transfer",
        arguments: {
          sourceChain: "base-sepolia",
          destinationChain: "arc-testnet",
          amountUsdc: "3.25",
          recipient: PAY_TO,
          mode: "fast",
        },
      }),
    );
    expect(cctpRes.valid).toBe(true);
    expect(cctpRes.destinationDomain).toBe(26);

    const x402Res = parseToolJson(
      await client.callTool({
        name: "x402_build_challenge",
        arguments: {
          payTo: PAY_TO,
          amountUsdc: "0.0005",
          chainKey: "arc-testnet",
          resource: "/api/arc-insight",
        },
      }),
    );
    expect((x402Res.challenge as { amount: string }).amount).toBe("500");

    const malformedVerify = parseToolJson(
      await client.callTool({
        name: "x402_verify_eip3009",
        arguments: {
          payTo: PAY_TO,
          amountUsdc: "0.0005",
          chainKey: "arc-testnet",
          paymentSignatureHeader: "!!!not-base64-json!!!",
        },
      }),
    );
    expect(malformedVerify.valid).toBe(false);
    expect(malformedVerify.reason).toBe("MALFORMED_PAYMENT_HEADER");

    const policyRes = parseToolJson(
      await client.callTool({
        name: "wallet_evaluate_policy",
        arguments: {
          agentId: "agent-01",
          active: true,
          maxPerTxUsdc: "5.00",
          dailyCapUsdc: "25.00",
          spentTodayUsdc: "4.00",
          allowedDomains: [26, 6, 1],
          amountUsdc: "2.00",
          destinationDomain: 26,
          recipient: PAY_TO,
          walletId: "wlt-arc-001",
          contractAddress: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
          callData: "0x12345678abcdef",
        },
      }),
    );
    expect((policyRes.decision as { allowed: boolean }).allowed).toBe(true);
    expect(
      (policyRes.w3sPlan as { body: { entitySecretCiphertext: string } }).body
        .entitySecretCiphertext,
    ).toBe("<RSA_OAEP_ENTITY_SECRET_CIPHERTEXT>");

    const pqRes = parseToolJson(
      await client.callTool({
        name: "arc_pq_readiness",
        arguments: {
          outboundTxCount: 3,
          hasHybridReceipts: false,
        },
      }),
    );
    expect(pqRes.chain).toBe("arc-testnet");
    expect(pqRes.pqReadiness).toBe("FAIL");

    await client.close();
    await server.close();
  });
});
