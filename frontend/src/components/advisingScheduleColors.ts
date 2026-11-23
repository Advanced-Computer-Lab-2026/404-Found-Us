export type AdvisingScheduleColor = {
    bg: string;
    selectedBg: string;
    border: string;
    text: string;
};

const COLORS: Record<string, AdvisingScheduleColor> = {
    Lecture: {
        bg: "var(--mantine-color-brand-0)",
        selectedBg:
            "color-mix(in srgb, var(--mantine-color-brand-0) 78%, var(--mantine-color-brand-6))",
        border: "var(--mantine-color-brand-6)",
        text: "var(--mantine-color-brand-9)",
    },
    Tutorial: {
        bg: "var(--mantine-color-orange-0)",
        selectedBg:
            "color-mix(in srgb, var(--mantine-color-orange-0) 78%, var(--mantine-color-orange-6))",
        border: "var(--mantine-color-orange-6)",
        text: "var(--mantine-color-orange-9)",
    },
    Lab: {
        bg: "var(--mantine-color-green-0)",
        selectedBg:
            "color-mix(in srgb, var(--mantine-color-green-0) 78%, var(--mantine-color-green-6))",
        border: "var(--mantine-color-green-6)",
        text: "var(--mantine-color-green-9)",
    },
};

/** Colors identify session type, never the course. */
export function advisingScheduleColor(sessionType?: string): AdvisingScheduleColor {
    return COLORS[sessionType ?? ""] ?? COLORS.Lecture;
}
