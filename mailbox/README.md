# MoveMent mailbox (Claude connector)

A tiny Cloudflare Worker that lets Claude log meals into MoveMent.

```
Claude app ──log_food──▶ Mailbox (this Worker + KV) ◀──pick up + delete── MoveMent on iPhone
```

- **Claude** connects to `https://<worker>/mcp/<SECRET_KEY>` as a custom connector and gets one tool, `log_food`.
- **MoveMent** reads `GET /inbox/<SECRET_KEY>` whenever it opens, adds the meals to the log on the day they were sent, then calls `POST /inbox/<SECRET_KEY>/ack` to delete them.
- Only meal notes are stored (name, serving, grams, kcal, macros, meal, time sent). Uncollected notes expire after 14 days.
- Cost: Cloudflare's free tier (100,000 requests/day; KV 1,000 writes/day). Personal use is a few dozen a day.

## One-time setup

1. **Cloudflare account:** sign up at cloudflare.com (free plan, no card).
2. **Secret key:** make a long random string, e.g. `openssl rand -hex 24`. Anyone with it can add meals, so treat it like a password.
3. **Deploy**, either way:
   - **Dashboard (no computer tools):** Workers & Pages → Create → Worker → name it `movement-mailbox` → Deploy → Edit code → replace everything with `worker.js` → Deploy. Then Storage & Databases → KV → Create namespace `MAILBOX`. In the Worker's Settings → Bindings, add a KV binding named `MAILBOX` to it. In Settings → Variables and Secrets, add a **Secret** `SECRET_KEY` with your key.
   - **Wrangler (command line):** `npx wrangler kv namespace create MAILBOX`, put the printed id in `wrangler.toml`, `npx wrangler secret put SECRET_KEY`, then `npx wrangler deploy`.
4. **Your connector link** is `https://movement-mailbox.<your-subdomain>.workers.dev/mcp/<SECRET_KEY>`. Opening the Worker's address without the path shows "MoveMent mailbox is running."
5. **Claude:** claude.ai → Settings → Connectors → Add custom connector → name `MoveMent`, URL = your connector link. It's then available in the Claude iPhone app too.
6. **MoveMent:** Settings → Claude connector → paste the same link → Test.
7. **Skill:** upload the updated `skills/movement-food-photo` zip to claude.ai.

## Testing locally

`worker.js` is plain JavaScript with no dependencies. With Node 18+, you can call `default.fetch(new Request(...), env)` directly using an in-memory object for `env.MAILBOX` (`put`, `get`, `delete`, `list`).
