import fs from "node:fs";
import path from "node:path";
import {
  formatUnits,
  getAddress,
  isAddress,
  parseUnits,
  verifyTypedData,
} from "viem";
import {
  CIRCLE_APIS,
  getChainConfig,
  type CircleEnvironment,
} from "../arc/constants.js";

export const USDC_DECIMALS = 6;

export interface ReplayStore {
  has(key: string): boolean;
  add(key: string): void;
}

export class MemoryReplayStore implements ReplayStore {
  private readonly seen = new Set<string>();
  has(key: string): boolean {
    return this.seen.has(key);
  }
  add(key: string): void {
    this.seen.add(key);
  }
}

export class FileReplayStore implements ReplayStore {
  private readonly seen: Set<string>;
  private readonly filePath: string;

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
    this.seen = new Set<string>();
    if (fs.existsSync(this.filePath)) {
      const raw = fs.readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "string") this.seen.add(item);
        }
      }
    }
  }

  has(key: string): boolean {
    return this.seen.has(key);
  }

  add(key: string): void {
    this.seen.add(key);
    const dir = path.dirname(this.filePath);
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify([...this.seen], null, 2), "utf8");
    fs.renameSync(tmp, this.filePath);
  }
}

export function parseUsdcUnits(amount: string): bigint {
  const trimmed = amount.trim();
  if (!/^\d+(\.\d{1,6})?$/.test(trimmed)) {
    throw new Error(
      `Invalid USDC amount "${amount}". Expected non-negative decimal with up to 6 fractional digits.`,
    );
  }
  return parseUnits(trimmed, USDC_DECIMALS);
}

export function formatUsdcUnits(units: bigint): string {
  return formatUnits(units, USDC_DECIMALS);
}

export interface ArcX402Challenge {
  x402Version: 2;
  scheme: "exact";
  network: string;
  chainKey: string;
  chainId: number;
  asset: `0x${string}`;
  amount: string;
  amountFormatted: string;
  payTo: `0x${string}`;
  resource: string;
  description: string;
  maxTimeoutSeconds: number;
  extra: {
    name: string;
    version: string;
    facilitator: "circle-gateway-nanopayments";
    gatewayWallet: `0x${string}` | null;
    gatewayApi: string;
  };
}

export interface BuildChallengeInput {
  payTo: string;
  amountUsdc: string;
  resource: string;
  chainKey?: string;
  description?: string;
  maxTimeoutSeconds?: number;
}

export function buildX402Challenge(input: BuildChallengeInput): ArcX402Challenge {
  if (!isAddress(input.payTo, { strict: false })) {
    throw new Error(`Invalid payTo EVM address: "${input.payTo}"`);
  }
  const units = parseUsdcUnits(input.amountUsdc);
  if (units <= 0n) {
    throw new Error("Challenge amountUsdc must be greater than 0.");
  }
  const cfg = getChainConfig(input.chainKey ?? "arc-testnet");
  const gatewayApi =
    cfg.environment === "mainnet"
      ? CIRCLE_APIS.gatewayMainnet
      : CIRCLE_APIS.gatewayTestnet;

  return {
    x402Version: 2,
    scheme: "exact",
    network: cfg.caip2,
    chainKey: cfg.key,
    chainId: cfg.chainId,
    asset: cfg.usdcAddress,
    amount: units.toString(),
    amountFormatted: formatUsdcUnits(units),
    payTo: getAddress(input.payTo),
    resource: input.resource,
    description:
      input.description ??
      `Circle Gateway x402 USDC nanopayment for ${input.resource}`,
    maxTimeoutSeconds: input.maxTimeoutSeconds ?? 300,
    extra: {
      name: cfg.usdcEip712Name,
      version: cfg.usdcEip712Version,
      facilitator: "circle-gateway-nanopayments",
      gatewayWallet: cfg.gatewayWallet ?? null,
      gatewayApi,
    },
  };
}

export function encodePaymentHeader(payload: unknown): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64");
}

export function decodePaymentHeader<T = unknown>(encoded: string): T {
  const json = Buffer.from(encoded.trim(), "base64").toString("utf8");
  return JSON.parse(json) as T;
}

export interface Eip3009Authorization {
  from: `0x${string}`;
  to: `0x${string}`;
  value: string;
  validAfter: string;
  validBefore: string;
  nonce: `0x${string}`;
}

export interface SignedX402PaymentPayload {
  x402Version: 2;
  scheme: "exact";
  network: string;
  asset: `0x${string}`;
  authorization: Eip3009Authorization;
  signature: `0x${string}`;
}

export const EIP3009_TYPES = {
  TransferWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const;

export function buildEip3009TypedData(
  challenge: ArcX402Challenge,
  authorization: Eip3009Authorization,
) {
  return {
    domain: {
      name: challenge.extra.name,
      version: challenge.extra.version,
      chainId: challenge.chainId,
      verifyingContract: challenge.asset,
    },
    types: EIP3009_TYPES,
    primaryType: "TransferWithAuthorization" as const,
    message: {
      from: getAddress(authorization.from),
      to: getAddress(authorization.to),
      value: BigInt(authorization.value),
      validAfter: BigInt(authorization.validAfter),
      validBefore: BigInt(authorization.validBefore),
      nonce: authorization.nonce,
    },
  };
}

export interface VerifyEip3009Result {
  valid: boolean;
  reason: string;
  payer?: `0x${string}`;
  amountUnits?: string;
  nonce?: `0x${string}`;
}

export async function verifyEip3009Authorization(
  challenge: ArcX402Challenge,
  payment: SignedX402PaymentPayload,
  options?: { replayStore?: ReplayStore; nowSeconds?: number },
): Promise<VerifyEip3009Result> {
  if (!payment || typeof payment !== "object" || !payment.authorization || typeof payment.authorization !== "object") {
    return { valid: false, reason: "MALFORMED_PAYMENT_PAYLOAD" };
  }
  if (payment.network !== challenge.network) {
    return { valid: false, reason: "NETWORK_MISMATCH" };
  }
  if (typeof payment.asset !== "string" || !isAddress(payment.asset, { strict: false })) {
    return { valid: false, reason: "INVALID_ASSET_ADDRESS" };
  }
  if (getAddress(payment.asset) !== getAddress(challenge.asset)) {
    return { valid: false, reason: "ASSET_MISMATCH" };
  }
  const auth = payment.authorization;
  if (
    typeof auth.from !== "string" ||
    typeof auth.to !== "string" ||
    !isAddress(auth.from, { strict: false }) ||
    !isAddress(auth.to, { strict: false })
  ) {
    return { valid: false, reason: "INVALID_ADDRESS" };
  }
  if (getAddress(auth.to) !== getAddress(challenge.payTo)) {
    return { valid: false, reason: "RECIPIENT_MISMATCH" };
  }
  if (typeof auth.nonce !== "string" || !/^0x[0-9a-fA-F]{64}$/.test(auth.nonce)) {
    return { valid: false, reason: "INVALID_NONCE" };
  }
  if (typeof payment.signature !== "string" || !/^0x[0-9a-fA-F]+$/.test(payment.signature)) {
    return { valid: false, reason: "INVALID_SIGNATURE_FORMAT" };
  }

  let requiredUnits: bigint;
  let offeredUnits: bigint;
  let validAfter: bigint;
  let validBefore: bigint;
  try {
    requiredUnits = BigInt(challenge.amount);
    offeredUnits = BigInt(auth.value);
    validAfter = BigInt(auth.validAfter);
    validBefore = BigInt(auth.validBefore);
  } catch {
    return { valid: false, reason: "INVALID_NUMERIC_FIELD" };
  }

  if (offeredUnits < requiredUnits) {
    return { valid: false, reason: "INSUFFICIENT_PAYMENT_AMOUNT" };
  }

  const now = BigInt(options?.nowSeconds ?? Math.floor(Date.now() / 1000));
  if (now < validAfter) {
    return { valid: false, reason: "AUTHORIZATION_NOT_YET_VALID" };
  }
  if (now > validBefore) {
    return { valid: false, reason: "AUTHORIZATION_EXPIRED" };
  }

  const replayKey = `${challenge.network}:${getAddress(auth.from)}:${auth.nonce.toLowerCase()}`;
  if (options?.replayStore?.has(replayKey)) {
    return { valid: false, reason: "REPLAY_DETECTED" };
  }

  const typed = buildEip3009TypedData(challenge, auth);
  const ok = await verifyTypedData({
    address: getAddress(auth.from),
    domain: typed.domain,
    types: typed.types,
    primaryType: typed.primaryType,
    message: typed.message,
    signature: payment.signature,
  });

  if (!ok) {
    return { valid: false, reason: "INVALID_EIP712_SIGNATURE" };
  }

  options?.replayStore?.add(replayKey);
  return {
    valid: true,
    reason: "VERIFIED",
    payer: getAddress(auth.from),
    amountUnits: offeredUnits.toString(),
    nonce: auth.nonce,
  };
}

export interface ArcX402GateOptions extends BuildChallengeInput {
  replayStore?: ReplayStore;
  nowProvider?: () => number;
}

export function createArcX402Gate(options: ArcX402GateOptions) {
  const challenge = buildX402Challenge(options);
  const replayStore = options.replayStore ?? new MemoryReplayStore();

  return {
    challenge,
    challengeHeaderValue: encodePaymentHeader({
      x402Version: 2,
      accepts: [challenge],
    }),
    async verifyRequestHeader(
      headerValue: string | null | undefined,
    ): Promise<VerifyEip3009Result> {
      if (!headerValue) {
        return { valid: false, reason: "PAYMENT_HEADER_MISSING" };
      }
      let parsed: SignedX402PaymentPayload;
      try {
        parsed = decodePaymentHeader<SignedX402PaymentPayload>(headerValue);
      } catch {
        return { valid: false, reason: "MALFORMED_PAYMENT_HEADER" };
      }
      return verifyEip3009Authorization(challenge, parsed, {
        replayStore,
        nowSeconds: options.nowProvider?.(),
      });
    },
  };
}

export function withArcX402(
  options: ArcX402GateOptions,
  handler: (req: Request, settlement: VerifyEip3009Result) => Promise<Response> | Response,
): (req: Request) => Promise<Response> {
  const gate = createArcX402Gate(options);
  return async (req: Request): Promise<Response> => {
    const header =
      req.headers.get("payment-signature") ?? req.headers.get("x-payment");
    if (!header) {
      return new Response(
        JSON.stringify({
          error: "Payment Required",
          x402Version: 2,
          accepts: [gate.challenge],
        }),
        {
          status: 402,
          headers: {
            "content-type": "application/json",
            "payment-required": gate.challengeHeaderValue,
            "x-payment-required": gate.challengeHeaderValue,
          },
        },
      );
    }

    const verdict = await gate.verifyRequestHeader(header);
    if (!verdict.valid) {
      return new Response(
        JSON.stringify({
          error: "Payment verification failed",
          reason: verdict.reason,
          accepts: [gate.challenge],
        }),
        {
          status: 402,
          headers: {
            "content-type": "application/json",
            "payment-required": gate.challengeHeaderValue,
          },
        },
      );
    }

    const inner = await handler(req, verdict);
    const headers = new Headers(inner.headers);
    headers.set(
      "payment-response",
      encodePaymentHeader({
        settled: true,
        payer: verdict.payer,
        amountUnits: verdict.amountUnits,
        nonce: verdict.nonce,
        network: gate.challenge.network,
      }),
    );
    return new Response(inner.body, {
      status: inner.status,
      statusText: inner.statusText,
      headers,
    });
  };
}

export async function fetchGatewayInfo(options?: {
  environment?: CircleEnvironment;
  fetchImpl?: typeof fetch;
}): Promise<{ endpoint: string; status: number; data: unknown }> {
  const env = options?.environment ?? "testnet";
  const base =
    env === "mainnet" ? CIRCLE_APIS.gatewayMainnet : CIRCLE_APIS.gatewayTestnet;
  const endpoint = `${base}/v1/info`;
  const fetcher = options?.fetchImpl ?? fetch;
  const res = await fetcher(endpoint, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  const data = await res.json().catch(() => null);
  return { endpoint, status: res.status, data };
}
