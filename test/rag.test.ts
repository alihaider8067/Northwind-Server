import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";

test("RAG blocks irrelevant questions and answers relevant ones through read-only MCP tools", async () => {
  const env = {
    LLM_BASE_URL: process.env.LLM_BASE_URL,
    LLM_API_KEY: process.env.LLM_API_KEY,
    LLM_MODEL: process.env.LLM_MODEL,
    ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY,
    ANTHROPIC_MODEL: process.env.ANTHROPIC_MODEL,
  };
  process.env.LLM_BASE_URL = "https://guardrail.test/v1";
  process.env.LLM_API_KEY = "test-key";
  process.env.LLM_MODEL = "guardrail-test";
  process.env.ANTHROPIC_API_KEY = "test-key";
  process.env.ANTHROPIC_MODEL = "claude-test";

  const originalFetch = globalThis.fetch;
  const poolModule = await import("../src/tools.ts");
  const originalPoolQuery = Object.getOwnPropertyDescriptor(poolModule.pool, "query");
  const urls: string[] = [];
  const claudeRequests: Array<Record<string, unknown>> = [];
  let guardrailDecision = "NO";

  globalThis.fetch = async (input, init) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    urls.push(url);

    if (url === "https://guardrail.test/v1/chat/completions") {
      return new Response(JSON.stringify({
        choices: [{ message: { content: guardrailDecision } }],
      }), { status: 200, headers: { "Content-Type": "application/json" } });
    }

    assert.equal(url, "https://api.anthropic.com/v1/messages");
    const request = JSON.parse(String(init?.body)) as Record<string, unknown>;
    claudeRequests.push(request);
    const content = claudeRequests.length === 1
      ? [{ type: "tool_use", id: "tool-1", name: "get_schema", input: {} }]
      : [{ type: "text", text: "The Northwind database includes products." }];
    return new Response(JSON.stringify({
      content,
      stop_reason: claudeRequests.length === 1 ? "tool_use" : "end_turn",
    }), { status: 200, headers: { "Content-Type": "application/json" } });
  };

  Object.defineProperty(poolModule.pool, "query", {
    configurable: true,
    value: async () => ({ rows: [{ table_name: "products", columns: "product_name, unit_price" }] }),
  });

  try {
    const { answerQuestion, createRagMcpServer } = await import("../src/rag.ts");
    const blocked = await answerQuestion("RAG kya hota hai?");
    assert.equal(blocked.allowed, false);
    assert.equal(urls.length, 1);
    assert.equal(claudeRequests.length, 0);

    const ragServer = createRagMcpServer();
    const ragClient = new Client({ name: "test-client", version: "1.0.0" });
    const [serverTransport, clientTransport] = InMemoryTransport.createLinkedPair();
    await ragServer.connect(serverTransport);
    await ragClient.connect(clientTransport);
    try {
      const tools = await ragClient.listTools();
      assert.deepEqual(tools.tools.map(tool => tool.name), ["rag_answer"]);

      const blockedByMcp = await ragClient.callTool({
        name: "rag_answer",
        arguments: { question: "RAG kya hota hai?" },
      });
      assert.equal(blockedByMcp.content[0]?.type === "text" && blockedByMcp.content[0].text,
        "I can only answer questions about the Northwind database.");

      guardrailDecision = "YES";
      const allowedByMcp = await ragClient.callTool({
        name: "rag_answer",
        arguments: { question: "List the Northwind database tables." },
      });
      assert.equal(allowedByMcp.content[0]?.type === "text" && allowedByMcp.content[0].text,
        "The Northwind database includes products.");
    } finally {
      await Promise.allSettled([ragClient.close(), ragServer.close()]);
    }

    assert.equal(urls.filter(url => url === "https://guardrail.test/v1/chat/completions").length, 3);
    assert.equal(urls.filter(url => url === "https://api.anthropic.com/v1/messages").length, 2);

    const claudeTools = claudeRequests[0].tools as Array<{ name: string }>;
    assert.deepEqual(claudeTools.map(tool => tool.name), [
      "get_schema",
      "run_select",
      "customer_history",
      "top_products",
      "find_product",
      "semantic_search",
    ]);
    assert.deepEqual(claudeRequests[0].tool_choice, { type: "any" });
    assert.deepEqual(claudeRequests[1].tool_choice, { type: "auto" });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalPoolQuery) Object.defineProperty(poolModule.pool, "query", originalPoolQuery);
    else Reflect.deleteProperty(poolModule.pool, "query");
    for (const [name, value] of Object.entries(env)) {
      if (value === undefined) delete process.env[name];
      else process.env[name] = value;
    }
  }
});
