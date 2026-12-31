import { config } from "dotenv";
import pg from "pg";

config({ quiet: true });

const u = new URL(process.env.DATABASE_URL);
const user = process.env.MCP_USER;
const pass = process.env.MCP_PASSWORD ?? "";

console.log("host:", u.hostname);
console.log("database:", u.pathname, "| ssl:", u.searchParams.get("sslmode"));
console.log("db user:", u.username);
console.log("MCP_USER:", JSON.stringify(user), "| password length:", pass.length);

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const r = await db.query("SELECT check_login($1, $2) AS ok", [user, pass]);
console.log("login ok:", r.rows[0].ok);
await db.end();