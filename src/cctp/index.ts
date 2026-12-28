import { encodeFunctionData, getAddress, isAddress, parseAbi, zeroHash } from "viem";
import {
  CCTP_FINALITY_THRESHOLDS,
  CIRCLE_APIS,
  getChainConfig,
  type CircleEnvironment,
} from "../arc/constants.js";
import { parseUsdcUnits } from "../gateway/index.js";

const TOKEN_MESSENGER_V2_ABI = parseAbi([
  "function depositForBurn(uint256 amount, uint32 destinationDomain, bytes32 mintRecipient, address burnToken, bytes32 destinationCaller, uint256 maxFee, uint32 minFinalityThreshold) returns (uint64 nonce)",
]);

const MESSAGE_TRANSMITTER_V2_ABI = parseAbi([
  "function receiveMessage(bytes message, bytes attestation) returns (bool success)",
]);

export interface CctpTransferPlanInput {
  sourceChain: string;
  destinationChain: string;
  amountUsdc: string;
  recipient: string;
  mode?: "fast" | "standard";
  maxFeeUsdc?: string;
  destinationCaller?: string;
}

export interface CctpTransferPlan {
  valid: boolean;
  errors: string[];
  environment: CircleEnvironment | null;
  sourceChain: string;
  destinationChain: string;
  sourceDomain: number;
  destinationDomain: number;
  burnToken: `0x${string}`;
  tokenMessengerV2: `0x${string}`;
  destinationMessageTransmitterV2: `0x${string}`;
  recipient: string;
  mintRecipientBytes32: `0x${string}` | null;
  amountUnits: string;
  maxFeeUnits: string;
  minFinalityThreshold: number;
  mode: "fast" | "standard";
  depositForBurnCalldata: `0x${string}` | null;
  irisAttestationEndpointTemplate: string;
}

export interface IrisMessageRecord {
  message?: `0x${string}`;
  attestation?: `0x${string}`;
  status?: string;
  eventNonce?: string;
  cctpVersion?: number;
}

export interface IrisAttestationResult {
  ready: boolean;
  sourceDomain: number;
  transactionHash: `0x${string}`;
  environment: CircleEnvironment;
  endpoint: string;
  messages: IrisMessageRecord[];
  receiveMessageCalldata: `0x${string}` | null;
}

export function addressToBytes32(address: string): `0x${string}` {
  const checksummed = getAddress(address);
  return `0x${checksummed.slice(2).toLowerCase().padStart(64, "0")}` as `0x${string}`;
}

export function encodeDomainMask(domains: readonly number[]): number {
  let mask = 0;
  for (const d of domains) {
    if (!Number.isInteger(d) || d < 0 || d > 31) {
      throw new Error(`CCTP domain ${d} out of 32-bit mask range (0..31).`);
    }
    mask |= 1 << d;
  }
  return mask >>> 0;
}

export function planCctpTransfer(input: CctpTransferPlanInput): CctpTransferPlan {
  const errors: string[] = [];
  const src = getChainConfig(input.sourceChain);
  const dst = getChainConfig(input.destinationChain);
  const mode = input.mode ?? "fast";
  const minFinalityThreshold =
    mode === "fast" ? CCTP_FINALITY_THRESHOLDS.fast : CCTP_FINALITY_THRESHOLDS.standard;

  if (src.key === dst.key || src.cctpDomain === dst.cctpDomain) {
    errors.push("Source and destination CCTP domains must differ.");
  }
  if (src.environment !== dst.environment) {
    errors.push(
      `Cross-environment transfer blocked: ${src.key} (${src.environment}) cannot bridge to ${dst.key} (${dst.environment}).`,
    );
  }

  let recipientNormalized = input.recipient;
  let mintRecipientBytes32: `0x${string}` | null = null;
  if (!isAddress(input.recipient, { strict: false })) {
    errors.push(`Recipient "${input.recipient}" is not a valid EVM address.`);
  } else {
    recipientNormalized = getAddress(input.recipient);
    mintRecipientBytes32 = addressToBytes32(recipientNormalized);
  }

  let destinationCallerBytes32: `0x${string}` = zeroHash;
  if (input.destinationCaller) {
    if (!isAddress(input.destinationCaller, { strict: false })) {
      errors.push(`destinationCaller "${input.destinationCaller}" is not a valid EVM address.`);
    } else {
      destinationCallerBytes32 = addressToBytes32(input.destinationCaller);
    }
  }

  let amountUnits = 0n;
  try {
    amountUnits = parseUsdcUnits(input.amountUsdc);
    if (amountUnits <= 0n) {
      errors.push("amountUsdc must be greater than 0.");
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
  }

  const defaultFee = mode === "fast" ? "0.001" : "0";
  let maxFeeUnits = 0n;
  try {
    maxFeeUnits = parseUsdcUnits(input.maxFeeUsdc ?? defaultFee);
    if (amountUnits > 0n && maxFeeUnits >= amountUnits) {
      errors.push("maxFeeUsdc must be strictly less than amountUsdc.");
    }
  } catch (err) {
    errors.push(err instanceof Error ? err.message : String(err));
  }

  const irisBase =
    src.environment === "mainnet" ? CIRCLE_APIS.irisMainnet : CIRCLE_APIS.irisTestnet;

  let depositForBurnCalldata: `0x${string}` | null = null;
  if (errors.length === 0 && mintRecipientBytes32) {
    depositForBurnCalldata = encodeFunctionData({
      abi: TOKEN_MESSENGER_V2_ABI,
      functionName: "depositForBurn",
      args: [
        amountUnits,
        dst.cctpDomain,
        mintRecipientBytes32,
        src.usdcAddress,
        destinationCallerBytes32,
        maxFeeUnits,
        minFinalityThreshold,
      ],
    });
  }

  return {
    valid: errors.length === 0,
    errors,
    environment: src.environment === dst.environment ? src.environment : null,
    sourceChain: src.key,
    destinationChain: dst.key,
    sourceDomain: src.cctpDomain,
    destinationDomain: dst.cctpDomain,
    burnToken: src.usdcAddress,
    tokenMessengerV2: src.tokenMessengerV2,
    destinationMessageTransmitterV2: dst.messageTransmitterV2,
    recipient: recipientNormalized,
    mintRecipientBytes32,
    amountUnits: amountUnits.toString(),
    maxFeeUnits: maxFeeUnits.toString(),
    minFinalityThreshold,
    mode,
    depositForBurnCalldata,
    irisAttestationEndpointTemplate: `${irisBase}/v2/messages/${src.cctpDomain}?transactionHash=<BURN_TX_HASH>`,
  };
}

export function encodeReceiveMessageCalldata(
  message: `0x${string}`,
  attestation: `0x${string}`,
): `0x${string}` {
  return encodeFunctionData({
    abi: MESSAGE_TRANSMITTER_V2_ABI,
    functionName: "receiveMessage",
    args: [message, attestation],
  });
}

export async function fetchIrisAttestation(
  sourceDomain: number,
  transactionHash: string,
  options?: { environment?: CircleEnvironment; fetchImpl?: typeof fetch },
): Promise<IrisAttestationResult> {
  if (!/^0x[0-9a-fA-F]{64}$/.test(transactionHash)) {
    throw new Error("transactionHash must be a 32-byte 0x-prefixed hex string.");
  }
  const env = options?.environment ?? "testnet";
  const base = env === "mainnet" ? CIRCLE_APIS.irisMainnet : CIRCLE_APIS.irisTestnet;
  const endpoint = `${base}/v2/messages/${sourceDomain}?transactionHash=${transactionHash}`;
  const fetcher = options?.fetchImpl ?? fetch;

  const res = await fetcher(endpoint, {
    method: "GET",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`Circle Iris v2 request failed with HTTP ${res.status}`);
  }
  const payload = (await res.json()) as { messages?: IrisMessageRecord[] };
  const messages = Array.isArray(payload.messages) ? payload.messages : [];
  const complete = messages.find(
    (m) =>
      m.status === "complete" &&
      typeof m.message === "string" &&
      m.message.startsWith("0x") &&
      typeof m.attestation === "string" &&
      m.attestation.startsWith("0x"),
  );

  return {
    ready: Boolean(complete),
    sourceDomain,
    transactionHash: transactionHash as `0x${string}`,
    environment: env,
    endpoint,
    messages,
    receiveMessageCalldata:
      complete && complete.message && complete.attestation
        ? encodeReceiveMessageCalldata(complete.message, complete.attestation)
        : null,
  };
}
