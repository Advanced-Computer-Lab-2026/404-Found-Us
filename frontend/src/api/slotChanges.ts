import { apiRequest } from "./client.ts";
import type { SessionType } from "./schedules.ts";

export type SlotChangeStatus = "pending" | "approved" | "rejected" | "withdrawn";

export interface SlotChangeSlot {
    groupNumber: number;
    lectureGroupNumber?: number;
    tutorialNumber?: number;
    day: string;
    startTime: string;
    endTime: string;
    location: string;
}

export interface SlotChangeRequest {
    id: string;
    status: SlotChangeStatus;
    courseCode: string;
    courseName: string;
    sessionType: SessionType;
    currentSlot: SlotChangeSlot;
    note: string | null;
    response: {
        message: string | null;
        replacementSlot: SlotChangeSlot | null;
        respondedAt: string | null;
    } | null;
    withdrawnAt: string | null;
    createdAt: string;
    updatedAt: string;
}

export interface StaffSlotChangeRequest extends SlotChangeRequest {
    student: {
        fullName: string;
        email: string;
        studentId: string | null;
    } | null;
    advisor: {
        id: string;
        fullName: string;
        email: string;
    } | null;
}

export interface SlotChangeInput {
    courseCode: string;
    sessionType: SessionType;
    day: string;
    startTime: string;
    note?: string;
}

// Req 44 and 45: every field is optional; empty ones are left out of the query.
export interface SlotChangeFilters {
    search?: string;
    status?: SlotChangeStatus | "";
    advisorId?: string;
    courseCode?: string;
    from?: string;
    to?: string;
}

export const SLOT_CHANGE_STATUS_BADGES: Record<SlotChangeStatus, { color: string; label: string }> =
    {
        pending: { color: "orange", label: "Pending" },
        approved: { color: "green", label: "Approved" },
        rejected: { color: "red", label: "Rejected" },
        withdrawn: { color: "gray", label: "Withdrawn" },
    };

export function formatSlot(slot: SlotChangeSlot): string {
    const section = slot.tutorialNumber
        ? `Tutorial ${slot.tutorialNumber} · Lecture Group ${slot.lectureGroupNumber}`
        : `Lecture Group ${slot.lectureGroupNumber ?? slot.groupNumber}`;
    return `${slot.day} ${slot.startTime}-${slot.endTime} · ${section} · ${slot.location}`;
}

export function requestSlotChange(input: SlotChangeInput): Promise<{ request: SlotChangeRequest }> {
    return apiRequest("/slot-changes", { method: "POST", body: input });
}

export function getMySlotChangeRequests(): Promise<{ requests: SlotChangeRequest[] }> {
    return apiRequest("/slot-changes/me");
}

export function withdrawSlotChangeRequest(id: string): Promise<{ request: SlotChangeRequest }> {
    return apiRequest(`/slot-changes/${encodeURIComponent(id)}/withdraw`, { method: "PATCH" });
}

export function getSlotChangeRequests(
    filters: SlotChangeFilters = {},
): Promise<{ requests: StaffSlotChangeRequest[] }> {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
        const trimmed = typeof value === "string" ? value.trim() : "";
        if (trimmed) params.set(key, trimmed);
    }
    const query = params.toString();
    return apiRequest(`/slot-changes${query ? `?${query}` : ""}`);
}

export function getSlotChangeRequest(id: string): Promise<{ request: StaffSlotChangeRequest }> {
    return apiRequest(`/slot-changes/${encodeURIComponent(id)}`);
}

export interface SlotClash {
    courseCode: string;
    sessionType: SessionType;
    day: string;
    startTime: string;
    endTime: string;
}

export interface SlotOption {
    slotId: string;
    groupNumber: string;
    lectureGroupNumber?: number;
    tutorialNumber?: number;
    day: string;
    startTime: string;
    endTime: string;
    location: string;
    maxCapacity: number;
    seatsRemaining: number;
    clashes: SlotClash[];
    available: boolean;
}

// Req 47: the current slot next to every other slot of the same component.
export interface SlotComparison {
    current: SlotChangeSlot & { slotId: string | null; seatsRemaining: number | null };
    alternatives: SlotOption[];
    warning: string | null;
}

export function getSlotAlternatives(id: string): Promise<SlotComparison> {
    return apiRequest(`/slot-changes/${encodeURIComponent(id)}/alternatives`);
}

// Req 48: approval moves the student to one exact slot; the note is optional.
export function approveSlotChangeRequest(
    id: string,
    input: { replacementSlotId: string; message?: string },
): Promise<{ request: StaffSlotChangeRequest }> {
    return apiRequest(`/slot-changes/${encodeURIComponent(id)}/approve`, {
        method: "PATCH",
        body: input,
    });
}

export function rejectSlotChangeRequest(
    id: string,
    input: { message?: string },
): Promise<{ request: StaffSlotChangeRequest }> {
    return apiRequest(`/slot-changes/${encodeURIComponent(id)}/reject`, {
        method: "PATCH",
        body: input,
    });
}
