/**
 * Client for the MoveMent mailbox (mailbox/worker.js), where Claude drops meal estimates.
 * The connector link looks like https://<name>.workers.dev/mcp/<SECRET_KEY>; the same
 * link goes into Claude's "Add custom connector" box and into MoveMent's settings.
 */

export interface MailboxMeal {
  id: string;
  sentAt: number;
  meal: "breakfast" | "lunch" | "dinner" | "snack" | null;
  name: string;
  serving: string;
  grams?: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export function parseConnectorLink(link: string): { base: string; key: string } | null {
  try {
    const u = new URL(link.trim());
    const m = u.pathname.match(/^\/(?:mcp|inbox)\/([^/]{16,})\/?$/);
    if (u.protocol !== "https:" && !u.hostname.startsWith("localhost")) return null;
    return m ? { base: u.origin, key: m[1] } : null;
  } catch {
    return null;
  }
}

export async function fetchMailbox(link: string): Promise<MailboxMeal[]> {
  const c = parseConnectorLink(link);
  if (!c) throw new Error("That doesn't look like a connector link. It should end in /mcp/ followed by your key.");
  let r: Response;
  try {
    r = await fetch(`${c.base}/inbox/${c.key}`, { cache: "no-store" });
  } catch {
    throw new Error("Couldn't reach the mailbox. Check your connection.");
  }
  if (r.status === 404) throw new Error("The mailbox didn't recognize this link. Check the key at the end.");
  if (!r.ok) throw new Error(`The mailbox returned an error (${r.status}).`);
  const j = await r.json();
  return Array.isArray(j.items) ? j.items : [];
}

export async function ackMailbox(link: string, ids: string[]) {
  const c = parseConnectorLink(link);
  if (!c || !ids.length) return;
  await fetch(`${c.base}/inbox/${c.key}/ack`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) });
}

/** Window event that asks the app to pick up Claude's meals now (e.g. from Settings). */
export const CLAUDE_SYNC_EVENT = "movement:sync-claude";
