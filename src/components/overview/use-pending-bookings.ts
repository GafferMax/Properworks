import { useCallback, useEffect, useRef, useState } from "react";

import { startPendingPoll, titleWithCount } from "./pending-poll";

const CHECK_INTERVAL_MS = 60_000;

/**
 * Uses its own request instead of `osFetch`: a background check must never send
 * someone who is typing to the login screen. Their next real action does that.
 */
async function fetchPendingCount(): Promise<number | null> {
  const res = await fetch("/api/os/bookings/pending-count", {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (res.status === 401) return null;
  if (!res.ok) throw new Error(`Pending count failed: ${res.status}`);
  const body: { pendingCount: number } = await res.json();
  return body.pendingCount;
}

/** Counts booking requests waiting for an answer and shows them in the tab title. */
export function usePendingBookings(enabled: boolean) {
  const [count, setCount] = useState(0);
  const checkRef = useRef<() => Promise<void>>(async () => {});

  useEffect(() => {
    if (!enabled) return;
    const poll = startPendingPoll({
      fetchCount: fetchPendingCount,
      onCount: setCount,
      isHidden: () => document.visibilityState === "hidden",
      schedule: (run) => {
        const timer = window.setInterval(() => void run(), CHECK_INTERVAL_MS);
        return () => window.clearInterval(timer);
      },
    });
    const onVisible = () => void poll.check();
    checkRef.current = poll.check;
    document.addEventListener("visibilitychange", onVisible);
    void poll.check();
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      checkRef.current = async () => {};
      poll.stop();
      setCount(0);
    };
  }, [enabled]);

  useEffect(() => {
    document.title = titleWithCount(document.title, count);
  }, [count]);

  const check = useCallback(() => void checkRef.current(), []);
  return { count, check };
}
