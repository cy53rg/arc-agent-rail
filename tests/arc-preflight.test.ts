import { describe, expect, it } from "vitest";
import type { PublicClient } from "viem";
import {
  ARC_CCTP_DOMAIN,
  ARC_TESTNET_CHAIN_ID,
  CIRCLE_CHAINS,
  EIP1967_IMPLEMENTATION_SLOT,
  encodeRecordAuthorizedSpendCalldata,
  encodeRevokePolicyCalldata,
  encodeSetPolicyCalldata,
  preflightArcContract,
  preflightArcNetwork,
  preflightArcWallet,
} from "../src/arc/index.js";

function mockClient(overrides: Partial<Record<string, unknown>> = {}): PublicClient {
  return {
    getChainId: async () => ARC_TESTNET_CHAIN_ID,
    getBlockNumber: async () => 1_234_567n,
    getCode: async () => "0x60806040526004361061004157",
    getStorageAt: async ({ slot }: { slot: string }) =>
      slot === EIP1967_IMPLEMENTATION_SLOT
        ? "0x0000000000000000000000000000000000000000000000000000000000000000"
        : "0x0",
    getBalance: async () => 2_500_000_000_000_000_000n,
    readContract: async ({ functionName }: { functionName: string }) => {
      if (functionName === "name") return "USDC";
      if (functionName === "symbol") return "USDC";
      if (functionName === "decimals") return 6;
      if (functionName === "balanceOf") return 15_000_000n;
      if (functionName === "allowance") return 5_000_000n;
      return 0n;
    },
    ...overrides,
  } as unknown as PublicClient;
}

describe("Circle Arc preflight verifier", () => {
  it("exposes verified Arc Testnet chain constants and CCTP domain 26", () => {
    const arc = CIRCLE_CHAINS["arc-testnet"];
    expect(arc.chainId).toBe(5042002);
    expect(arc.cctpDomain).toBe(ARC_CCTP_DOMAIN);
    expect(arc.usdcAddress).toBe("0x3600000000000000000000000000000000000000");
    expect(arc.nativeGasIsUsdc).toBe(true);
  });

  it("passes network preflight when chainId matches Arc Testnet", async () => {
    const res = await preflightArcNetwork("arc-testnet", { client: mockClient() });
    expect(res.verdict).toBe("PASS");
    expect(res.observedChainId).toBe(5042002);
    expect(res.blockNumber).toBe("1234567");
  });

  it("fails network preflight on chainId mismatch", async () => {
    const res = await preflightArcNetwork("arc-testnet", {
      client: mockClient({ getChainId: async () => 1 }),
    });
    expect(res.verdict).toBe("FAIL");
    expect(res.findings[0].code).toBe("CHAIN_ID_MISMATCH");
  });

  it("detects EIP-1967 proxy slot and parses ERC-20 metadata", async () => {
    const impl = "0x0000000000000000000000001111111111111111111111111111111111111111";
    const res = await preflightArcContract(
      "0x3600000000000000000000000000000000000000",
      "arc-testnet",
      { client: mockClient({ getStorageAt: async () => impl }) },
    );
    expect(res.verdict).toBe("WARN");
    expect(res.isEip1967Proxy).toBe(true);
    expect(res.implementationAddress).toBe("0x1111111111111111111111111111111111111111");
    expect(res.erc20.symbol).toBe("USDC");
    expect(res.erc20.decimals).toBe(6);
  });

  it("checks native USDC gas, ERC-20 balance, and Gateway allowance for a wallet", async () => {
    const res = await preflightArcWallet(
      "0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5",
      "arc-testnet",
      { client: mockClient() },
    );
    expect(res.verdict).toBe("PASS");
    expect(res.checksumValid).toBe(true);
    expect(res.readyForGas).toBe(true);
    expect(res.usdcBalanceFormatted).toBe("15");
    expect(res.gatewayAllowanceFormatted).toBe("5");
  });

  it("fails cleanly on invalid contract or wallet addresses", async () => {
    const badContract = await preflightArcContract("not-an-address", "arc-testnet", {
      client: mockClient(),
    });
    const badWallet = await preflightArcWallet("0x1234", "arc-testnet", {
      client: mockClient(),
    });
    expect(badContract.verdict).toBe("FAIL");
    expect(badWallet.verdict).toBe("FAIL");
  });

  it("encodes ArcAgentPolicyGuard calldata and blocks zero paymentRef", () => {
    const setData = encodeSetPolicyCalldata({
      agent: "0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5",
      maxPerTxUsdc: "5.00",
      dailyCapUsdc: "25.00",
      allowedDomains: [26, 6, 1],
    });
    expect(setData.startsWith("0x")).toBe(true);

    const recordData = encodeRecordAuthorizedSpendCalldata({
      recipient: "0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5",
      amountUsdc: "1.25",
      destinationDomain: 26,
      paymentRef: `0x${"ab".repeat(32)}` as `0x${string}`,
    });
    expect(recordData.startsWith("0x")).toBe(true);

    expect(() =>
      encodeRecordAuthorizedSpendCalldata({
        recipient: "0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5",
        amountUsdc: "1.25",
        destinationDomain: 26,
        paymentRef: `0x${"00".repeat(32)}` as `0x${string}`,
      }),
    ).toThrow();

    const revokeData = encodeRevokePolicyCalldata(
      "0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5",
    );
    expect(revokeData.startsWith("0x")).toBe(true);
  });
});
