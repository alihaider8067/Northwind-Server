import { readFileSync } from "node:fs";
import pg from "pg";

const db = new pg.Client({ connectionString: process.env.OWNER_URL });
await db.connect();
await db.query(readFileSync("northwind.sql", "utf8"));
const r = await db.query("SELECT COUNT(*) FROM public.customers");
console.log("Customers:", r.rows[0].count);
await db.end();