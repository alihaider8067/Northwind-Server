import { createCipheriv, createDecipheriv, createHash, randomBytes, randomUUID } from "node:crypto";
import type { OAuthServerProvider } from "@modelcontextprotocol/sdk/server/auth/provider.js";
import { InvalidGrantError, InvalidTokenError } from "@modelcontextprotocol/sdk/server/auth/errors.js";
import express from "express";
import { query } from "./tools.js";

const secret = process.env.AUTH_SECRET ?? "";
if (secret.length < 32) throw new Error("AUTH_SECRET must be at least 32 characters");
const key = createHash("sha256").update(secret).digest();
const now = () => Math.floor(Date.now() / 1000);

// Everything is stored in the encrypted token, so it still works after a server restart
function seal(type: string, data: object, seconds: number): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", key, iv);
  const body = JSON.stringify({ ...data, type, exp: now() + seconds, jti: randomUUID() });
  const enc = Buffer.concat([c.update(body, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]).toString("base64url");
}
function open(type: string, token: string): any {
  try {
    const b = Buffer.from(token, "base64url");
    const d = createDecipheriv("aes-256-gcm", key, b.subarray(0, 12), { authTagLength: 16 });
    d.setAuthTag(b.subarray(12, 28));
    const data = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
    return data.type === type && data.exp > now() ? data : null;
  } catch {
    return null;
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const page = (request: string, target: string, error = "") => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Northwind Login</title>
<style>
  * { box-sizing: border-box; }
  body {
    margin: 0;
    min-height: 100vh;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 16px;
    font-family: sans-serif;
    background: #f3f4f6;
    color: #111827;
  }
  .card {
    width: 100%;
    max-width: 360px;
    padding: 28px;
    background: #fff;
    border-radius: 12px;
    box-shadow: 0 8px 24px rgba(0, 0, 0, 0.1);
  }
  h2 { margin: 0 0 12px; text-align: center; }
  .note { font-size: 14px; line-height: 1.5; color: #4b5563; overflow-wrap: anywhere; }
  .error { color: #c00; font-size: 14px; text-align: center; }
  label { display: block; margin: 14px 0 6px; font-size: 14px; font-weight: 600; }
  input, button { width: 100%; padding: 10px 12px; font-size: 16px; border-radius: 8px; }
  input { border: 1px solid #d1d5db; }
  button {
    margin-top: 20px;
    border: 0;
    background: #2563eb;
    color: #fff;
    cursor: pointer;
  }
  button:hover { background: #1d4ed8; }
</style>
</head>
<body>
  <main class="card">
    <h2>Northwind Login</h2>
    <p class="note">After login you will be sent back to <b>${esc(target)}</b>. If this is not your AI client, do not log in.</p>
    ${error ? `<p class="error" role="alert">${esc(error)}</p>` : ""}
    <form method="post" action="/login">
      <input type="hidden" name="request" value="${esc(request)}">

      <label for="username">Username</label>
      <input id="username" name="username" autocomplete="username" required autofocus>

      <label for="password">Password</label>
      <input id="password" name="password" type="password" autocomplete="current-password" required>

      <button type="submit">Login</button>
    </form>
  </main>
</body>
</html>`;
const targetOf = (uri: string) => { const u = new URL(uri); return u.host || u.protocol; };

const used = new Set<string>(); // each authorization code can be used only once

const session = (clientId: string, user: string, refresh: string) => ({
  access_token: seal("access", { clientId, user }, 3600),
  token_type: "bearer",
  expires_in: 3600,
  refresh_token: refresh,
});

export const provider: OAuthServerProvider = {
  clientsStore: {
    getClient(id) {
      const c = open("client", id);
      return c ? { ...c.client, client_id: id } : undefined;
    },
    registerClient(client) {
      return { ...client, client_id: seal("client", { client }, 365 * 86400) };
    },
  },
  async authorize(client, params, res) {
    const request = seal("request", {
      clientId: client.client_id, redirectUri: params.redirectUri,
      challenge: params.codeChallenge, state: params.state,
    }, 600);
    res.type("html").send(page(request, targetOf(params.redirectUri)));
  },
  async challengeForAuthorizationCode(_client, code) {
    const data = open("code", code);
    if (!data) throw new InvalidGrantError("Invalid code");
    return data.challenge;
  },
  async exchangeAuthorizationCode(client, code, _verifier, redirectUri) {
    const data = open("code", code);
    if (!data || data.clientId !== client.client_id || used.has(data.jti) ||
        (redirectUri && redirectUri !== data.redirectUri)) throw new InvalidGrantError("Invalid code");
    used.add(data.jti);
    // log in again after 8 hours
    const refresh = seal("refresh", { clientId: client.client_id, user: data.user }, 8 * 3600);
    return session(client.client_id, data.user, refresh);
  },
  async exchangeRefreshToken(client, token) {
    const data = open("refresh", token);
    if (!data || data.clientId !== client.client_id) throw new InvalidGrantError("Login again");
    return session(client.client_id, data.user, token);
  },
  async verifyAccessToken(token) {
    const data = open("access", token);
    if (!data) throw new InvalidTokenError("Login required");
    return { token, clientId: data.clientId, scopes: [], expiresAt: data.exp, extra: { user: data.user } };
  },
};

const attempts = new Map<string, { count: number; until: number }>();
export const loginRouter = express.Router();
loginRouter.post("/login", express.urlencoded({ extended: false }), async (req, res) => {
  const { request = "", username = "", password = "" } = req.body ?? {};
  const r = open("request", String(request));
  if (!r) { res.status(400).send("Login expired. Connect again from your AI client."); return; }
  const ip = req.ip ?? "";
  let a = attempts.get(ip);
  if (!a || a.until < now()) attempts.set(ip, (a = { count: 0, until: now() + 900 }));
  if (++a.count > 10) { res.status(429).send("Too many attempts. Try again in 15 minutes."); return; }
  try {
    const [row] = await query("SELECT check_login($1, $2) AS ok", [String(username), String(password)]);
    if (!row.ok) {
      res.status(401).send(page(String(request), targetOf(r.redirectUri), "Wrong username or password"));
      return;
    }
  } catch (e) {
    console.error((e as Error).message);
    res.status(500).send("Database error");
    return;
  }
  const url = new URL(r.redirectUri);
  url.searchParams.set("code", seal("code", {
    clientId: r.clientId, redirectUri: r.redirectUri, challenge: r.challenge, user: username,
  }, 120));
  if (r.state) url.searchParams.set("state", r.state);
  res.redirect(302, url.href);
});