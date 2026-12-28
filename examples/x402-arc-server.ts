import { createServer } from "node:http";
import { FileReplayStore, withArcX402 } from "../src/gateway/index.js";

const payTo =
  process.env.ARC_PAY_TO ?? "0x0EAa4D0e6776d78DEB6569c05563F45F22c16Db5";
const port = Number(process.env.PORT ?? 8787);

const guardedHandler = withArcX402(
  {
    payTo,
    amountUsdc: "0.001",
    chainKey: "arc-testnet",
    resource: "/api/arc-insight",
    description: "Pay $0.001 USDC via Circle Gateway EIP-3009 nanopayment",
    replayStore: new FileReplayStore(".replay-store.json"),
  },
  async (_req, settlement) =>
    new Response(
      JSON.stringify({
        ok: true,
        network: "eip155:5042002",
        payer: settlement.payer,
        amountUnits: settlement.amountUnits,
        nonce: settlement.nonce,
        insight: "Arc Testnet USDC settlement verified via EIP-3009.",
      }),
      { headers: { "content-type": "application/json" } },
    ),
);

const server = createServer(async (req, res) => {
  const url = `http://localhost:${port}${req.url ?? "/"}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === "string") headers.set(k, v);
  }
  const webReq = new Request(url, { method: req.method ?? "GET", headers });
  const webRes = await guardedHandler(webReq);
  res.writeHead(webRes.status, Object.fromEntries(webRes.headers.entries()));
  res.end(await webRes.text());
});

server.listen(port, () => {
  console.log(`arc-agent-rail x402 server listening on http://localhost:${port}/api/arc-insight`);
});
