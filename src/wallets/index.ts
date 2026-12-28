import { getAddress, isAddress } from "viem";
import { CIRCLE_APIS } from "../arc/constants.js";
import { formatUsdcUnits, parseUsdcUnits } from "../gateway/index.js";

export interface AgentSpendPolicy {
  agentId: string;
  active: boolean;
  maxPerTxUsdc: string;
  dailyCapUsdc: string;
  spentTodayUsdc: string;
  allowedDomains: number[];
  allowedRecipients?: string[];
  expiresAtUnix?: number;
}

export interface PolicyEvaluationRequest {
  amountUsdc: string;
  destinationDomain: number;
  recipient: string;
  nowUnix?: number;
}

export interface PolicyEvaluationResult {
  allowed: boolean;
  reason: string;
  remainingDailyUsdc: string;
  projectedSpentTodayUsdc: string;
}

export function evaluateAgentPolicy(
  policy: AgentSpendPolicy,
  request: PolicyEvaluationRequest,
): PolicyEvaluationResult {
  const spent = parseUsdcUnits(policy.spentTodayUsdc);
  const dailyCap = parseUsdcUnits(policy.dailyCapUsdc);
  const maxPerTx = parseUsdcUnits(policy.maxPerTxUsdc);
  const amount = parseUsdcUnits(request.amountUsdc);
  const now = request.nowUnix ?? Math.floor(Date.now() / 1000);
  const remaining = dailyCap > spent ? dailyCap - spent : 0n;

  if (!policy.active) {
    return {
      allowed: false,
      reason: "POLICY_INACTIVE",
      remainingDailyUsdc: formatUsdcUnits(remaining),
      projectedSpentTodayUsdc: formatUsdcUnits(spent),
    };
  }
  if (policy.expiresAtUnix && now > policy.expiresAtUnix) {
    return {
      allowed: false,
      reason: "POLICY_EXPIRED",
      remainingDailyUsdc: formatUsdcUnits(remaining),
      projectedSpentTodayUsdc: formatUsdcUnits(spent),
    };
  }
  if (!isAddress(request.recipient, { strict: false })) {
    return {
      allowed: false,
      reason: "INVALID_RECIPIENT",
      remainingDailyUsdc: formatUsdcUnits(remaining),
      projectedSpentTodayUsdc: formatUsdcUnits(spent),
    };
  }
  if (amount <= 0n || amount > maxPerTx) {
    return {
      allowed: false,
      reason: "PER_TX_CAP_EXCEEDED",
      remainingDailyUsdc: formatUsdcUnits(remaining),
      projectedSpentTodayUsdc: formatUsdcUnits(spent),
    };
  }
  if (!policy.allowedDomains.includes(request.destinationDomain)) {
    return {
      allowed: false,
      reason: "DOMAIN_NOT_ALLOWED",
      remainingDailyUsdc: formatUsdcUnits(remaining),
      projectedSpentTodayUsdc: formatUsdcUnits(spent),
    };
  }
  if (policy.allowedRecipients && policy.allowedRecipients.length > 0) {
    const normalizedRecipient = getAddress(request.recipient);
    const allowedSet = new Set(policy.allowedRecipients.map((a) => getAddress(a)));
    if (!allowedSet.has(normalizedRecipient)) {
      return {
        allowed: false,
        reason: "RECIPIENT_NOT_ALLOWLISTED",
        remainingDailyUsdc: formatUsdcUnits(remaining),
        projectedSpentTodayUsdc: formatUsdcUnits(spent),
      };
    }
  }
  if (spent + amount > dailyCap) {
    return {
      allowed: false,
      reason: "DAILY_CAP_EXCEEDED",
      remainingDailyUsdc: formatUsdcUnits(remaining),
      projectedSpentTodayUsdc: formatUsdcUnits(spent + amount),
    };
  }

  const nextSpent = spent + amount;
  return {
    allowed: true,
    reason: "PASS",
    remainingDailyUsdc: formatUsdcUnits(dailyCap - nextSpent),
    projectedSpentTodayUsdc: formatUsdcUnits(nextSpent),
  };
}

export interface CircleW3sContractExecutionInput {
  walletId: string;
  contractAddress: string;
  callData: `0x${string}`;
  entitySecretCiphertext?: string;
  abiFunctionSignature?: string;
  abiParameters?: unknown[];
  feeLevel?: "LOW" | "MEDIUM" | "HIGH";
  idempotencyKey: string;
  refId?: string;
}

export interface CircleW3sDryRunPlan {
  dryRun: true;
  method: "POST";
  endpoint: string;
  headersPreview: {
    Authorization: "Bearer <CIRCLE_API_KEY>";
    "Content-Type": "application/json";
  };
  body: {
    idempotencyKey: string;
    entitySecretCiphertext: string;
    walletId: string;
    contractAddress: `0x${string}`;
    callData: `0x${string}`;
    feeLevel: "LOW" | "MEDIUM" | "HIGH";
    abiFunctionSignature?: string;
    abiParameters?: unknown[];
    refId?: string;
  };
}

export function buildCircleW3sContractCall(
  input: CircleW3sContractExecutionInput,
): CircleW3sDryRunPlan {
  if (!input.walletId.trim()) {
    throw new Error("walletId is required.");
  }
  if (!isAddress(input.contractAddress, { strict: false })) {
    throw new Error(`Invalid contractAddress: ${input.contractAddress}`);
  }
  if (!input.callData.startsWith("0x") || input.callData.length < 10) {
    throw new Error("callData must be valid 0x-prefixed ABI calldata.");
  }
  return {
    dryRun: true,
    method: "POST",
    endpoint: `${CIRCLE_APIS.w3sBase}/developer/transactions/contractExecution`,
    headersPreview: {
      Authorization: "Bearer <CIRCLE_API_KEY>",
      "Content-Type": "application/json",
    },
    body: {
      idempotencyKey: input.idempotencyKey,
      entitySecretCiphertext:
        input.entitySecretCiphertext ?? "<RSA_OAEP_ENTITY_SECRET_CIPHERTEXT>",
      walletId: input.walletId,
      contractAddress: getAddress(input.contractAddress),
      callData: input.callData,
      feeLevel: input.feeLevel ?? "MEDIUM",
      ...(input.abiFunctionSignature
        ? { abiFunctionSignature: input.abiFunctionSignature }
        : {}),
      ...(input.abiParameters ? { abiParameters: input.abiParameters } : {}),
      ...(input.refId ? { refId: input.refId } : {}),
    },
  };
}

export async function listCircleDeveloperWallets(options: {
  apiKey?: string;
  blockchain?: string;
  fetchImpl?: typeof fetch;
}): Promise<{ endpoint: string; status: number; data: unknown }> {
  const apiKey = options.apiKey ?? process.env.CIRCLE_API_KEY;
  if (!apiKey) {
    throw new Error(
      "CIRCLE_API_KEY is not set. Provide apiKey or configure process.env.CIRCLE_API_KEY.",
    );
  }
  const params = new URLSearchParams();
  if (options.blockchain) params.set("blockchain", options.blockchain);
  const qs = params.toString();
  const endpoint = `${CIRCLE_APIS.w3sBase}/developer/wallets${qs ? `?${qs}` : ""}`;
  const fetcher = options.fetchImpl ?? fetch;
  const res = await fetcher(endpoint, {
    method: "GET",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      Accept: "application/json",
    },
  });
  const data = await res.json().catch(() => null);
  return { endpoint, status: res.status, data };
}
