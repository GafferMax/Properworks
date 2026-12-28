interface PendingPollOptions {
  /** Resolves to null when the session has ended. */
  fetchCount: () => Promise<number | null>;
  onCount: (count: number) => void;
  isHidden: () => boolean;
  /** Repeats `run` and returns the function that cancels it. */
  schedule: (run: () => Promise<void>) => () => void;
}

export function startPendingPoll({
  fetchCount,
  onCount,
  isHidden,
  schedule,
}: PendingPollOptions) {
  let stopped = false;
  let running = false;
  let cancel = () => {};

  function stop() {
    stopped = true;
    cancel();
  }

  async function check() {
    if (stopped || running || isHidden()) return;
    running = true;
    try {
      const count = await fetchCount();
      if (stopped) return;
      if (count === null) stop();
      else onCount(count);
    } catch {
      // A failed background check keeps the last known count; the next one retries.
    } finally {
      running = false;
    }
  }

  cancel = schedule(check);
  return { check, stop };
}

export function titleWithCount(title: string, count: number): string {
  const base = title.replace(/^\(\d+\) /u, "");
  return count > 0 ? `(${count}) ${base}` : base;
}
