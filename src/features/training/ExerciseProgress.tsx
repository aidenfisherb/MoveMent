import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { db, type Exercise, type WorkoutSet } from "../../data/db";
import { addDays, dayKey, parseDay } from "../../lib/dates";
import { fmt } from "../../lib/format";
import { sessionE1rm, type Session } from "../../lib/progress";
import { LineChart } from "../../ui";

const RANGES = { "3M": 91, "1Y": 365, All: 100000 } as const;
type Range = keyof typeof RANGES;

/**
 * Progress chart for one exercise, shown inside its card during a workout.
 * Past sessions are solid; today's finished sets show as a live dashed point.
 */
export function ExerciseProgress({ exercise, workoutId, todaySets, unit }: { exercise: Exercise; workoutId: number; todaySets: WorkoutSet[]; unit: string }) {
  const [range, setRange] = useState<Range>("3M");
  const history = useLiveQuery(async () => {
    const sets = await db.sets.where("exerciseId").equals(exercise.id!).filter((s) => s.done && s.workoutId !== workoutId).toArray();
    const workouts = await db.workouts.where("id").anyOf([...new Set(sets.map((s) => s.workoutId))]).toArray();
    const date = new Map(workouts.filter((w) => w.finishedAt).map((w) => [w.id!, w.date]));
    const byWorkout = new Map<number, Session>();
    sets.forEach((s) => {
      const d = date.get(s.workoutId);
      if (!d) return;
      if (!byWorkout.has(s.workoutId)) byWorkout.set(s.workoutId, { date: d, sets: [] });
      byWorkout.get(s.workoutId)!.sets.push(s);
    });
    return [...byWorkout.values()].sort((a, b) => a.date.localeCompare(b.date));
  }, [exercise.id, workoutId], [] as Session[]);

  const from = addDays(dayKey(), -RANGES[range]);
  const past = history.filter((s) => s.date >= from).map((s) => ({ date: s.date, v: sessionE1rm(s) })).filter((p) => p.v > 0);
  const bestBefore = Math.max(0, ...history.map(sessionE1rm));
  const today = sessionE1rm({ date: dayKey(), sets: todaySets.filter((s) => s.done) });
  const short = (d: string) => parseDay(d).toLocaleDateString(undefined, { month: "numeric", day: "numeric" });
  const data = [...past.map((p) => ({ x: short(p.date), y: Math.round(p.v) })), ...(today ? [{ x: "Today", y: Math.round(today) }] : [])];

  return (
    <div className="ex-progress">
      <div className="spread">
        <span className="label">Est. 1-rep max</span>
        <div className="seg">{(Object.keys(RANGES) as Range[]).map((r) => <button key={r} type="button" aria-pressed={range === r} onClick={() => setRange(r)}>{r}</button>)}</div>
      </div>
      {data.length ? (
        <LineChart data={data} unit={` ${unit}`} height={130} live={!!today} label={`${exercise.name} estimated 1-rep max per session${today ? ", with today's sets so far" : ""}`} />
      ) : (
        <span className="small muted">Finish a set or a past session of {exercise.name} to start the chart.</span>
      )}
      <span className="small muted">
        {today ? <>Today so far <span className="num" style={{ color: "var(--success)" }}>{fmt(today)} {unit}</span></> : "Today: no sets finished yet"}
        {bestBefore > 0 && <> · best before <span className="num" style={{ color: "var(--fg)" }}>{fmt(bestBefore)} {unit}</span>{today > bestBefore ? <span className="up"> · new best</span> : null}</>}
      </span>
    </div>
  );
}
