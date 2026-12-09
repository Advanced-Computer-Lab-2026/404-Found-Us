/*
 * One colour per meaning, for every status in the app:
 *   green  - finished, or in a good state
 *   orange - waiting for someone to act
 *   brand  - in progress, nothing is blocked
 *   red    - rejected, failed, or needs correcting
 *   gray   - not started, or closed without an outcome
 */
const STATUS_COLORS: Record<string, string> = {
    // Schedule workflow (Req 6)
    "schedule assigned": "green",
    "swap request open": "brand",
    "swap completed": "green",
    "swap withdrawn": "gray",
    "swap expired": "gray",
    "not started": "gray",
    "no schedule": "gray",
    draft: "brand",
    "ready for student review": "brand",
    "change request pending": "orange",
    "pending approval": "orange",
    "awaiting payment choice": "orange",
    "deferred to next installment": "brand",
    "ready to process": "brand",
    processed: "green",
    reopened: "red",

    // Requests and decisions
    pending: "orange",
    open: "brand",
    approved: "green",
    // Elective selection (Sprint 3)
    confirmed: "green",
    "auto-assigned": "green",
    "survey completed": "brand",
    accepted: "green",
    completed: "green",
    rejected: "red",
    returned: "red",
    withdrawn: "gray",
    expired: "gray",
    cancelled: "gray",
    submitted: "orange",
    "awaiting decision": "orange",
    "has problems": "red",
    complete: "green",
    incomplete: "orange",
    "no request": "gray",
    "not applicable": "gray",

    // Payments
    paid: "green",
    settled: "green",
    deferred: "brand",
    failed: "red",
    "payment pending": "orange",
    "payment failed": "red",
    "payment cancelled": "gray",
    refunded: "gray",
    "deferred charge cancelled": "gray",

    // Courses
    current: "brand",
    remaining: "gray",
    unattended: "orange",

    // Records
    active: "green",
    inactive: "red",
    published: "green",
    unpublished: "gray",
    eligible: "green",
    "not eligible": "orange",
    "good academic standing": "green",
    probation: "red",
};

export function statusColor(status: string | null | undefined): string {
    return STATUS_COLORS[status?.trim().toLowerCase() ?? ""] ?? "gray";
}
