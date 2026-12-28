export type CircleEnvironment = "testnet" | "mainnet";

export interface CircleChainConfig {
  key: string;
  name: string;
  environment: CircleEnvironment;
  chainId: number;
  caip2: string;
  cctpDomain: number;
  rpcUrl: string;
  fallbackRpcUrls: readonly string[];
  explorerUrl: string;
  usdcAddress: `0x${string}`;
  usdcEip712Name: string;
  usdcEip712Version: string;
  nativeGasIsUsdc: boolean;
  tokenMessengerV2: `0x${string}`;
  messageTransmitterV2: `0x${string}`;
  tokenMinterV2?: `0x${string}`;
  gatewayWallet?: `0x${string}`;
}

export const ARC_TESTNET_CHAIN_ID = 5042002;
export const ARC_CCTP_DOMAIN = 26;

export const CIRCLE_APIS = {
  irisTestnet: "https://iris-api-sandbox.circle.com",
  irisMainnet: "https://iris-api.circle.com",
  gatewayTestnet: "https://gateway-api-testnet.circle.com",
  gatewayMainnet: "https://gateway-api.circle.com",
  w3sBase: "https://api.circle.com/v1/w3s",
} as const;

export const CCTP_FINALITY_THRESHOLDS = {
  fast: 1000,
  standard: 2000,
} as const;

export const EIP1967_IMPLEMENTATION_SLOT =
  "0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc" as const;

export const CIRCLE_CHAINS: Record<string, CircleChainConfig> = {
  "arc-testnet": {
    key: "arc-testnet",
    name: "Arc Testnet",
    environment: "testnet",
    chainId: ARC_TESTNET_CHAIN_ID,
    caip2: "eip155:5042002",
    cctpDomain: ARC_CCTP_DOMAIN,
    rpcUrl: "https://rpc.testnet.arc.io",
    fallbackRpcUrls: ["https://rpc.testnet.arc.network"],
    explorerUrl: "https://testnet.arcscan.app",
    usdcAddress: "0x3600000000000000000000000000000000000000",
    usdcEip712Name: "USDC",
    usdcEip712Version: "2",
    nativeGasIsUsdc: true,
    tokenMessengerV2: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
    messageTransmitterV2: "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275",
    tokenMinterV2: "0xb43db544E2c27092c107639Ad201b3dEfAbcF192",
    gatewayWallet: "0x0077777d7EBA4688BDeF3E311b846F25870A19B9",
  },
  "base-sepolia": {
    key: "base-sepolia",
    name: "Base Sepolia",
    environment: "testnet",
    chainId: 84532,
    caip2: "eip155:84532",
    cctpDomain: 6,
    rpcUrl: "https://sepolia.base.org",
    fallbackRpcUrls: [],
    explorerUrl: "https://sepolia.basescan.org",
    usdcAddress: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    usdcEip712Name: "USDC",
    usdcEip712Version: "2",
    nativeGasIsUsdc: false,
    tokenMessengerV2: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
    messageTransmitterV2: "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275",
    gatewayWallet: "0x0077777d7EBA4688BDeF3E311b846F25870A19B9",
  },
  "avalanche-fuji": {
    key: "avalanche-fuji",
    name: "Avalanche Fuji",
    environment: "testnet",
    chainId: 43113,
    caip2: "eip155:43113",
    cctpDomain: 1,
    rpcUrl: "https://api.avax-test.network/ext/bc/C/rpc",
    fallbackRpcUrls: [],
    explorerUrl: "https://testnet.snowtrace.io",
    usdcAddress: "0x5425890298aed601595a70AB815c96711a31Bc65",
    usdcEip712Name: "USD Coin",
    usdcEip712Version: "2",
    nativeGasIsUsdc: false,
    tokenMessengerV2: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
    messageTransmitterV2: "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275",
    gatewayWallet: "0x0077777d7EBA4688BDeF3E311b846F25870A19B9",
  },
  "arbitrum-sepolia": {
    key: "arbitrum-sepolia",
    name: "Arbitrum Sepolia",
    environment: "testnet",
    chainId: 421614,
    caip2: "eip155:421614",
    cctpDomain: 3,
    rpcUrl: "https://sepolia-rollup.arbitrum.io/rpc",
    fallbackRpcUrls: [],
    explorerUrl: "https://sepolia.arbiscan.io",
    usdcAddress: "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
    usdcEip712Name: "USD Coin",
    usdcEip712Version: "2",
    nativeGasIsUsdc: false,
    tokenMessengerV2: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
    messageTransmitterV2: "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275",
    gatewayWallet: "0x0077777d7EBA4688BDeF3E311b846F25870A19B9",
  },
  "op-sepolia": {
    key: "op-sepolia",
    name: "OP Sepolia",
    environment: "testnet",
    chainId: 11155420,
    caip2: "eip155:11155420",
    cctpDomain: 2,
    rpcUrl: "https://sepolia.optimism.io",
    fallbackRpcUrls: [],
    explorerUrl: "https://sepolia-optimism.etherscan.io",
    usdcAddress: "0x5fd84259d66Cd46123540766Be93DFE6D43130D7",
    usdcEip712Name: "USDC",
    usdcEip712Version: "2",
    nativeGasIsUsdc: false,
    tokenMessengerV2: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
    messageTransmitterV2: "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275",
    gatewayWallet: "0x0077777d7EBA4688BDeF3E311b846F25870A19B9",
  },
  "ethereum-sepolia": {
    key: "ethereum-sepolia",
    name: "Ethereum Sepolia",
    environment: "testnet",
    chainId: 11155111,
    caip2: "eip155:11155111",
    cctpDomain: 0,
    rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
    fallbackRpcUrls: [],
    explorerUrl: "https://sepolia.etherscan.io",
    usdcAddress: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
    usdcEip712Name: "USDC",
    usdcEip712Version: "2",
    nativeGasIsUsdc: false,
    tokenMessengerV2: "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA",
    messageTransmitterV2: "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275",
    gatewayWallet: "0x0077777d7EBA4688BDeF3E311b846F25870A19B9",
  },
  "base-mainnet": {
    key: "base-mainnet",
    name: "Base Mainnet",
    environment: "mainnet",
    chainId: 8453,
    caip2: "eip155:8453",
    cctpDomain: 6,
    rpcUrl: "https://mainnet.base.org",
    fallbackRpcUrls: [],
    explorerUrl: "https://basescan.org",
    usdcAddress: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    usdcEip712Name: "USD Coin",
    usdcEip712Version: "2",
    nativeGasIsUsdc: false,
    tokenMessengerV2: "0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d",
    messageTransmitterV2: "0x81D40F21F12A8F0E3252Bccb954D722d4c464B64",
  },
  "avalanche-mainnet": {
    key: "avalanche-mainnet",
    name: "Avalanche C-Chain",
    environment: "mainnet",
    chainId: 43114,
    caip2: "eip155:43114",
    cctpDomain: 1,
    rpcUrl: "https://api.avax.network/ext/bc/C/rpc",
    fallbackRpcUrls: [],
    explorerUrl: "https://snowtrace.io",
    usdcAddress: "0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E",
    usdcEip712Name: "USD Coin",
    usdcEip712Version: "2",
    nativeGasIsUsdc: false,
    tokenMessengerV2: "0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d",
    messageTransmitterV2: "0x81D40F21F12A8F0E3252Bccb954D722d4c464B64",
  },
  "ethereum-mainnet": {
    key: "ethereum-mainnet",
    name: "Ethereum Mainnet",
    environment: "mainnet",
    chainId: 1,
    caip2: "eip155:1",
    cctpDomain: 0,
    rpcUrl: "https://ethereum-rpc.publicnode.com",
    fallbackRpcUrls: [],
    explorerUrl: "https://etherscan.io",
    usdcAddress: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    usdcEip712Name: "USD Coin",
    usdcEip712Version: "2",
    nativeGasIsUsdc: false,
    tokenMessengerV2: "0x28b5a0e9C621a5BadaA536219b3a228C8168cf5d",
    messageTransmitterV2: "0x81D40F21F12A8F0E3252Bccb954D722d4c464B64",
  },
};

export function getChainConfig(chainKey: string): CircleChainConfig {
  const cfg = CIRCLE_CHAINS[chainKey];
  if (!cfg) {
    throw new Error(
      `Unsupported chain "${chainKey}". Supported chains: ${Object.keys(CIRCLE_CHAINS).join(", ")}`,
    );
  }
  return cfg;
}
