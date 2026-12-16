import { db, type Food, type Meal } from "../../data/db";
import { getSettings, saveSetting } from "../../data/settings";
import { dayKey } from "../../lib/dates";
import { ackMailbox, fetchMailbox } from "../../lib/mailbox";
import { createFood, logFood } from "./foodActions";

/** Meal for a time of day, used when Claude didn't say which meal. */
function mealAt(ts: number): Meal {
  const h = new Date(ts).getHours();
  return h < 11 ? "breakfast" : h < 15 ? "lunch" : h < 21 ? "dinner" : "snack";
}

let syncing: Promise<SyncResult> | null = null;
export interface SyncResult { logIds: number[]; names: string[]; kcal: number }

/**
 * Pick up meals Claude sent through the connector and add them straight to the log,
 * on the day each was sent. Then tell the mailbox to delete them. Safe to call often:
 * runs one at a time and never logs the same meal twice.
 */
export function syncFromClaude(): Promise<SyncResult> {
  if (!syncing) syncing = run().finally(() => { syncing = null; });
  return syncing;
}

async function run(): Promise<SyncResult> {
  const s = await getSettings();
  const empty = { logIds: [], names: [], kcal: 0 };
  if (!s.connectorLink) return empty;
  const items = await fetchMailbox(s.connectorLink);
  const seen = new Set(s.claudeSeenIds || []);
  const fresh = items.filter((m) => !seen.has(m.id));
  const now = Date.now();
  const result: SyncResult = { logIds: [], names: [], kcal: 0 };
  for (const m of fresh) {
    const servingG = m.grams && m.grams > 0 ? m.grams : 100;
    const k = 100 / servingG;
    const food: Food = {
      name: m.name, source: "custom", ai: true,
      per100: { kcal: m.kcal * k, p: m.protein * k, c: m.carbs * k, f: m.fat * k },
      servingG, servingLabel: m.serving || "1 serving"
    };
    const saved = await createFood(food);
    const id = await logFood(saved, servingG, m.meal || mealAt(m.sentAt), dayKey(new Date(m.sentAt)), { fromClaude: now });
    result.logIds.push(id as number);
    result.names.push(m.name);
    result.kcal += m.kcal;
    seen.add(m.id);
  }
  // Remember what we've logged (in case deleting from the mailbox fails), then clear the mailbox.
  await saveSetting("claudeSeenIds", [...seen].slice(-300));
  await saveSetting("claudeLastSync", now);
  await ackMailbox(s.connectorLink, items.map((m) => m.id)).catch(() => {});
  return result;
}

/** Undo a sync: remove the entries it added. */
export function undoClaudeSync(logIds: number[]) {
  return db.foodLogs.bulkDelete(logIds);
}

export function saveConnectorLink(link: string) {
  return saveSetting("connectorLink", link.trim() || undefined);
}
