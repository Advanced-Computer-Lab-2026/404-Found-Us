import { daysUntil, formatDate } from "./format.ts";

// Text for internship postings, shared by the student and staff pages.

/** Internship weeks every advising student must complete. */
export const REQUIRED_INTERNSHIP_WEEKS = 8;
/** Set at login; the internship reminder uses it up, so it shows once per login. */
export const INTERNSHIP_REMINDER_KEY = "internship-reminder-pending";

/** "Closes today", "3 days left", "Applications closed". The deadline day itself is still open. */
export function deadlineText(deadline: string) {
    const days = daysUntil(deadline);
    if (days === null) return "";
    if (days < 0) return "Applications closed";
    if (days === 0) return "Closes today";
    if (days === 1) return "Closes tomorrow";
    return `${days} days left`;
}

/** Whether the internship is over: its end date is before today. */
export function internshipEnded(endDate: string) {
    const days = daysUntil(endDate);
    return days !== null && days < 0;
}

/** Whether applications are still open (the deadline day counts as open). */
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
