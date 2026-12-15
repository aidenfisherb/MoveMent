/**
 * MoveMent mailbox: a tiny Cloudflare Worker that lets Claude drop meal estimates
 * for MoveMent to pick up. Free tier is plenty (100k requests/day).
 *
 * Doors (all behind the secret key in the URL):
 *   POST /mcp/<KEY>            Claude's connector (MCP over HTTP). Tool: log_food.
 *   GET  /inbox/<KEY>          MoveMent reads waiting meals.
 *   POST /inbox/<KEY>/ack      MoveMent deletes meals it has logged. Body: {"ids": [...]}
 *
 * Setup (Cloudflare dashboard or wrangler):
 *   - KV namespace bound as MAILBOX
 *   - Secret SECRET_KEY: a long random string (the same one goes in the connector link)
 *   - Optional var APP_ORIGIN: the app's address for browser access (default below)
 *
 * Only meal notes are stored, and each expires after 14 days if never collected.
 */

const PROTOCOL_VERSIONS = ["2025-06-18", "2025-03-26", "2024-11-05"];
const MEALS = ["breakfast", "lunch", "dinner", "snack"];
const TTL_SECONDS = 14 * 24 * 3600;

const LOG_FOOD_TOOL = {
  name: "log_food",
  title: "Log food to MoveMent",
  description:
    "Log one or more foods to Aiden's MoveMent food log. Use this after estimating calories and macros for a meal photo or description. " +
    "Send one item per separate food (e.g. a side salad and a plate of chicken and rice are two items; the parts of one dish are one item). " +
    "Items are added to the log automatically on the day they were sent; the user can undo in the app.",
  inputSchema: {
    type: "object",
    properties: {
      items: {
        type: "array",
        minItems: 1,
        maxItems: 20,
        items: {
          type: "object",
          properties: {
            name: { type: "string", description: "Short food name as it should appear in a food log, under 40 characters." },
            serving: { type: "string", description: "The whole portion, e.g. '1 bowl', '2 slices'." },
            grams: { type: "number", description: "Estimated total weight in grams. Omit if you can't judge it." },
            kcal: { type: "number", description: "Calories for the portion." },
            protein: { type: "number", description: "Grams of protein." },
            carbs: { type: "number", description: "Grams of carbohydrate." },
            fat: { type: "number", description: "Grams of fat." }
          },
          required: ["name", "serving", "kcal", "protein", "carbs", "fat"]
        }
      },
      meal: { type: "string", enum: MEALS, description: "Which meal, if the user said or it's obvious. Omit to let the app decide from the time it was sent." }
    },
    required: ["items"]
  }
};

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const cors = corsHeaders(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });

    const [door, key, action] = url.pathname.split("/").filter(Boolean);
    if (!door) return text("MoveMent mailbox is running.", 200, cors);
    if (!env.SECRET_KEY || !key || !safeEqual(key, env.SECRET_KEY)) return text("Not found", 404, cors);

    try {
      if (door === "mcp") return await handleMcp(req, env);
      if (door === "inbox" && req.method === "GET" && !action) return json({ items: await listMeals(env) }, 200, cors);
      if (door === "inbox" && req.method === "POST" && action === "ack") {
        const body = await req.json().catch(() => ({}));
        const ids = Array.isArray(body.ids) ? body.ids.filter((x) => typeof x === "string").slice(0, 100) : [];
        await Promise.all(ids.map((id) => env.MAILBOX.delete(`meal:${id}`)));
        return json({ deleted: ids.length }, 200, cors);
      }
      return text("Not found", 404, cors);
    } catch (e) {
      return json({ error: String(e && e.message || e) }, 500, cors);
    }
  }
};

/* ---------------- MCP (Streamable HTTP, JSON responses) ---------------- */

async function handleMcp(req, env) {
  if (req.method === "GET") return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  if (req.method === "DELETE") return new Response(null, { status: 204 });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  let msg;
  try { msg = await req.json(); } catch { return rpcError(null, -32700, "Parse error"); }
  if (Array.isArray(msg)) return rpcError(null, -32600, "Batches are not supported");
  const { id, method, params } = msg || {};
  // Notifications (no id) just get acknowledged.
  if (id === undefined || id === null) return new Response(null, { status: 202 });

  switch (method) {
    case "initialize": {
      const asked = params && params.protocolVersion;
      return rpcResult(id, {
        protocolVersion: PROTOCOL_VERSIONS.includes(asked) ? asked : PROTOCOL_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "movement-mailbox", title: "MoveMent", version: "1.0.0" },
        instructions: "Use log_food to add estimated foods to Aiden's MoveMent food log. One item per separate food."
      });
    }
    case "ping":
      return rpcResult(id, {});
    case "tools/list":
      return rpcResult(id, { tools: [LOG_FOOD_TOOL] });
    case "tools/call": {
      if (!params || params.name !== "log_food") return rpcError(id, -32602, `Unknown tool: ${params && params.name}`);
      const result = await logFood(env, params.arguments || {});
      return rpcResult(id, result);
    }
    default:
      return rpcError(id, -32601, `Method not found: ${method}`);
  }
}

async function logFood(env, args) {
  const items = Array.isArray(args.items) ? args.items : [];
  const meal = MEALS.includes(args.meal) ? args.meal : null;
  const problems = [];
  const clean = items.slice(0, 20).map((it, i) => {
    const n = (v) => (typeof v === "number" && isFinite(v) && v >= 0 ? Math.round(v * 10) / 10 : null);
    const out = {
      name: String(it && it.name || "").trim().slice(0, 80),
      serving: String(it && it.serving || "1 serving").trim().slice(0, 60),
      grams: n(it && it.grams) || undefined,
      kcal: n(it && it.kcal), protein: n(it && it.protein), carbs: n(it && it.carbs), fat: n(it && it.fat)
    };
    if (!out.name || out.kcal === null) problems.push(`item ${i + 1} needs a name and kcal`);
    return out;
  });
  if (!clean.length || problems.length) {
    return { isError: true, content: [{ type: "text", text: `Nothing was logged: ${problems.join("; ") || "no items"}.` }] };
  }
  const sentAt = Date.now();
  const batch = crypto.randomUUID().slice(0, 8);
  await Promise.all(clean.map((it, i) => {
    const id = `${sentAt}-${batch}-${i}`;
    return env.MAILBOX.put(`meal:${id}`, JSON.stringify({ id, sentAt, meal, ...it }), { expirationTtl: TTL_SECONDS });
  }));
  const total = clean.reduce((a, it) => a + it.kcal, 0);
  const lines = clean.map((it) => `• ${it.name} · ${it.kcal} kcal · ${it.protein}p ${it.carbs}c ${it.fat}f`).join("\n");
  return {
    content: [{ type: "text", text: `Sent ${clean.length} food${clean.length === 1 ? "" : "s"} (${Math.round(total)} kcal) to MoveMent${meal ? ` for ${meal}` : ""}. They'll be added to today's log next time the app opens.\n${lines}` }],
    structuredContent: { logged: clean.length, kcal: Math.round(total), meal }
  };
}

/* ---------------- Inbox ---------------- */

async function listMeals(env) {
  const out = [];
  let cursor;
  do {
    const page = await env.MAILBOX.list({ prefix: "meal:", cursor });
    const values = await Promise.all(page.keys.map((k) => env.MAILBOX.get(k.name, "json")));
    values.forEach((v) => v && out.push(v));
    cursor = page.list_complete ? undefined : page.cursor;
  } while (cursor);
  return out.sort((a, b) => a.sentAt - b.sentAt);
}

/* ---------------- Helpers ---------------- */

function corsHeaders(req, env) {
  const origin = req.headers.get("Origin") || "";
  const allowed = (env.APP_ORIGIN || "https://aidenfisherb.github.io").split(",").map((s) => s.trim());
  const ok = allowed.includes(origin) || /^http:\/\/localhost(:\d+)?$/.test(origin);
  return ok ? { "Access-Control-Allow-Origin": origin, "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", Vary: "Origin" } : {};
}

function safeEqual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

const json = (data, status = 200, headers = {}) => new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...headers } });
const text = (t, status = 200, headers = {}) => new Response(t, { status, headers: { "Content-Type": "text/plain", ...headers } });
const rpcResult = (id, result) => json({ jsonrpc: "2.0", id, result });
const rpcError = (id, code, message) => json({ jsonrpc: "2.0", id, error: { code, message } });
