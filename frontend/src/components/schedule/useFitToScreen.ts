import { useLayoutEffect, useRef, useState } from "react";

/** A row that still holds a class in full: its code, name, and where it is. */
const SMALLEST_ROW = 60;
/** When the page is too long to fit anyway. */
const NORMAL_ROW = 72;
const LARGEST_ROW = 104;
/** What is under the timetable: its card's padding and the page's. */
const SPACE_BELOW = 48;

/**
 * The row height at which a timetable ends at the bottom of the screen, so the
 * whole week is seen without scrolling. Follows the window and what is above it.
 */
export function useFitToScreen(rows: number) {
    const ref = useRef<HTMLDivElement>(null);
    const [rowHeight, setRowHeight] = useState(NORMAL_ROW);
    const current = useRef(NORMAL_ROW);

    useLayoutEffect(() => {
        const measure = () => {
            const grid = ref.current;
            if (!grid) return;
            const days = grid.firstElementChild?.getBoundingClientRect().height ?? 0;
            const { top, height } = grid.getBoundingClientRect();
            // Rows that hold more than one class, or a note, are taller than the rest.
            const extra = Math.max(0, height - days - current.current * rows);
            const room = Math.floor(
                (window.innerHeight - top - window.scrollY - days - SPACE_BELOW - extra) / rows,
            );
            // Only the taller rows do not fit: the others stay small to make up for them.
            const fitsWithoutExtra = room + extra / rows >= SMALLEST_ROW;
            if (room >= SMALLEST_ROW) current.current = Math.min(room, LARGEST_ROW);
            else current.current = fitsWithoutExtra ? SMALLEST_ROW : NORMAL_ROW;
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
    }, [rows]);

    return { ref, rowHeight };
}
