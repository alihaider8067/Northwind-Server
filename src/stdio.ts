
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createServer, query } from "./tools.js";

const { DATABASE_URL, MCP_USER, MCP_PASSWORD } = process.env;
if (!DATABASE_URL || !MCP_USER || !MCP_PASSWORD) {
  console.error("Login failed: credentials required");
  process.exit(1);
}
const [login] = await query("SELECT check_login($1, $2) AS ok", [MCP_USER, MCP_PASSWORD]);
if (!login.ok) {
  console.error("Login failed: wrong username or password");
  process.exit(1);
}
await createServer().connect(new StdioServerTransport());
