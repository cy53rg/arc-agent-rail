import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import {
  buildEip3009TypedData,
  buildX402Challenge,
  encodePaymentHeader,
  fetchGatewayInfo,
  FileReplayStore,
  MemoryReplayStore,
  parseUsdcUnits,
  verifyEip3009Authorization,
  withArcX402,
  type SignedX402PaymentPayload,
} from "../src/gateway/index.js";

const TEST_SIGNER = privateKeyToAccount(
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
);
const PAY_TO = "0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5";

async function signAuthorization(
  challenge: ReturnType<typeof buildX402Challenge>,
  overrides: Partial<{
    value: string;
    validAfter: string;
    validBefore: string;
    nonce: `0x${string}`;
  }> = {},
): Promise<SignedX402PaymentPayload> {
  const auth = {
    from: TEST_SIGNER.address,
    to: challenge.payTo,
    value: overrides.value ?? challenge.amount,
    validAfter: overrides.validAfter ?? "0",
    validBefore: overrides.validBefore ?? "2000000000",
    nonce: overrides.nonce ?? (`0x${"11".repeat(32)}` as `0x${string}`),
  };
  const typed = buildEip3009TypedData(challenge, auth);
  const signature = await TEST_SIGNER.signTypedData({
    domain: typed.domain,
    types: typed.types,
    primaryType: typed.primaryType,
    message: typed.message,
  });
  return {
    x402Version: 2,
    scheme: "exact",
    network: challenge.network,
    asset: challenge.asset,
    authorization: auth,
    signature,
  };
}

describe("Circle Gateway & x402 EIP-3009 nanopayments", () => {
  it("parses sub-cent USDC nanopayments down to 0.000001 USDC", () => {
    expect(parseUsdcUnits("0.000001")).toBe(1n);
    expect(parseUsdcUnits("0.001")).toBe(1000n);
    expect(parseUsdcUnits("25.5")).toBe(25_500_000n);
    expect(() => parseUsdcUnits("0.0000001")).toThrow();
  });

  it("verifies a live signed EIP-3009 TransferWithAuthorization and blocks replay", async () => {
    const challenge = buildX402Challenge({
      payTo: PAY_TO,
      amountUsdc: "0.0005",
      chainKey: "arc-testnet",
      resource: "/api/arc-insight",
    });
    const signed = await signAuthorization(challenge);
    const replay = new MemoryReplayStore();

    const first = await verifyEip3009Authorization(challenge, signed, {
      replayStore: replay,
      nowSeconds: 1_750_000_000,
    });
    expect(first.valid).toBe(true);
    expect(first.payer).toBe(TEST_SIGNER.address);

    const second = await verifyEip3009Authorization(challenge, signed, {
      replayStore: replay,
      nowSeconds: 1_750_000_000,
    });
    expect(second.valid).toBe(false);
    expect(second.reason).toBe("REPLAY_DETECTED");
  });

  it("rejects underpaid or expired EIP-3009 authorizations", async () => {
    const challenge = buildX402Challenge({
      payTo: PAY_TO,
      amountUsdc: "0.01",
      chainKey: "arc-testnet",
      resource: "/api/arc-insight",
    });
    const underpaid = await signAuthorization(challenge, { value: "500" });
    const res1 = await verifyEip3009Authorization(challenge, underpaid, {
      nowSeconds: 1_750_000_000,
    });
    expect(res1.valid).toBe(false);
    expect(res1.reason).toBe("INSUFFICIENT_PAYMENT_AMOUNT");

    const expired = await signAuthorization(challenge, { validBefore: "1000" });
    const res2 = await verifyEip3009Authorization(challenge, expired, {
      nowSeconds: 1_750_000_000,
    });
    expect(res2.valid).toBe(false);
    expect(res2.reason).toBe("AUTHORIZATION_EXPIRED");
  });

  it("runs full HTTP 402 -> EIP-3009 sign -> HTTP 200 -> persistent FileReplayStore block", async () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "arc-rail-"));
    const storePath = path.join(tmpDir, "replays.json");
    const handler = withArcX402(
      {
        payTo: PAY_TO,
        amountUsdc: "0.001",
        chainKey: "arc-testnet",
        resource: "/api/arc-insight",
        replayStore: new FileReplayStore(storePath),
        nowProvider: () => 1_750_000_000,
      },
      async (_req, settlement) =>
        new Response(JSON.stringify({ ok: true, payer: settlement.payer }), {
          headers: { "content-type": "application/json" },
        }),
    );

    const unpaid = await handler(new Request("https://example.org/api/arc-insight"));
    expect(unpaid.status).toBe(402);
    expect(unpaid.headers.get("payment-required")).toBeTruthy();

    const body402 = (await unpaid.json()) as {
      accepts: ReturnType<typeof buildX402Challenge>[];
    };
    const signed = await signAuthorization(body402.accepts[0], {
      nonce: `0x${"22".repeat(32)}` as `0x${string}`,
    });
    const header = encodePaymentHeader(signed);

    const paid = await handler(
      new Request("https://example.org/api/arc-insight", {
        headers: { "payment-signature": header },
      }),
    );
    expect(paid.status).toBe(200);
    expect(paid.headers.get("payment-response")).toBeTruthy();

    const replayed = await handler(
      new Request("https://example.org/api/arc-insight", {
        headers: { "payment-signature": header },
      }),
    );
    expect(replayed.status).toBe(402);
    const replayedJson = (await replayed.json()) as { reason: string };
    expect(replayedJson.reason).toBe("REPLAY_DETECTED");

    const reloadedStore = new FileReplayStore(storePath);
    expect(
      reloadedStore.has(
        `eip155:5042002:${TEST_SIGNER.address}:${"0x" + "22".repeat(32)}`,
      ),
    ).toBe(true);
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it("queries Circle Gateway /v1/info endpoint", async () => {
    const mockFetch = async () =>
      new Response(JSON.stringify({ domains: [0, 1, 6, 26] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    const info = await fetchGatewayInfo({
      environment: "testnet",
      fetchImpl: mockFetch as typeof fetch,
    });
    expect(info.status).toBe(200);
    expect(info.endpoint).toBe("https://gateway-api-testnet.circle.com/v1/info");
  });

  it("rejects malformed untrusted payment headers with HTTP 402 instead of throwing", async () => {
    const handler = withArcX402(
      {
        payTo: PAY_TO,
        amountUsdc: "0.001",
        chainKey: "arc-testnet",
        resource: "/api/arc-insight",
      },
      async () => new Response("ok"),
    );
    const badHeader = encodePaymentHeader({
      x402Version: 2,
      scheme: "exact",
      network: "eip155:5042002",
      asset: "not-an-address",
      authorization: {
        from: PAY_TO,
        to: PAY_TO,
        value: "not-a-bigint",
        validAfter: "0",
        validBefore: "9999999999",
        nonce: `0x${"33".repeat(32)}`,
      },
      signature: "0x1234",
    });
    const res = await handler(
      new Request("https://example.org/api/arc-insight", {
        headers: { "payment-signature": badHeader },
      }),
    );
    expect(res.status).toBe(402);
    const body = (await res.json()) as { reason: string };
    expect(body.reason).toBe("INVALID_ASSET_ADDRESS");
  });
});
