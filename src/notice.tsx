import { useEffect, useState } from "react";
import "./notice.css";

// In-page notices in place of alert(): they keep the work visible and can
// offer the next step (try again, save a backup) right where the problem shows.
export type Notice = {
  id: number;
  text: string;
  tone: "error" | "info";
  action?: { label: string; run: () => void };
};
let items: Notice[] = [],
  next = 1;
const listeners = new Set<(n: Notice[]) => void>();
function publish(list: Notice[]) {
  items = list;
  listeners.forEach((f) => f(items));
}
export function dismiss(id: number) {
  publish(items.filter((n) => n.id !== id));
}
export function notify(
  text: string,
  options: { tone?: Notice["tone"]; action?: Notice["action"] } = {},
) {
  const n: Notice = { id: next++, text, tone: options.tone ?? "error" };
  if (options.action) n.action = options.action;
  // The same message twice replaces the older one; at most three stay.
  publish([...items.filter((x) => x.text !== text), n].slice(-3));
  // Information fades on its own; problems stay until read.
  if (n.tone === "info") setTimeout(() => dismiss(n.id), 6000);
  return n.id;
}
export function Notices() {
  const [list, set] = useState(items);
  useEffect(() => {
    listeners.add(set);
    return () => void listeners.delete(set);
  }, []);
  if (!list.length) return null;
  return (
    <div className="notices">
      {list.map((n) => (
        <div
          key={n.id}
          className={"notice " + n.tone}
          role={n.tone === "error" ? "alert" : "status"}
        >
          <p>{n.text}</p>
          <div>
            {n.action && (
              <button
                onClick={() => {
                  dismiss(n.id);
                  n.action!.run();
                }}
              >
                {n.action.label}
              </button>
            )}
            <button aria-label="알림 닫기" onClick={() => dismiss(n.id)}>
              ×
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
