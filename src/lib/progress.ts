import { e1rm } from "./strength";

/** One past session of an exercise: its date and the sets you finished. */
export interface Session { date: string; sets: { weight?: number; reps?: number }[] }

/** Estimated 1-rep max for the session: the best set by the Epley formula. */
export function sessionE1rm(s: Session) {
  return Math.max(0, ...s.sets.map((x) => e1rm(x.weight || 0, x.reps || 0)));
}
