/*
 * One status → color mapping for every badge in the app, so the same word is
 * the same color everywhere. Tones follow the stat strip: green = done,
 * orange = waiting on someone, red = rejected/blocking, brand = in progress,
 * gray = not started / inactive / closed without outcome.
 */
export type StatusColor = "brand" | "orange" | "red" | "green" | "gray";

const STATUS_COLORS: Record<string, StatusColor> = {
    // done
    processed: "green",
    approved: "green",
    accepted: "green",
    completed: "green",
    "swap completed": "green",
    "schedule assigned": "green",
    published: "green",
    active: "green",
    settled: "green",
    paid: "green",
    passed: "green",

    // waiting on someone
    pending: "orange",
    "pending approval": "orange",
    "change request pending": "orange",
    "awaiting payment choice": "orange",
    "deferred to next installment": "orange",
    submitted: "orange",
    open: "orange",
    "swap request open": "orange",
    requested: "orange",

    // rejected / blocking
    rejected: "red",
    reopened: "red",
    failed: "red",
    declined: "red",

    // in progress
    "ready for student review": "brand",
    ready_for_review: "brand",
    "ready to process": "brand",
    current: "brand",
    "in progress": "brand",

    // neutral
    draft: "gray",
    "not started": "gray",
    inactive: "gray",
    unpublished: "gray",
    withdrawn: "gray",
    "swap withdrawn": "gray",
    expired: "gray",
    "swap expired": "gray",
    "no request": "gray",
    "not applicable": "gray",
};

/** Badge color for a status word (case-insensitive). Unknown statuses are gray. */
export function statusColor(status: string | null | undefined): StatusColor {
    if (!status) return "gray";
    return STATUS_COLORS[status.trim().toLowerCase()] ?? "gray";
}

/** One categorical mapping for session types (lecture / tutorial / lab) everywhere. */
export function sessionTypeColor(type: string | null | undefined): StatusColor {
    switch ((type ?? "").trim().toLowerCase()) {
        case "lecture":
            return "brand";
        case "tutorial":
            return "orange";
        case "lab":
            return "green";
        default:
            return "gray";
    }
}

/** Status words for display: "ready_for_review" → "Ready for review", "pending" → "Pending". */
export function statusLabel(status: string | null | undefined): string {
    if (!status) return "—";
    const words = status.replace(/_/g, " ").trim();
    return words.charAt(0).toUpperCase() + words.slice(1);
}
