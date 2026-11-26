// One way to write names, dates and times everywhere in the app.

type DateValue = string | Date | null | undefined;

const EMPTY = "—";

function parse(value: DateValue): Date | null {
    if (!value) return null;
    const date = value instanceof Date ? value : new Date(value);
    return Number.isNaN(date.getTime()) ? null : date;
}

/** "Sample Student" → "SS". */
export function initials(fullName: string): string {
    return fullName
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0].toUpperCase())
        .join("");
}

/**
 * Term name from season + academic year, using the same rule as Term Management:
 * Winter takes the 1st year, every other season the 2nd.
 * Winter + 2026/2027 → "Winter 2026", Spring + 2026/2027 → "Spring 2027".
 */
export function termLabel(season: string, academicYear: string): string {
    const [first, second] = academicYear.split("/");
    return `${season} ${season === "Winter" ? first : (second ?? first)}`;
}

/** "23 Nov 2026" */
export function formatDate(value: DateValue): string {
    const date = parse(value);
    if (!date) return EMPTY;
    return date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

/** "14:05" */
export function formatTime(value: DateValue): string {
    const date = parse(value);
    if (!date) return EMPTY;
    return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/** "23 Nov 2026, 14:05" */
export function formatDateTime(value: DateValue): string {
    const date = parse(value);
    return date ? `${formatDate(date)}, ${formatTime(date)}` : EMPTY;
}

/** "Just now", "5m ago", "3h ago", "Yesterday", "4 days ago", then the date. */
export function formatRelative(value: DateValue): string {
    const date = parse(value);
    if (!date) return EMPTY;

    const minutes = Math.floor((Date.now() - date.getTime()) / 60_000);
    if (minutes < 1) return "Just now";
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    if (days === 1) return "Yesterday";
    if (days < 7) return `${days} days ago`;
    return formatDate(date);
}

export function formatOptionalNumber(value: number | null | undefined): string {
    return value == null || Number.isNaN(value) ? EMPTY : String(value);
}

export function formatGpa(value: number | null | undefined): string {
    return value == null || Number.isNaN(value) ? EMPTY : value.toFixed(2);
}

/** Midnight at the start of that day, in the viewer's time zone. */
export function startOfDay(value: string | Date): Date {
    const date = new Date(value);
    date.setHours(0, 0, 0, 0);
    return date;
}

/** Whole calendar days from today; 0 is today, negative is past. */
export function daysUntil(value: DateValue): number | null {
    const date = parse(value);
    if (!date) return null;
    return Math.round((startOfDay(date).getTime() - startOfDay(new Date()).getTime()) / 86_400_000);
}
