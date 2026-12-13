import { useLiveQuery } from "dexie-react-hooks";
import { useState, type CSSProperties } from "react";
import { db, type Exercise, type WorkoutSet } from "../../data/db";
import { addDays, dayKey, parseDay } from "../../lib/dates";
import { fmt } from "../../lib/format";
import { mostReps, rangeBest, REP_RANGES, type RepRangeId, type Session } from "../../lib/progress";
import { MultiLineChart, type Series } from "../../ui";

const RANGES = { "3M": 91, "1Y": 365, All: 100000 } as const;
type Span = keyof typeof RANGES;
const COLORS: Record<RepRangeId, string> = { heavy: "var(--series-1)", medium: "var(--series-2)", light: "var(--series-3)" };

/**
 * Progress for one exercise, shown inside its card during a workout:
 * the best weight you lifted in each rep range (heavy 1–5, medium 6–10, light 11+),
 * so days with different reps are compared fairly. Today's finished sets show live.
 * Bodyweight exercises with no added weight chart most reps in a set instead.
 */
export function ExerciseProgress({ exercise, workoutId, todaySets, unit }: { exercise: Exercise; workoutId: number; todaySets: WorkoutSet[]; unit: string }) {
  const [span, setSpan] = useState<Span>("3M");
  const [hidden, setHidden] = useState<RepRangeId[]>([]);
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

  const today: Session = { date: dayKey(), sets: todaySets.filter((s) => s.done) };
  const from = addDays(dayKey(), -RANGES[span]);
  const past = history.filter((s) => s.date >= from);
  const short = (d: string) => parseDay(d).toLocaleDateString(undefined, { month: "numeric", day: "numeric" });
  const hasToday = today.sets.length > 0;
  const xLabels = [...past.map((s) => short(s.date)), ...(hasToday ? ["Today"] : [])];
  const pad = (vals: (number | null)[]) => (hasToday ? [...vals, null] : vals);

  // Bodyweight with no added weight anywhere: weight lines would be empty, so chart reps.
  const repsMode = exercise.kind === "bodyweight" && [...history, today].every((s) => s.sets.every((x) => !x.weight));

  if (repsMode) {
    const series: Series[] = [{ name: "Most reps", color: COLORS.heavy, values: pad(past.map(mostReps)), live: hasToday ? mostReps(today) : null }];
    const bestBefore = Math.max(0, ...history.map((s) => mostReps(s) || 0));
    const now = mostReps(today) || 0;
    return (
      <div className="ex-progress">
        <Header span={span} setSpan={setSpan} title="Most reps in a set" />
        {xLabels.length ? <MultiLineChart xLabels={xLabels} series={series} height={130} label={`${exercise.name}: most reps in a set per session`} /> : <Empty name={exercise.name} />}
        <span className="small muted">
          {now ? <>Today <span className="num" style={{ color: "var(--success)" }}>{now} reps</span></> : "Today: no sets finished yet"}
          {bestBefore > 0 && <> · best before <span className="num" style={{ color: "var(--fg)" }}>{bestBefore}</span>{now > bestBefore ? <span className="up"> · new best</span> : null}</>}
        </span>
      </div>
    );
  }

  const rows = REP_RANGES.map((r) => {
    const values = past.map((s) => rangeBest(s, r.id));
    const all = history.map((s) => rangeBest(s, r.id)).filter((v): v is number => v != null);
    return { ...r, values, best: all.length ? Math.max(...all) : null, today: rangeBest(today, r.id) };
  });
  const active = rows.filter((r) => r.best != null || r.today != null);
  const series: Series[] = active.filter((r) => !hidden.includes(r.id)).map((r) => ({ name: `${r.label} ${r.reps}`, color: COLORS[r.id], values: pad(r.values), live: hasToday ? r.today : null }));
  const toggle = (id: RepRangeId) => setHidden(hidden.includes(id) ? hidden.filter((x) => x !== id) : [...hidden, id]);

  return (
    <div className="ex-progress">
      {active.length ? (
        <>
          {/* One control row: rep-range switches on the left, time span on the right. */}
          <div className="chart-controls">
            <div className="range-switches" role="group" aria-label="Rep ranges to show (best weight in each)">
              {active.map((r) => {
                const on = !hidden.includes(r.id);
                return (
                  <button key={r.id} type="button" role="switch" aria-checked={on} aria-label={`${r.label}, ${r.reps} reps`} className="mini-switch" onClick={() => toggle(r.id)} style={{ "--c": COLORS[r.id] } as CSSProperties}>
                    <span className="tg" aria-hidden="true" />{r.label}
                  </button>
                );
              })}
            </div>
            <SpanPicker span={span} setSpan={setSpan} />
          </div>
          {series.length ? (
            <MultiLineChart xLabels={xLabels} series={series} unit={` ${unit}`} height={140} label={`${exercise.name}: best weight per session in each rep range${hasToday ? ", with today's sets so far" : ""}`} />
          ) : (
            <span className="small muted">Turn on a rep range to show its line.</span>
          )}
          <TodayNote rows={rows} unit={unit} />
        </>
      ) : (
        <>
          <Header span={span} setSpan={setSpan} title="Best weight by reps" />
          <Empty name={exercise.name} />
        </>
      )}
    </div>
  );
}

function SpanPicker({ span, setSpan }: { span: Span; setSpan: (s: Span) => void }) {
  return <div className="seg">{(Object.keys(RANGES) as Span[]).map((r) => <button key={r} type="button" aria-pressed={span === r} onClick={() => setSpan(r)}>{r}</button>)}</div>;
}

function Header({ span, setSpan, title }: { span: Span; setSpan: (s: Span) => void; title: string }) {
  return (
    <div className="spread">
      <span className="label">{title}</span>
      <SpanPicker span={span} setSpan={setSpan} />
    </div>
  );
}

function Empty({ name }: { name: string }) {
  return <span className="small muted">Finish a set or a past session of {name} to start the chart.</span>;
}

/** One line on how today's sets compare: a new best in a range, or how far off it is. */
function TodayNote({ rows, unit }: { rows: { id: RepRangeId; label: string; reps: string; best: number | null; today: number | null }[]; unit: string }) {
  const done = rows.filter((r) => r.today != null);
  if (!done.length) return <span className="small muted">Today: no sets finished yet. Numbers at the end of each line are your latest best in that range.</span>;
  return (
    <span className="small muted">
      Today:{" "}
      {done.map((r, i) => (
        <span key={r.id}>
          {i > 0 && " · "}
          {r.label.toLowerCase()} <span className="num" style={{ color: "var(--success)" }}>{fmt(r.today!, 1)} {unit}</span>
          {r.best == null ? " (first time in this range)" : r.today! > r.best ? <span className="up"> new best (was {fmt(r.best, 1)})</span> : r.today === r.best ? " ties your best" : <> vs best {fmt(r.best, 1)}</>}
        </span>
      ))}
    </span>
  );
}
