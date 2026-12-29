'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiClientError, apiFetch } from './api';

export interface UseApiResult<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
  setData: (updater: T | ((current: T | null) => T | null)) => void;
}

/**
 * Small data-fetching hook for client pages. Fetches `path` (null = don't
 * fetch yet), exposes loading/error state and a `reload` function, and
 * ignores responses from superseded requests.
 */
export function useApi<T>(path: string | null): UseApiResult<T> {
  const [data, setDataState] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(Boolean(path));
  const [nonce, setNonce] = useState(0);
  const requestId = useRef(0);

  useEffect(() => {
    if (!path) {
      setLoading(false);
      return;
    }
    const current = ++requestId.current;
    let active = true;
    setLoading(true);
    setError(null);
    apiFetch<T>(path)
      .then((result) => {
        if (!active || current !== requestId.current) return;
        setDataState(result);
      })
      .catch((err: unknown) => {
        if (!active || current !== requestId.current) return;
        setError(err instanceof ApiClientError ? err.message : 'We could not load this data. Please try again.');
      })
      .finally(() => {
        if (active && current === requestId.current) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [path, nonce]);

  const reload = useCallback(() => setNonce((value) => value + 1), []);
  const setData = useCallback((updater: T | ((current: T | null) => T | null)) => {
    setDataState((current) => (typeof updater === 'function' ? (updater as (c: T | null) => T | null)(current) : updater));
  }, []);

  return { data, error, loading, reload, setData };
}
