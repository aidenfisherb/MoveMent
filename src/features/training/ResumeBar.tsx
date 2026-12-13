import type { Workout } from "../../data/db";
import { Icon } from "../../ui";
import { formatDuration } from "./trainingActions";
import { useNow } from "./useNow";

/** Slim "workout in progress" strip shown when you step out of a workout. Tap to go back. */
export function ResumeBar({ workout, onResume, inline }: { workout: Workout; onResume: () => void; inline?: boolean }) {
  const now = useNow();
  return (
    <button type="button" className={`resume-bar${inline ? " inline" : ""}`} onClick={onResume}>
      <span className="pulse" aria-hidden="true" />
      <span className="rb-name">{workout.name}</span>
      <span className="num rb-time">{formatDuration(now - workout.startedAt)}</span>
      <span className="rb-go">Resume<Icon name="right" size={16} /></span>
    </button>
  );
}
