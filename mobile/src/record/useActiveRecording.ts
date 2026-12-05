import { useEffect, useState } from "react";
import {
  getActiveRecording,
  onRecording,
  type ActiveRecording,
} from "./recorder";

// The walk, run, hike or ride being recorded right now, or null, with a
// tick every second while one is going so a clock drawn from it runs.
export function useActiveRecording(): ActiveRecording | null {
  const [active, setActive] = useState<ActiveRecording | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    let live = true;
    getActiveRecording().then((r) => live && setActive(r));
    const off = onRecording((r) => live && setActive(r));
    return () => {
      live = false;
      off();
    };
  }, []);
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => tick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [active]);
  return active;
}
