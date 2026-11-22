import { useMemo, useState } from "react";

export type SortDirection = "asc" | "desc";

/** A column's sort value; null always sorts last. */
export type SortAccessor<T> = (row: T) => string | number | null | undefined;

/**
 * Sorting for the list pages: click a column header to sort by it, click
 * again to reverse. Text compares by locale, numbers and dates numerically.
 */
export function useTableSort<T, A extends Record<string, SortAccessor<T>>>(
    rows: T[],
    accessors: A,
    initial: { key: keyof A & string; direction: SortDirection },
) {
    type Key = keyof A & string;
    const [key, setKey] = useState<Key>(initial.key);
    const [direction, setDirection] = useState<SortDirection>(initial.direction);

    const sorted = useMemo(() => {
        const read = accessors[key]!;
        return [...rows].sort((a, b) => {
            const left = read(a);
            const right = read(b);
            if (left == null && right == null) return 0;
            if (left == null) return 1;
            if (right == null) return -1;
            const order =
                typeof left === "number" && typeof right === "number"
                    ? left - right
                    : String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" });
            return direction === "asc" ? order : -order;
        });
        // accessors are plain functions defined with the page; the key picks one.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [rows, key, direction]);

    function toggle(next: Key) {
        if (next === key) {
            setDirection((current) => (current === "asc" ? "desc" : "asc"));
        } else {
            setKey(next);
            setDirection("asc");
        }
    }

    return { sorted, sortKey: key, direction, toggle };
}
