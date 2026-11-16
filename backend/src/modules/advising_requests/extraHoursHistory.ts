import type mongoose from "mongoose";

// Req 95: the history shows the Coordinator decision and whether the request is
// Awaiting Payment Choice, Paid, Deferred to Next Installment, Failed, Cancelled
// or Refunded. Nothing else is recorded.
export const EXTRA_HOURS_EVENTS = [
    "Approved",
    "Rejected",
    "Awaiting Payment Choice",
    "Paid",
    "Deferred to Next Installment",
    "Failed",
    "Cancelled",
    "Refunded",
] as const;
export type ExtraHoursEvent = (typeof EXTRA_HOURS_EVENTS)[number];

export interface ExtraHoursHistoryEntry {
    at: Date;
    event: ExtraHoursEvent;
    /** Who did it. Left out for steps the system takes on its own. */
    byUserId?: mongoose.Types.ObjectId | string;
    note?: string;
}

/** One history entry, stamped with the current time. */
export function historyEntry(
    event: ExtraHoursEvent,
    byUserId?: mongoose.Types.ObjectId | string | null,
    note?: string,
): ExtraHoursHistoryEntry {
    return {
        at: new Date(),
        event,
        ...(byUserId ? { byUserId } : {}),
        ...(note?.trim() ? { note: note.trim() } : {}),
    };
}

// How an older request's payment state (before history was recorded) maps onto
// the events Req 95 lists.
const SETTLEMENT_EVENTS: Record<string, ExtraHoursEvent> = {
    "Awaiting Payment Choice": "Awaiting Payment Choice",
    Paid: "Paid",
    "Deferred to Next Installment": "Deferred to Next Installment",
    Failed: "Failed",
    "Refunded to Wallet": "Refunded",
    "Deferred Charge Cancelled": "Cancelled",
};

interface HistorySource {
    status: string;
    decidedAt?: Date | null;
    responseNote?: string | null;
    settlementStatus?: string | null;
    updatedAt?: Date;
}

/**
 * What to show for a request that has no recorded history, such as one made
 * before history existed: the Coordinator's decision and its payment state,
 * rebuilt from the fields the request already has. Nothing is stored.
 */
export function historyFromRequest(request: HistorySource): ExtraHoursHistoryEntry[] {
    const entries: ExtraHoursHistoryEntry[] = [];
    const settlement = request.settlementStatus
        ? SETTLEMENT_EVENTS[request.settlementStatus]
        : undefined;
    const decided =
        request.status === "Rejected"
            ? "Rejected"
            : settlement || request.status === "Approved" || request.status === "Cancelled"
              ? "Approved"
              : null;
    if (decided && request.decidedAt) {
        entries.push({
            at: request.decidedAt,
            event: decided,
            ...(request.responseNote ? { note: request.responseNote } : {}),
        });
    }
    if (settlement && request.updatedAt) {
        entries.push({ at: request.updatedAt, event: settlement });
    }
    return entries;
}
