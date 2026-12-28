import { describe, expect, it } from "vitest";
import {
  addressToBytes32,
  encodeDomainMask,
  fetchIrisAttestation,
  planCctpTransfer,
} from "../src/cctp/index.js";

describe("Circle CCTP v2 planner and Iris v2 client", () => {
  const recipient = "0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5";

  it("builds valid depositForBurn calldata from Base Sepolia to Arc Testnet in fast mode", () => {
    const plan = planCctpTransfer({
      sourceChain: "base-sepolia",
      destinationChain: "arc-testnet",
      amountUsdc: "12.50",
      recipient,
      mode: "fast",
    });
    expect(plan.valid).toBe(true);
    expect(plan.sourceDomain).toBe(6);
    expect(plan.destinationDomain).toBe(26);
    expect(plan.minFinalityThreshold).toBe(1000);
    expect(plan.amountUnits).toBe("12500000");
    expect(plan.depositForBurnCalldata?.startsWith("0x")).toBe(true);
    expect(plan.mintRecipientBytes32).toBe(addressToBytes32(recipient));
    expect(plan.irisAttestationEndpointTemplate).toContain("iris-api-sandbox.circle.com/v2/messages/6");
  });

  it("blocks cross-environment transfers between testnet and mainnet", () => {
    const plan = planCctpTransfer({
      sourceChain: "base-sepolia",
      destinationChain: "avalanche-mainnet",
      amountUsdc: "5",
      recipient,
    });
    expect(plan.valid).toBe(false);
    expect(plan.errors.some((e) => e.includes("Cross-environment"))).toBe(true);
    expect(plan.depositForBurnCalldata).toBeNull();
  });

  it("blocks maxFeeUsdc >= amountUsdc and same-domain routes", () => {
    const feeBad = planCctpTransfer({
      sourceChain: "avalanche-fuji",
      destinationChain: "arc-testnet",
      amountUsdc: "0.01",
      maxFeeUsdc: "0.01",
      recipient,
    });
    expect(feeBad.valid).toBe(false);

    const sameChain = planCctpTransfer({
      sourceChain: "arc-testnet",
      destinationChain: "arc-testnet",
      amountUsdc: "1",
      recipient,
    });
    expect(sameChain.valid).toBe(false);
  });

  it("encodes 32-bit CCTP domain allowlist bitmasks matching ArcAgentPolicyGuard.sol", () => {
    const mask = encodeDomainMask([0, 1, 6, 26]);
    expect((mask & (1 << 26)) !== 0).toBe(true);
    expect((mask & (1 << 6)) !== 0).toBe(true);
    expect((mask & (1 << 1)) !== 0).toBe(true);
    expect((mask & (1 << 7)) !== 0).toBe(false);
  });

  it("fetches Iris v2 attestation and generates receiveMessage calldata when complete", async () => {
    const txHash = `0x${"ab".repeat(32)}`;
    const mockFetch = async () =>
      new Response(
        JSON.stringify({
          messages: [
            {
              status: "complete",
              message: "0x12345678",
              attestation: "0xdeadbeef",
              eventNonce: "42",
              cctpVersion: 2,
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );

    const res = await fetchIrisAttestation(6, txHash, {
      environment: "testnet",
      fetchImpl: mockFetch as typeof fetch,
    });
    expect(res.ready).toBe(true);
    expect(res.receiveMessageCalldata?.startsWith("0x")).toBe(true);
    expect(res.endpoint).toBe(
      `https://iris-api-sandbox.circle.com/v2/messages/6?transactionHash=${txHash}`,
    );
  });
});
