export type AdvisingScheduleColor = {
    bg: string;
    selectedBg: string;
    border: string;
    text: string;
};

const COLOR_SET: AdvisingScheduleColor[] = [
    {
        bg: "var(--mantine-color-brand-0)",
        selectedBg:
            "color-mix(in srgb, var(--mantine-color-brand-0) 78%, var(--mantine-color-brand-6))",
        border: "var(--mantine-color-brand-6)",
        text: "var(--mantine-color-brand-9)",
    },
    {
        bg: "var(--mantine-color-green-0)",
        selectedBg:
            "color-mix(in srgb, var(--mantine-color-green-0) 78%, var(--mantine-color-green-6))",
        border: "var(--mantine-color-green-6)",
        text: "var(--mantine-color-green-9)",
    },
    {
        bg: "var(--mantine-color-orange-0)",
        selectedBg:
            "color-mix(in srgb, var(--mantine-color-orange-0) 78%, var(--mantine-color-orange-6))",
        border: "var(--mantine-color-orange-6)",
        text: "var(--mantine-color-orange-9)",
    },
    {
        bg: "color-mix(in srgb, var(--mantine-color-brand-0) 55%, var(--mantine-color-green-0))",
        selectedBg:
            "color-mix(in srgb, var(--mantine-color-brand-1) 55%, var(--mantine-color-green-1))",
        border: "color-mix(in srgb, var(--mantine-color-brand-6) 55%, var(--mantine-color-green-6))",
        text: "var(--mantine-color-brand-9)",
    },
    {
        bg: "color-mix(in srgb, var(--mantine-color-brand-0) 55%, var(--mantine-color-orange-0))",
        selectedBg:
            "color-mix(in srgb, var(--mantine-color-brand-1) 55%, var(--mantine-color-orange-1))",
        border: "color-mix(in srgb, var(--mantine-color-brand-6) 55%, var(--mantine-color-orange-6))",
        text: "var(--mantine-color-orange-9)",
    },
    {
        bg: "color-mix(in srgb, var(--mantine-color-green-0) 55%, var(--mantine-color-orange-0))",
        selectedBg:
            "color-mix(in srgb, var(--mantine-color-green-1) 55%, var(--mantine-color-orange-1))",
        border: "color-mix(in srgb, var(--mantine-color-green-6) 55%, var(--mantine-color-orange-6))",
        text: "var(--mantine-color-green-9)",
    },
    {
        bg: "var(--mantine-color-brand-2)",
        selectedBg:
            "color-mix(in srgb, var(--mantine-color-brand-2) 78%, var(--mantine-color-brand-8))",
        border: "var(--mantine-color-brand-8)",
        text: "var(--mantine-color-brand-9)",
    },
    {
        bg: "var(--mantine-color-green-2)",
        selectedBg:
            "color-mix(in srgb, var(--mantine-color-green-2) 78%, var(--mantine-color-green-8))",
        border: "var(--mantine-color-green-8)",
        text: "var(--mantine-color-green-9)",
    },
    {
        bg: "var(--mantine-color-orange-2)",
        selectedBg:
            "color-mix(in srgb, var(--mantine-color-orange-2) 78%, var(--mantine-color-orange-8))",
        border: "var(--mantine-color-orange-8)",
        text: "var(--mantine-color-orange-9)",
    },
    {
        bg: "color-mix(in srgb, var(--mantine-color-brand-2) 55%, var(--mantine-color-green-2))",
        selectedBg:
            "color-mix(in srgb, var(--mantine-color-brand-3) 55%, var(--mantine-color-green-3))",
        border: "color-mix(in srgb, var(--mantine-color-brand-8) 55%, var(--mantine-color-green-8))",
        text: "var(--mantine-color-brand-9)",
    },
];

export function advisingScheduleColor(
    courseCodeOrId: string,
    courseOrder: string[] = [],
): AdvisingScheduleColor {
    const orderedIndex = courseOrder.indexOf(courseCodeOrId);
    if (orderedIndex >= 0) return COLOR_SET[orderedIndex % COLOR_SET.length];

    let hash = 0;
    for (let index = 0; index < courseCodeOrId.length; index += 1)
        hash = (hash * 31 + courseCodeOrId.charCodeAt(index)) >>> 0;
    return COLOR_SET[hash % COLOR_SET.length];
}
