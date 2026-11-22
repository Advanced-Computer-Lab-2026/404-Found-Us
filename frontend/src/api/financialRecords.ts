import { API_BASE_URL, ApiError, apiRequest } from "./client.ts";

export type FinancialRecordStatus =
    | "Pending"
    | "Paid"
    | "Deferred"
    | "Failed"
    | "Cancelled"
    | "Refunded"
    | "Deferred Charge Cancelled";

export interface FinancialRecordRow {
    _id: string;
    student: { _id: string; fullName: string; studentId: string | null } | null;
    requestId: string;
    amountCents: number;
    method: "Wallet" | "Paymob" | "Deferred";
    settlementOption: "Pay Now" | "Next Installment";
    referenceKind: "Transaction" | "Deferred charge";
    reference: string;
    paymentReference: string;
    relevantDate: string;
    status: FinancialRecordStatus;
}

export interface FinancialRecordsPage {
    records: FinancialRecordRow[];
    pagination: { page: number; pageSize: number; total: number; totalPages: number };
}

export interface FinancialRecordFilters {
    settlementOption?: string;
    status?: string;
    from?: string;
    to?: string;
}

export interface FinancialRecordDetails {
    _id: string;
    student: { fullName: string; email: string; studentId: string | null } | null;
    requestId: string;
    status: FinancialRecordStatus;
    settlementOption: "Pay Now" | "Next Installment";
    method: "Wallet" | "Paymob" | "Deferred";
    amountCents: number;
    referenceKind: "Transaction" | "Deferred charge";
    reference: string;
    paymentReference: string;
    relevantDate: string;
    term: string | null;
    installment: { label: string; dueAt: string } | null;
    deferredChargeStatus: string | null;
    reviewIssue: string | null;
    reversal: {
        kind: string | null;
        amountCents: number | null;
        reason: string | null;
        reversedAt: string;
    } | null;
    courses: { code: string; name: string; extraHours: number; rate: number; subtotal: number }[];
}

export interface FinancialRecordFilters {
    status?: string;
    settlementOption?: string;
    from?: string;
    to?: string;
}

export interface FinancialRecordDetails {
    _id: string;
    student: { fullName: string; email: string; studentId: string | null } | null;
    requestId: string;
    status: FinancialRecordStatus;
    settlementOption: "Pay Now" | "Next Installment";
    method: "Wallet" | "Paymob" | "Deferred";
    amountCents: number;
    referenceKind: "Transaction" | "Deferred charge";
    reference: string;
    paymentReference: string;
    relevantDate: string;
    term: string | null;
    installment: { label: string; dueAt: string } | null;
    deferredChargeStatus: string | null;
    reviewIssue: string | null;
    reversal: {
        kind: string | null;
        amountCents: number | null;
        reason: string | null;
        reversedAt: string;
    } | null;
    courses: { code: string; name: string; extraHours: number; rate: number; subtotal: number }[];
}

export const getFinancialRecords = (
    page = 1,
    search = "",
    filters: FinancialRecordFilters = {},
) => {
    const params = new URLSearchParams({ page: String(page), pageSize: "10" });
    if (search.trim()) params.set("search", search.trim());
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    return apiRequest<FinancialRecordsPage>(`/financial-records?${params.toString()}`);
};
export const getFinancialRecord = (id: string) =>
    apiRequest<{ record: FinancialRecordDetails }>(`/financial-records/${encodeURIComponent(id)}`);
// Req 127: download every record that matches the search and filters as a PDF,
// not just the page on screen.
export async function downloadFinancialRecordsPdf(
    search: string,
    filters: FinancialRecordFilters,
): Promise<void> {
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
    // The viewer's time zone, so the dates in the PDF match the ones on screen.
    params.set("timeZone", Intl.DateTimeFormat().resolvedOptions().timeZone);

    const res = await fetch(`${API_BASE_URL}/financial-records/export?${params.toString()}`, {
        credentials: "include",
    });
    if (!res.ok) {
        const body: unknown = await res.json().catch(() => null);
        const message =
            typeof body === "object" &&
            body !== null &&
            "error" in body &&
            typeof body.error === "string"
                ? body.error
                : "Unable to export financial records.";
        throw new ApiError(res.status, message);
    }

    const named = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "");
    const url = URL.createObjectURL(await res.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = named?.[1] ?? "financial-records.pdf";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
}
