import { apiRequest } from "./client.ts";

export interface MyExtraHoursCourse {
    courseId: string | null;
    courseCode: string;
    courseName: string;
    hours: number;
    isRepeated: boolean;
    pricePerHour: number;
    subtotal: number;
}

export interface MyExtraHoursRequest {
    id: string;
    // Derived: "Awaiting Payment Choice" for an approved, unsettled request.
    status: string;
    decision: string;
    payable: boolean;
    advisorName: string | null;
    courses: MyExtraHoursCourse[];
    totalHours: number;
    totalCost: number;
    currency: string;
    responseNote: string | null;
    decidedAt: string | null;
    settlementOption: string | null;
    submittedAt: string;
}

export function listMyExtraHours(): Promise<{ requests: MyExtraHoursRequest[] }> {
    return apiRequest("/my-extra-hours");
}

export function getMyExtraHours(id: string): Promise<MyExtraHoursRequest> {
    return apiRequest(`/my-extra-hours/${encodeURIComponent(id)}`);
}

export function deferMyExtraHours(id: string): Promise<{ reference: string; amount: number }> {
    return apiRequest(`/my-extra-hours/${encodeURIComponent(id)}/defer`, { method: "POST" });
}

const STATUS_COLORS: Record<string, string> = {
    "Awaiting Payment Choice": "orange",
    Paid: "green",
    "Deferred to Next Installment": "teal",
    Pending: "yellow",
    Rejected: "red",
    Withdrawn: "gray",
};

export function extraHoursStatusColor(status: string): string {
    return STATUS_COLORS[status] ?? "gray";
}

export function formatMoney(amount: number, currency = "EGP"): string {
    return `${currency} ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function formatDate(iso: string): string {
    return new Date(iso).toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
    });
}
