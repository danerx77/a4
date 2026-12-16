import { useSyncExternalStore } from "react";

/** Navigation tools of the left tool bar: arrow (select / text selection), hand (drag the page) and magnifier (click = zoom in). */
export type ViewTool = "select" | "hand" | "zoom";

let tool: ViewTool = "select";
const listeners = new Set<() => void>();

export function setViewTool(t: ViewTool) {
  if (t === tool) return;
  tool = t;
  listeners.forEach((l) => l());
}

export function useViewTool(): ViewTool {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => tool,
  );
}
