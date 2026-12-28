import { encodeFunctionData, getAddress, isAddress, parseAbi } from "viem";
import { encodeDomainMask } from "../cctp/index.js";
import { parseUsdcUnits } from "../gateway/index.js";

export const ARC_AGENT_POLICY_GUARD_ABI = parseAbi([
  "function setPolicy(address agent, uint64 maxPerTxUsdc, uint64 dailyCapUsdc, uint64 expiresAt, uint32 allowedDomainsMask)",
  "function revokePolicy(address agent)",
  "function checkSpendPolicy(address agent, uint64 amountUsdc, uint32 destinationDomain) view returns (bool ok, string reason)",
  "function recordAuthorizedSpend(address recipient, uint64 amountUsdc, uint32 destinationDomain, bytes32 paymentRef)",
  "function policies(address agent) view returns (address principal, uint64 maxPerTxUsdc, uint64 dailyCapUsdc, uint64 spentTodayUsdc, uint64 windowStart, uint64 expiresAt, uint32 allowedDomainsMask, bool active)",
  "function usedPaymentRefs(bytes32 paymentRef) view returns (bool)",
]);

export interface SetPolicyCallInput {
  agent: string;
  maxPerTxUsdc: string;
  dailyCapUsdc: string;
  allowedDomains: readonly number[];
  expiresAtUnix?: number;
}

export function encodeSetPolicyCalldata(input: SetPolicyCallInput): `0x${string}` {
  if (!isAddress(input.agent, { strict: false })) {
    throw new Error(`Invalid agent address: ${input.agent}`);
  }
  const maxPerTx = parseUsdcUnits(input.maxPerTxUsdc);
  const dailyCap = parseUsdcUnits(input.dailyCapUsdc);
  if (maxPerTx <= 0n || dailyCap < maxPerTx) {
    throw new Error("dailyCapUsdc must be >= maxPerTxUsdc and > 0.");
  }
  const domainMask = encodeDomainMask(input.allowedDomains);
  const expiresAt = BigInt(input.expiresAtUnix ?? 0);

  return encodeFunctionData({
    abi: ARC_AGENT_POLICY_GUARD_ABI,
    functionName: "setPolicy",
    args: [getAddress(input.agent), maxPerTx, dailyCap, expiresAt, domainMask],
  });
}

export function encodeRecordAuthorizedSpendCalldata(input: {
  recipient: string;
  amountUsdc: string;
  destinationDomain: number;
  paymentRef: `0x${string}`;
}): `0x${string}` {
  if (!isAddress(input.recipient, { strict: false })) {
    throw new Error(`Invalid recipient address: ${input.recipient}`);
  }
  if (!/^0x[0-9a-fA-F]{64}$/.test(input.paymentRef) || /^0x0{64}$/.test(input.paymentRef)) {
    throw new Error("paymentRef must be a non-zero 32-byte hex string.");
  }
  return encodeFunctionData({
    abi: ARC_AGENT_POLICY_GUARD_ABI,
    functionName: "recordAuthorizedSpend",
    args: [
      getAddress(input.recipient),
      parseUsdcUnits(input.amountUsdc),
      input.destinationDomain,
      input.paymentRef,
    ],
  });
}

export function encodeRevokePolicyCalldata(agent: string): `0x${string}` {
  if (!isAddress(agent, { strict: false })) {
    throw new Error(`Invalid agent address: ${agent}`);
  }
  return encodeFunctionData({
    abi: ARC_AGENT_POLICY_GUARD_ABI,
    functionName: "revokePolicy",
    args: [getAddress(agent)],
  });
}
