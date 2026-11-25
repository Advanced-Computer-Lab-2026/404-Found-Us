import { useCallback, useMemo, useState } from "react";
import { useLocation, useSearchParams } from "react-router";
import { useDebouncedValue } from "@mantine/hooks";

/** Marks the URL changes made here, so they are not read back as someone else's. */
const OWN_CHANGE = { filterChange: true };

/**
 * A list's search and filters, kept in the page's URL: going back to the list,
 * reloading it or sharing the link keeps them. Every value is a string; a value
 * equal to its default is left out of the URL.
 *
 * The values themselves live in state. The router applies URL changes in a
 * transition, which is too late for a text box: characters typed quickly would
 * be lost if the box showed the URL's value.
 *
 * `applied` follows `filters` after a short pause in typing, for lists that ask
 * the server. `defaults` must be a constant declared outside the component.
 *
 * `filterCount` is how many filters are set, without those named in `uncounted`:
 * the search box and whatever else the page always shows.
 */
export function useFilterParams<Filters extends Record<string, string>>(
    defaults: Filters,
    uncounted: readonly (keyof Filters)[] = ["search"],
) {
    const [params, setParams] = useSearchParams();
    const location = useLocation();

    const fromUrl = useMemo(() => {
        const values: Record<string, string> = {};
        for (const name of Object.keys(defaults)) values[name] = params.get(name) ?? defaults[name];
        return values as Filters;
    }, [defaults, params]);
    const urlKey = JSON.stringify(fromUrl);

    const [filters, setValues] = useState(fromUrl);
    const [seenUrl, setSeenUrl] = useState(urlKey);

    // The URL changed from outside, such as the menu's link to this same page.
    if (urlKey !== seenUrl) {
        setSeenUrl(urlKey);
        const own = (location.state as typeof OWN_CHANGE | null)?.filterChange;
        if (!own) setValues(fromUrl);
    }

    const setFilters = useCallback(
        (changes: Partial<Record<keyof Filters, string | null | undefined>>) => {
            const next: Record<string, string> = { ...filters };
            for (const [name, value] of Object.entries(changes)) {
                next[name] = value || defaults[name];
            }
            setValues(next as Filters);
            setParams(
                (current) => {
                    const written = new URLSearchParams(current);
                    for (const name of Object.keys(defaults)) {
                        if (next[name] === defaults[name]) written.delete(name);
                        else written.set(name, next[name]);
                    }
                    return written;
                },
                { replace: true, state: OWN_CHANGE },
            );
        },
        [defaults, filters, setParams],
    );

    const clear = useCallback(() => setFilters(defaults), [defaults, setFilters]);

    const key = JSON.stringify(filters);
    const [appliedKey] = useDebouncedValue(key, 300);
    const applied = useMemo(() => JSON.parse(appliedKey) as Filters, [appliedKey]);
    const set = Object.keys(defaults).filter((name) => filters[name] !== defaults[name]);
    const active = set.length > 0;
    const filterCount = set.filter((name) => !uncounted.includes(name)).length;

    return { filters, applied, appliedKey, setFilters, clear, active, filterCount };
}
