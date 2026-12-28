import { describe, expect, it } from "vitest";
import {
  buildCircleW3sContractCall,
  evaluateAgentPolicy,
  listCircleDeveloperWallets,
} from "../src/wallets/index.js";

const RECIPIENT = "0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5";

describe("Circle Programmable Wallets (W3S) policy guard", () => {
  const basePolicy = {
    agentId: "meshfront-agent-01",
    active: true,
    maxPerTxUsdc: "5.00",
    dailyCapUsdc: "20.00",
    spentTodayUsdc: "12.50",
    allowedDomains: [26, 6, 1],
    allowedRecipients: [RECIPIENT],
    expiresAtUnix: 2_000_000_000,
  };

  it("allows compliant spend and computes remaining daily USDC budget", () => {
    const res = evaluateAgentPolicy(basePolicy, {
      amountUsdc: "4.50",
      destinationDomain: 26,
      recipient: RECIPIENT,
      nowUnix: 1_800_000_000,
    });
    expect(res.allowed).toBe(true);
    expect(res.reason).toBe("PASS");
    expect(res.projectedSpentTodayUsdc).toBe("17");
    expect(res.remainingDailyUsdc).toBe("3");
  });

  it("enforces per-tx cap, daily cap, domain allowlist, recipient allowlist, and expiry", () => {
    expect(
      evaluateAgentPolicy(basePolicy, {
        amountUsdc: "5.01",
        destinationDomain: 26,
        recipient: RECIPIENT,
        nowUnix: 1_800_000_000,
      }).reason,
    ).toBe("PER_TX_CAP_EXCEEDED");

    expect(
      evaluateAgentPolicy(
        { ...basePolicy, spentTodayUsdc: "18.00" },
        {
          amountUsdc: "3.00",
          destinationDomain: 26,
          recipient: RECIPIENT,
          nowUnix: 1_800_000_000,
        },
      ).reason,
    ).toBe("DAILY_CAP_EXCEEDED");

    expect(
      evaluateAgentPolicy(basePolicy, {
        amountUsdc: "1.00",
        destinationDomain: 7,
        recipient: RECIPIENT,
        nowUnix: 1_800_000_000,
      }).reason,
    ).toBe("DOMAIN_NOT_ALLOWED");

    expect(
      evaluateAgentPolicy(basePolicy, {
        amountUsdc: "1.00",
        destinationDomain: 26,
        recipient: "0x1111111111111111111111111111111111111111",
        nowUnix: 1_800_000_000,
      }).reason,
    ).toBe("RECIPIENT_NOT_ALLOWLISTED");

    expect(
      evaluateAgentPolicy(basePolicy, {
        amountUsdc: "1.00",
        destinationDomain: 26,
        recipient: RECIPIENT,
        nowUnix: 2_100_000_000,
      }).reason,
    ).toBe("POLICY_EXPIRED");
  });

  it("builds a dry-run Circle W3S contractExecution payload", () => {
    const plan = buildCircleW3sContractCall({
      walletId: "wlt-arc-001",
      contractAddress: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
      callData: "0x12345678abcdef",
      idempotencyKey: "idem-001",
      refId: "meshfront-agent-01",
    });
    expect(plan.dryRun).toBe(true);
    expect(plan.endpoint).toBe(
      "https://api.circle.com/v1/w3s/developer/transactions/contractExecution",
    );
    expect(plan.body.walletId).toBe("wlt-arc-001");
    expect(plan.body.entitySecretCiphertext).toBe(
      "<RSA_OAEP_ENTITY_SECRET_CIPHERTEXT>",
    );
  });

  it("calls Circle W3S developer wallets endpoint with bearer token", async () => {
    let seenAuth = "";
    const mockFetch = async (_url: string, init?: RequestInit) => {
      seenAuth = String((init?.headers as Record<string, string>)?.Authorization ?? "");
      return new Response(JSON.stringify({ data: { wallets: [] } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    };
    const res = await listCircleDeveloperWallets({
      apiKey: "TEST_API_KEY",
      blockchain: "ARC-TESTNET",
      fetchImpl: mockFetch as typeof fetch,
    });
    expect(res.status).toBe(200);
    expect(seenAuth).toBe("Bearer TEST_API_KEY");
    expect(res.endpoint).toContain("blockchain=ARC-TESTNET");
  });
});
