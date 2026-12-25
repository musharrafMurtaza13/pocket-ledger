'use client';
import { useCallback, useEffect, useState } from 'react';

export type Loaded<T> = { data: T | null; error: string | null; reload: () => void };

/** Loads on mount and whenever `key` changes. An answer to an older key is ignored. */
export function useLoad<T>(key: string, load: () => Promise<T>): Loaded<T> {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null }>({ key, data: null, error: null });
  const [round, setRound] = useState(0);

  useEffect(() => {
    let current = true;
    load().then(
      (data) => current && setState({ key, data, error: null }),
      (e: Error) => current && setState({ key, data: null, error: e.message }),
    );
    return () => {
      current = false;
    };
    // `key` stands for everything `load` depends on.
  }, [key, round]);

  const reload = useCallback(() => setRound((r) => r + 1), []);
  return state.key === key ? { data: state.data, error: state.error, reload } : { data: null, error: null, reload };
}
