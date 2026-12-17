import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, isCancelled } from './client';

export type QueryState<T> = {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  refreshing: boolean;
  /** Re-runs the load; `refresh` keeps current data visible while it runs. */
  reload: (mode?: 'refresh') => void;
  setData: (update: T | ((previous: T | undefined) => T)) => void;
};

/**
 * Loads data for a screen. A newer load or unmount discards older results,
 * and cancellations (tenant switch, unmount) are never shown as errors.
 */
export function useQuery<T>(load: (signal: AbortSignal) => Promise<T>, deps: ReadonlyArray<unknown>): QueryState<T> {
  const [data, setDataState] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [attempt, setAttempt] = useState<{ n: number; mode?: 'refresh' }>({ n: 0 });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const loader = useCallback(load, deps);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    if (attempt.mode === 'refresh') setRefreshing(true); else setLoading(true);
    setError(null);
    loader(controller.signal).then(value => {
      if (active) setDataState(value);
    }).catch(failure => {
      if (active && !isCancelled(failure)) setError(failure);
    }).finally(() => {
      if (active) { setLoading(false); setRefreshing(false); }
    });
    return () => { active = false; controller.abort(); };
  }, [loader, attempt]);

  const reload = useCallback((mode?: 'refresh') => setAttempt(previous => ({ n: previous.n + 1, mode })), []);
  const setData = useCallback((update: T | ((previous: T | undefined) => T)) => {
    setDataState(previous => (typeof update === 'function' ? (update as (p: T | undefined) => T)(previous) : update));
  }, []);
  return { data, error, loading, refreshing, reload, setData };
}

export type ActionState = {
  busy: boolean;
  error: unknown;
  /** Runs `action` unless one is already running; returns its result or `undefined` on failure. */
  run: <R>(action: () => Promise<R>) => Promise<R | undefined>;
  clearError: () => void;
};

/** Guards a write: no duplicate submissions, busy state restored in `finally`, failures kept for display. */
export function useAction(): ActionState {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const running = useRef(false);
  const mounted = useRef(true);
  useEffect(() => () => { mounted.current = false; }, []);
  const run = useCallback(async <R,>(action: () => Promise<R>) => {
    if (running.current) return undefined;
    running.current = true;
    setBusy(true); setError(null);
    try {
      return await action();
    } catch (failure) {
      if (mounted.current && !isCancelled(failure)) setError(failure);
      return undefined;
    } finally {
      running.current = false;
      if (mounted.current) setBusy(false);
    }
  }, []);
  const clearError = useCallback(() => setError(null), []);
  return { busy, error, run, clearError };
}

/** Translation key for a failure; server field messages are shown separately next to fields. */
export function errorKey(error: unknown): string {
  if (!(error instanceof ApiError)) return 'errors.generic';
  if (error.kind === 'network' || error.kind === 'timeout') return 'errors.network';
  if (error.kind === 'contract') return 'errors.contract';
  if (error.status === 401) return 'errors.session';
  if (error.status === 403) return 'errors.forbidden';
  if (error.status === 404) return 'errors.notFound';
  if (error.status === 422) return 'errors.validation';
  if (error.status === 409) return 'errors.conflict';
  if (error.status === 429) return 'errors.rateLimited';
  return 'errors.generic';
}
