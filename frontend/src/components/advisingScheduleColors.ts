export type AdvisingScheduleColor = { bg: string; border: string; text: string };

const COLOR_SET: AdvisingScheduleColor[] = [
    {
        bg: "var(--mantine-color-brand-0)",
        border: "var(--mantine-color-brand-6)",
        text: "var(--mantine-color-brand-9)",
    },
];

export function advisingScheduleColor(courseCodeOrId: string): AdvisingScheduleColor {
    let hash = 0;
    for (let index = 0; index < courseCodeOrId.length; index += 1)
        hash = (hash * 31 + courseCodeOrId.charCodeAt(index)) >>> 0;
    return COLOR_SET[hash % COLOR_SET.length];
}
