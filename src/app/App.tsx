import { useEffect, useState } from "react";
import { useActiveWorkout } from "../data/hooks";
import { Icon, ToastHost } from "../ui";
import { ResumeBar } from "../features/training/ResumeBar";
import TodayScreen from "../features/today/TodayScreen";
import FoodScreen from "../features/food/FoodScreen";
import TrainScreen from "../features/training/TrainScreen";
import ProgressScreen from "../features/progress/ProgressScreen";
import SettingsScreen from "../features/settings/SettingsScreen";
import { captureStravaRedirect } from "../features/training/runs/stravaRedirect";
import { hashFor, routeFromHash, TABS, type Route } from "./routes";

// Strava's approval can land on the app itself (iPhone Home Screen apps); pick the code up before routing.
const fromStrava = captureStravaRedirect();

const readHash = (): Route => routeFromHash(location.hash.slice(1));

export default function App() {
  const [route, setRoute] = useState<Route>(() => (fromStrava ? "train" : readHash()));
  const active = useActiveWorkout();
  // During a workout, Train becomes a focus screen with its own dock instead of the tab bar.
  // "Minimize" steps out to the normal app; a resume bar brings you back.
  const [minimized, setMinimized] = useState(false);
  useEffect(() => { setMinimized(false); }, [active?.id]);
  const focus = route === "train" && !!active && !minimized;
  useEffect(() => {
    const on = () => setRoute(readHash());
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const go = (r: Route) => {
    if (r !== route) location.hash = hashFor(r);
    window.scrollTo(0, 0);
  };
  const resume = () => { setMinimized(false); go("train"); };

  return (
    <div className={`app${active && minimized ? " resuming" : ""}`}>
      {route === "today" && <TodayScreen go={go} />}
      {route === "food" && <FoodScreen />}
      {route === "train" && <TrainScreen minimized={minimized} onMinimize={() => { setMinimized(true); window.scrollTo(0, 0); }} onResume={resume} />}
      {route === "progress" && <ProgressScreen />}
      {route === "settings" && <SettingsScreen go={go} />}
      {!focus && <div className="tabbar">
        {active && minimized && <ResumeBar workout={active} onResume={resume} />}
        <nav aria-label="Main">
          {TABS.map((t) => (
            <button key={t.id} type="button" aria-current={route === t.id ? "page" : undefined} onClick={() => (t.id === "train" && active ? resume() : go(t.id))}>
              <Icon name={t.icon} />
              {t.label}
            </button>
          ))}
        </nav>
      </div>}
      <ToastHost />
    </div>
  );
}
