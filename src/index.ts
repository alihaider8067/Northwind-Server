import "./env.js";
import express from "express";
import { mcpAuthRouter, getOAuthProtectedResourceMetadataUrl } from "@modelcontextprotocol/sdk/server/auth/router.js";
import { requireBearerAuth } from "@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { provider, loginRouter } from "./auth.js";
import { isRelated } from "./check.js";
import { answerQuestion, ConfigurationError, createRagMcpServer, requestSchema } from "./rag.js";

const port = Number(process.env.PORT) || 3000;
const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
const baseUrl = vercelUrl
  ? `https://${vercelUrl}`
  : process.env.BASE_URL || process.env.RENDER_EXTERNAL_URL || `http://localhost:${port}`;
const base = new URL(baseUrl);
const mcpUrl = new URL("/mcp", base);

const app = express();
app.set("trust proxy", 1);
app.use(mcpAuthRouter({ provider, issuerUrl: base, resourceServerUrl: mcpUrl }));
app.use(loginRouter);

const auth = requireBearerAuth({
  verifier: provider,
  resourceMetadataUrl: getOAuthProtectedResourceMetadataUrl(mcpUrl),
});

app.post("/guardrail/check", auth, express.json(), async (req, res) => {
  const question = typeof req.body?.question === "string" ? req.body.question.trim() : "";
  const history = Array.isArray(req.body?.history)
    ? req.body.history.filter((item: unknown): item is string => typeof item === "string").slice(-3)
    : [];

  if (!question) {
    res.status(400).json({
      allowed: false,
      message: "Please provide a database question.",
    });
    return;
  }

  const allowed = await isRelated(question, history);
  res.json({
    allowed,
    message: allowed
      ? "The question is allowed."
      : "I can only answer questions about the Northwind database.",
  });
});

app.post("/rag/answer", auth, express.json({ limit: "32kb" }), async (req, res) => {
  const parsed = requestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Provide a question and up to three short history messages." });
    return;
  }

  try {
    res.json(await answerQuestion(parsed.data.question, parsed.data.history));
  } catch (error) {
    console.error("RAG answer failed:", error);
    const status = error instanceof ConfigurationError ? 503 : 502;
    res.status(status).json({
      error: status === 503
        ? "The answer service is not configured."
        : "The question could not be answered right now.",
    });
  }
});

app.post("/mcp", auth, express.json(), async (req, res) => {
  const server = createRagMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => { transport.close(); server.close(); });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});
app.all("/mcp", auth, (_req, res) => { res.status(405).end(); });

app.listen(port, () => console.log(`MCP server: ${mcpUrl.href}`));
