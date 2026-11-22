import type { SessionType } from "../api/schedules.ts";

export const SCHEDULE_SESSION_STYLES: Record<
    SessionType,
    { bg: string; border: string; label: string; text: string }
> = {
    lecture: {
        bg: "var(--mantine-color-brand-0)",
        border: "var(--mantine-color-brand-5)",
        label: "Lecture",
        text: "var(--mantine-color-brand-9)",
    },
    tutorial: {
        bg: "var(--mantine-color-orange-0)",
        border: "var(--mantine-color-orange-5)",
        label: "Tutorial",
        text: "var(--mantine-color-orange-9)",
    },
    lab: {
        bg: "var(--mantine-color-green-0)",
        border: "var(--mantine-color-green-6)",
        label: "Lab",
        text: "var(--mantine-color-green-9)",
    },
};
