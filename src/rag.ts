import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerQuestionCheckTool, registerReadOnlyTools } from "./tools.js";

export function createRagMcpServer() {
  const server = new McpServer(
    { name: "northwind-rag", version: "1.0.0" },
    {
      instructions:
        "Before answering, call check_question with the user's exact question. " +
        "If it returns ALLOWED, use the Northwind read-only tools and answer from their results. " +
        "If it returns BLOCKED or CHECK FAILED, stop and reply only with that result. " +
        "Do not answer from general knowledge or web search. This server has no write tools.",
    },
  );

  registerQuestionCheckTool(server);
  registerReadOnlyTools(server);
  return server;
}
