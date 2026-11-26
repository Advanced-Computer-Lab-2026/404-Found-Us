import { useLayoutEffect, useRef, useState } from "react";

/** A row that holds a class comfortably: its name, kind, and where it is. */
const SMALLEST_ROW = 76;
const LARGEST_ROW = 120;
/** What is under the timetable: its card's padding and the page's. */
const SPACE_BELOW = 48;

/**
 * The row height at which a timetable ends at the bottom of the screen, so the
 * whole week is seen without scrolling when the screen is tall enough. Follows the window and what is above it,
 * and leaves room for what comes right after the rows.
 */
export function useFitToScreen(rows: number, below: number) {
    const ref = useRef<HTMLDivElement>(null);
    const [rowHeight, setRowHeight] = useState(SMALLEST_ROW);
    const current = useRef(SMALLEST_ROW);

    useLayoutEffect(() => {
        const measure = () => {
            const grid = ref.current;
            if (!grid) return;
            const header = grid.firstElementChild?.getBoundingClientRect().height ?? 0;
            const { top, height } = grid.getBoundingClientRect();
            // Rows that hold more than one class, or a note, are taller than the rest.
            const extra = Math.max(0, height - header - current.current * rows);
            const room = Math.floor(
                (window.innerHeight - top - window.scrollY - header - below - SPACE_BELOW - extra) /
                    rows,
            );
            current.current = Math.min(Math.max(room, SMALLEST_ROW), LARGEST_ROW);
            setRowHeight(current.current);
        };
        measure();
        // The page gets taller when something above the timetable loads.
        const observer = new ResizeObserver(measure);
        observer.observe(document.body);
        window.addEventListener("resize", measure);
        return () => {
            observer.disconnect();
            window.removeEventListener("resize", measure);
        };
    }, [rows, below]);

    return { ref, rowHeight };
}
