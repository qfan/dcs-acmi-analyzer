/**
 * "Retry the misses" for the card drills: the cards answered wrong in a set can be run again
 * straight away, as a short set of their own. Retries are practice only, so drills don't record
 * them in progress or bests.
 */
import { useCallback, useRef, useState } from "react";

export interface Retry<C> {
  /** The cards being retried, or null during an ordinary set. */
  queue: readonly C[] | null;
  /** Notes a card answered wrong in the current set. */
  miss: (card: C) => void;
  /** Cards missed so far in the current set. */
  missed: () => number;
  /** Starts a retry of the cards missed in the set just finished; returns them. */
  start: () => readonly C[];
  /** Back to ordinary sets. */
  stop: () => void;
}

export function useRetry<C>(): Retry<C> {
  const missedRef = useRef<C[]>([]);
  const [queue, setQueue] = useState<readonly C[] | null>(null);
  const miss = useCallback((c: C) => {
    missedRef.current.push(c);
  }, []);
  const missed = useCallback(() => missedRef.current.length, []);
  const start = useCallback(() => {
    const q = missedRef.current;
    missedRef.current = [];
    setQueue(q);
    return q;
  }, []);
  const stop = useCallback(() => {
    missedRef.current = [];
    setQueue(null);
  }, []);
  return { queue, miss, missed, start, stop };
}

/** How a seeded drill regenerates one item exactly: its seed and the sub-case weights it was drawn with. */
export interface Replay {
  seed: number;
  weights: number[];
}
