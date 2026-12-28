import {
  createPublicClient,
  fallback,
  formatUnits,
  getAddress,
  http,
  isAddress,
  parseAbi,
  type PublicClient,
} from "viem";
import {
  EIP1967_IMPLEMENTATION_SLOT,
  getChainConfig,
  type CircleChainConfig,
} from "./constants.js";

export type PreflightVerdict = "PASS" | "WARN" | "FAIL";

export interface PreflightFinding {
  code: string;
  severity: "info" | "warn" | "fail";
  message: string;
}

export interface ArcNetworkPreflight {
  verdict: PreflightVerdict;
  chainKey: string;
  expectedChainId: number;
  observedChainId: number | null;
  blockNumber: string | null;
  rpcUrl: string;
  findings: PreflightFinding[];
}

export interface ArcContractPreflight {
  verdict: PreflightVerdict;
  chainKey: string;
  address: string;
  hasBytecode: boolean;
  bytecodeBytes: number;
  isEip1967Proxy: boolean;
  implementationAddress: string | null;
  erc20: {
    name: string | null;
    symbol: string | null;
    decimals: number | null;
  };
  findings: PreflightFinding[];
}

export interface ArcWalletPreflight {
  verdict: PreflightVerdict;
  chainKey: string;
  address: string;
  checksumValid: boolean;
  nativeBalanceFormatted: string;
  nativeUnit: string;
  usdcBalanceFormatted: string;
  gatewayAllowanceFormatted: string | null;
  readyForGas: boolean;
  findings: PreflightFinding[];
}

const ERC20_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function balanceOf(address owner) view returns (uint256)",
  "function allowance(address owner, address spender) view returns (uint256)",
]);

function createClient(cfg: CircleChainConfig, rpcOverride?: string): PublicClient {
  if (rpcOverride) {
    return createPublicClient({
      transport: http(rpcOverride, { timeout: 15_000 }),
    });
  }
  const urls = [cfg.rpcUrl, ...cfg.fallbackRpcUrls];
  const transport =
    urls.length > 1
      ? fallback(urls.map((u) => http(u, { timeout: 15_000 })))
      : http(cfg.rpcUrl, { timeout: 15_000 });
  return createPublicClient({ transport });
}

function summarizeVerdict(findings: PreflightFinding[]): PreflightVerdict {
  if (findings.some((f) => f.severity === "fail")) return "FAIL";
  if (findings.some((f) => f.severity === "warn")) return "WARN";
  return "PASS";
}

function extractAddressFromSlot(slotHex: `0x${string}` | undefined): string | null {
  if (!slotHex || slotHex === "0x" || /^0x0+$/.test(slotHex)) return null;
  const clean = slotHex.replace(/^0x/, "").padStart(64, "0");
  const tail = `0x${clean.slice(24)}`;
  if (/^0x0+$/.test(tail)) return null;
  return getAddress(tail);
}

export async function preflightArcNetwork(
  chainKey = "arc-testnet",
  options?: { rpcUrl?: string; client?: PublicClient },
): Promise<ArcNetworkPreflight> {
  const cfg = getChainConfig(chainKey);
  const rpcUrl = options?.rpcUrl ?? cfg.rpcUrl;
  const client = options?.client ?? createClient(cfg, rpcUrl);
  const findings: PreflightFinding[] = [];

  try {
    const [observedChainId, blockNum] = await Promise.all([
      client.getChainId(),
      client.getBlockNumber(),
    ]);
    if (observedChainId !== cfg.chainId) {
      findings.push({
        code: "CHAIN_ID_MISMATCH",
        severity: "fail",
        message: `Expected chainId ${cfg.chainId} (${cfg.name}), RPC returned ${observedChainId}.`,
      });
    } else {
      findings.push({
        code: "CHAIN_ID_VERIFIED",
        severity: "info",
        message: `Verified ${cfg.name} (chainId ${observedChainId}, CCTP domain ${cfg.cctpDomain}) at block ${blockNum.toString()}.`,
      });
    }
    return {
      verdict: summarizeVerdict(findings),
      chainKey: cfg.key,
      expectedChainId: cfg.chainId,
      observedChainId,
      blockNumber: blockNum.toString(),
      rpcUrl,
      findings,
    };
  } catch (err) {
    findings.push({
      code: "RPC_UNREACHABLE",
      severity: "fail",
      message: `Failed to reach ${rpcUrl}: ${err instanceof Error ? err.message : String(err)}`,
    });
    return {
      verdict: "FAIL",
      chainKey: cfg.key,
      expectedChainId: cfg.chainId,
      observedChainId: null,
      blockNumber: null,
      rpcUrl,
      findings,
    };
  }
}

export async function preflightArcContract(
  address: string,
  chainKey = "arc-testnet",
  options?: { rpcUrl?: string; client?: PublicClient },
): Promise<ArcContractPreflight> {
  const cfg = getChainConfig(chainKey);
  const findings: PreflightFinding[] = [];

  if (!isAddress(address, { strict: false })) {
    findings.push({
      code: "INVALID_ADDRESS",
      severity: "fail",
      message: `Address "${address}" is not a valid 20-byte EVM address.`,
    });
    return {
      verdict: "FAIL",
      chainKey: cfg.key,
      address,
      hasBytecode: false,
      bytecodeBytes: 0,
      isEip1967Proxy: false,
      implementationAddress: null,
      erc20: { name: null, symbol: null, decimals: null },
      findings,
    };
  }

  const checksummed = getAddress(address);
  if (address !== checksummed) {
    findings.push({
      code: "NON_CHECKSUM_ADDRESS",
      severity: "warn",
      message: `Normalized non-EIP-55 address to ${checksummed}.`,
    });
  }

  const client = options?.client ?? createClient(cfg, options?.rpcUrl);
  const code = await client.getCode({ address: checksummed });
  const hasBytecode = Boolean(code && code !== "0x" && code.length > 2);
  const bytecodeBytes = hasBytecode && code ? (code.length - 2) / 2 : 0;

  if (!hasBytecode) {
    findings.push({
      code: "NO_CONTRACT_BYTECODE",
      severity: "fail",
      message: `No deployed bytecode found at ${checksummed} on ${cfg.name}.`,
    });
    return {
      verdict: "FAIL",
      chainKey: cfg.key,
      address: checksummed,
      hasBytecode: false,
      bytecodeBytes: 0,
      isEip1967Proxy: false,
      implementationAddress: null,
      erc20: { name: null, symbol: null, decimals: null },
      findings,
    };
  }

  const implSlot = await client
    .getStorageAt({ address: checksummed, slot: EIP1967_IMPLEMENTATION_SLOT })
    .catch(() => undefined);
  const implementationAddress = extractAddressFromSlot(implSlot);
  const isEip1967Proxy = Boolean(implementationAddress);
  if (isEip1967Proxy) {
    findings.push({
      code: "EIP1967_PROXY_DETECTED",
      severity: "warn",
      message: `Upgradeable EIP-1967 proxy detected pointing to implementation ${implementationAddress}.`,
    });
  }

  const [name, symbol, decimals] = await Promise.all([
    client
      .readContract({ address: checksummed, abi: ERC20_ABI, functionName: "name" })
      .catch(() => null),
    client
      .readContract({ address: checksummed, abi: ERC20_ABI, functionName: "symbol" })
      .catch(() => null),
    client
      .readContract({ address: checksummed, abi: ERC20_ABI, functionName: "decimals" })
      .catch(() => null),
  ]);

  findings.push({
    code: "BYTECODE_VERIFIED",
    severity: "info",
    message: `Contract ${checksummed} has ${bytecodeBytes} bytes deployed on ${cfg.name}.`,
  });

  return {
    verdict: summarizeVerdict(findings),
    chainKey: cfg.key,
    address: checksummed,
    hasBytecode,
    bytecodeBytes,
    isEip1967Proxy,
    implementationAddress,
    erc20: {
      name: typeof name === "string" ? name : null,
      symbol: typeof symbol === "string" ? symbol : null,
      decimals: typeof decimals === "number" ? decimals : null,
    },
    findings,
  };
}

export async function preflightArcWallet(
  address: string,
  chainKey = "arc-testnet",
  options?: { rpcUrl?: string; client?: PublicClient; minNativeGas?: bigint },
): Promise<ArcWalletPreflight> {
  const cfg = getChainConfig(chainKey);
  const findings: PreflightFinding[] = [];

  if (!isAddress(address, { strict: false })) {
    findings.push({
      code: "INVALID_WALLET_ADDRESS",
      severity: "fail",
      message: `Wallet "${address}" is not a valid EVM address.`,
    });
    return {
      verdict: "FAIL",
      chainKey: cfg.key,
      address,
      checksumValid: false,
      nativeBalanceFormatted: "0",
      nativeUnit: cfg.nativeGasIsUsdc ? "USDC" : "NATIVE",
      usdcBalanceFormatted: "0",
      gatewayAllowanceFormatted: null,
      readyForGas: false,
      findings,
    };
  }

  const checksummed = getAddress(address);
  const checksumValid = address === checksummed;
  if (!checksumValid) {
    findings.push({
      code: "NON_CHECKSUM_WALLET",
      severity: "warn",
      message: `Wallet input is not EIP-55 checksummed; canonical form is ${checksummed}.`,
    });
  }

  const client = options?.client ?? createClient(cfg, options?.rpcUrl);
  const minGas = options?.minNativeGas ?? 1_000_000_000_000_000n; // 0.001 native units

  const [nativeBal, usdcBal, gatewayAllowance] = await Promise.all([
    client.getBalance({ address: checksummed }),
    client
      .readContract({
        address: cfg.usdcAddress,
        abi: ERC20_ABI,
        functionName: "balanceOf",
        args: [checksummed],
      })
      .catch(() => 0n),
    cfg.gatewayWallet
      ? client
          .readContract({
            address: cfg.usdcAddress,
            abi: ERC20_ABI,
            functionName: "allowance",
            args: [checksummed, cfg.gatewayWallet],
          })
          .catch(() => null)
      : Promise.resolve(null),
  ]);

  const readyForGas = nativeBal >= minGas;
  if (!readyForGas) {
    findings.push({
      code: "LOW_GAS_BALANCE",
      severity: "warn",
      message: `Native balance (${formatUnits(nativeBal, 18)}) is below minimum gas threshold on ${cfg.name}.`,
    });
  } else {
    findings.push({
      code: "GAS_READY",
      severity: "info",
      message: `Wallet has sufficient gas balance (${formatUnits(nativeBal, 18)}) on ${cfg.name}.`,
    });
  }

  if (usdcBal === 0n) {
    findings.push({
      code: "ZERO_USDC_BALANCE",
      severity: "warn",
      message: `ERC-20 USDC balance is 0 at ${cfg.usdcAddress}. Fund via Circle Testnet Faucet before live settlement.`,
    });
  }

  return {
    verdict: summarizeVerdict(findings),
    chainKey: cfg.key,
    address: checksummed,
    checksumValid,
    nativeBalanceFormatted: formatUnits(nativeBal, 18),
    nativeUnit: cfg.nativeGasIsUsdc ? "USDC" : "ETH/AVAX",
    usdcBalanceFormatted: formatUnits(usdcBal, 6),
    gatewayAllowanceFormatted:
      gatewayAllowance !== null ? formatUnits(gatewayAllowance, 6) : null,
    readyForGas,
    findings,
  };
}
