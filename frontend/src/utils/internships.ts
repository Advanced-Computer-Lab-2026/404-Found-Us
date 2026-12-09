import { daysUntil, formatDate } from "./format.ts";

// Text for internship postings, shared by the student and staff pages.

/** "Closes today", "3 days left", "Sign-up closed". The deadline day itself is still open. */
export function deadlineText(deadline: string) {
    const days = daysUntil(deadline);
    if (days === null) return "";
    if (days < 0) return "Sign-up closed";
    if (days === 0) return "Closes today";
    if (days === 1) return "Closes tomorrow";
    return `${days} days left`;
}

/** Whether sign-up is still open (the deadline day counts as open). */
export function signUpOpen(deadline: string) {
    const days = daysUntil(deadline);
    return days === null || days >= 0;
}

/** Whether the deadline is three days away or less, and not yet passed. */
export function closingSoon(deadline: string) {
    const days = daysUntil(deadline);
    return days !== null && days >= 0 && days <= 3;
}

/** "1 Jan 2027 – 7 Feb 2027". */
export function dateRange(start: string, end: string) {
    return `${formatDate(start)} – ${formatDate(end)}`;
}

/** [1, 2, 3, 4, 6] -> "1–4, 6". */
export function semesterText(semesters: number[]) {
    const sorted = [...semesters].sort((a, b) => a - b);
    const parts: string[] = [];
    for (let i = 0; i < sorted.length; i++) {
        const from = sorted[i]!;
        let to = from;
        while (sorted[i + 1] === to + 1) to = sorted[++i]!;
        parts.push(to - from >= 2 ? `${from}–${to}` : from === to ? `${from}` : `${from}, ${to}`);
    }
    return parts.join(", ");
}
