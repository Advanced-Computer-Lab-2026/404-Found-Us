import type { SessionType } from "../api/schedules.ts";

/** Fixed colors: the theme color of some palettes looks like a tutorial or a lab. */
export const SCHEDULE_SESSION_STYLES: Record<
    SessionType,
    { bg: string; border: string; label: string; text: string }
> = {
    lecture: {
        bg: "#eef5ff",
        border: "#4f8ef0",
        label: "Lecture",
        text: "#1f4785",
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
