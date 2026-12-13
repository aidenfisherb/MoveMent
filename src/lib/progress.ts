import { e1rm } from "./strength";

/** One past session of an exercise: its date and the sets you finished. */
export interface Session { date: string; sets: { weight?: number; reps?: number }[] }

/** Estimated 1-rep max for the session: the best set by the Epley formula. */
export function sessionE1rm(s: Session) {
  return Math.max(0, ...s.sets.map((x) => e1rm(x.weight || 0, x.reps || 0)));
}

/**
 * Rep ranges for "best weight in each rep range": compare like with like,
 * so a light high-rep day doesn't look like a drop in strength.
 */
export const REP_RANGES = [
  { id: "heavy", label: "Heavy", reps: "1–5", min: 1, max: 5 },
  { id: "medium", label: "Medium", reps: "6–10", min: 6, max: 10 },
  { id: "light", label: "Light", reps: "11+", min: 11, max: Infinity }
] as const;
export type RepRangeId = (typeof REP_RANGES)[number]["id"];

/** Heaviest weight lifted in a rep range that session, or null if no set fell in that range. */
export function rangeBest(s: Session, id: RepRangeId): number | null {
  const r = REP_RANGES.find((x) => x.id === id)!;
  const w = s.sets.filter((x) => (x.reps || 0) >= r.min && (x.reps || 0) <= r.max && (x.weight || 0) > 0).map((x) => x.weight!);
  return w.length ? Math.max(...w) : null;
}

/** Most reps in a single set (for bodyweight exercises with no added weight). */
export function mostReps(s: Session): number | null {
  const r = s.sets.map((x) => x.reps || 0).filter((x) => x > 0);
  return r.length ? Math.max(...r) : null;
}
