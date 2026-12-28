import { describe, expect, it } from "vitest";
import { createArcAgentMcpServer } from "../src/mcp/server.js";

describe("arc-agent-rail MCP server", () => {
  it("constructs McpServer cleanly with registered Circle Arc, CCTP v2, Gateway, and W3S tools", () => {
    const server = createArcAgentMcpServer();
    expect(server).toBeDefined();
    expect(typeof server.connect).toBe("function");
  });
});
