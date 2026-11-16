export type AdvisingScheduleColor = {
    bg: string;
    selectedBg: string;
    border: string;
    text: string;
};

/*
 * Each course gets one hue from the theme scale. The fills are mixed into the
 * semantic paper surface and the text is mixed into the semantic ink, so the
 * same hue stays distinct and readable in both light and dark appearances.
 */
const brand6 = "var(--mantine-color-brand-6)";
const green6 = "var(--mantine-color-green-6)";
const orange6 = "var(--mantine-color-orange-6)";
const brand8 = "var(--mantine-color-brand-8)";
const green8 = "var(--mantine-color-green-8)";
const orange8 = "var(--mantine-color-orange-8)";

const mix = (first: string, second: string) => `color-mix(in srgb, ${first} 50%, ${second})`;

function course(hue: string, strength: number): AdvisingScheduleColor {
    return {
        bg: `color-mix(in srgb, ${hue} ${strength}%, var(--app-surface))`,
        selectedBg: `color-mix(in srgb, ${hue} ${strength * 2.2}%, var(--app-surface))`,
        border: hue,
        text: `color-mix(in srgb, ${hue} 42%, var(--app-text))`,
    };
}

const COLOR_SET: AdvisingScheduleColor[] = [
    course(brand6, 12),
    course(green6, 12),
    course(orange6, 12),
    course(mix(brand6, green6), 12),
    course(mix(brand6, orange6), 12),
    course(mix(green6, orange6), 12),
    course(brand8, 20),
    course(green8, 20),
    course(orange8, 20),
    course(mix(brand8, green8), 20),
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
