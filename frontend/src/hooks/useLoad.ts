import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { errorMessage } from "../utils/errors.ts";

interface Result<Data> {
    key: string;
    data?: Data;
    error?: string;
}

/**
 * Loads data for a page and loads it again when `key` changes (its filters,
 * usually). An answer that arrives after a newer question is dropped. The
 * previous data stays while the next is on its way, so a list does not blink;
 * `loading` says whether what is shown is still the previous answer.
 */
export function useLoad<Data>(
    load: () => Promise<Data>,
    key = "",
    { enabled = true, fallback }: { enabled?: boolean; fallback?: string } = {},
) {
    const [attempt, setAttempt] = useState(0);
    const [result, setResult] = useState<Result<Data> | null>(null);
    const requestKey = `${key}#${attempt}`;
    const runLoad = useEffectEvent(load);

    useEffect(() => {
        if (!enabled) return;
        let cancelled = false;
        runLoad()
            .then((data) => {
                if (!cancelled) setResult({ key: requestKey, data });
            })
            .catch((error: unknown) => {
                if (!cancelled)
                    setResult({ key: requestKey, error: errorMessage(error, fallback) });
            });
        return () => {
            cancelled = true;
        };
    }, [requestKey, enabled, fallback]);

    const loading = enabled && result?.key !== requestKey;
    const reload = useCallback(() => setAttempt((value) => value + 1), []);

    return {
        data: result?.data ?? null,
        error: loading ? null : (result?.error ?? null),
        loading,
        reload,
    };
}
