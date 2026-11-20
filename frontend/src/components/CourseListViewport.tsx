import { useEffect, useState, type ComponentPropsWithoutRef } from "react";

/** Measure rendered rows so short lists stay natural and longer lists show four rows. */
export function useFourCourseRows(rowSelector: string) {
    const [container, setContainer] = useState<HTMLDivElement | null>(null);
    useEffect(() => {
        if (!container) return;
        let frame = 0;
        const measure = () => {
            const rows = Array.from(container.querySelectorAll<HTMLElement>(rowSelector));
            const first = rows[0];
            const last = rows[Math.min(rows.length, 4) - 1];
            if (!first || !last) {
                container.style.removeProperty("--course-list-height");
                return;
            }
            const header = container.querySelector("thead");
            const height =
                last.getBoundingClientRect().bottom -
                first.getBoundingClientRect().top +
                (header?.getBoundingClientRect().height ?? 0);
            container.style.setProperty("--course-list-height", `${Math.ceil(height) + 1}px`);
        };
        const scheduleMeasure = () => {
            cancelAnimationFrame(frame);
            frame = requestAnimationFrame(measure);
        };
        const observer = new ResizeObserver(scheduleMeasure);
        const observeRows = () => {
            observer.disconnect();
            observer.observe(container);
            container.querySelectorAll(rowSelector).forEach((row) => observer.observe(row));
            scheduleMeasure();
        };
        const mutations = new MutationObserver(observeRows);
        mutations.observe(container, { childList: true, subtree: true, characterData: true });
        observeRows();
        return () => {
            cancelAnimationFrame(frame);
            observer.disconnect();
            mutations.disconnect();
        };
    }, [container, rowSelector]);
    return setContainer;
}

export function CourseListViewport({
    rowSelector,
    style,
    ...props
}: ComponentPropsWithoutRef<"div"> & { rowSelector: string }) {
    const ref = useFourCourseRows(rowSelector);
    return (
        <div
            {...props}
            ref={ref}
            style={{
                ...style,
                maxHeight: "var(--course-list-height, none)",
                overflowY: "auto",
                scrollbarGutter: "stable",
            }}
        />
    );
}
